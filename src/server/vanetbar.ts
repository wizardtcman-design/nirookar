/**
 * سرور وانت بار — بیلد 027 (S2/S3/S11 سند مادر).
 *
 * - تأیید eligibility وانت بار برای دریافت/ارسال درخواست حمل:
 *   تأیید نقلیه طبق تنظیمات، انقضای بیمه/معاینه طبق تنظیمات، محدودهٔ کاری.
 * - اعلان درون‌برنامه‌ای به وانت بارهای تأییدشدهٔ دارای محلهٔ مبدأ سفارش.
 * - محاسبهٔ مبلغ سفارش حمل در سرور (فرمول محاسبه‌گر مشترک — snapshot).
 * - هزینهٔ لغو سفر پس از پرداخت امانی طبق تنظیمات با ledger.
 * همهٔ اعداد از PlatformSettings — صفر هاردکد.
 */

import { db } from "@/lib/db";
import { notify } from "./escrow";
import { loadPlatformSettings } from "./installer-view";
import { computeTransportFare, type TransportCalculatorConfig } from "@shared/vanetbar-core";
import type { PlatformSettings } from "@shared/platform-settings";

export interface VanetbarEligibility {
  ok: boolean;
  reasonFa: string | null;
  profile: {
    id: string;
    userId: string;
    fullName: string;
    status: string;
    mainTrade: string | null;
    vehicleType: string | null;
    vanetbarLoadCapacityKg: number | null;
    serviceAreas: string[];
    vehicleVerified: boolean;
    insuranceExpiryDate: Date | null;
    inspectionExpiryDate: Date | null;
  } | null;
}

const DAY_MS = 86_400_000;

/** پارس امن serviceAreas (JSON آرایه رشته) */
export function parseServiceAreas(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((a): a is string => typeof a === "string" && a.trim().length > 0) : [];
  } catch {
    return [];
  }
}

/**
 * eligibility کامل یک وانت بار — پذیرش سفارش جدید و نمایش در جستجو طبق تنظیمات:
 *  - requireVehicleVerification → بدون تأیید نقلیه ممنوع
 *  - insuranceExpiryBlocksOrders → بیمه/معاینهٔ منقضی ممنوع
 */
export async function getVanetbarEligibility(
  installerProfileId: string,
  settings: PlatformSettings,
): Promise<VanetbarEligibility> {
  const profile = await db.installerProfile.findUnique({
    where: { id: installerProfileId },
    select: {
      id: true,
      userId: true,
      fullName: true,
      status: true,
      mainTrade: true,
      vehicleType: true,
      vanetbarLoadCapacityKg: true,
      serviceAreas: true,
      vehicleVerified: true,
      insuranceExpiryDate: true,
      inspectionExpiryDate: true,
    },
  });
  if (!profile) return { ok: false, reasonFa: "پروندهٔ وانت بار یافت نشد.", profile: null };

  const areas = parseServiceAreas(profile.serviceAreas);
  const info = {
    id: profile.id,
    userId: profile.userId,
    fullName: profile.fullName,
    status: profile.status,
    mainTrade: profile.mainTrade,
    vehicleType: profile.vehicleType,
    vanetbarLoadCapacityKg: profile.vanetbarLoadCapacityKg,
    serviceAreas: areas,
    vehicleVerified: profile.vehicleVerified,
    insuranceExpiryDate: profile.insuranceExpiryDate,
    inspectionExpiryDate: profile.inspectionExpiryDate,
  };

  if (profile.status !== "ACTIVE") {
    return { ok: false, reasonFa: "حساب وانت بار فعال نیست.", profile: info };
  }
  if (settings.vanetbar.requireVehicleVerification && !profile.vehicleVerified) {
    return { ok: false, reasonFa: "پروفایل نقلیهٔ شما در انتظار تأیید است.", profile: info };
  }
  const now = Date.now();
  if (settings.vanetbar.insuranceExpiryBlocksOrders) {
    if (profile.insuranceExpiryDate && profile.insuranceExpiryDate.getTime() < now) {
      return { ok: false, reasonFa: "بیمهٔ وسیلهٔ نقلیه منقضی شده است — پذیرش سفارش جدید مسدود است.", profile: info };
    }
    if (profile.inspectionExpiryDate && profile.inspectionExpiryDate.getTime() < now) {
      return { ok: false, reasonFa: "معاینهٔ فنی منقضی شده است — پذیرش سفارش جدید مسدود است.", profile: info };
    }
  }
  if (areas.length === 0) {
    return { ok: false, reasonFa: "حداقل یک محدودهٔ کاری در پروفایل نقلیه لازم است.", profile: info };
  }
  return { ok: true, reasonFa: null, profile: info };
}

/** هشدار انقضای بیمه/معاینه — طبق تنظیمات expiryWarningDaysBefore */
export function vehicleExpiryWarning(
  profile: { insuranceExpiryDate: Date | null; inspectionExpiryDate: Date | null },
  settings: PlatformSettings,
): string | null {
  const warnDays = settings.vanetbar.expiryWarningDaysBefore;
  if (warnDays <= 0) return null;
  const now = Date.now();
  const messages: string[] = [];
  for (const [label, date] of [
    ["بیمهٔ وسیلهٔ نقلیه", profile.insuranceExpiryDate],
    ["معاینهٔ فنی", profile.inspectionExpiryDate],
  ] as const) {
    if (!date) continue;
    const daysLeft = Math.ceil((date.getTime() - now) / DAY_MS);
    if (daysLeft < 0) {
      messages.push(`${label} منقضی شده است.`);
    } else if (daysLeft <= warnDays) {
      messages.push(`${label} تا ${daysLeft} روز دیگر منقضی می‌شود.`);
    }
  }
  return messages.length > 0 ? messages.join(" ") : null;
}

/** پیکربندی محاسبه‌گر از تنظیمات */
export function transportCalculatorConfig(settings: PlatformSettings): TransportCalculatorConfig {
  return settings.vanetbar.calculator;
}

/**
 * اعلان درون‌برنامه‌ای سفارش حمل جدید — فقط برای وانت بارهای تأییدشدهٔ
 * ACTIVE که محلهٔ مبدأ در محدودهٔ کاری‌شان است و مدارک‌شان منقضی نشده
 * (طبق تنظیمات requireVehicleVerification / insuranceExpiryBlocksOrders).
 */
export async function notifyEligibleVanetbarsOfNewOrder(
  order: { id: string; orderNumber: string; serviceKind: string; transportPayload: string | null },
  settings: PlatformSettings,
): Promise<number> {
  if (order.serviceKind !== "TRANSPORT") return 0;
  let originArea = "";
  try {
    const payload = JSON.parse(order.transportPayload ?? "{}") as { originArea?: string };
    originArea = String(payload.originArea ?? "").trim();
  } catch {
    return 0;
  }
  if (!originArea) return 0;

  const profiles = await db.installerProfile.findMany({
    where: { providerKind: "TRANSPORT", status: "ACTIVE", mainTrade: "pickup_truck_driver" },
    select: {
      userId: true,
      serviceAreas: true,
      vehicleVerified: true,
      insuranceExpiryDate: true,
      inspectionExpiryDate: true,
    },
  });

  let sent = 0;
  for (const profile of profiles) {
    const areas = parseServiceAreas(profile.serviceAreas);
    if (!areas.includes(originArea)) continue;
    if (settings.vanetbar.requireVehicleVerification && !profile.vehicleVerified) continue;
    const now = Date.now();
    if (
      settings.vanetbar.insuranceExpiryBlocksOrders &&
      ((profile.insuranceExpiryDate && profile.insuranceExpiryDate.getTime() < now) ||
        (profile.inspectionExpiryDate && profile.inspectionExpiryDate.getTime() < now))
    ) {
      continue;
    }
    const user = await db.user.findUnique({ where: { id: profile.userId }, select: { role: true } });
    await notify({
      userId: profile.userId,
      role: user?.role ?? "installer",
      type: "TRANSPORT_ORDER_NEW",
      title: "درخواست حمل جدید",
      body: `درخواست حمل بار از محلهٔ ${originArea} ثبت شد — سفارش ${order.orderNumber}.`,
      relatedOrderId: order.id,
    });
    sent += 1;
  }
  return sent;
}

/**
 * هزینهٔ لغو سفر پس از پرداخت امانی — درصد از تنظیمات؛ برگشت به مشتری
 * کم‌شدهٔ هزینهٔ لغو، بخش لغو به پلتفرم. در تراکنش فراخوانی اصلی انجام می‌شود.
 */
export function computeTransportCancelFee(amountHeld: number, settings: PlatformSettings): { fee: number; refund: number } {
  const percent = Math.min(50, Math.max(0, Math.round(settings.vanetbar.cancelFeePercentAfterHeld)));
  const fee = Math.round((amountHeld * percent) / 100);
  return { fee, refund: Math.max(0, amountHeld - fee) };
}
