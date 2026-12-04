/**
 * موتور شاخص‌های اعتبار و ستاره نصاب (Trust Score Engine) — بیلد 013.
 *
 * ستاره نصاب دیگر عدد ثابت Seed نیست؛ از میانگین وزن‌دار سه شاخص محاسبه
 * می‌شود و همه وزن‌ها و آستانه‌ها ۱۰۰٪ از PlatformSettings خوانده می‌شوند
 * (قانون صفر درصد هاردکد). ادمین از پنل → تنظیمات → «مدل رتبه‌بندی نصاب»
 * وزن‌ها را زنده تغییر می‌دهد و ستاره همه نصاب‌ها بلافاصله به‌روز می‌شود:
 *
 *   score = (punctuality × wP + satisfaction × wS + quality × wQ) / (wP + wS + wQ)
 *
 * score نهایی ۰ تا ۱۰۰ است و برچسب اعتبار آن با آستانه‌های تنظیمات تعیین
 * می‌شود (عالی/خوب/قابل قبول/نیازمند بهبود).
 */

import { toPersianDigits } from "./installer-catalog";
import type { PlatformSettings } from "./platform-settings";

/** برچسب فارسی سه شاخص اعتبار */
export const TRUST_SCORE_FA = {
  punctuality: "خوش‌قولی",
  satisfaction: "رضایت مشتری",
  quality: "کیفیت کار",
} as const;

export type TrustScoreKey = keyof typeof TRUST_SCORE_FA;

export interface TrustScores {
  punctualityScore: number;
  satisfactionScore: number;
  qualityScore: number;
}

/** ورودی حداقلی تابع — هم پروفایل کامل دیتابیس و هم Seed می‌تواند صدا بزند */
export type TrustScoreInput = Partial<TrustScores>;

/** تنظیمات موردنیاز موتور — از PlatformSettings کامل یا مقدار پیش‌فرض */
export interface RatingSettingsInput {
  ratingWeights?: PlatformSettings["ratingWeights"];
  ratingStarThresholds?: PlatformSettings["ratingStarThresholds"];
  ratingStarsMax?: number;
}

export interface InstallerRatingResult {
  /** امتیاز نهایی ۰ تا ۱۰۰ (میانگین وزن‌دار سه شاخص) */
  score: number;
  /** ستاره نمایشی ۰ تا ۵ با گام نیم‌ستاره */
  stars: number;
  /** برچسب اعتبار بر اساس آستانه‌های تنظیمات — «عالی» و ... */
  label: string;
  /** وزن‌های استفاده‌شده (نرمال‌شده) برای نمایش شفاف */
  weights: { punctuality: number; satisfaction: number; quality: number };
}

/** برچسب اعتبار برای هر سطح امتیاز — آستانه‌ها از تنظیمات می‌آیند */
export function trustScoreLabel(
  score: number,
  thresholds: PlatformSettings["ratingStarThresholds"],
): string {
  if (score >= thresholds.excellent) return "عالی";
  if (score >= thresholds.good) return "خوب";
  if (score >= thresholds.fair) return "قابل قبول";
  return "نیازمند بهبود";
}

/**
 * محاسبه ستاره و امتیاز نصاب از سه شاخص اعتبار.
 * - شاخص غایب (نصاب واقعی که هنوز داده ندارد) از محاسبه حذف و وزنش بازتوزیع
 *   نمی‌شود بلکه با مقدار ۰ در نظر گرفته می‌شود — صادقانه پایین‌تر از بقیه.
 * - خروجی stars با گام نیم‌ستاره گرد می‌شود تا نمایش ستاره تمیز باشد.
 */
export function calculateInstallerRating(
  profile: TrustScoreInput,
  settings?: RatingSettingsInput,
): InstallerRatingResult {
  const weights = settings?.ratingWeights ?? { punctuality: 0.4, satisfaction: 0.4, quality: 0.2 };
  const thresholds =
    settings?.ratingStarThresholds ?? { excellent: 85, good: 70, fair: 50 };
  const starsMax = settings?.ratingStarsMax ?? 5;

  const wP = Math.max(0, weights.punctuality);
  const wS = Math.max(0, weights.satisfaction);
  const wQ = Math.max(0, weights.quality);
  const total = wP + wS + wQ;

  const clamp100 = (value: number) => Math.min(100, Math.max(0, Math.round(Number(value) || 0)));
  const punctuality = clamp100(profile.punctualityScore ?? 0);
  const satisfaction = clamp100(profile.satisfactionScore ?? 0);
  const quality = clamp100(profile.qualityScore ?? 0);

  let score: number;
  if (total <= 0) {
    // همه وزن‌ها صفر شده‌اند — میانگین ساده (تنها حالت مجاز fallback)
    score = Math.round((punctuality + satisfaction + quality) / 3);
  } else {
    score = Math.round((punctuality * wP + satisfaction * wS + quality * wQ) / total);
  }

  // ستاره: score/۱۰۰ × ستاره بیشینه — گرد به نیم‌ستاره
  const rawStars = (score / 100) * Math.max(1, starsMax);
  const stars = Math.min(starsMax, Math.round(rawStars * 2) / 2);

  return {
    score,
    stars,
    label: trustScoreLabel(score, thresholds),
    weights: { punctuality: wP, satisfaction: wS, quality: wQ },
  };
}

/** خط نمایشی شاخص — «خوش‌قولی: ۹۲ از ۱۰۰» */
export function formatTrustScoreLine(key: TrustScoreKey, value: number): string {
  return `${TRUST_SCORE_FA[key]}: ${toPersianDigits(Math.min(100, Math.max(0, Math.round(value))))} از ۱۰۰`;
}
