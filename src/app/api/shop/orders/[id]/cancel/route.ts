import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { appendOrderEvent } from "@/server/orders";
import { notify } from "@/server/escrow";
import { requireShopSession } from "@/server/shop-products";

/**
 * POST /api/shop/orders/[id]/cancel — لغو سفارش محصول با دلیل (بیلد 022).
 *
 * فقط پیش از SHIPPED. برگشت پول امانی به مشتری (escrowStatus=REFUNDED در
 * سندباکس) + برگرداندن موجودی رزروشده + کوچک‌کردن شمارنده تخفیف + اعلان.
 * در بیلد 023 همان کد به درگاه واقعی (Return) وصل می‌شود.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, profile } = guard;
  const { id } = await context.params;

  const order = await db.order.findFirst({
    where: { id, orderType: "PRODUCT", shopId: session.id },
    include: {
      customer: { select: { id: true, displayName: true, role: true } },
      items: true,
      escrowHold: { select: { id: true, status: true, amountCaptured: true } },
    },
  });
  if (!order) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد." }, { status: 404 });
  }

  const cancellable = ["PENDING_PAYMENT", "PAID", "PREPARING"];
  if (!cancellable.includes(order.status)) {
    return NextResponse.json(
      { ok: false, error: "سفارش ارسال‌شده فقط از مسیر مرجوعی قابل لغو است — این سفارش قابل لغو نیست." },
      { status: 409 },
    );
  }

  let body: { reason?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }
  const reason = String(body.reason ?? "").trim();
  if (reason.length < 10) {
    return NextResponse.json({ ok: false, error: "دلیل لغو باید حداقل ۱۰ کاراکتر باشد." }, { status: 400 });
  }

  const prevStatus = order.status;
  const hadEscrow = order.escrowHold?.status === "HELD";

  /* بیلد 024 — چرخهٔ رزرو موجودی:
   * - سفارش پرداخت‌شده (COMMITTED) → بازگشت موجودی + حرکت IN_RETURN طبق restockOnCancel
   * - سفارش پرداخت‌نشده (ACTIVE) → آزادسازی رزرو بدون تغییر onHand */
  const inventoryMod = await import("@/server/inventory");
  if (hadEscrow) {
    await inventoryMod.restockOrderItems(order.id, {
      kind: "CANCEL",
      actorUserId: session.id,
      actorName: profile.shopName,
      actorRole: "shop",
    });
  } else {
    await inventoryMod.releaseOrderReservations(order.id, reason);
  }

  await db.$transaction(async (tx) => {
    await tx.order.update({
      where: { id: order.id },
      data: { status: "CANCELLED", cancelReason: reason, cancelBy: "shop", escrowStatus: hadEscrow ? "REFUNDED" : "NONE" },
    });
    /* بیلد 024 — فیلد قدیمی stock دیگر نوشته نمی‌شود (مهاجرت فقط) */
    /* کوچک‌کردن شمارنده استفاده تخفیف‌های اعمال‌شده */
    const discountIds = [...new Set(order.items.map((i) => i.discountId).filter((v): v is string => Boolean(v)))];
    for (const discountId of discountIds) {
      await tx.discount.updateMany({
        where: { id: discountId, usedCount: { gt: 0 } },
        data: { usedCount: { decrement: 1 } },
      });
    }
    /* بازگشت امانی — سندباکس */
    if (order.escrowHold && order.escrowHold.status === "HELD") {
      await tx.escrowHold.update({
        where: { id: order.escrowHold.id },
        data: { status: "REFUNDED", refundedAt: new Date(), reason },
      });
    }
    await tx.orderEvent.create({
      data: {
        orderId: order.id,
        eventType: "CANCELLED",
        fromStatus: prevStatus,
        toStatus: "CANCELLED",
        actorId: session.id,
        actorName: profile.shopName,
        actorRole: "shop",
        note: `فروشگاه سفارش را لغو کرد — دلیل: ${reason}`,
        metadata: JSON.stringify({ refunded: hadEscrow }),
      },
    });
  });

  await notify({
    userId: order.customer.id,
    role: order.customer.role,
    type: "ESCROW_REFUNDED",
    title: "سفارش محصول لغو شد",
    body: hadEscrow
      ? `سفارش ${order.orderNumber} توسط فروشگاه لغو شد و مبلغ امانی به حساب شما بازمی‌گردد. دلیل: ${reason}`
      : `سفارش ${order.orderNumber} توسط فروشگاه لغو شد. دلیل: ${reason}`,
    relatedOrderId: order.id,
  });

  await writeAudit({
    actorId: session.id,
    actorName: profile.shopName,
    actorRole: "shop",
    action: "PRODUCT_ORDER_CANCELLED",
    entityType: "Order",
    entityId: order.id,
    details: { orderNumber: order.orderNumber, reason, hadEscrow, restoredItems: order.items.length },
  });

  return NextResponse.json({ ok: true });
}
