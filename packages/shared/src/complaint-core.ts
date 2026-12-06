/**
 * هسته مشترک شکایات و داوری — بیلد 025.
 * نوع‌ها، برچسب‌های فارسی، ترانزیشن‌های وضعیت و محاسبات SLA — همه توابع خالص؛
 * وب و موبایل فقط از همین فایل می‌خوانند تا هیچ اختلاف رفتاری رخ ندهد.
 * جدول موازی وجود ندارد؛ Objection بیلد ۰۱۷/۰۲۲ گسترش یافته است.
 */

/** نوع شکایت — گسترش objectionType قدیمی (SERVICE / PRODUCT_RETURN حفظ شده‌اند) */
export type ComplaintType =
  | "SERVICE_QUALITY"
  | "PRODUCT_RETURN"
  | "SUPPLEMENTARY_REJECTED"
  | "CUSTOMER_OBJECTION"
  | "PAYMENT"
  | "CANCELLATION"
  | "TRANSPORT_DAMAGE"
  | "TRANSPORT_DELAY"
  | "TRANSPORT_NO_SHOW"
  | "OTHER";

/** اولویت رسیدگی — مبنای SLA */
export type ComplaintPriority = "LOW" | "NORMAL" | "HIGH" | "URGENT";

/** وضعیت پرونده شکایت — گسترش وضعیت‌های قدیمی OPEN/RESOLVED/ESCALATED */
export type ComplaintStatus =
  | "OPEN"
  | "UNDER_REVIEW"
  | "NEED_INFO"
  | "RESOLVED_REJECTED"
  | "RESOLVED_REFUND"
  | "RESOLVED_PARTIAL"
  | "RESOLVED_PENALTY"
  | "CLOSED";

/** نوع اقدام مالی حل شکایت */
export type ComplaintResolutionType = "REJECTED" | "REFUND" | "PARTIAL" | "PENALTY" | "NO_ACTION";

/** برچسب فارسی نوع شکایت */
export const COMPLAINT_TYPE_FA: Record<ComplaintType, string> = {
  SERVICE_QUALITY: "کیفیت خدمت نصاب",
  PRODUCT_RETURN: "مرجوعی محصول",
  SUPPLEMENTARY_REJECTED: "رد فاکتور متمم",
  CUSTOMER_OBJECTION: "اعتراض مشتری",
  PAYMENT: "پرداخت و مالی",
  CANCELLATION: "لغو سفارش",
  TRANSPORT_DAMAGE: "خسارت بار در حمل",
  TRANSPORT_DELAY: "تأخیر در حمل",
  TRANSPORT_NO_SHOW: "عدم حضور وانت بار",
  OTHER: "سایر",
};

/** برچسب فارسی اولویت */
export const COMPLAINT_PRIORITY_FA: Record<ComplaintPriority, string> = {
  LOW: "کم",
  NORMAL: "معمولی",
  HIGH: "بالا",
  URGENT: "فوری",
};

/** ترتیب نمایشی اولویت‌ها — صف ادمین */
export const COMPLAINT_PRIORITY_ORDER: readonly ComplaintPriority[] = ["URGENT", "HIGH", "NORMAL", "LOW"];

/** برچسب فارسی وضعیت + رنگ بج */
export const COMPLAINT_STATUS_FA: Record<ComplaintStatus, string> = {
  OPEN: "باز",
  UNDER_REVIEW: "در حال بررسی",
  NEED_INFO: "نیاز به اطلاعات",
  RESOLVED_REJECTED: "حل‌شده — رد",
  RESOLVED_REFUND: "حل‌شده — برگشت وجه",
  RESOLVED_PARTIAL: "حل‌شده — برگشت جزئی",
  RESOLVED_PENALTY: "حل‌شده — جریمه",
  CLOSED: "بسته‌شده",
};

/** کلاس بج وضعیت — یکسان در وب و موبایل (کلید‌های رنگ مشترک) */
export const COMPLAINT_STATUS_TONE: Record<ComplaintStatus, "amber" | "blue" | "red" | "green" | "slate"> = {
  OPEN: "amber",
  UNDER_REVIEW: "blue",
  NEED_INFO: "amber",
  RESOLVED_REJECTED: "slate",
  RESOLVED_REFUND: "green",
  RESOLVED_PARTIAL: "green",
  RESOLVED_PENALTY: "red",
  CLOSED: "slate",
};

/** برچسب فارسی نوع اقدام مالی */
export const COMPLAINT_RESOLUTION_TYPE_FA: Record<ComplaintResolutionType, string> = {
  REJECTED: "رد شکایت",
  REFUND: "برگشت کامل وجه",
  PARTIAL: "برگشت جزئی وجه",
  PENALTY: "جریمه طرف مقابل",
  NO_ACTION: "بدون اقدام مالی",
};

/** برچسب فارسی نقش بازکننده شکایت */
export function complaintOpenedByRoleFa(role: string | null | undefined): string {
  switch (role) {
    case "CUSTOMER":
      return "مشتری";
    case "INSTALLER":
      return "نصاب";
    case "SHOP":
      return "فروشگاه";
    case "SUPER_ADMIN":
    case "SUPPORT":
    case "ACCOUNTANT":
      return "ادمین";
    default:
      return "نامشخص";
  }
}

/** آیا وضعیت جزو وضعیت‌های نهایی (حل‌شده/بسته) است؟ */
export function isComplaintClosedStatus(status: string): boolean {
  return (
    status === "RESOLVED_REJECTED" ||
    status === "RESOLVED_REFUND" ||
    status === "RESOLVED_PARTIAL" ||
    status === "RESOLVED_PENALTY" ||
    status === "CLOSED"
  );
}

/** ترانزیشن‌های مجاز وضعیت — سرور قبل از تغییر وضعیت چک می‌کند */
const ALLOWED_STATUS_TRANSITIONS: Record<string, readonly ComplaintStatus[]> = {
  OPEN: ["UNDER_REVIEW", "NEED_INFO", "RESOLVED_REJECTED", "RESOLVED_REFUND", "RESOLVED_PARTIAL", "RESOLVED_PENALTY", "CLOSED"],
  UNDER_REVIEW: ["NEED_INFO", "RESOLVED_REJECTED", "RESOLVED_REFUND", "RESOLVED_PARTIAL", "RESOLVED_PENALTY", "CLOSED", "OPEN"],
  NEED_INFO: ["UNDER_REVIEW", "RESOLVED_REJECTED", "RESOLVED_REFUND", "RESOLVED_PARTIAL", "RESOLVED_PENALTY", "CLOSED", "OPEN"],
};

/** آیا گذار وضعیت مجاز است؟ — قدیمی‌های RESOLVED فقط CLOSED */
export function canTransitionComplaintStatus(from: string, to: ComplaintStatus): boolean {
  if (from === to) return false;
  if (from === "OPEN" || from === "UNDER_REVIEW" || from === "NEED_INFO") {
    return ALLOWED_STATUS_TRANSITIONS[from].includes(to);
  }
  // وضعیت‌های حل‌شده قدیمی بیلد ۰۱۷/۰۲۲ و جدیدها فقط قابل بستن هستند
  if (from === "RESOLVED") return to === "CLOSED";
  if (from === "ESCALATED") return ALLOWED_STATUS_TRANSITIONS.OPEN.includes(to);
  if (isComplaintClosedStatus(from)) return false;
  return false;
}

/** آیا این اقدام مالی نیاز به تأیید دوم دارد؟ — سقف از تنظیمات */
export function needsDualApproval(amountToman: number, dualApprovalAmount: number): boolean {
  return amountToman > Math.max(0, dualApprovalAmount);
}

/** مهلت SLA حل — از اولویت و جدول slaHours تنظیمات (ساعت) */
export function computeSlaDueAt(createdAt: Date, priority: ComplaintPriority, slaHours: Record<ComplaintPriority, number>): Date {
  const hours = Math.max(1, Number(slaHours[priority] ?? slaHours.NORMAL ?? 48));
  return new Date(createdAt.getTime() + hours * 3_600_000);
}

/** عبور از SLA؟ — محاسبه lazy روی خواندن */
export function isSlaBreached(slaDueAt: Date | null | undefined, now: Date, alreadyEscalated: boolean): boolean {
  if (!slaDueAt || alreadyEscalated) return false;
  return now.getTime() > slaDueAt.getTime();
}

/** برچسب فارسی باقی‌مانده SLA — «۱۲ ساعت باقی‌مانده» / «۴ ساعت تأخیر» */
export function formatSlaRemainingFa(slaDueAt: Date | null | undefined, now: Date): string {
  if (!slaDueAt) return "بدون مهلت";
  const diff = slaDueAt.getTime() - now.getTime();
  const hours = Math.round(Math.abs(diff) / 3_600_000);
  const persianHours = new Intl.NumberFormat("fa-IR").format(hours);
  return diff >= 0 ? `${persianHours} ساعت باقی‌مانده` : `${persianHours} ساعت تأخیر`;
}

/** آیا برچسب هشدار جریمه هنوز باید روی پروفایل دیده شود؟ */
export function isPenaltyVisible(resolvedAt: Date | null | undefined, now: Date, visibilityDays: number): boolean {
  if (!resolvedAt) return false;
  return now.getTime() - resolvedAt.getTime() <= Math.max(0, visibilityDays) * 86_400_000;
}

/** وضعیت‌های سفارشِ قابل شکایت — هر طرف فقط برای سفارش خودش */
export function isOrderComplainable(orderStatus: string): boolean {
  // سفارش در جریان یا تکمیل‌شده قابل شکایت است؛ رد‌شده/پیش‌پذیرش نیست
  return !["CANCELLED", "REJECTED", "DECLINED"].includes(orderStatus);
}

/** برچسب «پرونده شما» برای صفحه پشتیبانی — بدون افشای اطلاعات طرف مقابل */
export function complaintCounterpartyFa(
  viewerRole: "CUSTOMER" | "INSTALLER" | "SHOP" | "ADMIN",
  orderType: "SERVICE" | "PRODUCT",
): string {
  if (viewerRole === "ADMIN") return "پرونده داوری";
  if (orderType === "PRODUCT") return viewerRole === "CUSTOMER" ? "فروشگاه" : "مشتری";
  return viewerRole === "CUSTOMER" ? "نصاب" : "مشتری";
}
