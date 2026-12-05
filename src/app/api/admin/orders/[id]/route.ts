import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { serializeOrderDetail } from "@/server/orders";
import { ensureSeed } from "@/server/seed";

/**
 * GET /api/admin/orders/[id] — جزئیات کامل سفارش برای ادمین (بیلد 015).
 * ادمین آدرس و شماره مشتری را بدون قفل می‌بیند + تایم‌لاین Append-Only کامل.
 * بیلد 022: در سفارش محصول (orderType=PRODUCT) اقلام اسنپ‌شات به‌عنوان productItems برگردانده می‌شود.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const guard = await requireAdmin("orders.view");
  if (!guard.ok) return guard.response;

  const { id } = await context.params;

  const order = await db.order.findUnique({
    where: { id },
    include: {
      customer: { select: { displayName: true, phone: true } },
      installer: {
        select: { displayName: true, phone: true, installerProfile: { select: { fullName: true } } },
      },
      events: true,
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
        select: { id: true, amountCaptured: true, amountReleased: true, status: true, platformShareAmount: true, shopShareAmount: true, installerShareAmount: true, forfeitPlatformAmount: true, forfeitInstallerAmount: true, commissionPercentSnapshot: true, shopSharePercentSnapshot: true, releasedAt: true, refundedAt: true },
      },
      items: {
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!order) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد." }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    order: serializeOrderDetail(
      {
        ...order,
        installer: {
          displayName: order.installer?.displayName ?? null,
          fullName: order.installer?.installerProfile?.fullName ?? null,
          phone: order.installer?.phone ?? null,
        },
      },
      "admin",
    ),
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
      installerName: order.installer?.installerProfile?.fullName ?? null,
    })),
    objections: order.objections.map((objection) => ({
      id: objection.id,
      reason: objection.reason,
      status: objection.status,
      createdAt: objection.createdAt.toISOString(),
    })),
    escrowHold: order.escrowHold,
    /* ── بیلد 022 — اقلام سفارش محصول: اسنپ‌شات سند مادر (فقط orderType=PRODUCT) ── */
    productItems:
      order.orderType === "PRODUCT"
        ? order.items.map((item) => ({
            id: item.id,
            productTitle: item.productTitle,
            productPhoto: item.productPhoto,
            unitPrice: item.unitPrice,
            unitPriceAfterDiscount: item.unitPriceAfterDiscount,
            quantity: item.quantity,
            lineTotal: item.lineTotal,
          }))
        : [],
  });
}
