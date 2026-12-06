/**
 * هستهٔ اجارهٔ غرفه — بیلد 027 (S7 سند مادر).
 *
 * قوانین سند مادر:
 *  - اجاره فقط برای فروشگاه است؛ نصاب و وانت بار هیچ فاکتور اجاره نمی‌گیرند.
 *  - shopBilling.enabled خاموش → همهٔ فروشگاه‌ها FREE و بدون فاکتور.
 *  - دورهٔ رایگان پیش‌فرض ۳ ماه (freeTrialMonths از پلن/تنظیمات)، billingDay
 *    بین ۱ تا ۲۸، graceDays پیش‌فرض ۷.
 *  - یادآوری ۷، ۳ و ۱ روز قبل از سررسید و پس از سررسید — همه از تنظیمات.
 *  - پس از عبور از graceDays → PAST_DUE و با autoSuspend → SUSPENDED با
 *    رفتار HIDE_PRODUCTS | READ_ONLY | FULL_BLOCK از تنظیمات.
 *  - proration پیش‌فرض خاموش.
 *  - «رایگان دائمی» → status=FREE و هیچ فاکتوری صادر نمی‌شود.
 *  - همهٔ تغییرات ادمین با AuditLog ثبت می‌شود.
 */

export type RentSubscriptionStatus = "TRIAL" | "ACTIVE" | "PAST_DUE" | "SUSPENDED" | "CANCELLED" | "FREE";
export type RentInvoiceStatus = "DRAFT" | "ISSUED" | "PAID" | "OVERDUE" | "WAIVED" | "CANCELLED";
export type RentSuspendBehavior = "HIDE_PRODUCTS" | "READ_ONLY" | "FULL_BLOCK";

export const RENT_SUBSCRIPTION_STATUS_FA: Record<RentSubscriptionStatus, string> = {
  TRIAL: "دورهٔ رایگان",
  ACTIVE: "فعال",
  PAST_DUE: "سرسوخته (مهلت پرداخت)",
  SUSPENDED: "تعلیق‌شده",
  CANCELLED: "لغو‌شده",
  FREE: "رایگان دائمی",
};

export const RENT_INVOICE_STATUS_FA: Record<RentInvoiceStatus, string> = {
  DRAFT: "پیش‌نویس",
  ISSUED: "صادر‌شده",
  PAID: "پرداخت‌شده",
  OVERDUE: "سرسوخته",
  WAIVED: "معاف‌شده",
  CANCELLED: "لغو‌شده",
};

export const RENT_SUSPEND_BEHAVIOR_FA: Record<RentSuspendBehavior, string> = {
  HIDE_PRODUCTS: "پنهان‌شدن محصولات از ویترین",
  READ_ONLY: "پنل فقط خواندنی",
  FULL_BLOCK: "مسدودسازی کامل",
};

export const RENT_SUSPEND_BEHAVIOR_NOTICE_FA: Record<RentSuspendBehavior, string> = {
  HIDE_PRODUCTS: "محصولات فروشگاه شما تا تسویهٔ اجاره از ویترین پنهان است.",
  READ_ONLY: "پنل فروشگاه شما تا تسویهٔ اجاره فقط خواندنی است.",
  FULL_BLOCK: "فعالیت فروشگاه شما تا تسویهٔ اجاره مسدود است.",
};

/** بخش shopBilling تنظیمات — S13 سند مادر */
export interface ShopBillingSettings {
  enabled: boolean;
  defaultFreeTrialMonths: number;
  /** مبلغ ماهانهٔ پیش‌فرض برای پلن خودکار وقتی پلنی تعریف نشده — ۰ یعنی رایگان */
  defaultMonthlyAmount: number;
  graceDays: number;
  autoSuspendOnOverdue: boolean;
  suspendBehavior: RentSuspendBehavior;
  /** روزهای یادآوری قبل از سررسید — پیش‌فرض [۷، ۳، ۱] */
  reminderDaysBeforeDue: number[];
  allowWalletPayment: boolean;
  allowGatewayPayment: boolean;
  prorationEnabled: boolean;
  freeForeverAllowed: boolean;
}

export const SHOP_BILLING_DEFAULT: ShopBillingSettings = {
  enabled: true,
  defaultFreeTrialMonths: 3,
  defaultMonthlyAmount: 0,
  graceDays: 7,
  autoSuspendOnOverdue: true,
  suspendBehavior: "HIDE_PRODUCTS",
  reminderDaysBeforeDue: [7, 3, 1],
  allowWalletPayment: true,
  allowGatewayPayment: true,
  prorationEnabled: false,
  freeForeverAllowed: true,
};

export const SHOP_BILLING_LIMITS = {
  freeTrialMonths: { min: 0, max: 24 },
  monthlyAmount: { min: 0, max: 100_000_000 },
  graceDays: { min: 0, max: 90 },
  billingDay: { min: 1, max: 28 },
  reminderDays: { min: 0, max: 30 },
} as const;

/** محاسبهٔ تاریخ پایان دورهٔ رایگان از شروع — UTC ذخیره؛ نمایش شمسی در UI */
export function trialEndFrom(trialStartsAt: Date, months: number): Date {
  const end = new Date(trialStartsAt.getTime());
  end.setUTCMonth(end.getUTCMonth() + Math.max(0, Math.round(months)));
  return end;
}

/** روزهای باقی‌ماندهٔ دورهٔ رایگان — برای نمایش پنل فروشگاه */
export function trialDaysRemaining(trialEndsAt: Date | null | undefined, now: Date = new Date()): number {
  if (!trialEndsAt) return 0;
  const diff = trialEndsAt.getTime() - now.getTime();
  return Math.max(0, Math.ceil(diff / 86_400_000));
}

/**
 * شروع دورهٔ صورتحساب بعدی بر اساس billingDay (۱ تا ۲۸):
 * دورهٔ جاری بسته می‌شود در نزدیک‌ترین billingDay پس از now (UTC).
 */
export function nextPeriodStart(billingDay: number, now: Date = new Date()): Date {
  const day = Math.min(SHOP_BILLING_LIMITS.billingDay.max, Math.max(SHOP_BILLING_LIMITS.billingDay.min, Math.round(billingDay || 1)));
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), day, 0, 0, 0));
  if (start.getTime() <= now.getTime()) {
    start.setUTCMonth(start.getUTCMonth() + 1);
  }
  return start;
}

/** پایان دورهٔ صورتحساب = ماه بعد از start */
export function periodEndFrom(start: Date): Date {
  const end = new Date(start.getTime());
  end.setUTCMonth(end.getUTCMonth() + 1);
  return end;
}

/** سررسید پرداخت = پایان دوره + graceDays */
export function dueAtFrom(periodEnd: Date, graceDays: number): Date {
  return new Date(periodEnd.getTime() + Math.max(0, Math.round(graceDays)) * 86_400_000);
}

/** وضعیت وضعیت‌گذاری lazy فاکتور — OVERDUE وقتی از سررسید گذشته و پرداخت‌نشده */
export function computeInvoiceStatus(
  status: RentInvoiceStatus,
  dueAt: Date | null | undefined,
  now: Date = new Date(),
): RentInvoiceStatus {
  if ((status === "ISSUED" || status === "OVERDUE") && dueAt && dueAt.getTime() < now.getTime()) {
    return "OVERDUE";
  }
  return status;
}

/** یادآوری فعال برای یک فاکتور — بر اساس reminderDaysBeforeDue و روز سرسوختن */
export function activeRentReminder(
  invoice: { status: RentInvoiceStatus; dueAt: Date | null },
  reminderDaysBeforeDue: readonly number[],
  now: Date = new Date(),
): { key: string; labelFa: string } | null {
  if (!invoice.dueAt || invoice.status === "PAID" || invoice.status === "WAIVED" || invoice.status === "CANCELLED") {
    return null;
  }
  const daysLeft = Math.ceil((invoice.dueAt.getTime() - now.getTime()) / 86_400_000);
  if (daysLeft < 0) {
    return { key: "PAST_DUE", labelFa: `سررسید فاکتور ${Math.abs(daysLeft)} روز گذشته است` };
  }
  const sorted = [...reminderDaysBeforeDue].sort((a, b) => a - b);
  const hit = sorted.find((d) => daysLeft === Math.round(d));
  if (hit !== undefined && hit > 0) {
    return { key: `REMINDER_${hit}D`, labelFa: `${hit} روز تا سررسید اجارهٔ غرفه` };
  }
  return null;
}

/** برچسب فارسی نوع اقدام اعلان‌های اجاره */
export const RENT_NOTIFICATION_FA = {
  TRIAL_ENDING: "پایان دورهٔ رایگان نزدیک است",
  INVOICE_ISSUED: "فاکتور اجارهٔ غرفه صادر شد",
  PAYMENT_DUE: "سررسید پرداخت اجاره",
  PAST_DUE: "پرداخت اجاره تأخیر دارد",
  SHOP_SUSPENDED: "فروشگاه به دلیل تأخیر اجاره تعلیق شد",
  PAYMENT_RECEIVED: "پرداخت اجاره دریافت شد",
} as const;
