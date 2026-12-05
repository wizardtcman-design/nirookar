import { NextResponse } from "next/server";
import { PRODUCT_ORDER_ALLOWED_TRANSITIONS, PRODUCT_ORDER_STATUS_FA, type ProductOrderStatus } from "@shared/shop-products";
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

  /* ── بیلد 022 — سفارش محصول: مسیر مستقل با اقلام و تایم‌لاین بازار ── */
  const existingOrder = await db.order.findUnique({ where: { id }, select: { customerId: true, orderType: true } });
  if (existingOrder && existingOrder.customerId === session.id && existingOrder.orderType === "PRODUCT") {
    return productOrderDetail(id);
  }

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

/**
 * جزئیات سفارش محصول — بیلد 022 (بخش ۴.۵ سند مادر).
 * تایم‌لاین کامل بازار + شماره پیگیری + دکمه‌های اقدام + مهلت مرجوعی.
 */
async function productOrderDetail(orderId: string) {
  const { loadPlatformSettings } = await import("@/server/installer-view");
  const settings = await loadPlatformSettings();

  const order = await db.order.findUnique({
    where: { id: orderId },
    include: {
      items: { orderBy: { createdAt: "asc" } },
      events: { orderBy: { createdAt: "asc" } },
      shop: { select: { shopProfile: { select: { shopName: true, id: true } } } },
      paymentIntents: { orderBy: { createdAt: "desc" }, select: { id: true, amount: true, kind: true, status: true, refId: true, createdAt: true } },
      escrowHold: { select: { id: true, amountCaptured: true, status: true, platformShareAmount: true, shopShareAmount: true, orderType: true } },
      objections: { select: { id: true, reason: true, status: true, createdAt: true, objectionType: true } },
    },
  });
  if (!order) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد." }, { status: 404 });
  }

  /* دکمه‌های اقدام مشتری — طبق وضعیت و قانون مرجوعی از تنظیمات */
  const canConfirmReceipt =
    order.escrowStatus === "HELD" && ["SHIPPED", "DELIVERED", "AWAITING_CUSTOMER_APPROVAL"].includes(order.status);
  const returnBase = order.deliveredAt ?? order.shippedAt ?? order.createdAt;
  const returnWindowEnd = returnBase.getTime() + settings.product.returnWindowHours * 60 * 60 * 1000;
  const canRequestReturn =
    order.escrowStatus === "HELD"
    && ["DELIVERED", "AWAITING_CUSTOMER_APPROVAL"].includes(order.status)
    && Date.now() <= returnWindowEnd
    && !order.objections.some((obj) => obj.status === "OPEN");

  return NextResponse.json({
    ok: true,
    orderType: "PRODUCT",
    order: {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      statusLabel: PRODUCT_ORDER_STATUS_FA[order.status as ProductOrderStatus] ?? order.status,
      escrowStatus: order.escrowStatus,
      shopName: order.shop?.shopProfile?.shopName ?? "فروشگاه نیروکار",
      productSubtotal: order.productSubtotal,
      productShipping: order.productShipping,
      productDiscount: order.productDiscount,
      productTotal: order.productTotal,
      shippingAddress: order.shippingAddress,
      shippingPhone: order.shippingPhone,
      shippingNotes: order.shippingNotes,
      trackingNumber: order.trackingNumber,
      bnplRequested: order.bnplRequested,
      customerApprovalDeadline: order.customerApprovalDeadline?.toISOString() ?? null,
      createdAt: order.createdAt.toISOString(),
      shippedAt: order.shippedAt?.toISOString() ?? null,
      deliveredAt: order.deliveredAt?.toISOString() ?? null,
      completedAt: order.completedAt?.toISOString() ?? null,
      items: order.items.map((item) => ({
        id: item.id,
        productTitle: item.productTitle,
        productPhoto: item.productPhoto,
        unitPrice: item.unitPrice,
        unitPriceAfterDiscount: item.unitPriceAfterDiscount,
        quantity: item.quantity,
        lineTotal: item.lineTotal,
      })),
      payments: order.paymentIntents.map((intent) => ({
        id: intent.id,
        amount: intent.amount,
        kind: intent.kind,
        status: intent.status,
        refId: intent.refId,
        createdAt: intent.createdAt.toISOString(),
      })),
      escrowHold: order.escrowHold
        ? {
            id: order.escrowHold.id,
            amountCaptured: order.escrowHold.amountCaptured,
            status: order.escrowHold.status,
            platformShareAmount: order.escrowHold.platformShareAmount,
            shopShareAmount: order.escrowHold.shopShareAmount,
            orderType: order.escrowHold.orderType,
          }
        : null,
      timeline: order.events.map((event) => ({
        id: event.id,
        eventType: event.eventType,
        fromStatus: event.fromStatus,
        toStatus: event.toStatus,
        toStatusLabel: PRODUCT_ORDER_STATUS_FA[event.toStatus as ProductOrderStatus] ?? event.toStatus,
        actorName: event.actorName,
        note: event.note,
        createdAt: event.createdAt.toISOString(),
      })),
      objections: order.objections.map((obj) => ({
        id: obj.id,
        reason: obj.reason,
        status: obj.status,
        objectionType: obj.objectionType,
        createdAt: obj.createdAt.toISOString(),
      })),
    },
    actions: {
      canConfirmReceipt,
      canRequestReturn,
      allowedTransitions: PRODUCT_ORDER_ALLOWED_TRANSITIONS[order.status] ?? [],
      returnWindowHours: settings.product.returnWindowHours,
    },
    escrowBanner:
      "🔒 مبلغ شما در حساب امانی نیروکار نگهداری می‌شود — پس از تأیید دریافت محصول (یا مهلت تأیید خودکار) به فروشگاه پرداخت می‌شود.",
  });
}
