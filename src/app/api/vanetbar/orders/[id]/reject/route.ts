import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireProviderKind } from "@/server/provider-guard";
import { appendOrderEvent } from "@/server/orders";
import { releaseProposalSlot } from "@/server/build016";

/**
 * POST /api/vanetbar/orders/[id]/reject — رد سفارش حمل توسط وانت بار (S3).
 * رد فقط روی سفارش باز؛ هیچ تغییر وضعیت سفارش رخ نمی‌دهد — فقط ردیف
 * OrderEvent برای گزارش و پیشنهاد فعال خودش پس گرفته می‌شود.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireProviderKind("TRANSPORT");
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const order = await db.order.findUnique({
    where: { id },
    select: { id: true, orderNumber: true, serviceKind: true, status: true, customerId: true, customer: { select: { role: true } } },
  });
  if (!order || order.serviceKind !== "TRANSPORT") {
    return NextResponse.json({ ok: false, error: "سفارش حمل یافت نشد." }, { status: 404 });
  }
  if (order.status !== "AWAITING_INSTALLER") {
    return NextResponse.json({ ok: false, error: "این سفارش دیگر در مرحلهٔ رد کردن نیست." }, { status: 409 });
  }

  /* پس‌گیری پیشنهاد فعال خودش (اگر داشته باشد) */
  const myProposal = await db.priceProposal.findFirst({
    where: { orderId: order.id, installerId: guard.userId, status: "PENDING" },
    select: { id: true, slotId: true },
  });
  if (myProposal) {
    await db.priceProposal.update({ where: { id: myProposal.id }, data: { status: "WITHDRAWN", decidedAt: new Date() } });
    await releaseProposalSlot(myProposal.slotId, order.id);
  }

  await appendOrderEvent({
    orderId: order.id,
    fromStatus: order.status,
    toStatus: order.status,
    eventType: "TRANSPORT_REJECTED",
    actorId: guard.userId,
    actorName: guard.displayName,
    actorRole: guard.role,
    note: "وانت بار این درخواست حمل را رد کرد",
  });

  return NextResponse.json({ ok: true, message: "درخواست حمل رد شد." });
}
