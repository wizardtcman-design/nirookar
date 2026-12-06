import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { appendOrderEvent, installerTrades } from "@/server/orders";
import { getSessionUser } from "@/server/session";
import { forbidTransportOnInstallerRoutes } from "@/server/provider-guard";

/**
 * POST /api/installer/orders/[id]/reject — رد پایه سفارش توسط نصاب (بیلد 015).
 *
 * پایه و صادقانه: رد سفارش AWAITING_INSTALLER آن را لغو می‌کند (cancelBy=installer)
 * تا در کارتابل مشتری با دلیل شفاف دیده شود. بازگرداندن سفارش به صف دیگر نصاب‌ها
 * و «پیشنهاد قیمت جایگزین» در بیلد 016 پیاده شد (این فایل پایه باقی است).
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "installer") {
    return NextResponse.json({ ok: false, error: "رد سفارش فقط با حساب نصاب ممکن است." }, { status: 403 });
  }
  /* بیلد 026 — وانت بار پنل مستقل خودش را دارد (بیلد 027) */
  const transportBlock = await forbidTransportOnInstallerRoutes(session);
  if (transportBlock) return transportBlock;


  const { id } = await context.params;

  let body: { reason?: string } = {};
  try {
    body = (await request.json()) as { reason?: string };
  } catch {
    body = {};
  }
  const reason = String(body.reason ?? "").trim().slice(0, 300) || "نصاب این سفارش را رد کرد";

  const profile = await db.installerProfile.findUnique({
    where: { userId: session.id },
    select: { fullName: true, mainTrade: true, secondaryTrades: true },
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
    (order.installerId === session.id || (order.installerId === null && order.tradeCode !== null && myTrades.includes(order.tradeCode)));
  if (!eligible) {
    return NextResponse.json({ ok: false, error: "این سفارش دیگر در کارتابل شما قابل رد نیست." }, { status: 400 });
  }

  const updated = await db.order.update({
    where: { id: order.id },
    data: {
      status: "CANCELLED",
      cancelReason: reason,
      cancelBy: "installer",
    },
  });

  await appendOrderEvent({
    orderId: order.id,
    fromStatus: order.status,
    toStatus: "CANCELLED",
    actorId: session.id,
    actorName: profile.fullName || session.displayName,
    actorRole: session.role,
    note: `نصاب سفارش را رد کرد — ${reason}`,
  });

  await writeAudit({
    actorId: session.id,
    actorName: profile.fullName || session.displayName,
    actorRole: session.role,
    action: "ORDER_REJECTED",
    entityType: "Order",
    entityId: order.id,
    details: { orderNumber: order.orderNumber, reason },
  });

  return NextResponse.json({ ok: true, status: updated.status });
}
