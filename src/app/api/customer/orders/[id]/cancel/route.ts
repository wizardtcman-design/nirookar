import { NextResponse } from "next/server";
import { canCustomerCancel } from "@shared/order-core";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { appendOrderEvent } from "@/server/orders";
import { getSessionUser } from "@/server/session";

/**
 * POST /api/customer/orders/[id]/cancel — لغو سفارش توسط مشتری (بیلد 015).
 * طبق دستور مالک: لغو فقط تا وقتی نصاب سفارش را نپذیرفته (AWAITING_INSTALLER)
 * ممکن است؛ پس از پذیرش، لغو در بیلد 016 با قواعد بیعانه پیاده می‌شود.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "لغو سفارش فقط برای حساب مشتری فعال است." }, { status: 403 });
  }

  const { id } = await context.params;

  let body: { reason?: string } = {};
  try {
    body = (await request.json()) as { reason?: string };
  } catch {
    body = {};
  }
  const reason = String(body.reason ?? "").trim().slice(0, 300) || "لغو توسط مشتری";

  const order = await db.order.findUnique({ where: { id } });
  if (!order || order.customerId !== session.id) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد." }, { status: 404 });
  }
  if (!canCustomerCancel(order.status)) {
    return NextResponse.json(
      { ok: false, error: "سفارش پس از پذیرش نصاب از این مسیر قابل لغو نیست — پس از بیلد 016 (پرداخت امانی) قواعد لغو فعال می‌شود." },
      { status: 400 },
    );
  }

  const updated = await db.order.update({
    where: { id: order.id },
    data: {
      status: "CANCELLED",
      cancelReason: reason,
      cancelBy: "customer",
    },
  });

  await appendOrderEvent({
    orderId: order.id,
    fromStatus: order.status,
    toStatus: "CANCELLED",
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    note: `سفارش توسط مشتری لغو شد — دلیل: ${reason}`,
  });

  await writeAudit({
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    action: "ORDER_CANCELLED",
    entityType: "Order",
    entityId: order.id,
    details: { orderNumber: order.orderNumber, reason, cancelBy: "customer" },
  });

  return NextResponse.json({ ok: true, status: updated.status });
}
