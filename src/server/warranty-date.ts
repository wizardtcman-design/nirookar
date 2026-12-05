import { formatJalaliDate } from "@shared/membership";

/**
 * تاریخ شمسی خوانا برای گواهی گارانتی — از الگوریتم جلالی مشترک هسته
 * (packages/shared/src/membership.ts) استفاده می‌کند؛ هیچ تبدیل تکراری.
 */
export function toJalaliDateString(date: Date | string | number): string {
  return formatJalaliDate(date);
}
