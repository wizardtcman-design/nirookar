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

/* ═══════════════ بیلد 025 — امتیازدهی چندمعیاره ═══════════════ */

/** هدف امتیاز — نصاب سفارش خدمت / فروشگاه سفارش محصول / محصول / سفر وانت بار (بیلد 027) */
export type RatingTargetType = "INSTALLER" | "SHOP" | "PRODUCT" | "TRANSPORT";

/** وضعیت نمایشی امتیاز — حذف واقعی ممنوع؛ فقط مخفی‌سازی با Audit */
export type RatingRecordStatus = "ACTIVE" | "HIDDEN_BY_ADMIN" | "REMOVED";

/** برچسب فارسی وضعیت امتیاز */
export const RATING_STATUS_FA: Record<RatingRecordStatus, string> = {
  ACTIVE: "فعال",
  HIDDEN_BY_ADMIN: "مخفی‌شده توسط ادمین",
  REMOVED: "حذف‌شده",
};

/** مرزهای معتبر امتیاز هر معیار — ۱ تا ۵ ستاره */
export const RATING_MIN_SCORE = 1;
export const RATING_MAX_SCORE = 5;

export interface RatingCriterion {
  /** کد معیار — در criteriaScores و criteriaWeights استفاده می‌شود */
  code: string;
  /** برچسب فارسی قابل تغییر از ادمین */
  labelFa: string;
  /** این معیار برای چه هدفی نمایش داده می‌شود */
  appliesTo: RatingTargetType;
  /** فعال/غیرفعال از ادمین — غیرفعال در فرم نمایش داده نمی‌شود */
  isActive: boolean;
}

/**
 * رجیستری معیارهای امتیازدهی — منبع یگانه معیارها؛ هیچ معیاری در کد مسیر
 * مستقیم ندارد و همه فرم‌ها/نمایش‌ها از همین رجیستری (با رونویسی ادمین) می‌خوانند.
 */
export const RATING_CRITERIA_REGISTRY: readonly RatingCriterion[] = [
  { code: "punctuality", labelFa: "وقت‌شناسی", appliesTo: "INSTALLER", isActive: true },
  { code: "satisfaction", labelFa: "رضایت کلی", appliesTo: "INSTALLER", isActive: true },
  { code: "quality", labelFa: "کیفیت کار", appliesTo: "INSTALLER", isActive: true },
  { code: "product_quality", labelFa: "کیفیت کالا", appliesTo: "SHOP", isActive: true },
  { code: "shipping_speed", labelFa: "سرعت ارسال", appliesTo: "SHOP", isActive: true },
  { code: "responsiveness", labelFa: "پاسخ‌گویی", appliesTo: "SHOP", isActive: true },
  { code: "product_quality", labelFa: "کیفیت کالا", appliesTo: "PRODUCT", isActive: true },
  /* ── بیلد 027 — معیارهای حمل وانت بار (S3 سند مادر) ── */
  { code: "punctuality", labelFa: "وقت‌شناسی", appliesTo: "TRANSPORT", isActive: true },
  { code: "cargo_safety", labelFa: "سلامت بار", appliesTo: "TRANSPORT", isActive: true },
  { code: "satisfaction", labelFa: "رضایت کلی", appliesTo: "TRANSPORT", isActive: true },
];

/** رونویسی ادمین روی رجیستری — برچسب/فعال بودن هر معیار */
export interface RatingCriteriaOverride {
  code: string;
  appliesTo: RatingTargetType;
  labelFa?: string;
  isActive?: boolean;
}

/**
 * فیلتر معیارهای فعال برای یک هدف — با رونویسی ادمین (برچسب و فعال‌بودن).
 * وب و موبایل هر دو فقط از همین تابع می‌خوانند تا هیچ اختلافی نباشد.
 */
export function getActiveCriteria(
  target: RatingTargetType,
  overrides?: readonly RatingCriteriaOverride[],
): RatingCriterion[] {
  return RATING_CRITERIA_REGISTRY.filter((criterion) => {
    const override = overrides?.find((o) => o.code === criterion.code && o.appliesTo === criterion.appliesTo);
    return (override?.isActive ?? criterion.isActive) === true;
  }).map((criterion) => {
    const override = overrides?.find((o) => o.code === criterion.code && o.appliesTo === criterion.appliesTo);
    return { ...criterion, labelFa: override?.labelFa?.trim() || criterion.labelFa, isActive: true };
  });
}

/** محدود امتیاز هر معیار به بازه معتبر ۱ تا ۵ (گرد به عدد صحیح) */
export function clampCriterionScore(value: unknown): number {
  const n = Math.round(Number(value) || 0);
  return Math.min(RATING_MAX_SCORE, Math.max(RATING_MIN_SCORE, n));
}

/** پاک‌سازی نگاشت امتیاز معیارها — فقط کلیدهای رشته‌ای و مقادیر ۱..۵ */
export function sanitizeCriteriaScores(input: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (input && typeof input === "object") {
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      out[key] = clampCriterionScore(value);
    }
  }
  return out;
}

/**
 * میانگین وزن‌دار امتیاز معیارها — فرمول overallScore ذخیره‌شده در هر ردیف امتیاز.
 * وزن هر معیار از PlatformSettings.rating.criteriaWeights می‌آید؛ جمع وزن‌ها لازم نیست
 * ۱۰۰ باشد (نرمال‌سازی خودکار)؛ معیار بدون وزن = وزن ۱؛ خروجی ۱ تا ۵.
 */
export function computeCriteriaOverall(
  criteriaScores: Record<string, number>,
  criteriaWeights?: Record<string, number>,
): number {
  const entries = Object.entries(criteriaScores);
  if (entries.length === 0) return RATING_MIN_SCORE;
  let weightedSum = 0;
  let weightTotal = 0;
  for (const [key, score] of entries) {
    /* کلید امتیاز می‌تواند «code» یا «code:appliesTo» باشد — وزن با کد خالی خوانده می‌شود */
    const code = key.split(":")[0];
    const rawWeight = criteriaWeights?.[code] ?? criteriaWeights?.[key] ?? 1;
    const weight = Math.max(0, Number(rawWeight) || 0);
    weightedSum += score * weight;
    weightTotal += weight;
  }
  if (weightTotal <= 0) {
    // همه وزن‌ها صفر شده‌اند — میانگین ساده تنها fallback مجاز
    const plain = entries.reduce((sum, [, score]) => sum + score, 0) / entries.length;
    return Math.min(RATING_MAX_SCORE, Math.max(RATING_MIN_SCORE, plain));
  }
  return Math.min(RATING_MAX_SCORE, Math.max(RATING_MIN_SCORE, weightedSum / weightTotal));
}

/** ورودی تابع نمره نمایشی — ترکیب امتیاز معیارها با شاخص‌های اعتبار بیلد ۰۱۳ */
export interface OverallRatingInputs {
  /** امتیاز معیارهای ۱..۵ — کلید کد معیار */
  criteriaScores?: Record<string, number>;
  /** شاخص‌های اعتبار ۰..۱۰۰ — فقط نصاب (موتور بیلد ۰۱۳) */
  trustScores?: Partial<TrustScores>;
}

/** وزن‌های تابع نمره نمایشی */
export interface OverallRatingWeights {
  /** وزن هر معیار امتیاز — کلید کد معیار؛ نرمال‌سازی خودکار */
  criteriaWeights?: Record<string, number>;
  /** وزن شاخص‌های اعتبار بیلد ۰۱۳ — punctuality/satisfaction/quality */
  trustWeights?: PlatformSettings["ratingWeights"];
}

export interface OverallRatingResult {
  /** نمره نهایی ۰ تا ۱۰۰ */
  score100: number;
  /** معادل ۱ تا ۵ ستاره */
  rating5: number;
  /** نرمال‌شده وزن‌های استفاده‌شده — برای نمایش شفاف */
  normalizedWeights: Record<string, number>;
}

/**
 * فرمول نمرهٔ نمایشی ستاره‌ها (وب و موبایل یکسان):
 *
 *   - امتیاز هر معیار ۱..۵ به مقیاس ۰..۱۰۰ تبدیل می‌شود: (score − 1) / 4 × 100
 *   - شاخص‌های اعتبار بیلد ۰۱۳ از همین‌مقیاس ۰..۱۰۰ مستقیم وارد می‌شوند
 *   - همه اجزاء با وزن خود ضرب و بر جمع وزن‌ها تقسیم می‌شوند (نرمال‌سازی خودکار)
 *
 * اگر هیچ جزئی موجود نباشد null برنمی‌گردد بلکه ۰ صادقانه نمایش داده می‌شود
 * (مقدار «امتیاز کافی ثبت نشده» با minRatingsToDisplay جدا کنترل می‌شود).
 */
export function computeOverallRating(
  inputs: OverallRatingInputs,
  weights: OverallRatingWeights,
): OverallRatingResult {
  type Part = { key: string; score: number; weight: number };
  const parts: Part[] = [];

  for (const [key, rawScore] of Object.entries(inputs.criteriaScores ?? {})) {
    const code = key.split(":")[0];
    const rawWeight = weights.criteriaWeights?.[code] ?? weights.criteriaWeights?.[key] ?? 1;
    const weight = Math.max(0, Number(rawWeight) || 0);
    const score0to100 = ((clampCriterionScore(rawScore) - RATING_MIN_SCORE) / (RATING_MAX_SCORE - RATING_MIN_SCORE)) * 100;
    parts.push({ key: `criteria:${key}`, score: score0to100, weight });
  }

  const trustWeights = weights.trustWeights ?? { punctuality: 0.4, satisfaction: 0.4, quality: 0.2 };
  const trustParts: Array<[TrustScoreKey, number]> = [
    ["punctuality", trustWeights.punctuality],
    ["satisfaction", trustWeights.satisfaction],
    ["quality", trustWeights.quality],
  ];
  for (const [key, weight] of trustParts) {
    /* کلید رجیستری («punctuality») به فیلد شاخص («punctualityScore») نگاشت می‌شود */
    const scoreField = `${key}Score` as keyof TrustScores;
    const value = inputs.trustScores?.[scoreField];
    if (value == null) continue;
    parts.push({ key: `trust:${key}`, score: clamp100(value), weight: Math.max(0, Number(weight) || 0) });
  }

  const usable = parts.filter((p) => p.weight > 0);
  if (usable.length === 0) {
    return { score100: 0, rating5: RATING_MIN_SCORE, normalizedWeights: {} };
  }
  const totalWeight = usable.reduce((sum, p) => sum + p.weight, 0);
  const score100 = usable.reduce((sum, p) => sum + p.score * p.weight, 0) / totalWeight;
  const normalizedWeights = Object.fromEntries(usable.map((p) => [p.key, p.weight / totalWeight]));
  const rating5 = RATING_MIN_SCORE + (score100 / 100) * (RATING_MAX_SCORE - RATING_MIN_SCORE);
  return {
    score100: Math.round(score100 * 10) / 10,
    rating5: Math.min(RATING_MAX_SCORE, Math.max(RATING_MIN_SCORE, rating5)),
    normalizedWeights,
  };
}

function clamp100(value: number): number {
  return Math.min(100, Math.max(0, Number(value) || 0));
}

/** توزیع امتیازها ۱ تا ۵ — خروجی عمومی صفحه پروفایل */
export function ratingDistribution(scores: readonly number[]): Record<1 | 2 | 3 | 4 | 5, number> {
  const dist: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const raw of scores) {
    const key = clampCriterionScore(raw) as 1 | 2 | 3 | 4 | 5;
    dist[key] += 1;
  }
  return dist;
}

/** درصد رضایت = سهم امتیازهای ۴ و ۵ ستاره از کل */
export function ratingSatisfactionPercent(scores: readonly number[]): number {
  if (scores.length === 0) return 0;
  const satisfied = scores.filter((s) => clampCriterionScore(s) >= 4).length;
  return Math.round((satisfied / scores.length) * 100);
}

/** وضعیت نمایش عمومی امتیاز بر اساس حداقل تعداد امتیاز — بدون عدد ساختگی */
export interface RatingDisplayGate {
  displayable: boolean;
  labelFa: string;
}

export function ratingDisplayGate(count: number, minRatingsToDisplay: number): RatingDisplayGate {
  if (count >= Math.max(1, minRatingsToDisplay)) {
    return { displayable: true, labelFa: "" };
  }
  return { displayable: false, labelFa: "امتیاز کافی ثبت نشده" };
}

/** برچسب «تنها X عدد باقی مانده» — وقتی تنظیمات اجازه دهد */
export function formatRemainingCountLabel(available: number): string {
  return `تنها ${toPersianDigits(available)} عدد باقی مانده`;
}

/** آیا امتیاز قابل ویرایش است؟ — داخل پنجره ویرایش توسط خود مشتری */
export function isRatingWithinEditWindow(ratingCreatedAt: Date, now: Date, editWindowHours: number): boolean {
  return now.getTime() - ratingCreatedAt.getTime() <= Math.max(0, editWindowHours) * 3_600_000;
}

/** آیا پنجره ثبت امتیاز برای سفارش باز است؟ — از زمان تکمیل سفارش */
export function isRatingWithinSubmitWindow(orderCompletedAt: Date, now: Date, submitWindowDays: number): boolean {
  return now.getTime() - orderCompletedAt.getTime() <= Math.max(0, submitWindowDays) * 86_400_000;
}

/** آیا پنجره پاسخ نصاب/فروشگاه باز است؟ — از زمان ثبت امتیاز */
export function isReplyWithinWindow(ratingCreatedAt: Date, now: Date, replyWindowDays: number): boolean {
  return now.getTime() - ratingCreatedAt.getTime() <= Math.max(0, replyWindowDays) * 86_400_000;
}

/** برچسب فارسی دلیل غیرفعال بودن دکمه امتیاز — پیام روشن به کاربر */
export function ratingDisabledReasonFa(reason: "NOT_COMPLETED" | "WINDOW_CLOSED" | "ALREADY_RATED" | "DISABLED"): string {
  switch (reason) {
    case "NOT_COMPLETED":
      return "امتیازدهی فقط پس از تکمیل و تسویه سفارش فعال می‌شود.";
    case "WINDOW_CLOSED":
      return "پنجره ثبت امتیاز این سفارش بسته شده است.";
    case "ALREADY_RATED":
      return "برای این سفارش قبلاً امتیاز ثبت کرده‌اید؛ داخل پنجره ویرایش قابل تغییر است.";
    case "DISABLED":
      return "امتیازدهی در حال حاضر غیرفعال است.";
  }
}
