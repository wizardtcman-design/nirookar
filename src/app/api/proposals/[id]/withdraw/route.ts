import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { appendOrderEvent } from "@/server/orders";
import { releaseProposalSlot } from "@/server/build016";
import { getSessionUser } from "@/server/session";

/**
 * POST /api/proposals/[id]/withdraw — پس گرفتن پیشنهاد قیمت توسط نصاب (بیلد 016).
 * فقط پیشنهاد فعال (PENDING) خود نصاب تا قبل از انتخاب مشتری قابل پس گرفتن است؛
 * شیفت نگه‌داشته‌شده آزاد می‌شود و رویداد Append-Only ثبت می‌گردد.
 */
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "installer") {
    return NextResponse.json({ ok: false, error: "پس گرفتن پیشنهاد فقط با حساب نصاب ممکن است." }, { status: 403 });
  }

  const { id } = await context.params;

  const proposal = await db.priceProposal.findUnique({
    where: { id },
    include: { installer: { select: { installerProfile: { select: { fullName: true } } } } },
  });
  if (!proposal || proposal.installerId !== session.id) {
    return NextResponse.json({ ok: false, error: "پیشنهاد یافت نشد." }, { status: 404 });
  }
  if (proposal.status !== "PENDING") {
    return NextResponse.json({ ok: false, error: "این پیشنهاد دیگر فعال نیست و قابل پس گرفتن نیست." }, { status: 400 });
  }

  const updated = await db.priceProposal.update({
    where: { id: proposal.id },
    data: { status: "WITHDRAWN", decidedAt: new Date() },
  });

  await releaseProposalSlot(proposal.slotId, proposal.orderId);

  const installerName = proposal.installer.installerProfile?.fullName ?? session.displayName;
  await appendOrderEvent({
    orderId: proposal.orderId,
    fromStatus: "AWAITING_INSTALLER",
    toStatus: "AWAITING_INSTALLER",
    eventType: "PROPOSAL_WITHDRAWN",
    actorId: session.id,
    actorName: installerName,
    actorRole: session.role,
    note: "نصاب پیشنهاد خود را پس گرفت",
    metadata: JSON.stringify({ proposalId: proposal.id, amount: proposal.amount }),
  });

  await writeAudit({
    actorId: session.id,
    actorName: installerName,
    actorRole: session.role,
    action: "PROPOSAL_WITHDRAWN",
    entityType: "PriceProposal",
    entityId: proposal.id,
    details: { orderId: proposal.orderId, amount: proposal.amount },
  });

  return NextResponse.json({ ok: true, status: updated.status });
}
