import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { PRODUCT_ORDER_ALLOWED_TRANSITIONS, PRODUCT_ORDER_STATUS_FA, type ProductOrderStatus } from "@shared/shop-products";
import { requireShopSession } from "@/server/shop-products";

/**
 * GET /api/shop/orders/[id] — جزئیات سفارش محصول فروشگاه (بیلد 022).
 * شماره تماس + آدرس گیرنده فقط پس از escrowStatus=HELD باز می‌شود (ضد زد و بند).
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session } = guard;
  const { id } = await context.params;

  const order = await db.order.findFirst({
    where: { id, orderType: "PRODUCT", shopId: session.id },
    include: {
      customer: { select: { displayName: true } },
      items: { orderBy: { createdAt: "asc" } },
      events: { orderBy: { createdAt: "asc" } },
      escrowHold: { select: { id: true, amountCaptured: true, status: true, platformShareAmount: true, shopShareAmount: true } },
      objections: { select: { id: true, reason: true, status: true, createdAt: true, objectionType: true } },
    },
  });
  if (!order) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد." }, { status: 404 });
  }

  const escrowOpen = order.escrowStatus === "HELD" || order.escrowStatus === "RELEASED";

  return NextResponse.json({
    ok: true,
    order: {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      statusLabel: PRODUCT_ORDER_STATUS_FA[order.status as ProductOrderStatus] ?? order.status,
      escrowStatus: order.escrowStatus,
      customerName: order.customer.displayName,
      /* قفل تماس/آدرس تا نگهداری امانی */
      shippingPhone: escrowOpen ? order.shippingPhone : null,
      shippingAddress: escrowOpen ? order.shippingAddress : null,
      shippingNotes: escrowOpen ? order.shippingNotes : null,
      shippingLocked: !escrowOpen,
      trackingNumber: order.trackingNumber,
      productSubtotal: order.productSubtotal,
      productShipping: order.productShipping,
      productDiscount: order.productDiscount,
      productTotal: order.productTotal,
      bnplRequested: order.bnplRequested,
      internalNote: order.internalNote,
      createdAt: order.createdAt.toISOString(),
      shippedAt: order.shippedAt?.toISOString() ?? null,
      deliveredAt: order.deliveredAt?.toISOString() ?? null,
      items: order.items.map((item) => ({
        id: item.id,
        productTitle: item.productTitle,
        productPhoto: item.productPhoto,
        unitPrice: item.unitPrice,
        unitPriceAfterDiscount: item.unitPriceAfterDiscount,
        quantity: item.quantity,
        lineTotal: item.lineTotal,
      })),
      escrow: order.escrowHold
        ? {
            amountCaptured: order.escrowHold.amountCaptured,
            status: order.escrowHold.status,
            platformShareAmount: order.escrowHold.platformShareAmount,
            shopShareAmount: order.escrowHold.shopShareAmount,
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
    allowedTransitions: PRODUCT_ORDER_ALLOWED_TRANSITIONS[order.status] ?? [],
  });
}
