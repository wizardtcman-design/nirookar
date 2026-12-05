/**
 * قالب‌بندی مشترک تب‌های بازار فروشگاه — بیلد 022.
 * همه ارقام فارسی، پول با «تومان» و تاریخ‌ها با تقویم فارسی (fa-IR).
 */

/** پول فارسی — «۵۰٬۰۰۰ تومان» */
export function moneyFa(value: number): string {
  return `${value.toLocaleString("fa-IR")} تومان`;
}

/** عدد فارسی خالص — «۱٬۲۳۴» */
export function countFa(value: number): string {
  return value.toLocaleString("fa-IR");
}

/** تاریخ کوتاه فارسی — برای لیست‌ها */
export function faDate(iso: string): string {
  return new Date(iso).toLocaleDateString("fa-IR");
}

/** تاریخ + ساعت فارسی — برای تایم‌لاین سفارش */
export function faDateTime(iso: string): string {
  return new Date(iso).toLocaleString("fa-IR", { dateStyle: "short", timeStyle: "short" });
}

/** رنگ Badge وضعیت موجودی — بدون آبی/ایندگو (قانون طراحی) */
export const STOCK_STATUS_BADGE_CLASS: Record<string, string> = {
  "in-stock": "border-emerald-200 bg-emerald-50 text-emerald-700",
  "low-stock": "border-amber-200 bg-amber-50 text-amber-700",
  "out-of-stock": "border-rose-200 bg-rose-50 text-rose-700",
};

/** بیلد 024 — رنگ Badge وضعیت هسته مشترک انبار (وب و موبایل هم‌رنگ) */
export const AVAILABILITY_BADGE_CLASS: Record<string, string> = {
  UNLIMITED: "border-slate-200 bg-slate-100 text-slate-600",
  IN_STOCK: "border-emerald-200 bg-emerald-50 text-emerald-700",
  LOW_STOCK: "border-amber-200 bg-amber-50 text-amber-700",
  OUT_OF_STOCK: "border-rose-200 bg-rose-50 text-rose-700",
};

/** رنگ Badge فاز تخفیف */
export const DISCOUNT_PHASE_BADGE_CLASS: Record<string, string> = {
  active: "border-emerald-200 bg-emerald-50 text-emerald-700",
  scheduled: "border-violet-200 bg-violet-50 text-violet-700",
  expired: "border-rose-200 bg-rose-50 text-rose-700",
  paused: "border-slate-200 bg-slate-100 text-slate-600",
};

export const DISCOUNT_PHASE_FA: Record<string, string> = {
  active: "فعال",
  scheduled: "زمان‌بندی‌شده",
  expired: "منقضی",
  paused: "موقتاً غیرفعال",
};
