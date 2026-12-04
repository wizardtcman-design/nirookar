import type { PlatformSettings } from "@shared/platform-settings";
import { sanitizePlatformSettings } from "@shared/platform-settings";
import { calculateInstallerRating, type InstallerRatingResult } from "@shared/rating";
import { formatMembershipDuration, type MembershipDurationResult } from "@shared/membership";
import { MAX_SECONDARY_TRADES } from "@shared/trades";
import { db } from "@/lib/db";

/**
 * کمک‌تابع‌های مشترک سرور برای پرونده نصاب — بیلد 013.
 * خواندن تنظیمات، تجزیه شغل‌ها، روزشمار عضویت و محاسبه ستاره با موتور مشترک.
 */

/** خواندن و پاک‌سازی تنظیمات پویا — در همه مسیرها یکسان */
export async function loadPlatformSettings(): Promise<PlatformSettings> {
  const row = await db.platformSettings.findUnique({ where: { id: "singleton" } });
  if (!row) return DEFAULTS();
  try {
    return sanitizePlatformSettings(JSON.parse(row.dataJson) as Partial<PlatformSettings>);
  } catch {
    return DEFAULTS();
  }
}

function DEFAULTS(): PlatformSettings {
  // حلقه واردات دوار ایجاد نکنیم؛ پیش‌فرض مستقیم از هسته مشترک
  return sanitizePlatformSettings({});
}

/** تجزیه شغل فرعی ذخیره‌شده (JSON آرایه) — خروجی حداکثر ۲ کلید معتبر */
export function parseSecondaryTrades(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((key) => String(key))
      .filter((key, index, list) => list.indexOf(key) === index)
      .slice(0, MAX_SECONDARY_TRADES);
  } catch {
    return [];
  }
}

/** تجزیه آرایه کلیدهای تخصص قدیمی (SPECIALTIES) — برای گارانتی دسته‌ای */
export function parseSpecialties(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.map(String);
  } catch {
    // داده خراب — خالی
  }
  return [];
}

/** روزشمار عضویت از تاریخ ساخت حساب کاربر */
export function membershipFromCreatedAt(createdAt: Date): MembershipDurationResult {
  return formatMembershipDuration(createdAt);
}

/** محاسبه ستاره و برچسب اعتبار با موتور مشترک و تنظیمات زنده ادمین */
export function ratingForProfile(
  profile: { punctualityScore: number | null; satisfactionScore: number | null; qualityScore: number | null },
  settings: PlatformSettings,
): InstallerRatingResult {
  return calculateInstallerRating(
    {
      punctualityScore: profile.punctualityScore ?? undefined,
      satisfactionScore: profile.satisfactionScore ?? undefined,
      qualityScore: profile.qualityScore ?? undefined,
    },
    settings,
  );
}
