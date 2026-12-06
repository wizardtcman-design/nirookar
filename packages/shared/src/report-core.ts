/**
 * هسته مشترک گزارش‌های جامع — بیلد 025.
 * بازه‌ها، برچسب‌های فارسی و سازنده CSV با UTF-8 BOM — توابع خالص؛
 * وب و موبایل فقط از همین فایل می‌خوانند (CSV share موبایل هم همین را مصرف می‌کند).
 */

/** بازه‌های مجاز گزارش */
export const REPORT_RANGES = ["7d", "30d", "90d", "all"] as const;
export type ReportRange = (typeof REPORT_RANGES)[number];

/** برچسب فارسی بازه */
export const REPORT_RANGE_FA: Record<ReportRange, string> = {
  "7d": "۷ روز اخیر",
  "30d": "۳۰ روز اخیر",
  "90d": "۹۰ روز اخیر",
  all: "همه دوره",
};

/** پارس امن بازه از ورودی کاربر — خارج از فهرست = بازه پیش‌فرض */
export function parseReportRange(input: string | null | undefined, defaultRange: ReportRange): ReportRange {
  const value = String(input ?? "").toLowerCase();
  return (REPORT_RANGES as readonly string[]).includes(value) ? (value as ReportRange) : defaultRange;
}

/**
 * شروع بازه — خروجی Date برای فیلتر createdAt؛ «all» فقط تا maxRangeDays
 * پش رونده محدود می‌شود (سقف از تنظیمات reports.maxRangeDays) تا کوئری‌های
 * بی‌کران روی دیتابیس بزرگ نشوند. null یعنی بدون فیلتر زمان.
 */
export function rangeToSince(range: ReportRange, now: Date, maxRangeDays: number): Date | null {
  switch (range) {
    case "7d":
      return new Date(now.getTime() - 7 * 86_400_000);
    case "30d":
      return new Date(now.getTime() - 30 * 86_400_000);
    case "90d":
      return new Date(now.getTime() - 90 * 86_400_000);
    case "all": {
      const days = Math.max(1, maxRangeDays);
      return new Date(now.getTime() - days * 86_400_000);
    }
  }
}

/** دسته‌های گزارش هفت‌گانه — ترتیب زبانه‌های UI */
export const REPORT_CATEGORIES = [
  "summary",
  "orders",
  "finance",
  "users",
  "installers",
  "shops",
  "complaints",
  "ratings",
] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

/** برچسب فارسی هر زبانه */
export const REPORT_CATEGORY_FA: Record<ReportCategory, string> = {
  summary: "خلاصه کلیدی",
  orders: "سفارش‌ها",
  finance: "مالی",
  users: "کاربران",
  installers: "نصاب‌ها",
  shops: "فروشگاه‌ها",
  complaints: "شکایات",
  ratings: "امتیازها",
};

/** escape یک سلول CSV — کوتیشن دوگانه برای مقادیر حاوی جداکننده/خط جدید */
export function csvEscapeCell(value: unknown): string {
  const raw = value == null ? "" : String(value);
  if (/[",\n\r]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

/**
 * ساخت فایل CSV — UTF-8 BOM (برای نمایش درست فارسی در Excel) + سرستون فارسی.
 * هر دو پلتفرم از همین تابع استفاده می‌کنند تا خروجی موبایل (share) و وب (دانلود) یکسان باشد.
 */
export function buildCsv(headers: readonly string[], rows: readonly (readonly unknown[])[]): string {
  const bom = "\uFEFF";
  const lines: string[] = [];
  lines.push(headers.map(csvEscapeCell).join(","));
  for (const row of rows) {
    lines.push(row.map(csvEscapeCell).join(","));
  }
  return bom + lines.join("\r\n") + "\r\n";
}

/** برش سطرها تا سقف تنظیمات reports.maxExportRows — خروجی صادقانه محدود */
export function capExportRows<T>(rows: readonly T[], maxExportRows: number): { rows: T[]; truncated: boolean } {
  const cap = Math.max(1, maxExportRows);
  if (rows.length <= cap) return { rows: [...rows], truncated: false };
  return { rows: rows.slice(0, cap), truncated: true };
}

/** فرمت درصد فارسی — «۸۴٪» */
export function formatPercentFa(value: number): string {
  return `${new Intl.NumberFormat("fa-IR").format(Math.round(value))}٪`;
}

/** گروه‌بندی روند روزانه — کلید YYYY-MM-DD به وقت Asia/Tehran (ذخیره UTC؛ نمایش شمسی جای دیگر) */
export function dailyBucketKey(date: Date, bucketDays: number): string {
  const shifted = new Date(date.getTime() + 3.5 * 3_600_000); // UTC+3:30 تهران
  const dayIndex = Math.floor(shifted.getTime() / (bucketDays * 86_400_000));
  return `bucket-${dayIndex}`;
}
