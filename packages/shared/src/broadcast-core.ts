/**
 * هسته اعلان گروهی (Broadcast) — بیلد 021 (نسخه 0.1.11).
 *
 * مدل داده، انواع مخاطب، برچسب‌های فارسی و منطق مشترک وب/موبایل.
 * تمام سقف‌ها از PlatformSettings.broadcast خوانده می‌شوند (قانون صفر هاردکد).
 */

/** نوع لینک هر اعلان */
export type BroadcastLinkType = "EXTERNAL" | "SHOP" | "INSTALLER" | "POST" | "ORDER" | "NONE";

/** نوع مخاطب اعلان گروهی */
export type BroadcastAudienceType = "ALL" | "ROLE" | "CITY" | "TRADE" | "SHOP_CATEGORY" | "CUSTOM";

/** payload مخاطب — JSON ذخیره‌شده در ستون audiencePayload */
export interface BroadcastAudiencePayload {
  /** برای ROLE / CUSTOM */
  roles?: string[];
  /** برای CITY / CUSTOM */
  cities?: string[];
  /** برای TRADE / CUSTOM — کد شغل نصاب */
  trades?: string[];
  /** برای SHOP_CATEGORY / CUSTOM — کد دسته فروشگاه */
  shopCategories?: string[];
}

/** وضعیت چرخه حیات اعلان گروهی */
export type BroadcastStatus = "DRAFT" | "SCHEDULED" | "SENDING" | "SENT" | "FAILED" | "CANCELLED";

/** برچسب فارسی وضعیت */
export const BROADCAST_STATUS_FA: Record<BroadcastStatus, string> = {
  DRAFT: "پیش‌نویس",
  SCHEDULED: "زمان‌دار",
  SENDING: "در حال ارسال",
  SENT: "ارسال‌شده",
  FAILED: "ناموفق",
  CANCELLED: "لغوشده",
};

export const BROADCAST_AUDIENCE_TYPE_FA: Record<BroadcastAudienceType, string> = {
  ALL: "همه کاربران",
  ROLE: "نقش خاص",
  CITY: "شهر خاص",
  TRADE: "شغل خاص (نصاب‌ها)",
  SHOP_CATEGORY: "دسته فروشگاه",
  CUSTOM: "ترکیب دلخواه",
};

export const BROADCAST_LINK_TYPE_FA: Record<BroadcastLinkType, string> = {
  EXTERNAL: "لینک خارجی",
  SHOP: "پروفایل فروشگاه",
  INSTALLER: "پروفایل نصاب",
  POST: "آگهی مشتری",
  ORDER: "سفارش",
  NONE: "بدون لینک",
};

/** سقف‌های محتوایی اعلان (دستور مالک بخش ۴.۴) */
export const BROADCAST_TITLE_MAX = 60;
export const BROADCAST_BODY_MAX = 200;

/** اعتبارسنجی payload مخاطب — ورودی نامعتبر → payload خالی */
export function isBroadcastAudiencePayload(value: unknown): value is BroadcastAudiencePayload {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const payload = value as Record<string, unknown>;
  const checkList = (key: string): boolean => {
    if (!(key in payload)) return true;
    const list = payload[key];
    return Array.isArray(list) && list.every((item) => typeof item === "string");
  };
  return checkList("roles") && checkList("cities") && checkList("trades") && checkList("shopCategories");
}

/** خلاصه مخاطب به فارسی — برای جدول لیست و پیش‌نمایش */
export function summarizeAudience(
  audienceType: BroadcastAudienceType,
  payload: BroadcastAudiencePayload | null,
  citiesFallback: readonly string[] = [],
): string {
  switch (audienceType) {
    case "ALL":
      return "همه کاربران";
    case "ROLE": {
      const roles = payload?.roles ?? [];
      const fa = roles
        .map((r) => (r === "customer" ? "مشتری" : r === "installer" ? "نصاب" : r === "shop" ? "فروشگاه" : r))
        .join(" + ");
      return fa ? `نقش: ${fa}` : "نقش خاص";
    }
    case "CITY": {
      const cities = payload?.cities ?? [];
      return cities.length > 0 ? `شهر: ${cities.join("، ")}` : `شهر: ${citiesFallback[0] ?? "—"}`;
    }
    case "TRADE":
      return `شغل: ${(payload?.trades ?? []).join("، ") || "—"}`;
    case "SHOP_CATEGORY":
      return `دسته فروشگاه: ${(payload?.shopCategories ?? []).join("، ") || "—"}`;
    case "CUSTOM": {
      const parts: string[] = [];
      const roles = payload?.roles ?? [];
      if (roles.length > 0) parts.push(roles.map((r) => (r === "customer" ? "مشتری" : r === "installer" ? "نصاب" : r === "shop" ? "فروشگاه" : r)).join("+"));
      if ((payload?.cities ?? []).length > 0) parts.push(payload!.cities!.join("، "));
      if ((payload?.trades ?? []).length > 0) parts.push(payload!.trades!.join("، "));
      if ((payload?.shopCategories ?? []).length > 0) parts.push(payload!.shopCategories!.join("، "));
      return parts.length > 0 ? `ترکیب: ${parts.join(" | ")}` : "ترکیب دلخواه";
    }
    default:
      return "—";
  }
}

/** نرخ باز شدن به درصد صحیح — صادقانه: اگر مخاطبی نبود، null */
export function openRatePercent(recipientCount: number, openedCount: number): number | null {
  if (recipientCount <= 0) return null;
  return Math.round((openedCount / recipientCount) * 100);
}
