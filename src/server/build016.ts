import { db } from "@/lib/db";
import {
  computePriorityStatus,
  type OrderPriorityStatus,
} from "@shared/order-core";
import { loadPlatformSettings } from "./installer-view";
import { appendOrderEvent } from "./orders";

/**
 * موتور قانون ۲ ساعته + پیشنهاد قیمت + تقویم — بیلد 016 (گام ۶، دستور مالک).
 *
 * همه منطق سمت سرور متمرکز است تا کارتابل نصاب، پنل مشتری، ادمین و موبایل
 * همیشه نتیجه یکسان بگیرند:
 *  - expireShopPriorities: آزادسازی خودکار سفارش‌هایی که پنجره ۲ ساعته‌شان
 *    گذشته (computed at read — بدون cron) + درج رویداد PRIORITY_EXPIRED؛
 *  - expireStaleProposals: منقضی‌سازی پیشنهادهای PENDING که expiresAt گذشته؛
 *  - canInstallerSeeOrder: فیلتر دید سفارش بر اساس اولویت فروشگاه و شهر؛
 *  - loadInstallerAffiliatedShop: فروشگاه وابسته نصاب (برچسب + اولویت).
 */

/* ─────────── آزادسازی پنجره ۲ ساعته (computed at read) ─────────── */

/**
 * هر سفارش SHOP_EXCLUSIVE که پنجره‌اش گذشته، در همان لحظه خواندن به
 * CITY_WIDE آزاد می‌شود و رویداد PRIORITY_EXPIRED Append-Only ثبت می‌شود.
 */
export async function expireShopPriorities(): Promise<void> {
  const expired = await db.order.findMany({
    where: { priorityStatus: "SHOP_EXCLUSIVE", shopPriorityUntil: { lt: new Date() } },
    select: {
      id: true,
      orderNumber: true,
      shopPriorityUntil: true,
      referringShop: { select: { shopProfile: { select: { shopName: true } } } },
    },
    take: 50,
  });

  for (const order of expired) {
    try {
      const updated = await db.order.updateMany({
        where: { id: order.id, priorityStatus: "SHOP_EXCLUSIVE" },
        data: { priorityStatus: "CITY_WIDE" },
      });
      if (updated.count > 0) {
        const shopName = order.referringShop?.shopProfile?.shopName ?? "فروشگاه";
        await appendOrderEvent({
          orderId: order.id,
          fromStatus: "AWAITING_INSTALLER",
          toStatus: "AWAITING_INSTALLER",
          eventType: "PRIORITY_EXPIRED",
          note: `${shopName} پنجره اولویت را برای این سفارش استفاده نکرد — سفارش برای همه نصاب‌های شهر آزاد شد`,
        });
        await db.auditLog.create({
          data: {
            action: "ORDER_PRIORITY_EXPIRED",
            entityType: "Order",
            entityId: order.id,
            actorRole: "SYSTEM",
            details: JSON.stringify({ orderNumber: order.orderNumber }),
          },
        });
      }
    } catch {
      /* رقابت هم‌زمان بین دو درخواست — رخداد بعدی دوباره تلاش می‌کند */
    }
  }
}

/* ─────────── منقضی‌سازی پیشنهادهای گذشته (computed at read) ─────────── */

/**
 * پیشنهادهای PENDING که expiresAt آن‌ها گذشته → EXPIRED + آزادسازی شیفت
 * نگه‌داشته‌شده + رویداد PROPOSAL_WITHDRAWN-مانند (PROPOSAL_EXPIRED با metadata).
 */
export async function expireStaleProposals(): Promise<void> {
  const stale = await db.priceProposal.findMany({
    where: { status: "PENDING", expiresAt: { lt: new Date() } },
    select: { id: true, orderId: true, slotId: true },
    take: 50,
  });

  for (const proposal of stale) {
    try {
      const updated = await db.priceProposal.updateMany({
        where: { id: proposal.id, status: "PENDING" },
        data: { status: "EXPIRED", decidedAt: new Date() },
      });
      if (updated.count > 0) {
        await releaseProposalSlot(proposal.slotId, proposal.orderId);
        await appendOrderEvent({
          orderId: proposal.orderId,
          fromStatus: "AWAITING_INSTALLER",
          toStatus: "AWAITING_INSTALLER",
          eventType: "STATUS_CHANGED",
          note: "یک پیشنهاد قیمتی منقضی شد (پایان مهلت اعتبار)",
          metadata: JSON.stringify({ proposalId: proposal.id, proposalStatus: "EXPIRED" }),
        });
      }
    } catch {
      /* رقابت هم‌زمان — رخداد بعدی دوباره تلاش می‌کند */
    }
  }
}

/** آزادسازی شیفت نگه‌داشته‌شده یک پیشنهاد (اگر هنوز رزروشده سفارش نباشد) */
export async function releaseProposalSlot(slotId: string | null, orderId: string): Promise<void> {
  if (!slotId) return;
  const slot = await db.availabilitySlot.findUnique({ where: { id: slotId } });
  if (!slot || slot.status !== "BOOKED") return;
  /* اگر شیفت به سفارش دیگر گره خورده، آزاد نمی‌شود */
  if (slot.orderId && slot.orderId !== orderId) return;
  await db.availabilitySlot.update({
    where: { id: slotId },
    data: { status: "AVAILABLE", orderId: null },
  });
}

/* ─────────── فروشگاه وابسته نصاب ─────────── */

export interface InstallerAffiliatedShop {
  /** شناسه User فروشگاه — همان مقداری که در Order.referringShopId ذخیره می‌شود */
  shopUserId: string;
  shopProfileId: string;
  shopName: string;
}

/** فروشگاه وابسته نصاب از اتصال APPROVED — بیلد 013 + اولویت فروشگاه بیلد 016 */
export async function loadInstallerAffiliatedShop(installerUserId: string): Promise<InstallerAffiliatedShop | null> {
  const request = await db.affiliationRequest.findFirst({
    where: { installerId: installerUserId, status: "APPROVED" },
    select: {
      shopId: true,
      shopProfile: { select: { id: true, shopName: true, userId: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  if (!request) return null;
  return {
    shopUserId: request.shopProfile.userId,
    shopProfileId: request.shopProfile.id,
    shopName: request.shopProfile.shopName,
  };
}

/* ─────────── فیلتر دید سفارش نصاب ─────────── */

export interface InstallerVisibilityContext {
  installerUserId: string;
  /** فروشگاه وابسته نصاب (null = غیروابسته) */
  affiliatedShopUserId: string | null;
  /** شهر پرونده نصاب */
  installerCity: string;
  /** شغل‌های فعال نصاب */
  myTrades: string[];
}

export interface OrderVisibilityRow {
  installerId: string | null;
  /** بیلد 022: سفارش محصول tradeCode ندارد — نصاب هرگز آن را نمی‌بیند */
  tradeCode: string | null;
  priorityStatus: string;
  referringShopId: string | null;
  shopPriorityUntil: Date | null;
  /** شهر مشتری — برای سفارش CITY_WIDE */
  customerCity?: string | null;
}

/**
 * آیا نصاب می‌تواند سفارش AWAITING_INSTALLER را ببیند؟ (بیلد 016 — دستور مالک)
 *  - سفارش اختصاصی خودش → همیشه بله؛
 *  - SHOP_EXCLUSIVE: فقط نصاب وابسته به همان فروشگاه معرف؛
 *  - CITY_WIDE: نصاب‌های همان شهر مشتری (شهرها از PlatformSettings.cities)؛
 *  - ALL: نصاب‌های شغل‌مرتبط (محدودیت شهر فعلاً برای ALL اعمال نمی‌شود —
 *    همان رفتار بیلد 015 که سفارش عمومی در کارتابل شغل‌ها می‌آید).
 */
export function canInstallerSeeOrder(order: OrderVisibilityRow, ctx: InstallerVisibilityContext): boolean {
  if (order.installerId === ctx.installerUserId) return true;
  if (order.installerId !== null) return false;
  /* بیلد 022: سفارش محصول (tradeCode خالی) هرگز در کارتابل نصاب نمی‌آید */
  if (order.tradeCode === null || !ctx.myTrades.includes(order.tradeCode)) return false;

  const priority: OrderPriorityStatus = computePriorityStatus(order.referringShopId, order.shopPriorityUntil);
  if (priority === "SHOP_EXCLUSIVE") {
    return ctx.affiliatedShopUserId != null && ctx.affiliatedShopUserId === order.referringShopId;
  }
  if (priority === "CITY_WIDE") {
    return !ctx.installerCity || !order.customerCity || ctx.installerCity === order.customerCity;
  }
  return true;
}

/* ─────────── نگه‌داشتن و رزرو شیفت ─────────── */

/**
 * رزرو شیفت آزاد نصاب برای سفارش — نگه‌داشتن (hold) هنگام ارسال پیشنهاد یا
 * رزرو نهایی هنگام قبول سفارش. اگر شیفت آزاد نباشد خطای مشخص برمی‌گردد.
 */
export async function bookSlotForOrder(
  slotId: string,
  installerUserId: string,
  orderId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const slot = await db.availabilitySlot.findUnique({ where: { id: slotId } });
  if (!slot || slot.installerId !== installerUserId) {
    return { ok: false, error: "شیفت انتخابی در تقویم شما نیست." };
  }
  if (slot.status === "BOOKED") {
    return { ok: false, error: "⛔ این شیفت برای سفارش دیگری رزرو شده — شیفت آزاد دیگری انتخاب کنید." };
  }
  if (slot.status !== "AVAILABLE") {
    return { ok: false, error: "این شیفت مسدود است و قابل انتخاب نیست." };
  }
  await db.availabilitySlot.update({
    where: { id: slotId },
    data: { status: "BOOKED", orderId },
  });
  return { ok: true };
}

/* ─────────── تنظیمات ─────────── */

/** تنظیمات با helper مشترک — برای مسیرهای بیلد 016 */
export { loadPlatformSettings };
