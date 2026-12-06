import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import { consumeRateLimit } from "@/server/rate-limit";
import { isRatingWithinEditWindow } from "@shared/rating";
import { loadPlatformSettings } from "@/server/installer-view";
import {
  overallScoreOf,
  recomputeTargetAggregates,
  validateCriteriaInput,
  auditRatingAction,
} from "@/server/ratings";

/**
 * PATCH /api/ratings/[id] — ویرایش امتیاز توسط مشتری، فقط داخل پنجره ویرایش
 * (rating.editWindowHours از ثبت)؛ بعد از آن فقط ادمین. ویرایش دوباره تجمیع
 * هدف را همان‌جا بازمحاسبه می‌کند + Audit RATING_UPDATED.
 */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای ویرایش امتیاز باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "ویرایش امتیاز فقط با حساب مشتری فعال است." }, { status: 403 });
  }
  if (!consumeRateLimit(`rating-edit:${session.id}`, 20, 86_400_000)) {
    return NextResponse.json(
      { ok: false, error: "سقف ویرایش امتیاز روزانه پر شده است؛ لطفاً بعداً تلاش کنید." },
      { status: 429 },
    );
  }

  const { id } = await context.params;
  const rating = await db.rating.findUnique({
    where: { id },
    select: {
      id: true,
      orderId: true,
      raterUserId: true,
      orderType: true,
      targetUserId: true,
      targetShopId: true,
      targetProductId: true,
      status: true,
      createdAt: true,
    },
  });
  if (!rating || rating.raterUserId !== session.id) {
    return NextResponse.json({ ok: false, error: "امتیاز یافت نشد." }, { status: 404 });
  }
  if (rating.status === "REMOVED") {
    return NextResponse.json({ ok: false, error: "این امتیاز حذف شده است." }, { status: 409 });
  }

  const settings = await loadPlatformSettings();
  if (!isRatingWithinEditWindow(rating.createdAt, new Date(), settings.rating.editWindowHours)) {
    return NextResponse.json(
      { ok: false, error: "پنجره ویرایش امتیاز بسته شده است؛ پس از آن فقط ادمین می‌تواند تغییر دهد." },
      { status: 422 },
    );
  }

  let body: { criteriaScores?: Record<string, unknown>; comment?: string; isAnonymous?: boolean };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const targetType = rating.targetShopId ? "SHOP" : rating.targetProductId ? "PRODUCT" : "INSTALLER";
  const validation = validateCriteriaInput(body.criteriaScores ?? {}, targetType);
  if (!validation.ok) {
    return NextResponse.json({ ok: false, error: validation.error }, { status: 422 });
  }
  const comment = String(body.comment ?? "").trim().slice(0, settings.rating.commentMaxLength);
  const isAnonymous = settings.rating.isAnonymousAllowed ? Boolean(body.isAnonymous) : false;
  const overallScore = await overallScoreOf(validation.scores);

  await db.$transaction(async (tx) => {
    await tx.rating.update({
      where: { id: rating.id },
      data: {
        criteriaScores: JSON.stringify(validation.scores),
        overallScore,
        comment: comment || null,
        isAnonymous,
      },
    });
    if (rating.targetUserId) await recomputeTargetAggregates("INSTALLER", rating.targetUserId, tx);
    if (rating.targetShopId) await recomputeTargetAggregates("SHOP", rating.targetShopId, tx);
    if (rating.targetProductId) await recomputeTargetAggregates("PRODUCT", rating.targetProductId, tx);
  });

  await auditRatingAction("RATING_UPDATED", { id: session.id, name: session.displayName, role: session.role }, rating.id, {
    orderId: rating.orderId,
    overallScore,
    isAnonymous,
  });

  return NextResponse.json({ ok: true, overallScore });
}
