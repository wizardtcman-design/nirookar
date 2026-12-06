import { NextResponse } from "next/server";
import { todayDateIso } from "@shared/order-core";
import { db } from "@/lib/db";
import {
  canInstallerSeeOrder,
  expireStaleProposals,
  loadInstallerAffiliatedShop,
  loadPlatformSettings,
} from "@/server/build016";
import { installerTrades, serializeOrderCard, serializeOrderDetail } from "@/server/orders";
import { runAutoApprovalSweep } from "@/server/escrow";
import { getSessionUser } from "@/server/session";
import { forbidTransportOnInstallerRoutes } from "@/server/provider-guard";

/**
 * GET /api/installer/orders/[id] — جزئیات سفارش در کارتابل نصاب (بیلد 016).
 *
 * ⚠️ قفل امنیتی طبق دستور مالک: آدرس و شماره تماس مشتری تا پرداخت امانی
 * (بیلد 017) در پاسخ این مسیر هرگز ارسال نمی‌شود — سرور رشته قفل صادقانه
 * جایگزین می‌کند.
 *
 * بیلد 016: پاسخ شامل پیشنهاد فعال خود نصاب، ظرفیت پیشنهاد سفارش، شیفت‌های
 * آزاد تقویم (برای ارسال پیشنهاد یا قبول سفارش) و وضعیت اولویت فروشگاه است.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "installer") {
    return NextResponse.json({ ok: false, error: "این بخش فقط برای حساب نصاب فعال است." }, { status: 403 });
  }
  /* بیلد 026 — وانت بار پنل مستقل خودش را دارد (بیلد 027) */
  const transportBlock = await forbidTransportOnInstallerRoutes(session);
  if (transportBlock) return transportBlock;


  const { id } = await context.params;

  const profile = await db.installerProfile.findUnique({
    where: { userId: session.id },
    select: { id: true, mainTrade: true, secondaryTrades: true, city: true },
  });
  if (!profile) {
    return NextResponse.json({ ok: false, error: "پروفایل نصاب یافت نشد." }, { status: 404 });
  }

  const order = await db.order.findUnique({
    where: { id },
    include: {
      customer: { select: { displayName: true, phone: true, customerProfile: { select: { city: true } } } },
      events: true,
      referringShop: { select: { shopProfile: { select: { shopName: true } } } },
      scheduledSlot: { select: { date: true, startTime: true, endTime: true } },
      supplementaryInvoices: {
        orderBy: { createdAt: "desc" },
        select: { id: true, amount: true, reason: true, status: true, createdAt: true, decidedAt: true },
      },
      escrowHold: {
        select: { id: true, amountCaptured: true, status: true, installerShareAmount: true, platformShareAmount: true, shopShareAmount: true },
      },
    },
  });
  if (!order) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد." }, { status: 404 });
  }

  /* دسترسی بر اساس قانون ۲ ساعته + شغل */
  await expireStaleProposals();
  await runAutoApprovalSweep();
  const myTrades = installerTrades(profile.mainTrade, profile.secondaryTrades);
  const affiliatedShop = await loadInstallerAffiliatedShop(session.id);
  const canView =
    canInstallerSeeOrder(
      {
        installerId: order.installerId,
        tradeCode: order.tradeCode,
        priorityStatus: order.priorityStatus,
        referringShopId: order.referringShopId,
        shopPriorityUntil: order.shopPriorityUntil,
        customerCity: order.customer.customerProfile?.city ?? null,
      },
      {
        installerUserId: session.id,
        affiliatedShopUserId: affiliatedShop?.shopUserId ?? null,
        installerCity: profile.city,
        myTrades,
      },
    ) || (order.installerId === session.id && order.status !== "AWAITING_INSTALLER");
  if (!canView) {
    return NextResponse.json({ ok: false, error: "این سفارش در کارتابل شما نیست." }, { status: 403 });
  }

  const settings = await loadPlatformSettings();

  const [myProposal, pendingCount, freeSlots] = await Promise.all([
    db.priceProposal.findFirst({
      where: { orderId: order.id, installerId: session.id, status: "PENDING" },
      select: { id: true, amount: true, estimatedDurationMinutes: true, slotId: true, introMessage: true, status: true, expiresAt: true },
    }),
    db.priceProposal.count({ where: { orderId: order.id, status: "PENDING" } }),
    db.availabilitySlot.findMany({
      where: { installerId: session.id, status: "AVAILABLE", date: { gte: todayDateIso() } },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
      take: 60,
      select: { id: true, date: true, startTime: true, endTime: true, status: true },
    }),
  ]);

  const detail = serializeOrderDetail(
    {
      ...order,
      installer: { displayName: session.displayName, fullName: null },
    },
    "installer",
  );

  const awaiting = order.status === "AWAITING_INSTALLER" && order.installerId === null;
  const canPropose =
    awaiting &&
    order.pricingMethod === "PHOTO_VISIT" &&
    settings.proposal.enabled &&
    pendingCount < settings.proposal.maxActivePerOrder &&
    myProposal === null;

  const isMine = order.installerId === session.id;
  const beforePhotoCount = detail.escrowExtras.photosBefore.length;
  const afterPhotoCount = detail.escrowExtras.photosAfter.length;
  const canStart =
    isMine &&
    ["SCHEDULED", "INSTALLER_ACCEPTED"].includes(order.status) &&
    order.escrowStatus === "HELD" &&
    beforePhotoCount >= Math.max(1, settings.escrow.photoRequirements.beforeMin);
  const canFinish =
    isMine &&
    order.status === "IN_PROGRESS" &&
    afterPhotoCount >= Math.max(1, settings.escrow.photoRequirements.afterMin);
  const startBlockReason =
    !isMine
      ? null
      : order.escrowStatus !== "HELD"
        ? "مشتری هنوز پرداخت امانی را انجام نداده است — آدرس و شروع کار پس از پرداخت باز می‌شود."
        : beforePhotoCount < Math.max(1, settings.escrow.photoRequirements.beforeMin)
          ? "برای شروع کار، ابتدا حداقل عکس «قبل از کار» را از مودال عکس‌ها بارگذاری کنید."
          : null;

  return NextResponse.json({
    ok: true,
    order: detail,
    myTrades,
    canAccept: awaiting && order.pricingMethod !== "PHOTO_VISIT",
    canReject: awaiting,
    canPropose,
    /** پیشنهاد فعال خود نصاب — دکمه کارت «دیدن پیشنهاد ارسالی / پس گرفتن» */
    myProposal: myProposal
      ? {
          id: myProposal.id,
          amount: myProposal.amount,
          estimatedDurationMinutes: myProposal.estimatedDurationMinutes,
          slotId: myProposal.slotId,
          introMessage: myProposal.introMessage,
          status: myProposal.status,
          expiresAt: myProposal.expiresAt.toISOString(),
        }
      : null,
    /** ظرفیت پیشنهاد سفارش — شفاف برای نصاب */
    pendingProposalCount: pendingCount,
    proposalMaxActivePerOrder: settings.proposal.maxActivePerOrder,
    proposalEnabled: settings.proposal.enabled,
    /** شیفت‌های آزاد تقویم — الزامی برای پیشنهاد/قبول */
    freeSlots,
    /** فروشگاه معرف سفارش — برای Badge وابستگی */
    referredShopName: order.referringShop?.shopProfile?.shopName ?? null,
    /* ── بیلد 017 — امانی، شروع/پایان کار، فاکتور متمم ── */
    escrowStatus: order.escrowStatus,
    escrowUnlocked: detail.escrowUnlocked,
    canStartWork: canStart,
    canFinishWork: canFinish,
    startBlockReason,
    photoRequirements: settings.escrow.photoRequirements,
    supplementaryInvoices: order.supplementaryInvoices.map((invoice) => ({
      id: invoice.id,
      amount: invoice.amount,
      reason: invoice.reason,
      status: invoice.status,
      createdAt: invoice.createdAt.toISOString(),
      decidedAt: invoice.decidedAt?.toISOString() ?? null,
    })),
    escrowHold: order.escrowHold,
    walletLockedNotice: "🚧 تسویه به شبا در بیلد 019 فعال می‌شود",
  });
}
