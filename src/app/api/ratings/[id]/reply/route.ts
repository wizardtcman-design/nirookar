import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import { isReplyWithinWindow } from "@shared/rating";
import { loadPlatformSettings } from "@/server/installer-view";
import { notify } from "@/server/escrow";
import { auditRatingAction } from "@/server/ratings";

/**
 * POST /api/ratings/[id]/reply — پاسخ نصاب/فروشگاه به امتیاز (بیلد 025).
 * فقط هدف امتیاز؛ فقط یک‌بار؛ فقط داخل پنجره replyWindowDays؛ پاسخ دوم رد می‌شود.
 * ویرایش/حذف پاسخ در این نسخه وجود ندارد (قانون فقط-افزودنی متن پاسخ).
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای پاسخ باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "installer" && session.role !== "shop") {
    return NextResponse.json({ ok: false, error: "پاسخ به امتیاز فقط برای نصاب و فروشگاه فعال است." }, { status: 403 });
  }

  const { id } = await context.params;
  const rating = await db.rating.findUnique({
    where: { id },
    select: {
      id: true,
      orderId: true,
      order: { select: { orderNumber: true } },
      raterUserId: true,
      targetUserId: true,
      targetShopId: true,
      replyBody: true,
      repliedAt: true,
      status: true,
      createdAt: true,
    },
  });
  if (!rating) {
    return NextResponse.json({ ok: false, error: "امتیاز یافت نشد." }, { status: 404 });
  }

  /* فقط هدف امتیاز اجازه پاسخ دارد */
  const isTarget = (session.role === "installer" && rating.targetUserId === session.id) || (session.role === "shop" && rating.targetShopId === session.id);
  if (!isTarget) {
    return NextResponse.json({ ok: false, error: "پاسخ فقط برای هدف امتیاز امکان‌پذیر است." }, { status: 403 });
  }
  if (rating.replyBody || rating.repliedAt) {
    return NextResponse.json({ ok: false, error: "پاسخ قبلاً ثبت شده است — پاسخ دوم پذیرفته نمی‌شود." }, { status: 409 });
  }

  const settings = await loadPlatformSettings();
  if (!isReplyWithinWindow(rating.createdAt, new Date(), settings.rating.replyWindowDays)) {
    return NextResponse.json(
      { ok: false, error: `پنجره پاسخ (${settings.rating.replyWindowDays.toLocaleString("fa-IR")} روز) بسته شده است.` },
      { status: 422 },
    );
  }

  let body: { body?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }
  const replyBody = String(body.body ?? "").trim().slice(0, 1000);
  if (replyBody.length < 2) {
    return NextResponse.json({ ok: false, error: "متن پاسخ را وارد کنید." }, { status: 422 });
  }

  await db.rating.update({
    where: { id: rating.id },
    data: { replyBody, repliedAt: new Date() },
  });

  await auditRatingAction("RATING_REPLIED", { id: session.id, name: session.displayName, role: session.role }, rating.id, {
    orderId: rating.orderId,
    replyLength: replyBody.length,
  });

  /* اعلان به مشتری امتیازدهنده */
  await notify({
    userId: rating.raterUserId,
    role: "customer",
    type: "RATING_REPLIED",
    title: "پاسخ به امتیاز شما ثبت شد",
    body: `پاسخ ${session.displayName} به امتیاز سفارش ${rating.order.orderNumber} ثبت شد.`,
    relatedOrderId: rating.orderId,
  });

  return NextResponse.json({ ok: true });
}
