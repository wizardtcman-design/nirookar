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
  return status === "AWAITING_INSTALLER";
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

/**
 * محاسبه تخمین سفارش با پیکربندی شغل از تنظیمات ادمین.
 * مدل محاسبه (سند مادر): هر extra «به‌ازای هر واحد» اضافه می‌شود؛
 * total = تعداد × (قیمت پایه + مجموع extras انتخاب‌شده).
 */
export function calculateOrderEstimate(
  config: CalculatorTradePricing,
  quantity: number,
  selectedExtraLabels: readonly string[],
): OrderEstimateResult {
  const safeQuantity = Math.max(0, Math.floor(quantity));
  const selected = config.extras.filter((extra) => selectedExtraLabels.includes(extra.label));
  const extrasDelta = selected.reduce((sum, extra) => sum + extra.priceDelta, 0);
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

/** برچسب فارسی واحد قیمت‌گذاری هر شغل */
export const CALCULATOR_UNIT_FA: Record<CalculatorUnitType, string> = {
  m2: "متر مربع",
  meter: "متر طول",
  count: "عدد",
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

/** قفل آدرس مشتری در پنل نصاب — تا پرداخت امانی (بیلد 016) */
export const ESCROW_LOCK_ADDRESS_FA = "🔒 آدرس پس از پرداخت امانی باز می‌شود";

/** قفل شماره تماس مشتری در پنل نصاب — تا پرداخت امانی (بیلد 016) */
export const ESCROW_LOCK_PHONE_FA = "🔒 شماره تماس پس از پرداخت امانی باز می‌شود";

/** یادداشت صادقانه projections کارتابل نصاب */
export const ORDER_016_PROJECTION_FA =
  "قانون ۲ ساعته، پیشنهاد قیمت جایگزین و تقویم کاری — بیلد 016";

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
  "پرداخت امانی و پرداخت مبلغ سفارش در بیلد 016 فعال می‌شود — فعلاً فقط ثبت و پذیرش سفارش انجام می‌شود.";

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
