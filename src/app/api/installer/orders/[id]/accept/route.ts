import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { appendOrderEvent, installerTrades } from "@/server/orders";
import { getSessionUser } from "@/server/session";

/**
 * POST /api/installer/orders/[id]/accept — پذیرش پایه سفارش توسط نصاب (بیلد 015).
 *
 * فقط سفارش AWAITING_INSTALLER قابل پذیرش است: سفارش اختصاصی خودش یا سفارش
 * عمومی (بدون نصاب) در شغل‌های فعال او. با پذیرش، installerId به نصاب تعلق
 * می‌گیرد و وضعیت INSTALLER_ACCEPTED می‌شود.
 *
 * رزرو صادقانه بیلد 016: قانون ۲ ساعته، پیشنهاد قیمت جایگزین و تقویم کاری
 * بعداً به همین مسیرها اضافه می‌شود.
 */
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "installer") {
    return NextResponse.json({ ok: false, error: "پذیرش سفارش فقط با حساب نصاب ممکن است." }, { status: 403 });
  }

  const { id } = await context.params;

  const profile = await db.installerProfile.findUnique({
    where: { userId: session.id },
    select: { id: true, fullName: true, mainTrade: true, secondaryTrades: true, status: true },
  });
  if (!profile) {
    return NextResponse.json({ ok: false, error: "پروفایل نصاب یافت نشد." }, { status: 404 });
  }

  const order = await db.order.findUnique({ where: { id } });
  if (!order) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد." }, { status: 404 });
  }

  const myTrades = installerTrades(profile.mainTrade, profile.secondaryTrades);
  const eligible =
    order.status === "AWAITING_INSTALLER" &&
    (order.installerId === session.id || (order.installerId === null && myTrades.includes(order.tradeCode)));
  if (!eligible) {
    return NextResponse.json(
      { ok: false, error: "این سفارش دیگر قابل پذیرش نیست (پذیرفته، لغو یا خارج از شغل شماست)." },
      { status: 400 },
    );
  }

  const updated = await db.order.update({
    where: { id: order.id },
    data: {
      status: "INSTALLER_ACCEPTED",
      installerId: session.id,
      acceptedAt: new Date(),
    },
  });

  await appendOrderEvent({
    orderId: order.id,
    fromStatus: order.status,
    toStatus: "INSTALLER_ACCEPTED",
    actorId: session.id,
    actorName: profile.fullName || session.displayName,
    actorRole: session.role,
    note: "نصاب سفارش را پذیرفت — پرداخت امانی و باز شدن آدرس در بیلد 016",
  });

  await writeAudit({
    actorId: session.id,
    actorName: profile.fullName || session.displayName,
    actorRole: session.role,
    action: "ORDER_ACCEPTED",
    entityType: "Order",
    entityId: order.id,
    details: { orderNumber: order.orderNumber },
  });

  return NextResponse.json({ ok: true, status: updated.status });
}
