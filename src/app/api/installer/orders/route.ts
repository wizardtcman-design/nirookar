import { NextResponse } from "next/server";
import { isOrderActiveStatus } from "@shared/order-core";
import { db } from "@/lib/db";
import { installerTrades, serializeOrderCard } from "@/server/orders";
import { getSessionUser } from "@/server/session";

/**
 * GET /api/installer/orders — کارتابل پایه نصاب (بیلد 015 — دستور مالک).
 *
 * awaiting: سفارش‌های AWAITING_INSTALLER — هم اختصاصی خودش و هم سفارش‌های
 * عمومی (بدون نصاب) که شغلشان با شغل‌های فعال نصاب یکی است (فقط ۴ شغل فعال).
 * ongoing: سفارش‌های پذیرفته‌شده و در جریان خودش.
 * history: انجام‌شده/لغو‌شده خودش.
 *
 * ⚠️ قفل ضد تبانی: آدرس و شماره تماس مشتری در هیچ‌کدام از این کارت‌ها نیست —
 * «🔒 پس از پرداخت امانی باز می‌شود» (بیلد 016).
 */
export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "installer") {
    return NextResponse.json({ ok: false, error: "کارتابل سفارش‌ها فقط برای حساب نصاب فعال است." }, { status: 403 });
  }

  const profile = await db.installerProfile.findUnique({
    where: { userId: session.id },
    select: { id: true, mainTrade: true, secondaryTrades: true, status: true },
  });
  if (!profile) {
    return NextResponse.json({ ok: false, error: "پروفایل نصاب یافت نشد." }, { status: 404 });
  }

  const myTrades = installerTrades(profile.mainTrade, profile.secondaryTrades);

  const [awaitingRows, myRows] = await Promise.all([
    db.order.findMany({
      where: {
        status: "AWAITING_INSTALLER",
        OR: [{ installerId: session.id }, { installerId: null, tradeCode: { in: myTrades } }],
      },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { customer: { select: { displayName: true } } },
    }),
    db.order.findMany({
      where: { installerId: session.id, status: { not: "AWAITING_INSTALLER" } },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: { customer: { select: { displayName: true } } },
    }),
  ]);

  const serializeAll = (rows: typeof awaitingRows) =>
    rows.map((order) => serializeOrderCard({ ...order }, "installer"));

  const ongoing = serializeAll(myRows.filter((order) => isOrderActiveStatus(order.status)));
  const history = serializeAll(myRows.filter((order) => !isOrderActiveStatus(order.status)));

  return NextResponse.json({
    ok: true,
    awaiting: serializeAll(awaitingRows),
    ongoing,
    history,
    myTrades,
  });
}
