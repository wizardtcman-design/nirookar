import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { appendOrderEvent } from "@/server/orders";
import { releaseProposalSlot } from "@/server/build016";
import { getSessionUser } from "@/server/session";

/**
 * POST /api/customer/proposals/[id]/reject — رد یک پیشنهاد قیمت توسط مشتری (بیلد 016).
 * پیشنهاد فعال (PENDING) سفارش خودش را رد می‌کند؛ شیفت نگه‌داشته‌شده آزاد می‌شود
 * و رویداد Append-Only ثبت می‌گردد. سایر پیشنهادها پابرجا می‌مانند.
 */
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "رد پیشنهاد فقط با حساب مشتری ممکن است." }, { status: 403 });
  }

  const { id } = await context.params;

  const proposal = await db.priceProposal.findUnique({
    where: { id },
    include: { order: { select: { customerId: true, status: true, orderNumber: true } } },
  });
  if (!proposal || proposal.order.customerId !== session.id) {
    return NextResponse.json({ ok: false, error: "پیشنهاد یافت نشد." }, { status: 404 });
  }
  if (proposal.status !== "PENDING") {
    return NextResponse.json({ ok: false, error: "این پیشنهاد دیگر فعال نیست." }, { status: 400 });
  }

  const updated = await db.priceProposal.update({
    where: { id: proposal.id },
    data: { status: "REJECTED", decidedAt: new Date() },
  });

  await releaseProposalSlot(proposal.slotId, proposal.orderId);

  await appendOrderEvent({
    orderId: proposal.orderId,
    fromStatus: "AWAITING_INSTALLER",
    toStatus: "AWAITING_INSTALLER",
    eventType: "PROPOSAL_REJECTED",
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    note: "مشتری این پیشنهاد را رد کرد",
    metadata: JSON.stringify({ proposalId: proposal.id, amount: proposal.amount }),
  });

  await writeAudit({
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    action: "PROPOSAL_REJECTED",
    entityType: "PriceProposal",
    entityId: proposal.id,
    details: { orderNumber: proposal.order.orderNumber, amount: proposal.amount },
  });

  return NextResponse.json({ ok: true, status: updated.status });
}
