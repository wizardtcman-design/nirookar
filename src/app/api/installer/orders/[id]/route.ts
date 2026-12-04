import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { installerTrades, serializeOrderDetail } from "@/server/orders";
import { getSessionUser } from "@/server/session";

/**
 * GET /api/installer/orders/[id] — جزئیات سفارش در کارتابل نصاب (بیلد 015).
 *
 * ⚠️ قفل امنیتی طبق دستور مالک: آدرس و شماره تماس مشتری تا پرداخت امانی
 * (بیلد 016) در پاسخ این مسیر هرگز ارسال نمی‌شود — سرور رشته قفل صادقانه
 * جایگزین می‌کند. پس از بیلد 016 همین مسیر با باز شدن قفل ادامه می‌دهد.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "installer") {
    return NextResponse.json({ ok: false, error: "این بخش فقط برای حساب نصاب فعال است." }, { status: 403 });
  }

  const { id } = await context.params;

  const profile = await db.installerProfile.findUnique({
    where: { userId: session.id },
    select: { mainTrade: true, secondaryTrades: true },
  });
  if (!profile) {
    return NextResponse.json({ ok: false, error: "پروفایل نصاب یافت نشد." }, { status: 404 });
  }

  const order = await db.order.findUnique({
    where: { id },
    include: {
      customer: { select: { displayName: true, phone: true } },
      events: true,
    },
  });
  if (!order) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد." }, { status: 404 });
  }

  // دسترسی: نصابِ اختصاصی سفارش یا نصابی که سفارش عمومی در شغل اوست
  const myTrades = installerTrades(profile.mainTrade, profile.secondaryTrades);
  const canView =
    order.installerId === session.id ||
    (order.installerId === null && myTrades.includes(order.tradeCode));
  if (!canView) {
    return NextResponse.json({ ok: false, error: "این سفارش در کارتابل شما نیست." }, { status: 403 });
  }

  const detail = serializeOrderDetail(
    {
      ...order,
      installer: { displayName: session.displayName, fullName: null },
    },
    "installer",
  );

  const canAct = order.status === "AWAITING_INSTALLER";

  return NextResponse.json({
    ok: true,
    order: detail,
    myTrades,
    canAccept: canAct,
    canReject: canAct,
  });
}
