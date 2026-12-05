import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { appendOrderEvent } from "@/server/orders";
import { expireStaleProposals, loadPlatformSettings, releaseProposalSlot } from "@/server/build016";
import { getSessionUser } from "@/server/session";

/**
 * POST /api/customer/proposals/[id]/accept — انتخاب پیشنهاد قیمت توسط مشتری (بیلد 016).
 *
 * با پذیرش (در یک تراکنش):
 *  - پیشنهاد → ACCEPTED + decidedAt؛
 *  - سایر پیشنهادهای فعال سفارش → REJECTED (شیفت نگه‌داشته‌شده‌شان آزاد می‌شود)؛
 *  - سفارش → INSTALLER_ACCEPTED با installerId و acceptedProposalId؛ finalAmount
 *    عمداً خالی می‌ماند (پرداخت امانی و تسویه در بیلد 017)؛
 *  - شیفت پیشنهاد → BOOKED و به سفارش گره می‌خورد (scheduledSlotId)؛
 *  - رویدادهای Append-Only: PROPOSAL_ACCEPTED + INSTALLER_ACCEPTED + SLOT_ASSIGNED.
 *
 * قانون ۲ ساعته: اگر سفارش هنوز SHOP_EXCLUSIVE است و سوئیچ
 * orderPriority.customerCanOverridePriority خاموش باشد، مشتری فقط پیشنهاد
 * نصاب وابسته به همان فروشگاه معرف را می‌تواند بپذیرد.
 */
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "انتخاب پیشنهاد فقط با حساب مشتری ممکن است." }, { status: 403 });
  }

  const { id } = await context.params;

  await expireStaleProposals();

  const proposal = await db.priceProposal.findUnique({
    where: { id },
    include: {
      installer: { select: { displayName: true, installerProfile: { select: { fullName: true } } } },
    },
  });
  if (!proposal) {
    return NextResponse.json({ ok: false, error: "پیشنهاد یافت نشد." }, { status: 404 });
  }

  const order = await db.order.findUnique({
    where: { id: proposal.orderId },
    include: { referringShop: { select: { shopProfile: { select: { shopName: true } } } } },
  });
  if (!order || order.customerId !== session.id) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد." }, { status: 404 });
  }
  if (order.status !== "AWAITING_INSTALLER") {
    return NextResponse.json({ ok: false, error: "این سفارش دیگر در مرحله انتخاب پیشنهاد نیست." }, { status: 400 });
  }
  if (proposal.status !== "PENDING") {
    return NextResponse.json({ ok: false, error: "این پیشنهاد دیگر فعال نیست." }, { status: 400 });
  }
  if (proposal.expiresAt.getTime() < Date.now()) {
    await db.priceProposal.update({
      where: { id: proposal.id },
      data: { status: "EXPIRED", decidedAt: new Date() },
    });
    await releaseProposalSlot(proposal.slotId, proposal.orderId);
    return NextResponse.json({ ok: false, error: "مهلت اعتبار این پیشنهاد به پایان رسیده است." }, { status: 400 });
  }

  /* قانون ۲ ساعته — قفل پذیرش نصاب غیروابسته در پنجره اولویت فروشگاه */
  const settings = await loadPlatformSettings();
  if (
    order.priorityStatus === "SHOP_EXCLUSIVE" &&
    order.referringShopId &&
    !settings.orderPriority.customerCanOverridePriority
  ) {
    const affiliated = await db.affiliationRequest.findFirst({
      where: { installerId: proposal.installerId, status: "APPROVED" },
      select: { shopProfile: { select: { userId: true } } },
    });
    if (affiliated?.shopProfile.userId !== order.referringShopId) {
      return NextResponse.json({
        ok: false,
        error: `⏱️ سفارش شما در پنجره اولویت فروشگاه ${order.referringShop?.shopProfile?.shopName ?? ""} است — تا پایان پنجره فقط پیشنهادهای نصاب‌های منتخب همین فروشگاه قابل انتخاب‌اند.`,
      }, { status: 400 });
    }
  }

  const installerName = proposal.installer.installerProfile?.fullName ?? proposal.installer.displayName;

  /* تراکنش پذیرش — همه تغییرات هم‌زمان یا هیچ‌کدام */
  const result = await db.$transaction(async (tx) => {
    /* قفل منطقی: فقط اگر هنوز PENDING باشد */
    const claimed = await tx.priceProposal.updateMany({
      where: { id: proposal.id, status: "PENDING" },
      data: { status: "ACCEPTED", decidedAt: new Date() },
    });
    if (claimed.count === 0) return null;

    await tx.priceProposal.updateMany({
      where: { orderId: order.id, status: "PENDING", id: { not: proposal.id } },
      data: { status: "REJECTED", decidedAt: new Date() },
    });

    await tx.order.update({
      where: { id: order.id },
      data: {
        status: "INSTALLER_ACCEPTED",
        installerId: proposal.installerId,
        acceptedAt: new Date(),
        acceptedProposalId: proposal.id,
        scheduledSlotId: proposal.slotId,
        /* finalAmount عمداً خالی — پرداخت امانی و فاکتور در بیلد 017 */
      },
    });

    if (proposal.slotId) {
      await tx.availabilitySlot.updateMany({
        where: { id: proposal.slotId, status: { in: ["AVAILABLE", "BOOKED"] } },
        data: { status: "BOOKED", orderId: order.id },
      });
    }

    return { proposalId: proposal.id };
  });

  if (!result) {
    return NextResponse.json({ ok: false, error: "این پیشنهاد همین حالا توسط دیگری انتخاب یا پس گرفته شد." }, { status: 400 });
  }

  /* آزادسازی شیفت‌های سایر پیشنهادهای رد‌شده — خارج تراکنش با بهترین تلاش */
  const otherProposals = await db.priceProposal.findMany({
    where: { orderId: order.id, status: "REJECTED" },
    select: { id: true, slotId: true },
  });
  for (const other of otherProposals) {
    await releaseProposalSlot(other.slotId, order.id);
  }

  /* رویدادهای Append-Only */
  await appendOrderEvent({
    orderId: order.id,
    fromStatus: "AWAITING_INSTALLER",
    toStatus: "INSTALLER_ACCEPTED",
    eventType: "PROPOSAL_ACCEPTED",
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    note: `پیشنهاد ${installerName} به مبلغ ${proposal.amount.toLocaleString("fa-IR")} تومان پذیرفته شد`,
    metadata: JSON.stringify({ proposalId: proposal.id, amount: proposal.amount, installerId: proposal.installerId }),
  });
  await appendOrderEvent({
    orderId: order.id,
    fromStatus: "AWAITING_INSTALLER",
    toStatus: "INSTALLER_ACCEPTED",
    eventType: "INSTALLER_ACCEPTED",
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    note: `${installerName} به‌عنوان نصاب این سفارش انتخاب شد — مرحله بعد: پرداخت امانی (بیلد 017)`,
  });
  if (proposal.slotId) {
    await appendOrderEvent({
      orderId: order.id,
      fromStatus: "AWAITING_INSTALLER",
      toStatus: "INSTALLER_ACCEPTED",
      eventType: "SLOT_ASSIGNED",
      actorId: session.id,
      actorName: session.displayName,
      actorRole: session.role,
      note: "شیفت زمانی پیشنهادی نصاب برای این سفارش رزرو شد",
      metadata: JSON.stringify({ slotId: proposal.slotId }),
    });
  }

  await writeAudit({
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    action: "PROPOSAL_ACCEPTED",
    entityType: "PriceProposal",
    entityId: proposal.id,
    details: { orderNumber: order.orderNumber, amount: proposal.amount, installerId: proposal.installerId },
  });

  return NextResponse.json({
    ok: true,
    message: `پیشنهاد ${installerName} پذیرفته شد. مرحله بعد: پرداخت امانی (بیلد 017 — به‌زودی)`,
  });
}
