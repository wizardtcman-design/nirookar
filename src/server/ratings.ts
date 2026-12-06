/**
 * هسته سرور امتیازدهی چندمعیاره — بیلد 025.
 *
 * - صلاحیت امتیازدهی: فقط مشتری، فقط سفارش COMPLETED با escrow RELEASED،
 *   یک امتیاز به‌ازای هر سفارش، داخل پنجره ثبت (از تنظیمات).
 * - بازمحاسبه تجمیعی (recomputeTargetAggregates) — idempotent؛ پس از هر
 *   ثبت/ویرایش/مخفی‌سازی/بازگردانی صدا زده می‌شود و از endpoint ادمین هم
 *   قابل فراخوانی است.
 * - یادآوری یک‌بار (lazy sweep) پس از rating.reminderAfterDays.
 * - هیچ عددی هاردکد نیست؛ همه پنجره‌ها از PlatformSettings.rating خوانده می‌شوند.
 */

import type { PrismaClient } from "@prisma/client";
import { db } from "@/lib/db";
import {
  computeCriteriaOverall,
  computeOverallRating,
  getActiveCriteria,
  isRatingWithinSubmitWindow,
  ratingDisabledReasonFa,
  RATING_CRITERIA_REGISTRY,
  type RatingTargetType,
} from "@shared/rating";
import { loadPlatformSettings } from "@/server/installer-view";
import { writeAudit } from "@/server/audit";
import { notify } from "@/server/escrow";

type PrismaTx = PrismaClient | Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

/* ─────────── صلاحیت امتیازدهی ─────────── */

export interface RatingEligibility {
  eligible: boolean;
  /** دلیل غیرفعال بودن — برای پیام فارسی دقیق */
  reason: "NOT_COMPLETED" | "WINDOW_CLOSED" | "ALREADY_RATED" | "DISABLED" | "NOT_OWNER" | null;
  messageFa: string | null;
  alreadyRated: boolean;
}

/**
 * بررسی صلاحیت امتیازدهی مشتری روی یک سفارش.
 * صادقانه و کامل: مالکیت، وضعیت، امانی، پنجره، تکراری و کلید سراسری.
 */
export async function getRatingEligibility(orderId: string, customerId: string): Promise<RatingEligibility> {
  const settings = await loadPlatformSettings();
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      customerId: true,
      status: true,
      escrowStatus: true,
      completedAt: true,
      orderType: true,
    },
  });
  if (!order) {
    return { eligible: false, reason: "NOT_COMPLETED", messageFa: "سفارش یافت نشد.", alreadyRated: false };
  }
  if (order.customerId !== customerId) {
    return {
      eligible: false,
      reason: "NOT_OWNER",
      messageFa: "امتیازدهی فقط برای سفارش خودتان امکان‌پذیر است.",
      alreadyRated: false,
    };
  }
  if (!settings.rating.enabled) {
    return {
      eligible: false,
      reason: "DISABLED",
      messageFa: ratingDisabledReasonFa("DISABLED"),
      alreadyRated: false,
    };
  }
  const existing = await db.rating.findUnique({
    where: { orderId_raterRole: { orderId, raterRole: "CUSTOMER" } },
    select: { id: true },
  });
  if (order.status !== "COMPLETED" || order.escrowStatus !== "RELEASED" || !order.completedAt) {
    return {
      eligible: false,
      reason: "NOT_COMPLETED",
      messageFa: ratingDisabledReasonFa("NOT_COMPLETED"),
      alreadyRated: Boolean(existing),
    };
  }
  if (existing) {
    return {
      eligible: false,
      reason: "ALREADY_RATED",
      messageFa: ratingDisabledReasonFa("ALREADY_RATED"),
      alreadyRated: true,
    };
  }
  if (!isRatingWithinSubmitWindow(order.completedAt, new Date(), settings.rating.submitWindowDays)) {
    return {
      eligible: false,
      reason: "WINDOW_CLOSED",
      messageFa: ratingDisabledReasonFa("WINDOW_CLOSED"),
      alreadyRated: false,
    };
  }
  return { eligible: true, reason: null, messageFa: null, alreadyRated: false };
}

/* ─────────── اهداف امتیاز ─────────── */

export interface RatingTargets {
  targetUserId: string | null;
  targetShopId: string | null;
  targetProductId: string | null;
}

/**
 * تعیین هدف امتیاز از سفارش — خدمت → نصاب؛ محصول → فروشگاه + اولین قلم.
 * تابع خالص روی ردیف سفارش؛ در هر ثبت/بازمحاسبه یکسان استفاده می‌شود.
 */
export function resolveRatingTargets(order: {
  orderType: string;
  installerId: string | null;
  shopId: string | null;
  items?: Array<{ productId: string }>;
}): RatingTargets {
  if (order.orderType === "PRODUCT") {
    return {
      targetUserId: null,
      targetShopId: order.shopId,
      targetProductId: order.items?.[0]?.productId ?? null,
    };
  }
  return { targetUserId: order.installerId, targetShopId: null, targetProductId: null };
}

/* ─────────── بازمحاسبه تجمیعی ─────────── */

export type RecomputeTargetType = RatingTargetType;

export interface RecomputeResult {
  recomputed: boolean;
  ratingCount: number;
  ratingAverage: number | null;
  reason: string | null;
}

function criteriaAveragesFromRatings(
  ratings: Array<{ criteriaScores: string }>,
): Record<string, number> {
  const sums: Record<string, { total: number; count: number }> = {};
  for (const rating of ratings) {
    let scores: Record<string, number> = {};
    try {
      scores = JSON.parse(rating.criteriaScores) as Record<string, number>;
    } catch {
      continue;
    }
    for (const [code, score] of Object.entries(scores)) {
      sums[code] = sums[code] ?? { total: 0, count: 0 };
      sums[code].total += Number(score) || 0;
      sums[code].count += 1;
    }
  }
  return Object.fromEntries(
    Object.entries(sums).map(([code, agg]) => [code, agg.count > 0 ? agg.total / agg.count : 0]),
  );
}

/**
 * بازمحاسبه تجمیعی هدف — idempotent و قابل فراخوانی از endpoint ادمین.
 *
 *  - نصاب: ratingAverage/ratingCount + ستاره نمایشی ترکیبی (فرمول مشترک
 *    computeOverallRating با وزن معیارها + وزن‌های بیلد ۰۱۳) + به‌روزرسانی
 *    شاخص‌های اعتبار (خوش‌قولی/رضایت/کیفیت) از میانگین معیارهای هم‌نام.
 *  - فروشگاه/محصول: ratingAverage/ratingCount.
 *
 * اگر هیچ امتیاز فعالی وجود ندارد، مقادیر قبلی حفظ می‌شوند (هیچ داده‌ای
 * ساختگی نمی‌شود؛ صادقانه دست‌نخورده).
 */
export async function recomputeTargetAggregates(
  targetType: RecomputeTargetType,
  targetId: string,
  tx?: PrismaTx,
): Promise<RecomputeResult> {
  const client = (tx ?? db) as PrismaClient;
  const where =
    targetType === "INSTALLER"
      ? { targetUserId: targetId }
      : targetType === "SHOP"
        ? { targetShopId: targetId }
        : { targetProductId: targetId };

  const rows = await client.rating.findMany({
    where: { ...where, status: "ACTIVE" },
    select: { id: true, overallScore: true, criteriaScores: true },
  });

  const count = rows.length;
  const settings = await loadPlatformSettings();

  if (count === 0) {
    return { recomputed: false, ratingCount: 0, ratingAverage: null, reason: "NO_ACTIVE_RATINGS" };
  }

  /* بازمحاسبه overallScore هر امتیاز از امتیاز معیارها با وزن‌های زنده ادمین —
     پس از تغییر وزن‌ها، مقدار ذخیره‌شده هر ردیف هم با فرمول جدید به‌روز می‌شود (idempotent). */
  let ratings: Array<{ overallScore: number; criteriaScores: string }> = [];
  for (const row of rows) {
    let scores: Record<string, number> = {};
    try {
      scores = JSON.parse(row.criteriaScores) as Record<string, number>;
    } catch {
      scores = {};
    }
    const newOverall = Math.round(computeCriteriaOverall(scores, settings.rating.criteriaWeights) * 100) / 100;
    if (Math.abs(newOverall - row.overallScore) > 0.004) {
      await client.rating.update({ where: { id: row.id }, data: { overallScore: newOverall } });
    }
    ratings.push({ overallScore: newOverall, criteriaScores: row.criteriaScores });
  }

  const average = ratings.reduce((sum, r) => sum + r.overallScore, 0) / count;
  const roundedAverage = Math.round(average * 100) / 100;
  const criteriaAverages = criteriaAveragesFromRatings(ratings);

  if (targetType === "INSTALLER") {
    const profile = await client.installerProfile.findUnique({ where: { userId: targetId } });
    if (!profile) {
      return { recomputed: false, ratingCount: count, ratingAverage: roundedAverage, reason: "PROFILE_NOT_FOUND" };
    }

    /* شاخص‌های اعتبار — از میانگین معیارهای هم‌نام (۱..۵ → مقیاس ۰..۱۰۰)؛
       معیار غیرفعال/غایب → مقدار قبلی حفظ می‌شود (بدون بازنویسی ساختگی). */
    const scale = (value: number) => Math.round(((value - 1) / 4) * 100);
    const nextPunctuality = criteriaAverages.punctuality != null ? scale(criteriaAverages.punctuality) : profile.punctualityScore;
    const nextSatisfaction = criteriaAverages.satisfaction != null ? scale(criteriaAverages.satisfaction) : profile.satisfactionScore;
    const nextQuality = criteriaAverages.quality != null ? scale(criteriaAverages.quality) : profile.qualityScore;

    /* ستاره نمایشی — ترکیب وزنی معیارها و شاخص‌های اعتبار بیلد ۰۱۳ (فرمول مشترک) */
    const combined = computeOverallRating(
      {
        criteriaScores: criteriaAverages,
        trustScores: {
          punctualityScore: nextPunctuality ?? undefined,
          satisfactionScore: nextSatisfaction ?? undefined,
          qualityScore: nextQuality ?? undefined,
        },
      },
      { criteriaWeights: settings.rating.criteriaWeights, trustWeights: settings.ratingWeights },
    );

    await client.installerProfile.update({
      where: { userId: targetId },
      data: {
        ratingAverage: roundedAverage,
        ratingCount: count,
        punctualityScore: nextPunctuality,
        satisfactionScore: nextSatisfaction,
        qualityScore: nextQuality,
        rating: Math.round(combined.rating5 * 10) / 10,
      },
    });
    return { recomputed: true, ratingCount: count, ratingAverage: roundedAverage, reason: null };
  }

  if (targetType === "SHOP") {
    const profile = await client.shopProfile.findUnique({ where: { userId: targetId } });
    if (!profile) {
      return { recomputed: false, ratingCount: count, ratingAverage: roundedAverage, reason: "PROFILE_NOT_FOUND" };
    }
    await client.shopProfile.update({
      where: { userId: targetId },
      data: {
        ratingAverage: roundedAverage,
        ratingCount: count,
      },
    });
    return { recomputed: true, ratingCount: count, ratingAverage: roundedAverage, reason: null };
  }

  /* PRODUCT */
  const product = await client.product.findUnique({ where: { id: targetId } });
  if (!product) {
    return { recomputed: false, ratingCount: count, ratingAverage: roundedAverage, reason: "PRODUCT_NOT_FOUND" };
  }
  await client.product.update({
    where: { id: targetId },
    data: { ratingAverage: roundedAverage, ratingCount: count },
  });
  return { recomputed: true, ratingCount: count, ratingAverage: roundedAverage, reason: null };
}

/* ─────────── معیارهای فعال برای فرم ─────────── */

/** معیارهای فعال هدف — با رونویسی ادمین از رجیستری مشترک */
export function activeCriteriaFor(target: RatingTargetType) {
  return getActiveCriteria(target);
}

/** اعتبارسنجی ورودی امتیاز — حداقل یک معیار فعال امتیاز گرفته باشد */
export function validateCriteriaInput(
  input: Record<string, unknown>,
  target: RatingTargetType,
): { ok: boolean; error: string | null; scores: Record<string, number> } {
  const active = activeCriteriaFor(target);
  const scores: Record<string, number> = {};
  for (const [key, value] of Object.entries(input)) {
    // کلیدها می‌توانند «code» یا «code:appliesTo» باشند — هر دو پذیرفته می‌شود
    const bare = key.split(":")[0];
    const matched = active.find((c) => c.code === bare || `${c.code}:${c.appliesTo}` === key);
    if (!matched) continue;
    const numeric = Math.round(Number(value));
    if (!Number.isFinite(numeric) || numeric < 1 || numeric > 5) continue;
    scores[`${matched.code}:${matched.appliesTo}`] = numeric;
  }
  if (Object.keys(scores).length === 0) {
    return { ok: false, error: "حداقل یک معیار فعال باید امتیاز بگیرد.", scores: {} };
  }
  return { ok: true, error: null, scores };
}

/** محاسبه overallScore از امتیاز معیارها — فرمول مشترک هسته با وزن‌های تنظیمات */
export async function overallScoreOf(scores: Record<string, number>): Promise<number> {
  const settings = await loadPlatformSettings();
  return Math.round(computeCriteriaOverall(scores, settings.rating.criteriaWeights) * 100) / 100;
}

/** اعلان یادآوری امتیاز — یک‌بار پس از reminderAfterDays (lazy sweep) */
export async function sweepRatingReminders(): Promise<number> {
  const settings = await loadPlatformSettings();
  if (!settings.rating.enabled || settings.rating.reminderAfterDays <= 0) return 0;

  const reminderBefore = new Date(Date.now() - settings.rating.reminderAfterDays * 86_400_000);
  const submitWindowCutoff = new Date(Date.now() - settings.rating.submitWindowDays * 86_400_000);

  const pending = await db.order.findMany({
    where: {
      status: "COMPLETED",
      escrowStatus: "RELEASED",
      completedAt: { lte: reminderBefore, gte: submitWindowCutoff },
      ratings: { none: { raterRole: "CUSTOMER" } },
    },
    select: {
      id: true,
      orderNumber: true,
      customerId: true,
      customer: { select: { role: true } },
    },
    take: 50,
  });

  let sent = 0;
  for (const order of pending) {
    const alreadyNotified = await db.notification.findFirst({
      where: { userId: order.customerId, type: "RATING_REMINDER", relatedOrderId: order.id },
      select: { id: true },
    });
    if (alreadyNotified) continue;
    await notify({
      userId: order.customerId,
      role: order.customer?.role ?? "customer",
      type: "RATING_REMINDER",
      title: "تجربه‌تان چطور بود؟",
      body: `برای سفارش ${order.orderNumber} امتیاز ثبت نکرده‌اید؛ تجربه شما به بهتر شدن نیروکار کمک می‌کند.`,
      relatedOrderId: order.id,
    });
    sent += 1;
  }
  return sent;
}

/** خروجی عمومی امتیاز — بدون شماره/آدرس/شناسه؛ ناشناس کامل */
export interface PublicRatingView {
  id: string;
  overallScore: number;
  criteriaScores: Record<string, number>;
  comment: string | null;
  isAnonymous: boolean;
  /** نام نمایشی — ناشناس = «کاربر ناشناس»؛ هرگز شماره/آدرس/شناسه */
  raterDisplayName: string;
  replyBody: string | null;
  repliedAt: string | null;
  createdAt: string;
  orderNumber: string;
}

/** سریال‌سازی عمومی ردیف امتیاز — قانون افشا: هیچ شناسه/تماسی خارج نمی‌شود */
export function serializePublicRating(rating: {
  id: string;
  overallScore: number;
  criteriaScores: string;
  comment: string | null;
  isAnonymous: boolean;
  rater: { displayName: string } | null;
  replyBody: string | null;
  repliedAt: Date | null;
  createdAt: Date;
  order: { orderNumber: string };
}): PublicRatingView {
  let scores: Record<string, number> = {};
  try {
    scores = JSON.parse(rating.criteriaScores) as Record<string, number>;
  } catch {
    scores = {};
  }
  return {
    id: rating.id,
    overallScore: rating.overallScore,
    criteriaScores: scores,
    comment: rating.comment,
    isAnonymous: rating.isAnonymous,
    raterDisplayName: rating.isAnonymous ? "کاربر ناشناس" : (rating.rater?.displayName ?? "کاربر"),
    replyBody: rating.replyBody,
    repliedAt: rating.repliedAt ? rating.repliedAt.toISOString() : null,
    createdAt: rating.createdAt.toISOString(),
    orderNumber: rating.order.orderNumber,
  };
}

/** برچسب معیار از رجیستری — برای نمایش تفکیک معیارها در UI */
export function criterionLabelFa(code: string): string {
  return RATING_CRITERIA_REGISTRY.find((c) => c.code === code)?.labelFa ?? code;
}

/** Audit helper استاندارد بیلد 025 */
export async function auditRatingAction(
  action: string,
  actor: { id: string; name: string; role: string },
  ratingId: string,
  details: Record<string, unknown>,
): Promise<void> {
  await writeAudit({
    actorId: actor.id,
    actorName: actor.name,
    actorRole: actor.role,
    action,
    entityType: "Rating",
    entityId: ratingId,
    details,
  });
}
