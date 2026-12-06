/**
 * موتور سفارش — بیلد 015 (دستور مالک): گام ۵ نقشه راه.
 *
 * تنها منبع حقیقت «وضعیت سفارش، روش قیمت‌گذاری، payload سه روش و قوانین BNPL»
 * برای وب، موبایل و سرور. هیچ عدد تجاری اینجا هاردکد نشده است؛ همه از
 * PlatformSettings.pricing و PlatformSettings.bnpl خوانده می‌شود.
 *
 * در این بیلد عمداً پیاده‌سازی نمی‌شود (رزرو صادقانه برای بیلدهای بعد):
 *  - پرداخت امانی (بیلد 016) → آدرس و شماره مشتری تا آن زمان قفل می‌ماند
 *  - قانون ۲ ساعته و پیشنهاد قیمت جایگزین و تقویم (بیلد 016)
 *  - چت و عکس قبل/بعد و فاکتور متمم (بیلد 017) و تسویه واقعی BNPL (گام ۹)
 */

import type {
  BnplSettings,
  CalculatorTradePricing,
  CalculatorUnitType,
} from "./platform-settings";

/* ─────────── وضعیت سفارش ─────────── */

export const ORDER_STATUSES = [
  "AWAITING_INSTALLER",
  "INSTALLER_ACCEPTED",
  "SCHEDULED",
  "IN_PROGRESS",
  "AWAITING_CUSTOMER_APPROVAL",
  "COMPLETED",
  "CANCELLED",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** برچسب فارسی وضعیت‌ها — همه UIها (وب/موبایل/ادمین) از همین می‌خوانند */
export const ORDER_STATUS_FA: Record<OrderStatus, string> = {
  AWAITING_INSTALLER: "در انتظار پذیرش نصاب",
  INSTALLER_ACCEPTED: "پذیرفته‌شده توسط نصاب",
  SCHEDULED: "زمان‌بندی‌شده",
  IN_PROGRESS: "در حال انجام",
  AWAITING_CUSTOMER_APPROVAL: "در انتظار تأیید مشتری",
  COMPLETED: "انجام‌شده",
  CANCELLED: "لغو شده",
};

/** رنگ Badge وضعیت — کلاس‌های Tailwind؛ بدون آبی/ایندگو (قانون طراحی) */
export const ORDER_STATUS_BADGE_CLASS: Record<OrderStatus, string> = {
  AWAITING_INSTALLER: "border-amber-200 bg-amber-50 text-amber-700",
  INSTALLER_ACCEPTED: "border-emerald-200 bg-emerald-50 text-emerald-700",
  SCHEDULED: "border-violet-200 bg-violet-50 text-violet-700",
  IN_PROGRESS: "border-brand-teal/30 bg-brand-teal-light text-brand-teal-dark",
  AWAITING_CUSTOMER_APPROVAL: "border-yellow-200 bg-yellow-50 text-yellow-700",
  COMPLETED: "border-emerald-200 bg-emerald-50 text-emerald-700",
  CANCELLED: "border-rose-200 bg-rose-50 text-rose-700",
};

/** وضعیت‌های «فعال» (زبانه سفارش‌های من → تب فعال) */
export const ORDER_ACTIVE_STATUSES: readonly OrderStatus[] = [
  "AWAITING_INSTALLER",
  "INSTALLER_ACCEPTED",
  "SCHEDULED",
  "IN_PROGRESS",
  "AWAITING_CUSTOMER_APPROVAL",
];

/** وضعیت‌های «تاریخی» (تب تاریخی) */
export const ORDER_HISTORY_STATUSES: readonly OrderStatus[] = ["COMPLETED", "CANCELLED"];

export function isOrderActiveStatus(status: string): status is OrderStatus {
  return (ORDER_ACTIVE_STATUSES as readonly string[]).includes(status);
}

/** لغو سفارش توسط مشتری فقط تا قبل از پذیرش نصاب ممکن است (دستور مالک بیلد 015) */
export function canCustomerCancel(status: string): boolean {
  // بیلد 017: مشتری تا «قبل از شروع کار» می‌تواند لغو کند — اگر امانی HELD
  // باشد، تسویه شفاف بیعانه در مسیر لغو انجام می‌شود (بخش ۱۰ سند بیلد 017).
  return (
    status === "AWAITING_INSTALLER" ||
    status === "INSTALLER_ACCEPTED" ||
    status === "SCHEDULED"
  );
}

/* ─────────── روش‌های قیمت‌گذاری ─────────── */

export const ORDER_PRICING_METHODS = ["CALCULATOR", "PHOTO_VISIT", "IN_PERSON_VISIT"] as const;

export type OrderPricingMethod = (typeof ORDER_PRICING_METHODS)[number];

export const ORDER_PRICING_METHOD_FA: Record<OrderPricingMethod, { title: string; description: string; emoji: string }> = {
  CALCULATOR: {
    title: "ماشین‌حساب هوشمند",
    description: "متراژ یا تعداد را وارد کنید و قیمت لحظه‌ای با نرخ‌های پلتفرم محاسبه می‌شود.",
    emoji: "🧮",
  },
  PHOTO_VISIT: {
    title: "بازدید تصویری رایگان",
    description: "تا ۵ عکس و یک ویدئوی کوتاه بفرستید؛ نصاب پس از دیدن، قیمت می‌دهد.",
    emoji: "📷",
  },
  IN_PERSON_VISIT: {
    title: "بازدید حضوری با بیعانه",
    description: "با پرداخت بیعانه امانی، آدرس برای نصاب باز می‌شود؛ بیعانه از فاکتور کسر می‌شود.",
    emoji: "🚪",
  },
};

/** برچسب کوتاه روش برای Badge کارت سفارش */
export const ORDER_PRICING_METHOD_SHORT_FA: Record<OrderPricingMethod, string> = {
  CALCULATOR: "محاسبه هوشمند",
  PHOTO_VISIT: "بازدید تصویری",
  IN_PERSON_VISIT: "بازدید حضوری",
};

/* ─────────── payload سه روش ─────────── */

/** payload روش ماشین‌حساب — قیمت نهایی روی سرور محاسبه و snapshot می‌شود */
export interface CalculatorOrderPayload {
  method: "CALCULATOR";
  quantity: number;
  unitType: CalculatorUnitType;
  basePrice: number;
  /** extras انتخاب‌شده به‌همراه مبلغ snapshot لحظه ثبت */
  extras: { label: string; priceDelta: number }[];
  total: number;
}

/** payload روش بازدید تصویری — عکس‌ها dataURL فشرده‌شده ≤۲۰۰KB هستند */
export interface PhotoVisitOrderPayload {
  method: "PHOTO_VISIT";
  description: string;
  photos: string[];
  videoUrl: string | null;
}

/** payload روش بازدید حضوری — آدرس فقط برای مشتری و ادمین قابل مشاهده است */
export interface InPersonVisitOrderPayload {
  method: "IN_PERSON_VISIT";
  address: string;
  timeWindow: string;
  description: string;
  depositAmount: number;
}

export type OrderPricingPayload =
  | CalculatorOrderPayload
  | PhotoVisitOrderPayload
  | InPersonVisitOrderPayload;

/** تجزیه امن payload ذخیره‌شده در JSON دیتابیس — payload خراب → null */
export function parseOrderPayload(raw: string | null | undefined): OrderPricingPayload | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const method = (parsed as { method?: unknown }).method;
    if (method === "CALCULATOR" || method === "PHOTO_VISIT" || method === "IN_PERSON_VISIT") {
      return parsed as OrderPricingPayload;
    }
    return null;
  } catch {
    return null;
  }
}

/* ─────────── موتور ماشین‌حساب ─────────── */

export interface OrderEstimateResult {
  quantity: number;
  unitType: CalculatorUnitType;
  basePrice: number;
  extras: { label: string; priceDelta: number }[];
  total: number;
}

/** کلید شغل وانت بار — بیلد 018 (فعال‌سازی خدمت حمل دکوراسیون) */
export const VANETBAR_TRADE_KEY = "pickup_truck_driver";

/** آیا این شغل، وانت بار است؟ (برای مسیرهای ویژه حمل) */
export function isVanetbarTrade(tradeCode: string): boolean {
  return tradeCode === VANETBAR_TRADE_KEY;
}

/**
 * محاسبه تخمین سفارش با پیکربندی شغل از تنظیمات ادمین.
 * مدل محاسبه (سند مادر): هر extra «به‌ازای هر واحد» اضافه می‌شود؛
 * total = تعداد × (قیمت پایه + مجموع extras انتخاب‌شده).
 *
 * بیلد 018 — وانت بار (حالت perKmPrice):
 *   total = قیمت پایه شروع + perKmPrice × کیلومتر + مجموع extras انتخاب‌شده (ثابت)
 * extras در این حالت مبلغ ثابت‌اند (طبقه/پله، کمک‌کار، زمان شب، بار حجیم) و
 * در کیلومتر ضرب نمی‌شوند. هیچ عددی اینجا هاردکد نیست؛ همه از تنظیمات می‌آید.
 */
export function calculateOrderEstimate(
  config: CalculatorTradePricing,
  quantity: number,
  selectedExtraLabels: readonly string[],
): OrderEstimateResult {
  const safeQuantity = Math.max(0, Math.floor(quantity));
  const selected = config.extras.filter((extra) => selectedExtraLabels.includes(extra.label));
  const extrasDelta = selected.reduce((sum, extra) => sum + extra.priceDelta, 0);

  if (config.perKmPrice != null && config.perKmPrice > 0) {
    /* وانت بار — قیمت پایه شروع + هر کیلومتر + extras ثابت */
    const total = Math.max(0, Math.round(config.basePrice + config.perKmPrice * safeQuantity + extrasDelta));
    return {
      quantity: safeQuantity,
      unitType: config.unitType,
      basePrice: config.basePrice,
      extras: selected.map((extra) => ({ label: extra.label, priceDelta: extra.priceDelta })),
      total,
    };
  }

  const unitPrice = config.basePrice + extrasDelta;
  const total = Math.max(0, Math.round(safeQuantity * unitPrice));
  return {
    quantity: safeQuantity,
    unitType: config.unitType,
    basePrice: config.basePrice,
    extras: selected.map((extra) => ({ label: extra.label, priceDelta: extra.priceDelta })),
    total,
  };
}

/** برچسب فارسی واحد قیمت‌گذاری هر شغل — بیلد 018: km برای وانت بار */
export const CALCULATOR_UNIT_FA: Record<CalculatorUnitType, string> = {
  m2: "متر مربع",
  meter: "متر طول",
  count: "عدد",
  km: "کیلومتر مسافت",
};

/* ─────────── خرید اقساطی (BNPL) ─────────── */

/**
 * آیا سفارش با مبلغ تخمینی داده‌شده واجد شرط toggle اقساط است؟
 * فقط وقتی bnpl.enabled=true و مبلغ بین min و max تنظیمات باشد.
 * مبلغ null (بازدید تصویری/حضوری) → واجد شرط نیست (در بیلدهای بعد پس از قیمت‌دهی).
 */
export function isBnplEligible(estimatedAmount: number | null | undefined, bnpl: BnplSettings): boolean {
  if (!bnpl.enabled) return false;
  if (estimatedAmount == null || estimatedAmount <= 0) return false;
  return estimatedAmount >= bnpl.minAmount && estimatedAmount <= bnpl.maxAmount;
}

/** مبلغ هر قسط — گرد شده به پایین؛ مبلغ نامعتبر → صفر */
export function installmentAmount(total: number, installments: number): number {
  if (total <= 0 || installments <= 0) return 0;
  return Math.floor(total / installments);
}

/* ─────────── رزرو صادقانه بیلدهای بعد ─────────── */

/** قفل آدرس مشتری در پنل نصاب — تا پرداخت امانی (بیلد 017) */
export const ESCROW_LOCK_ADDRESS_FA = "🔒 آدرس پس از پرداخت امانی باز می‌شود";

/** قفل شماره تماس مشتری در پنل نصاب — تا پرداخت امانی (بیلد 017) */
export const ESCROW_LOCK_PHONE_FA = "🔒 شماره تماس پس از پرداخت امانی باز می‌شود";

/** یادداشت صادقانه projections کارتابل نصاب */
export const ORDER_016_PROJECTION_FA =
  "پرداخت امانی و عکس قبل/بعد — بیلد 017 (طبق نقشه راه مالک)";

/**
 * پیام هشدار پیش از ثبت سفارش بازدید حضوری (عیناً طبق دستور مالک — بیلد 015).
 * مبلغ و سهم تقسیم از تنظیمات پویا خوانده می‌شود؛ هیچ عددی هاردکد نیست.
 */
export function inPersonDepositNotice(depositAmount: number, split: { platform: number; installer: number }): string {
  return (
    `⚠️ برای ثبت بازدید حضوری، باید بیعانه ${depositAmount.toLocaleString("fa-IR")} تومان را ` +
    `در بیلد بعد (پرداخت امانی — 016) بپردازید. اگر توافق کردید و کار انجام شد، این مبلغ از فاکتور کسر می‌شود. ` +
    `در صورت لغو و توافق خارج از اپ، بیعانه بین پلتفرم (${split.platform.toLocaleString("fa-IR")}٪) ` +
    `و نصاب (${split.installer.toLocaleString("fa-IR")}٪) تقسیم می‌شود.`
  );
}

/** پیام جای‌نگهدار صادقانه بخش‌های ساخته‌نشده در جزئیات سفارش */
export const ORDER_PAYMENT_PENDING_FA =
  "پرداخت امانی و پرداخت مبلغ سفارش در بیلد 017 فعال می‌شود — فعلاً ثبت سفارش، پیشنهاد قیمت و پذیرش انجام می‌شود.";

/* ─────────── تایم‌لاین وضعیت ─────────── */

/** یک رویداد تایم‌لاین — از جدول Append-Only OrderEvent می‌آید */
export interface OrderTimelineEvent {
  id: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  actorName: string | null;
  actorRole: string | null;
  note: string | null;
  createdAt: string;
}

/** نگاشت وضعیت به ایموجی تایم‌لاین */
export const ORDER_STATUS_TIMELINE_EMOJI: Record<OrderStatus, string> = {
  AWAITING_INSTALLER: "📮",
  INSTALLER_ACCEPTED: "🤝",
  SCHEDULED: "📅",
  IN_PROGRESS: "🛠️",
  AWAITING_CUSTOMER_APPROVAL: "🔎",
  COMPLETED: "✅",
  CANCELLED: "⛔",
};

/* ═══════════ بیلد 016 — قانون ۲ ساعته اولویت فروشگاه ═══════════ */

/** وضعیت اولویت سفارش — ALL بدون فروشگاه معرف / SHOP_EXCLUSIVE داخل پنجره / CITY_WIDE آزادشده */
export const ORDER_PRIORITY_STATUSES = ["ALL", "SHOP_EXCLUSIVE", "CITY_WIDE"] as const;

export type OrderPriorityStatus = (typeof ORDER_PRIORITY_STATUSES)[number];

export const ORDER_PRIORITY_FA: Record<OrderPriorityStatus, string> = {
  ALL: "بدون اولویت فروشگاه",
  SHOP_EXCLUSIVE: "اولویت فروشگاه",
  CITY_WIDE: "آزادشده برای شهر",
};

/** برچسب Badge کارت نصاب — اولویت فعال فیروزه‌ای / آزادشده سبز */
export const ORDER_PRIORITY_BADGE_CLASS: Record<OrderPriorityStatus, string> = {
  ALL: "hidden",
  SHOP_EXCLUSIVE: "border-teal-200 bg-teal-50 text-teal-700",
  CITY_WIDE: "border-emerald-200 bg-emerald-50 text-emerald-700",
};

/**
 * محاسبه وضعیت اولویت لحظه‌ای سفارش (computed at read — بدون cron):
 * اگر داخل پنجره ۲ ساعته است SHOP_EXCLUSIVE، اگر پنجره گذشته CITY_WIDE؛
 * سفارش بدون فروشگاه معرف همیشه ALL است.
 */
export function computePriorityStatus(
  referringShopId: string | null,
  shopPriorityUntil: Date | string | null,
  now: Date = new Date(),
): OrderPriorityStatus {
  if (!referringShopId) return "ALL";
  if (!shopPriorityUntil) return "CITY_WIDE";
  const until = typeof shopPriorityUntil === "string" ? new Date(shopPriorityUntil) : shopPriorityUntil;
  return now.getTime() < until.getTime() ? "SHOP_EXCLUSIVE" : "CITY_WIDE";
}

/** دقیقه باقیمانده پنجره اولویت فروشگاه — منفی یعنی پنجره گذشته */
export function priorityMinutesLeft(shopPriorityUntil: Date | string | null, now: Date = new Date()): number {
  if (!shopPriorityUntil) return 0;
  const until = typeof shopPriorityUntil === "string" ? new Date(shopPriorityUntil) : shopPriorityUntil;
  return Math.ceil((until.getTime() - now.getTime()) / 60_000);
}

/** برچسب باقیمانده پنجره ۲ ساعته — «تا ۴۵ دقیقه دیگر» / «پنجره به پایان رسیده» */
export function priorityTimeLeftFA(shopPriorityUntil: Date | string | null, now: Date = new Date()): string {
  const minutes = priorityMinutesLeft(shopPriorityUntil, now);
  if (minutes <= 0) return "پنجره به پایان رسیده";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours > 0 && rest > 0) {
    return `تا ${hours.toLocaleString("fa-IR")} ساعت و ${rest.toLocaleString("fa-IR")} دقیقه دیگر`;
  }
  if (hours > 0) return `تا ${hours.toLocaleString("fa-IR")} ساعت دیگر`;
  return `تا ${minutes.toLocaleString("fa-IR")} دقیقه دیگر`;
}

/* ═══════════ بیلد 016 — پیشنهاد قیمت جایگزین (Counter-Offer) ═══════════ */

export const PRICE_PROPOSAL_STATUSES = ["PENDING", "ACCEPTED", "REJECTED", "EXPIRED", "WITHDRAWN"] as const;

export type PriceProposalStatus = (typeof PRICE_PROPOSAL_STATUSES)[number];

export const PRICE_PROPOSAL_STATUS_FA: Record<PriceProposalStatus, string> = {
  PENDING: "در انتظار انتخاب مشتری",
  ACCEPTED: "پذیرفته‌شده",
  REJECTED: "رد‌شده",
  EXPIRED: "منقضی‌شده",
  WITHDRAWN: "پس‌گرفته‌شده",
};

/** رنگ Badge وضعیت پیشنهاد — کلاس‌های Tailwind؛ بدون آبی/ایندگو */
export const PRICE_PROPOSAL_STATUS_BADGE_CLASS: Record<PriceProposalStatus, string> = {
  PENDING: "border-amber-200 bg-amber-50 text-amber-700",
  ACCEPTED: "border-emerald-200 bg-emerald-50 text-emerald-700",
  REJECTED: "border-rose-200 bg-rose-50 text-rose-700",
  EXPIRED: "border-slate-200 bg-slate-50 text-slate-500",
  WITHDRAWN: "border-slate-200 bg-slate-50 text-slate-500",
};

/** وضعیت سفارش پس از پذیرش پیشنهاد — مشتری انتخاب کرد؛ پرداخت امانی بیلد 017 */
export const PROPOSAL_ACCEPT_NEXT_STEP_FA =
  "مرحله بعد: پرداخت امانی (بیلد 017 — به‌زودی)";

/* ═══════════ بیلد 016 — تقویم ظرفیت و شیفت‌ها ═══════════ */

export const AVAILABILITY_SLOT_STATUSES = ["AVAILABLE", "BOOKED", "BLOCKED"] as const;

export type AvailabilitySlotStatus = (typeof AVAILABILITY_SLOT_STATUSES)[number];

export const AVAILABILITY_SLOT_STATUS_FA: Record<AvailabilitySlotStatus, string> = {
  AVAILABLE: "آزاد",
  BOOKED: "رزروشده",
  BLOCKED: "مسدود",
};

/** رنگ Badge وضعیت شیفت */
export const AVAILABILITY_SLOT_STATUS_BADGE_CLASS: Record<AvailabilitySlotStatus, string> = {
  AVAILABLE: "border-emerald-200 bg-emerald-50 text-emerald-700",
  BOOKED: "border-teal-200 bg-teal-50 text-teal-700",
  BLOCKED: "border-slate-200 bg-slate-100 text-slate-500",
};

/**
 * برچسب فارسی روز هفته از تاریخ میلادی YYYY-MM-DD — بدون هاردکد تقویم
 * (Intl با تقویم فارسی). نام روز برای «شنبه تا جمعه» و نمایش شیفت‌ها.
 */
export function slotDateWeekdayFA(dateIso: string): string {
  const date = new Date(`${dateIso.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("fa-IR", { weekday: "long" }).format(date);
}

/** برچسب فارسی تاریخ شمسی از تاریخ YYYY-MM-DD — «۱۲ آبان» */
export function slotDateJalaliFA(dateIso: string): string {
  const date = new Date(`${dateIso.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("fa-IR", { day: "numeric", month: "long" }).format(date);
}

/** برچسب کامل شیفت برای کارت‌ها — «📅 شنبه ۱۲ آبان — صبح ۸ تا ۱۲» */
export function slotLabelFA(dateIso: string, startTime: string, endTime: string): string {
  return `${slotDateWeekdayFA(dateIso)} ${slotDateJalaliFA(dateIso)} — ساعت ${toFaDigits(startTime)} تا ${toFaDigits(endTime)}`;
}

/** تبدیل ارقام انگلیسی ساعت به فارسی — «08:30» → «۰۸:۳۰» */
function toFaDigits(value: string): string {
  return value.replace(/[0-9]/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);
}

/** تاریخ امروز با فرمت YYYY-MM-DD در ساعت محلی سرور */
export function todayDateIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** تاریخ +n روز آینده با فرمت YYYY-MM-DD */
export function addDaysIso(days: number, now: Date = new Date()): string {
  const date = new Date(now.getTime() + days * 86_400_000);
  return todayDateIso(date);
}

/** فرمت HH:mm دو رقمی */
export function hhmm(hours: number, minutes: number): string {
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/**
 * پیش‌فرض‌های سریع شیفت (دستور مالک): «صبح (۸-۱۲)»، «عصر (۱۴-۱۸)»، «شب (۱۹-۲۲)».
 * ساخت شیفت با یک کلیک — برچسب‌ها نمایشی‌اند و ساعت‌های واقعی را تعیین می‌کنند.
 */
export const SLOT_QUICK_PRESETS: readonly { key: string; label: string; emoji: string; start: string; end: string }[] = [
  { key: "morning", label: "صبح", emoji: "🌅", start: "08:00", end: "12:00" },
  { key: "afternoon", label: "عصر", emoji: "🌤️", start: "14:00", end: "18:00" },
  { key: "night", label: "شب", emoji: "🌙", start: "19:00", end: "22:00" },
];

/* ═══════════ بیلد 016 — رویدادهای تایم‌لاین ═══════════ */

/** انواع رویداد OrderEvent — Append-Only */
export const ORDER_EVENT_TYPES = [
  "CREATED",
  "STATUS_CHANGED",
  "PROPOSAL_SUBMITTED",
  "PROPOSAL_ACCEPTED",
  "PROPOSAL_REJECTED",
  "PROPOSAL_WITHDRAWN",
  "INSTALLER_ACCEPTED",
  "PRIORITY_EXPIRED",
  "SLOT_ASSIGNED",
  "CANCELLED",
  // ── بیلد 017 — پرداخت امانی ──
  "ESCROW_HELD",
  "IN_PROGRESS_STARTED",
  "PHOTOS_BEFORE_UPLOADED",
  "PHOTOS_AFTER_UPLOADED",
  "CUSTOMER_APPROVED",
  "AUTO_APPROVED",
  "ESCROW_RELEASED",
  "ESCROW_REFUNDED",
  "WARRANTY_ISSUED",
  "SUPPLEMENTARY_REQUESTED",
  "SUPPLEMENTARY_APPROVED",
  "SUPPLEMENTARY_REJECTED",
  "OBJECTION_OPENED",
  "CANCELLED_BY_INSTALLER",
] as const;

export type OrderEventType = (typeof ORDER_EVENT_TYPES)[number];

/** ایموجی و برچسب فارسی رویدادهای تایم‌لاین زنده مشتری */
export const ORDER_EVENT_FA: Record<OrderEventType, { emoji: string; label: string }> = {
  CREATED: { emoji: "📝", label: "سفارش ثبت شد" },
  STATUS_CHANGED: { emoji: "ℹ️", label: "بروزرسانی وضعیت" },
  PROPOSAL_SUBMITTED: { emoji: "📬", label: "پیشنهاد قیمت دریافت شد" },
  PROPOSAL_ACCEPTED: { emoji: "✅", label: "پیشنهاد پذیرفته شد" },
  PROPOSAL_REJECTED: { emoji: "🚫", label: "پیشنهاد رد شد" },
  PROPOSAL_WITHDRAWN: { emoji: "↩️", label: "پیشنهاد پس گرفته شد" },
  INSTALLER_ACCEPTED: { emoji: "🤝", label: "نصاب انتخاب شد" },
  PRIORITY_EXPIRED: { emoji: "🌐", label: "اولویت فروشگاه به پایان رسید" },
  SLOT_ASSIGNED: { emoji: "📅", label: "زمان‌بندی ثبت شد" },
  CANCELLED: { emoji: "⛔", label: "سفارش لغو شد" },
  // ── بیلد 017 — پرداخت امانی ──
  ESCROW_HELD: { emoji: "🔒", label: "پرداخت امانی انجام شد" },
  IN_PROGRESS_STARTED: { emoji: "🛠️", label: "کار شروع شد" },
  PHOTOS_BEFORE_UPLOADED: { emoji: "📸", label: "عکس‌های قبل از کار ثبت شد" },
  PHOTOS_AFTER_UPLOADED: { emoji: "🖼️", label: "عکس‌های پایان کار ثبت شد" },
  CUSTOMER_APPROVED: { emoji: "✅", label: "مشتری کار را تأیید کرد" },
  AUTO_APPROVED: { emoji: "⏱️", label: "تأیید خودکار (پایان مهلت)" },
  ESCROW_RELEASED: { emoji: "💰", label: "مبلغ امانی تسویه شد" },
  ESCROW_REFUNDED: { emoji: "↩️", label: "مبلغ امانی بازگشت داده شد" },
  WARRANTY_ISSUED: { emoji: "🛡️", label: "گواهی گارانتی صادر شد" },
  SUPPLEMENTARY_REQUESTED: { emoji: "📝", label: "فاکتور متمم درخواست شد" },
  SUPPLEMENTARY_APPROVED: { emoji: "✅", label: "فاکتور متمم تأیید شد" },
  SUPPLEMENTARY_REJECTED: { emoji: "❌", label: "فاکتور متمم رد شد" },
  OBJECTION_OPENED: { emoji: "⚠️", label: "اعتراض مشتری ثبت شد" },
  CANCELLED_BY_INSTALLER: { emoji: "🚫", label: "سفارش توسط نصاب لغو شد" },
};

/** خط راهنمای ۲ ساعته پنل مشتری — نام فروشگاه پویا از تنظیمات/دیتای سفارش */
export function shopPriorityCustomerHintFA(shopName: string | null, minutes: number): string {
  const shopLabel = shopName ? `«${shopName}»` : "فروشگاه مرتبط";
  return (
    `اگر سفارش شما به ${shopLabel} مرتبط است، ${minutes.toLocaleString("fa-IR")} دقیقه اول فقط به نصاب‌های آن فروشگاه ارسال می‌شود. ` +
    `اگر تا پایان این پنجره قبول نکردند، برای همه نصاب‌های شهر باز می‌شود.`
  );
}

/** پیام هشدار نصاب بدون شیفت آزاد */
export const NO_SLOT_WARNING_FA =
  "برای قبول سفارش، حداقل یک شیفت آزاد در تقویم ظرفیت داشته باشید — ابتدا از تب «تقویم ظرفیت» شیفت تعریف کنید.";

/* ═══════════ بیلد 017 — پرداخت امانی (Escrow) ═══════════ */

/** وضعیت امانی سفارش */
export const ORDER_ESCROW_STATUSES = ["NONE", "HELD", "RELEASED", "REFUNDED"] as const;

export type OrderEscrowStatus = (typeof ORDER_ESCROW_STATUSES)[number];

/** برچسب فارسی وضعیت امانی */
export const ORDER_ESCROW_STATUS_FA: Record<OrderEscrowStatus, string> = {
  NONE: "بدون پرداخت امانی",
  HELD: "در حساب امانی",
  RELEASED: "تسویه‌شده",
  REFUNDED: "بازگشت‌داده‌شده",
};

/** Badge وضعیت امانی — بدون آبی/ایندگو (قانون طراحی) */
export const ORDER_ESCROW_STATUS_BADGE_CLASS: Record<OrderEscrowStatus, string> = {
  NONE: "border-slate-200 bg-slate-50 text-slate-600",
  HELD: "border-amber-200 bg-amber-50 text-amber-700",
  RELEASED: "border-emerald-200 bg-emerald-50 text-emerald-700",
  REFUNDED: "border-rose-200 bg-rose-50 text-rose-700",
};

/** آیا حساب امانی این سفارش «باز» است (آدرس/شماره قفل‌گشایی) */
export function isEscrowUnlocked(escrowStatus: string | null | undefined): boolean {
  return escrowStatus === "HELD" || escrowStatus === "RELEASED";
}

/** انواع نیت پرداخت — بیلد 022: PRODUCT_PAYMENT برای سفارش محصول */
export const PAYMENT_INTENT_KINDS = ["VISIT_DEPOSIT", "FINAL_SETTLEMENT", "SUPPLEMENTARY", "PRODUCT_PAYMENT"] as const;
export type PaymentIntentKind = (typeof PAYMENT_INTENT_KINDS)[number];

export const PAYMENT_KIND_FA: Record<PaymentIntentKind, string> = {
  VISIT_DEPOSIT: "بیعانه بازدید حضوری",
  FINAL_SETTLEMENT: "پرداخت امانی سفارش",
  SUPPLEMENTARY: "فاکتور متمم",
  PRODUCT_PAYMENT: "پرداخت امانی محصول",
};

/** وضعیت‌های نیت پرداخت */
export const PAYMENT_INTENT_STATUSES = ["INITIATED", "AUTHORIZED", "CAPTURED", "REFUNDED", "FAILED", "CANCELLED"] as const;
export type PaymentIntentStatus = (typeof PAYMENT_INTENT_STATUSES)[number];

export const PAYMENT_STATUS_FA: Record<PaymentIntentStatus, string> = {
  INITIATED: "آغاز شده",
  AUTHORIZED: "تأیید بانک",
  CAPTURED: "پرداخت موفق",
  REFUNDED: "بازگشت‌شده",
  FAILED: "ناموفق",
  CANCELLED: "لغوشده",
};

export const PAYMENT_STATUS_BADGE_CLASS: Record<PaymentIntentStatus, string> = {
  INITIATED: "border-slate-200 bg-slate-50 text-slate-600",
  AUTHORIZED: "border-violet-200 bg-violet-50 text-violet-700",
  CAPTURED: "border-emerald-200 bg-emerald-50 text-emerald-700",
  REFUNDED: "border-rose-200 bg-rose-50 text-rose-700",
  FAILED: "border-rose-200 bg-rose-50 text-rose-700",
  CANCELLED: "border-slate-200 bg-slate-50 text-slate-600",
};

/** انواع دفتر تراکنش کیف پول — بیلد 023 با انواع تسویه/کمیسیون/معرف/BNPL توسعه یافت */
export const WALLET_LEDGER_KINDS = [
  "ESCROW_CREDIT",
  "FORFEIT_CREDIT",
  "WITHDRAWAL",
  "REFUND",
  "ADJUSTMENT",
  // ── بیلد 023 — کیف پول یکپارچه + تسویه شبا + معرف + BNPL ──
  "WITHDRAWAL_REQUEST",
  "WITHDRAWAL_COMPLETED",
  "WITHDRAWAL_REJECTED",
  "ADJUSTMENT_ADMIN",
  "REFERRAL_BONUS_PLATFORM_SHARE",
  "REFERRAL_BONUS_SHOP_SHARE",
  "COMMISSION_PLATFORM",
  "COMMISSION_SHOP_REFERRAL",
  "ESCROW_HOLD_ADD",
  "ESCROW_REFUND",
  "BNPL_CREDIT_ISSUED",
  "BNPL_REPAYMENT",
  // ── بیلد 025 — اقدام مالی شکایت ──
  "COMPLAINT_REFUND",
  "COMPLAINT_PARTIAL_REFUND",
  "COMPLAINT_PENALTY",
  "COMPLAINT_PENALTY_CREDIT",
  // ── بیلد 027 — وانت بار و اجارهٔ غرفه ──
  "TRANSPORT_CANCEL_FEE",
  "COMMISSION_ZERO",
  "RENT_PAYMENT",
  // ── بیلد 028 — تبلیغات (S3 سند مادر) ──
  "AD_PURCHASE",
  "AD_REFUND",
] as const;
export type WalletLedgerKind = (typeof WALLET_LEDGER_KINDS)[number];

export const WALLET_LEDGER_KIND_FA: Record<WalletLedgerKind, string> = {
  ESCROW_CREDIT: "تسویه امانی سفارش",
  FORFEIT_CREDIT: "سهم بیعانه سوخته",
  WITHDRAWAL: "برداشت",
  REFUND: "بازگشت وجه",
  ADJUSTMENT: "اصلاح حساب",
  WITHDRAWAL_REQUEST: "درخواست تسویه (قفل موجودی)",
  WITHDRAWAL_COMPLETED: "تسویه انجام شد",
  WITHDRAWAL_REJECTED: "تسویه رد شد — برگشت مبلغ",
  ADJUSTMENT_ADMIN: "اصلاح حساب توسط ادمین",
  REFERRAL_BONUS_PLATFORM_SHARE: "سهم معرف پلتفرم",
  REFERRAL_BONUS_SHOP_SHARE: "درآمد از معرفی",
  COMMISSION_PLATFORM: "کمیسیون پلتفرم",
  COMMISSION_SHOP_REFERRAL: "کمیسیون معرفی فروشگاه",
  ESCROW_HOLD_ADD: "افزایش مبلغ امانی",
  ESCROW_REFUND: "بازگشت مبلغ امانی",
  BNPL_CREDIT_ISSUED: "اعتبار اقساطی مصوب شد",
  BNPL_REPAYMENT: "بازپرداخت اقساط",
  // ── بیلد 025 — اقدام مالی شکایت ──
  COMPLAINT_REFUND: "برگشت کامل وجه از حل شکایت",
  COMPLAINT_PARTIAL_REFUND: "برگشت جزئی وجه از حل شکایت",
  COMPLAINT_PENALTY: "جریمه از حل شکایت",
  COMPLAINT_PENALTY_CREDIT: "واریز جریمه از حل شکایت",
  // ── بیلد 027 — وانت بار و اجارهٔ غرفه ──
  TRANSPORT_CANCEL_FEE: "هزینهٔ لغو سفر حمل",
  COMMISSION_ZERO: "کمیسیون صفر — رایگان",
  RENT_PAYMENT: "پرداخت اجارهٔ غرفه",
  AD_PURCHASE: "خرید تبلیغ",
  AD_REFUND: "بازگشت وجه تبلیغ",
};

/** جهت ردیف دفتر — بیلد 023 */
export const WALLET_LEDGER_DIRECTIONS = ["CREDIT", "DEBIT"] as const;
export type WalletLedgerDirection = (typeof WALLET_LEDGER_DIRECTIONS)[number];

/** انواعی که به موجودی کیف اضافه می‌شوند (بقیه DEBIT محسوب می‌شوند) */
export const WALLET_LEDGER_CREDIT_KINDS: readonly WalletLedgerKind[] = [
  "ESCROW_CREDIT",
  "FORFEIT_CREDIT",
  "REFUND",
  "WITHDRAWAL_REJECTED",
  "REFERRAL_BONUS_PLATFORM_SHARE",
  "REFERRAL_BONUS_SHOP_SHARE",
  "ESCROW_REFUND",
  "BNPL_CREDIT_ISSUED",
  "BNPL_REPAYMENT",
  // ── بیلد 025 — اقلام واریزی شکایت ──
  "COMPLAINT_REFUND",
  "COMPLAINT_PARTIAL_REFUND",
  "COMPLAINT_PENALTY_CREDIT",
  // ── بیلد 028 — بازگشت وجه تبلیغ (رد/لغو) ──
  "AD_REFUND",
];

/** نقش‌های کیف پول یکپارچه — بیلد 023 */
export const WALLET_ROLES = ["CUSTOMER", "INSTALLER", "SHOP"] as const;
export type WalletRole = (typeof WALLET_ROLES)[number];

export const WALLET_ROLE_FA: Record<WalletRole, string> = {
  CUSTOMER: "مشتری",
  INSTALLER: "نصاب",
  SHOP: "فروشگاه",
};

/** انواع اعلان درون‌برنامه‌ای — بیلد 017 + بیلد 018: CHAT_MESSAGE */
export const NOTIFICATION_TYPES = [
  "ESCROW_HELD",
  "PHOTOS_BEFORE_UPLOADED",
  "PHOTOS_AFTER_UPLOADED",
  "APPROVAL_REMINDER_12H",
  "AUTO_APPROVED",
  "CUSTOMER_APPROVED",
  "SUPPLEMENTARY_REQUESTED",
  "SUPPLEMENTARY_APPROVED",
  "SUPPLEMENTARY_REJECTED",
  "WARRANTY_ISSUED",
  "CANCELLED_BY_INSTALLER",
  "ESCROW_REFUNDED",
  "CHAT_MESSAGE",
  // ── بیلد 022 — بازار باسلامی ──
  "ORDER_PRODUCT_PLACED",
  "ORDER_PRODUCT_PAID",
  "ORDER_PRODUCT_SHIPPED",
  "ORDER_PRODUCT_DELIVERED",
  "ORDER_PRODUCT_RETURN_REQUESTED",
  "DISCOUNT_STARTED",
  "PRODUCT_LOW_STOCK",
  "PRODUCT_OUT_OF_STOCK",
  "PRODUCT_STATUS_UPDATED",
  // ── بیلد 023 — مالی: تسویه/شبا/معرف/پرداخت ──
  "WITHDRAWAL_REQUEST_SUBMITTED",
  "WITHDRAWAL_APPROVED",
  "WITHDRAWAL_REJECTED",
  "WITHDRAWAL_SENT",
  "SHEBA_VERIFIED",
  "SHEBA_REJECTED",
  "REFERRAL_EARNING_ADDED",
  "PAYMENT_FAILED",
  "PAYMENT_SUCCESS",
  // ── بیلد 025 — امتیازدهی و شکایات ──
  "RATING_REMINDER",
  "RATING_RECEIVED",
  "RATING_REPLIED",
  "COMPLAINT_OPENED",
  "COMPLAINT_MESSAGE_ADDED",
  "COMPLAINT_STATUS_CHANGED",
  "COMPLAINT_RESOLVED",
  "COMPLAINT_SLA_BREACHED",
  // ── بیلد 028 — تبلیغات و پوش نوتیفیکیشن ──
  "AD_CAMPAIGN_APPROVED",
  "AD_CAMPAIGN_REJECTED",
  "AD_CAMPAIGN_EXPIRING",
  "MERCHANT_PROMO",
  "PUSH_TOKEN_CHECK",
  "PUSH_STATUS_NOTICE",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const NOTIFICATION_TYPE_FA: Record<NotificationType, { emoji: string; title: string }> = {
  ORDER_PRODUCT_PLACED: { emoji: "🛒", title: "سفارش محصول جدید" },
  ORDER_PRODUCT_PAID: { emoji: "🔒", title: "پرداخت سفارش محصول انجام شد" },
  ORDER_PRODUCT_SHIPPED: { emoji: "🚚", title: "سفارش شما ارسال شد" },
  ORDER_PRODUCT_DELIVERED: { emoji: "📦", title: "سفارش تحویل شد" },
  ORDER_PRODUCT_RETURN_REQUESTED: { emoji: "⚠️", title: "درخواست مرجوعی محصول" },
  DISCOUNT_STARTED: { emoji: "🎁", title: "تخفیف جدید فعال شد" },
  PRODUCT_LOW_STOCK: { emoji: "📉", title: "موجودی محصول رو به اتمام است" },
  PRODUCT_OUT_OF_STOCK: { emoji: "❌", title: "موجودی محصول تمام شد" },
  PRODUCT_STATUS_UPDATED: { emoji: "🔄", title: "وضعیت سفارش محصول به‌روز شد" },
  ESCROW_HELD: { emoji: "🔒", title: "پرداخت امانی انجام شد" },
  PHOTOS_BEFORE_UPLOADED: { emoji: "📸", title: "عکس‌های قبل از کار ثبت شد" },
  PHOTOS_AFTER_UPLOADED: { emoji: "🖼️", title: "عکس‌های پایان کار ثبت شد" },
  APPROVAL_REMINDER_12H: { emoji: "⏳", title: "یادآوری تأیید کار" },
  AUTO_APPROVED: { emoji: "⏱️", title: "تأیید خودکار سفارش" },
  CUSTOMER_APPROVED: { emoji: "✅", title: "مشتری کار را تأیید کرد" },
  SUPPLEMENTARY_REQUESTED: { emoji: "📝", title: "درخواست فاکتور متمم" },
  SUPPLEMENTARY_APPROVED: { emoji: "✅", title: "فاکتور متمم تأیید شد" },
  SUPPLEMENTARY_REJECTED: { emoji: "❌", title: "فاکتور متمم رد شد" },
  WARRANTY_ISSUED: { emoji: "🛡️", title: "گواهی گارانتی صادر شد" },
  CANCELLED_BY_INSTALLER: { emoji: "🚫", title: "لغو سفارش توسط نصاب" },
  ESCROW_REFUNDED: { emoji: "↩️", title: "بازگشت مبلغ امانی" },
  CHAT_MESSAGE: { emoji: "💬", title: "پیام جدید در گفتگو" },
  // ── بیلد 023 — مالی ──
  WITHDRAWAL_REQUEST_SUBMITTED: { emoji: "💳", title: "درخواست تسویه جدید" },
  WITHDRAWAL_APPROVED: { emoji: "✅", title: "درخواست تسویه تأیید شد" },
  WITHDRAWAL_REJECTED: { emoji: "❌", title: "درخواست تسویه رد شد" },
  WITHDRAWAL_SENT: { emoji: "🏦", title: "مبلغ تسویه به بانک ارسال شد" },
  SHEBA_VERIFIED: { emoji: "✔️", title: "شماره شبا تأیید شد" },
  SHEBA_REJECTED: { emoji: "⚠️", title: "شماره شبا تأیید نشد" },
  REFERRAL_EARNING_ADDED: { emoji: "🎁", title: "درآمد جدید از معرفی" },
  PAYMENT_FAILED: { emoji: "⚠️", title: "پرداخت ناموفق بود" },
  PAYMENT_SUCCESS: { emoji: "🎉", title: "پرداخت موفق" },
  // ── بیلد 025 — امتیازدهی و شکایات ──
  RATING_REMINDER: { emoji: "⭐", title: "یادآوری ثبت امتیاز" },
  RATING_RECEIVED: { emoji: "⭐", title: "امتیاز جدید دریافت کردید" },
  RATING_REPLIED: { emoji: "💬", title: "پاسخ به امتیاز شما ثبت شد" },
  COMPLAINT_OPENED: { emoji: "⚠️", title: "شکایت جدید ثبت شد" },
  COMPLAINT_MESSAGE_ADDED: { emoji: "💬", title: "پیام جدید در پرونده شکایت" },
  COMPLAINT_STATUS_CHANGED: { emoji: "🔄", title: "وضعیت پرونده شکایت تغییر کرد" },
  COMPLAINT_RESOLVED: { emoji: "✅", title: "پرونده شکایت حل شد" },
  COMPLAINT_SLA_BREACHED: { emoji: "🚨", title: "عبور از مهلت رسیدگی شکایت" },
  // ── بیلد 028 — تبلیغات و پوش ──
  AD_CAMPAIGN_APPROVED: { emoji: "📣", title: "کمپین تبلیغ شما تأیید شد" },
  AD_CAMPAIGN_REJECTED: { emoji: "❌", title: "کمپین تبلیغ شما رد شد" },
  AD_CAMPAIGN_EXPIRING: { emoji: "⏳", title: "کمپین تبلیغ شما رو به پایان است" },
  MERCHANT_PROMO: { emoji: "🎁", title: "پیشنهاد ویژه" },
  PUSH_TOKEN_CHECK: { emoji: "🔔", title: "بررسی اعلان‌های فوری" },
  PUSH_STATUS_NOTICE: { emoji: "⚠️", title: "وضعیت اعلان‌های فوری" },
};

/**
 * قالب‌بندی شمارش معکوس مهلت تأیید — «۲۳:۱۵:۴۲» با ارقام فارسی.
 * منبع حقیقت deadline سرور است؛ کلاینت فقط نمایش می‌دهد.
 */
export function formatApprovalCountdownFA(deadlineIso: string | null | undefined, now: number = Date.now()): string | null {
  if (!deadlineIso) return null;
  const deadline = new Date(deadlineIso).getTime();
  const diff = deadline - now;
  if (diff <= 0) return null;
  const totalSeconds = Math.floor(diff / 1000);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(h).replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)])}:${pad(m).replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)])}:${pad(s).replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)])}`;
}

/** باکس شفاف‌سازی قانون امانی — صفحه پرداخت (عیناً طبق دستور مالک) */
export const ESCROW_TRANSPARENCY_FA =
  "🔒 مبلغ شما در حساب امانی نیروکار نگهداری می‌شود. تا زمانی که شما کار را تأیید نکنید (یا مهلت تأیید خودکار بدون پاسخ نگذرد)، این مبلغ به نصاب پرداخت نمی‌شود.";

/** جمله اضافه روش بازدید حضوری — صفحه پرداخت */
export const ESCROW_DEPOSIT_UNLOCK_FA =
  "🔓 با این پرداخت، آدرس دقیق و شماره تماس شما برای نصاب باز می‌شود. اگر در محل توافق کردید، این مبلغ از فاکتور نهایی کسر می‌شود.";

/** پیام قفل تماس مشتری ← نصاب */
export const ESCROW_CONTACT_LOCK_INSTALLER_FA = "🔒 آدرس و شماره تماس مشتری پس از پرداخت امانی باز می‌شود";

/** پیام قفل تماس نصاب ← مشتری */
export const ESCROW_CONTACT_LOCK_CUSTOMER_FA = "🔒 شماره تماس نصاب پس از پرداخت امانی باز می‌شود";

/** پیام قفل برای پنل مشتری روی کارت پرداخت */
export const ESCROW_PAY_PROMPT_FA = "برای باز شدن آدرس و شماره تماس، پرداخت امانی را انجام دهید.";

/** پیام پذیرش موفق پیشنهاد — گام بعدی صادقانه */
export const ESCROW_NEXT_STEP_AFTER_ACCEPT_FA =
  "مرحله بعد: پرداخت امانی برای باز شدن آدرس و شروع کار";

/** هشدار نصاب بدون عکس قبل از کار (HTTP 422) */
export const PHOTOS_BEFORE_REQUIRED_FA =
  "بدون عکس «قبل از کار» نمی‌توانید وضعیت را به «در حال انجام» ببرید — ابتدا حداقل تعداد عکس لازم را از مودال عکس‌های قبل از کار بارگذاری کنید.";

/** هشدار نصاب بدون عکس پایان کار (HTTP 422) */
export const PHOTOS_AFTER_REQUIRED_FA =
  "بدون عکس «پایان کار» نمی‌توانید سفارش را به «تحویل‌شده» ببرید — ابتدا حداقل تعداد عکس لازم را بارگذاری کنید.";

/** برچسب تسویه شبا — از بیلد 023 فعال (بیلد 019 رزرو صادقانه بود) */
export const WALLET_PAYOUT_LOCKED_FA = "💳 تسویه به شبا فعال است — با تأیید ادمین";

/** محدودیت حداکثر عکس قبل/بعد هر سفارش (سقف ثبت؛ حداقل از تنظیمات) */
export const ORDER_PHOTOS_MAX = 5;
