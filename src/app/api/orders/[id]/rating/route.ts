import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import { consumeRateLimit } from "@/server/rate-limit";
import { notify } from "@/server/escrow";
import { loadPlatformSettings } from "@/server/installer-view";
import {
  getRatingEligibility,
  overallScoreOf,
  recomputeTargetAggregates,
  resolveRatingTargets,
  validateCriteriaInput,
  auditRatingAction,
} from "@/server/ratings";

/**
 * POST /api/orders/[id]/rating — ثبت امتیاز چندمعیاره مشتری (بیلد 025).
 *
 * فقط مشتری مالک سفارش؛ فقط سفارش COMPLETED با escrow RELEASED؛ داخل پنجره
 * ثبت؛ یک امتیاز به‌ازای هر سفارش (409 برای تکراری، 422 خارج از پنجره).
 * بعد از ثبت، تجمیع هدف در همان تراکنش بازمحاسبه می‌شود + Audit RATING_CREATED.
 * سقف نرخ: ثبت امتیاز ۲۰ در روز (زیربنای ضد سوءاستفاده) با پیام 429 فارسی.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای ثبت امتیاز باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "امتیازدهی فقط با حساب مشتری فعال است." }, { status: 403 });
  }

  /* سقف نرخ ثبت امتیاز — ضد اسپم */
  if (!consumeRateLimit(`rating:${session.id}`, 20, 86_400_000)) {
    return NextResponse.json(
      { ok: false, error: "سقف ثبت امتیاز روزانه پر شده است؛ لطفاً فردا دوباره تلاش کنید." },
      { status: 429 },
    );
  }

  const { id } = await context.params;

  const eligibility = await getRatingEligibility(id, session.id);
  if (!eligibility.eligible) {
    const status = eligibility.reason === "ALREADY_RATED" ? 409 : eligibility.reason === "NOT_OWNER" ? 403 : 422;
    return NextResponse.json({ ok: false, error: eligibility.messageFa, alreadyRated: eligibility.alreadyRated }, { status });
  }

  let body: { criteriaScores?: Record<string, unknown>; comment?: string; isAnonymous?: boolean };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const settings = await loadPlatformSettings();
  const order = await db.order.findUnique({
    where: { id },
    select: {
      id: true,
      orderNumber: true,
      orderType: true,
      serviceKind: true,
      installerId: true,
      shopId: true,
      items: { select: { productId: true }, take: 1, orderBy: { createdAt: "asc" } },
    },
  });
  if (!order) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد." }, { status: 404 });
  }

  /* بیلد 027 — سفارش حمل معیارهای TRANSPORT دارد (وقت‌شناسی/سلامت بار/رضایت کلی) */
  const targetType =
    order.orderType === "PRODUCT"
      ? (order.shopId ? "SHOP" : "PRODUCT")
      : order.serviceKind === "TRANSPORT"
        ? ("TRANSPORT" as const)
        : ("INSTALLER" as const);
  const validation = validateCriteriaInput(body.criteriaScores ?? {}, targetType);
  if (!validation.ok) {
    return NextResponse.json({ ok: false, error: validation.error }, { status: 422 });
  }

  const comment = String(body.comment ?? "").trim().slice(0, settings.rating.commentMaxLength);
  const isAnonymous = settings.rating.isAnonymousAllowed ? Boolean(body.isAnonymous) : false;
  const overallScore = await overallScoreOf(validation.scores);

  const targets = resolveRatingTargets({
    orderType: order.orderType,
    installerId: order.installerId,
    shopId: order.shopId,
    items: order.items.filter((item): item is { productId: string } => item.productId != null),
  });

  const rating = await db.$transaction(async (tx) => {
    const created = await tx.rating.create({
      data: {
        orderId: order.id,
        orderType: order.orderType,
        raterUserId: session.id,
        raterRole: "CUSTOMER",
        targetUserId: targets.targetUserId,
        targetShopId: targets.targetShopId,
        targetProductId: targets.targetProductId,
        criteriaScores: JSON.stringify(validation.scores),
        overallScore,
        comment: comment || null,
        isAnonymous,
        status: "ACTIVE",
      },
    });

    /* بازمحاسبه تجمیعی در همان تراکنش */
    if (order.orderType === "PRODUCT") {
      if (targets.targetShopId) await recomputeTargetAggregates("SHOP", targets.targetShopId, tx);
      if (targets.targetProductId) await recomputeTargetAggregates("PRODUCT", targets.targetProductId, tx);
    } else if (targets.targetUserId) {
      await recomputeTargetAggregates("INSTALLER", targets.targetUserId, tx);
    }
    return created;
  });

  await auditRatingAction("RATING_CREATED", { id: session.id, name: session.displayName, role: session.role }, rating.id, {
    orderId: order.id,
    overallScore,
    isAnonymous,
    targetType,
  });

  /* اعلان دریافت امتیاز به هدف — بدون افشای هویت ناشناس */
  const targetUserId = targets.targetUserId ?? targets.targetShopId;
  if (targetUserId) {
    const target = await db.user.findUnique({ where: { id: targetUserId }, select: { role: true } });
    await notify({
      userId: targetUserId,
      role: target?.role ?? "customer",
      type: "RATING_RECEIVED",
      title: "امتیاز جدید دریافت کردید",
      body: `برای سفارش ${order.orderNumber} امتیاز ${overallScore.toLocaleString("fa-IR")} از ۵ ثبت شد.`,
      relatedOrderId: order.id,
    });
  }

  return NextResponse.json({ ok: true, ratingId: rating.id, overallScore }, { status: 201 });
}
