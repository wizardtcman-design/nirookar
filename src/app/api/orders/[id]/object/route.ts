import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { appendOrderEvent } from "@/server/orders";
import { notify } from "@/server/escrow";
import { getSessionUser } from "@/server/session";

/**
 * POST /api/orders/[id]/object — ثبت اعتراض مشتری (بیلد 017 — بخش ۷.۲).
 * اعتراض OPEN تأیید خودکار را متوقف می‌کند (تا داوری ادمین در بیلد 020).
 * در این بیلد فقط ثبت می‌شود — سیستم داوری کامل در بیلد 020.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "ثبت اعتراض فقط با حساب مشتری فعال است." }, { status: 403 });
  }

  const { id } = await context.params;

  const order = await db.order.findUnique({
    where: { id },
    include: { installer: { select: { id: true, role: true } } },
  });
  if (!order || order.customerId !== session.id) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد." }, { status: 404 });
  }
  if (order.status !== "AWAITING_CUSTOMER_APPROVAL") {
    return NextResponse.json({ ok: false, error: "ثبت اعتراض فقط در مرحله «در انتظار تأیید مشتری» ممکن است." }, { status: 400 });
  }

  const openObjection = await db.objection.findFirst({ where: { orderId: order.id, status: "OPEN" }, select: { id: true } });
  if (openObjection) {
    return NextResponse.json({ ok: false, error: "اعتراض باز روی این سفارش قبلاً ثبت شده است — تا داوری ادمین منتظر بمانید." }, { status: 409 });
  }

  let body: { reason?: string };
  try {
    body = (await request.json()) as { reason?: string };
  } catch {
    body = {};
  }
  const reason = String(body.reason ?? "").trim().slice(0, 500);
  if (reason.length < 10) {
    return NextResponse.json({ ok: false, error: "دلیل اعتراض باید حداقل ۱۰ کاراکتر باشد." }, { status: 400 });
  }

  const objection = await db.objection.create({
    data: { orderId: order.id, customerId: session.id, reason },
  });

  await appendOrderEvent({
    orderId: order.id,
    fromStatus: order.status,
    toStatus: order.status,
    eventType: "OBJECTION_OPENED",
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    note: reason,
    metadata: JSON.stringify({ objectionId: objection.id }),
  });

  if (order.installerId) {
    await notify({
      userId: order.installerId,
      role: order.installer?.role ?? "installer",
      type: "AUTO_APPROVED",
      title: "اعتراض مشتری ثبت شد",
      body: `مشتری برای سفارش ${order.orderNumber} اعتراض ثبت کرد — تسویه تا داوری ادمین نگه داشته می‌شود.`,
      relatedOrderId: order.id,
    });
  }

  await writeAudit({
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    action: "OBJECTION_OPENED",
    entityType: "Objection",
    entityId: objection.id,
    details: { orderId: order.id, orderNumber: order.orderNumber, reason },
  });

  return NextResponse.json({ ok: true, objectionId: objection.id });
}
