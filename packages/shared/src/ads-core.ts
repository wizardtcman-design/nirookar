/**
 * هستهٔ تبلیغات — بیلد 028 (S1 تا S7 سند مادر).
 *
 * قوانین سند مادر:
 *  - اسلایدر بالای صفحهٔ مشتری محل نمایش تبلیغات است؛ موقعیت و ترتیب آن تغییر
 *    نمی‌کند — فقط منبع داده گسترش می‌یابد (AdCampaign → fallback بنر legacy).
 *  - جایگاه‌های HOME_SLIDER انحصاری‌اند: هر position در هر روز فقط یک کمپین فعال.
 *  - جایگاه‌های CATEGORY_TOP و SEARCH_FEATURED اشتراکی با چرخش وزن‌دار عادلانه.
 *  - PRODUCT_GRID_BOOST: محصول در نتایج همان دسته با بج «پیشنهاد ویژه» بالا می‌آید.
 *  - هیچ قیمت/سقفی هاردکد نیست؛ همه از PlatformSettings.ads خوانده می‌شود.
 *  - تخفیف چنده‌روزه از ads.durationDiscountTiers؛ تغییر تنظیمات فقط روی
 *    کمپین‌های جدید اثر دارد (priceTotal/pricePaid snapshot در کمپین).
 *  - بازگشت وجه رد کمپین → WalletLedger با kind=AD_REFUND.
 */

/* ────────────────────────────────────────────────
 * انواع پایه
 * ──────────────────────────────────────────────── */

export type AdPlacement = "HOME_SLIDER" | "CATEGORY_TOP" | "SEARCH_FEATURED" | "PRODUCT_GRID_BOOST";
export type AdvertiserType = "PLATFORM" | "EXTERNAL" | "SHOP" | "INSTALLER" | "VANETBAR";
export type AdStatus =
  | "DRAFT"
  | "PENDING_APPROVAL"
  | "APPROVED_PENDING_PAYMENT"
  | "ACTIVE"
  | "PAUSED"
  | "EXPIRED"
  | "REJECTED"
  | "CANCELLED";
export type AdLinkType = "NONE" | "EXTERNAL" | "SHOP" | "INSTALLER" | "VANETBAR" | "PRODUCT" | "POST" | "CATEGORY";
export type AdSource = "SELF_SERVE" | "ADMIN_CREATED" | "LEGACY_BANNER";
export type AdEventType = "IMPRESSION" | "CLICK";
export type AdPlatform = "WEB" | "ANDROID";
export type AdInquiryStatus = "NEW" | "CONTACTED" | "CONVERTED" | "REJECTED";

export const AD_PLACEMENT_FA: Record<AdPlacement, string> = {
  HOME_SLIDER: "اسلایدر صفحهٔ اول",
  CATEGORY_TOP: "بالای صفحهٔ دسته",
  SEARCH_FEATURED: "نتایج ویژهٔ جستجو",
  PRODUCT_GRID_BOOST: "ارتقای محصول در نتایج",
};

export const AD_STATUS_FA: Record<AdStatus, string> = {
  DRAFT: "پیش‌نویس",
  PENDING_APPROVAL: "در انتظار تأیید مدیریت",
  APPROVED_PENDING_PAYMENT: "تأییدشده — در انتظار پرداخت",
  ACTIVE: "فعال",
  PAUSED: "متوقف‌شده",
  EXPIRED: "منقضی‌شده",
  REJECTED: "ردشده",
  CANCELLED: "لغوشده",
};

export const AD_LINK_TYPE_FA: Record<AdLinkType, string> = {
  NONE: "بدون لینک",
  EXTERNAL: "لینک بیرونی",
  SHOP: "فروشگاه",
  INSTALLER: "نصاب",
  VANETBAR: "وانت بار",
  PRODUCT: "محصول",
  POST: "آگهی مشتری",
  CATEGORY: "دستهٔ فروشگاه",
};

export const AD_ADVERTISER_TYPE_FA: Record<AdvertiserType, string> = {
  PLATFORM: "پلتفرم",
  EXTERNAL: "تبلیغ‌دهندهٔ بیرونی",
  SHOP: "فروشگاه",
  INSTALLER: "نصاب",
  VANETBAR: "وانت بار",
};

export const AD_INQUIRY_STATUS_FA: Record<AdInquiryStatus, string> = {
  NEW: "جدید",
  CONTACTED: "تماس گرفته شد",
  CONVERTED: "تبدیل به کمپین",
  REJECTED: "ردشده",
};

/** نقش‌هایی که می‌توانند کمپین خودکار بسازند — S3 */
export const SELF_SERVE_ADVERTISER_TYPES: AdvertiserType[] = ["SHOP", "INSTALLER", "VANETBAR"];

/** جایگاه مجاز برای هر نوع تبلیغ‌دهنده سلف‌سرویس — HOME_SLIDER + CATEGORY_TOP + SEARCH_FEATURED برای همه؛ PRODUCT_GRID_BOOST فقط SHOP */
export function allowedPlacementsForAdvertiser(type: AdvertiserType): AdPlacement[] {
  if (type === "SHOP") return ["HOME_SLIDER", "CATEGORY_TOP", "SEARCH_FEATURED", "PRODUCT_GRID_BOOST"];
  return ["HOME_SLIDER", "CATEGORY_TOP", "SEARCH_FEATURED"];
}

/* ────────────────────────────────────────────────
 * قیمت‌گذاری — صفر هاردکد؛ همهٔ اعداد از تنظیمات
 * ──────────────────────────────────────────────── */

/** لایهٔ تخفیف چنده‌روزه — S14 ads.durationDiscountTiers */
export interface AdDurationTier {
  minDays: number;
  percent: number;
}

/** بزرگ‌ترین لایهٔ تخفیف معتبر برای تعداد روز */
export function durationDiscountPercent(days: number, tiers: AdDurationTier[]): number {
  let percent = 0;
  for (const tier of tiers) {
    if (days >= tier.minDays && tier.percent > percent) percent = tier.percent;
  }
  return Math.min(100, Math.max(0, percent));
}

/** محاسبهٔ قیمت نهایی — priceTotal قبل از تخفیف، pricePaid پس از تخفیف */
export function calculateAdPrice(
  basePriceDaily: number,
  days: number,
  tiers: AdDurationTier[],
): { baseTotal: number; discountApplied: number; pricePaid: number; discountPercent: number } {
  const baseTotal = Math.max(0, Math.round(basePriceDaily) * Math.max(1, Math.round(days)));
  const discountPercent = durationDiscountPercent(days, tiers);
  const discountApplied = Math.round((baseTotal * discountPercent) / 100);
  return { baseTotal, discountApplied, pricePaid: Math.max(0, baseTotal - discountApplied), discountPercent };
}

/** CTR با دو رقم اعشار — صفر در تقسیم بر صفر (S6) */
export function ctrPercent(uniqueClicks: number, uniqueImpressions: number): number {
  if (uniqueImpressions <= 0) return 0;
  return Math.round((uniqueClicks / uniqueImpressions) * 100 * 100) / 100;
}

/* ────────────────────────────────────────────────
 * چرخش عادلانه — S5
 * ──────────────────────────────────────────────── */

/** shuffle وزن‌دار ساده — بدون کتابخانه؛ هر بار فراخوانی ترتیب متفاوت با احترام وزن */
export function weightedShuffle<T>(items: T[], weightOf: (item: T) => number): T[] {
  const pool = [...items];
  const out: T[] = [];
  while (pool.length > 0) {
    const weights = pool.map((item) => Math.max(0.0001, weightOf(item)));
    const total = weights.reduce((sum, w) => sum + w, 0);
    let cursor = Math.random() * total;
    let index = pool.length - 1;
    for (let i = 0; i < pool.length; i += 1) {
      cursor -= weights[i];
      if (cursor <= 0) {
        index = i;
        break;
      }
    }
    out.push(pool[index]);
    pool.splice(index, 1);
  }
  return out;
}

/* ────────────────────────────────────────────────
 * دیپ‌لینک — S10 (فرمت استاندارد nirookar://)
 * ──────────────────────────────────────────────── */

export type DeepLink =
  | { kind: "order"; id: string }
  | { kind: "chat-thread"; id: string }
  | { kind: "product"; id: string }
  | { kind: "shop"; id: string }
  | { kind: "post"; id: string }
  | { kind: "ad"; id: string }
  | { kind: "notification-list" }
  | { kind: "wallet" }
  | { kind: "unknown"; raw: string };

/** ساخت دیپ‌لینک استاندارد */
export function buildDeepLink(kind: string, id?: string | null): string {
  switch (kind) {
    case "order":
      return `nirookar://order/${id ?? ""}`;
    case "chat":
      return `nirookar://chat/thread/${id ?? ""}`;
    case "product":
      return `nirookar://product/${id ?? ""}`;
    case "shop":
      return `nirookar://shop/${id ?? ""}`;
    case "post":
      return `nirookar://post/${id ?? ""}`;
    case "ad":
      return `nirookar://ad/${id ?? ""}`;
    case "notification-list":
      return "nirookar://notification/list";
    case "wallet":
      return "nirookar://wallet";
    default:
      return "nirookar://notification/list";
  }
}

/** تجزیهٔ دیپ‌لینک به شیء ساخت‌یافته */
export function parseDeepLink(raw: string): DeepLink {
  const text = String(raw ?? "").trim();
  const match = /^nirookar:\/\/([^/?#]+)(?:\/([^/?#]+)(?:\/([^/?#]+))?)?/.exec(text);
  if (!match) return { kind: "unknown", raw: text };
  const [, top, second, third] = match;
  if (top === "chat" && second === "thread") return { kind: "chat-thread", id: third ?? "" };
  if (top === "notification") return { kind: "notification-list" };
  if (top === "order") return { kind: "order", id: second ?? "" };
  if (top === "product") return { kind: "product", id: second ?? "" };
  if (top === "shop") return { kind: "shop", id: second ?? "" };
  if (top === "post") return { kind: "post", id: second ?? "" };
  if (top === "ad") return { kind: "ad", id: second ?? "" };
  if (top === "wallet") return { kind: "wallet" };
  return { kind: "unknown", raw: text };
}

/** تبدیل دیپ‌لینک به مسیر داخلی وب (hash route) — فقط وب */
export function deepLinkToWebPath(raw: string): string {
  const link = parseDeepLink(raw);
  switch (link.kind) {
    case "order":
      return `/panel/customer?tab=orders&orderId=${encodeURIComponent(link.id)}`;
    case "chat-thread":
      return `/panel/customer?tab=chats&threadId=${encodeURIComponent(link.id)}`;
    case "product":
      return `/product?id=${encodeURIComponent(link.id)}`;
    case "shop":
      return `/shop-profile?id=${encodeURIComponent(link.id)}`;
    case "post":
      return `/panel/customer?tab=posts&postId=${encodeURIComponent(link.id)}`;
    case "ad":
      return `/home`;
    case "notification-list":
      return `/panel/customer?tab=notifications`;
    case "wallet":
      return `/panel/customer?tab=wallet`;
    default:
      return "/home";
  }
}

/* ────────────────────────────────────────────────
 * پیام‌های فارسی مشترک
 * ──────────────────────────────────────────────── */

export const ADS_FA = {
  disabled: "تبلیغات در حال حاضر غیرفعال است.",
  soldOut: "این جایگاه در روز انتخابی قبلاً رزرو شده است.",
  requireApprovalNotice: "پس از تأیید مدیریت، امکان پرداخت فعال می‌شود.",
  maxActiveCampaigns: "به سقف کمپین‌های فعال هم‌زمان رسیده‌اید.",
  externalLinkConfirm: "خروج از برنامه",
  externalLinkBody: "این تبلیغ به سایت بیرونی اشاره دارد. ادامه می‌دهید؟",
  adBadge: "تبلیغ",
  introduce: "کسب‌وکار خود را معرفی کنید",
  specialOffer: "پیشنهاد ویژه",
} as const;

/** آیا نوع لینک به موجودیت درون‌اپ است که مالکیتش باید بررسی شود (S3) */
export function isOwnedLinkType(linkType: AdLinkType): boolean {
  return linkType === "SHOP" || linkType === "INSTALLER" || linkType === "VANETBAR" || linkType === "PRODUCT";
}
