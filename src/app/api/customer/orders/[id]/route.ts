import { NextResponse } from "next/server";
import { expireStaleProposals } from "@/server/build016";
import { serializeOrderDetail, serializeProposalForCustomer } from "@/server/orders";
import { checkAndAutoApprove } from "@/server/escrow";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";

/**
 * GET /api/customer/orders/[id] — جزئیات سفارش مشتری (بیلد 015 + 016 + 017).
 *
 * بیلد 017: تأیید خودکار computed-on-read (بدون cron) + وضعیت امانی + مهلت
 * تأیید با شمارش معکوس + عکس قبل/بعد + گارانتی + رسیدهای پرداخت سندباکس +
 * فاکتورهای متمم + اعتراض باز + شماره تماس نصاب پس از پرداخت.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "این بخش فقط برای حساب مشتری فعال است." }, { status: 403 });
  }

  const { id } = await context.params;

  await expireStaleProposals();
  await checkAndAutoApprove(id);

  const order = await db.order.findUnique({
    where: { id },
    include: {
      customer: { select: { displayName: true, phone: true } },
      installer: {
        select: {
          displayName: true,
          phone: true,
          installerProfile: { select: { fullName: true, id: true } },
        },
      },
      events: true,
      referringShop: { select: { shopProfile: { select: { shopName: true } } } },
      scheduledSlot: { select: { date: true, startTime: true, endTime: true } },
      paymentIntents: {
        orderBy: { createdAt: "desc" },
        select: { id: true, amount: true, kind: true, status: true, gateway: true, refId: true, cardMask: true, createdAt: true, capturedAt: true },
      },
      supplementaryInvoices: {
        orderBy: { createdAt: "desc" },
        select: { id: true, amount: true, reason: true, status: true, createdAt: true, decidedAt: true },
      },
      objections: {
        orderBy: { createdAt: "desc" },
        select: { id: true, reason: true, status: true, createdAt: true },
      },
      escrowHold: {
        select: {
          id: true,
          amountCaptured: true,
          status: true,
          platformShareAmount: true,
          shopShareAmount: true,
          installerShareAmount: true,
        },
      },
    },
  });

  if (!order || order.customerId !== session.id) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد." }, { status: 404 });
  }

  const proposals = await db.priceProposal.findMany({
    where: { orderId: order.id },
    orderBy: { createdAt: "desc" },
    include: {
      installer: {
        select: {
          displayName: true,
          installerProfile: {
            select: {
              id: true,
              fullName: true,
              rating: true,
              ratingCount: true,
              createdAt: true,
              affiliatedShopName: true,
              completedJobs: true,
              punctualityScore: true,
              satisfactionScore: true,
              qualityScore: true,
            },
          },
        },
      },
      slot: { select: { date: true, startTime: true, endTime: true } },
    },
  });

  const detail = serializeOrderDetail(
    {
      ...order,
      installer: {
        displayName: order.installer?.displayName ?? null,
        fullName: order.installer?.installerProfile?.fullName ?? null,
        phone: order.installer?.phone ?? null,
      },
    },
    "customer",
  );

  return NextResponse.json({
    ok: true,
    order: detail,
    proposals: proposals.map((proposal) => serializeProposalForCustomer(proposal)),
    /** ظرفیت فعال — برای خط راهنمای مشتری */
    proposalsActiveCount: proposals.filter((proposal) => proposal.status === "PENDING").length,
    /** بیلد 017 — رسیدهای پرداخت سندباکس + فاکتورهای متمم + اعتراض‌ها */
    payments: order.paymentIntents.map((intent) => ({
      id: intent.id,
      amount: intent.amount,
      kind: intent.kind,
      status: intent.status,
      gateway: intent.gateway,
      refId: intent.refId,
      cardMask: intent.cardMask,
      createdAt: intent.createdAt.toISOString(),
      capturedAt: intent.capturedAt?.toISOString() ?? null,
    })),
    supplementaryInvoices: order.supplementaryInvoices.map((invoice) => ({
      id: invoice.id,
      amount: invoice.amount,
      reason: invoice.reason,
      status: invoice.status,
      createdAt: invoice.createdAt.toISOString(),
      decidedAt: invoice.decidedAt?.toISOString() ?? null,
    })),
    objections: order.objections.map((objection) => ({
      id: objection.id,
      reason: objection.reason,
      status: objection.status,
      createdAt: objection.createdAt.toISOString(),
    })),
    escrowHold: order.escrowHold
      ? {
          id: order.escrowHold.id,
          amountCaptured: order.escrowHold.amountCaptured,
          status: order.escrowHold.status,
          platformShareAmount: order.escrowHold.platformShareAmount,
          shopShareAmount: order.escrowHold.shopShareAmount,
          installerShareAmount: order.escrowHold.installerShareAmount,
        }
      : null,
  });
}
