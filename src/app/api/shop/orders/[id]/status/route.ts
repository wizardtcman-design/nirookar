import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { PRODUCT_ORDER_ALLOWED_TRANSITIONS, PRODUCT_ORDER_STATUS_FA, PRODUCT_ORDER_STATUS_BADGE_CLASS, type ProductOrderStatus } from "@shared/shop-products";
import { appendOrderEvent } from "@/server/orders";
import { notify } from "@/server/escrow";
import { requireShopSession } from "@/server/shop-products";

/**
 * POST /api/shop/orders/[id]/status — تغییر وضعیت سفارش محصول (بیلد 022، بخش ۳.۴).
 *
 * انتقال‌های مجاز (دستور مالک):
 *   PAID → PREPARING | PREPARING → SHIPPED (شماره پیگیری اجباری) | SHIPPED → DELIVERED
 * در همه تغییرها: OrderEvent + اعلان به مشتری. یادداشت داخلی فروشگاه (internalNote) هم اینجا.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, profile } = guard;
  const { id } = await context.params;

  const order = await db.order.findFirst({
    where: { id, orderType: "PRODUCT", shopId: session.id },
    include: { customer: { select: { id: true, displayName: true, role: true } } },
  });
  if (!order) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد." }, { status: 404 });
  }

  let body: { status?: string; trackingNumber?: string; internalNote?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  /* یادداشت داخلی — بدون تغییر وضعیت */
  if (typeof body.internalNote === "string") {
    const note = body.internalNote.trim().slice(0, 500);
    await db.order.update({ where: { id: order.id }, data: { internalNote: note || null } });
    if (!body.status) {
      return NextResponse.json({ ok: true, noteSaved: true });
    }
  }

  const toStatus = String(body.status ?? "");
  const fromStatus = order.status;

  if (!(PRODUCT_ORDER_ALLOWED_TRANSITIONS[fromStatus] ?? []).includes(toStatus)) {
    return NextResponse.json(
      {
        ok: false,
        error: `انتقال از «${PRODUCT_ORDER_STATUS_FA[fromStatus as ProductOrderStatus] ?? fromStatus}» به «${PRODUCT_ORDER_STATUS_FA[toStatus as ProductOrderStatus] ?? toStatus}» مجاز نیست.`,
      },
      { status: 409 },
    );
  }

  const { loadPlatformSettings } = await import("@/server/installer-view");
  const platformSettings = await loadPlatformSettings();

  /* ارسال بدون شماره پیگیری ممنوع (دستور مالک بخش ۳.۴) */
  if (toStatus === "SHIPPED") {
    const trackingNumber = String(body.trackingNumber ?? "").trim();
    if (trackingNumber.length < 3) {
      return NextResponse.json(
        { ok: false, error: "ثبت ارسال بدون شماره پیگیری مجاز نیست — شماره پیگیری مرسوله را وارد کنید." },
        { status: 400 },
      );
    }
    /* تایمر تأیید خودکار مشتری از SHIPPED فعال می‌شود:
       مهلت ارسال (deliveryWindowHours) + مهلت تأیید (approvalWindowHours) */
    const shippedAt = new Date();
    const deadline = new Date(
      shippedAt.getTime()
      + (platformSettings.product.deliveryWindowHours + platformSettings.escrow.approvalWindowHours) * 60 * 60 * 1000,
    );
    await db.order.update({
      where: { id: order.id },
      data: { status: toStatus, trackingNumber, shippedAt, customerApprovalDeadline: deadline },
    });
  } else if (toStatus === "DELIVERED") {
    await db.order.update({
      where: { id: order.id },
      data: {
        status: toStatus,
        deliveredAt: new Date(),
        customerApprovalDeadline: new Date(Date.now() + platformSettings.escrow.approvalWindowHours * 60 * 60 * 1000),
      },
    });
  } else if (toStatus === "COMPLETED") {
    await db.order.update({
      where: { id: order.id },
      data: { status: toStatus, completedAt: new Date() },
    });
  } else {
    await db.order.update({ where: { id: order.id }, data: { status: toStatus } });
  }

  const statusNotes: Record<string, string> = {
    PREPARING: "فروشگاه آماده‌سازی سفارش را آغاز کرد.",
    SHIPPED: `سفارش ارسال شد — شماره پیگیری: ${String(body.trackingNumber ?? "").trim()}`,
    DELIVERED: "مرسوله به دست مشتری رسید.",
    COMPLETED: "سفارش تکمیل شد.",
  };

  await appendOrderEvent({
    orderId: order.id,
    fromStatus,
    toStatus,
    eventType: `PRODUCT_${toStatus}`,
    actorId: session.id,
    actorName: profile.shopName,
    actorRole: "shop",
    note: statusNotes[toStatus] ?? "",
    metadata: JSON.stringify({ trackingNumber: body.trackingNumber ?? null }),
  });

  /* اعلان به مشتری — از PAID به بعد همه انتقال‌ها */
  const notificationMap: Record<string, { type: string; title: string; body: (p: string) => string }> = {
    PREPARING: { type: "PRODUCT_STATUS_UPDATED", title: "وضعیت سفارش به‌روز شد", body: () => `سفارش ${order.orderNumber} در حال آماده‌سازی است.` },
    SHIPPED: { type: "ORDER_PRODUCT_SHIPPED", title: "سفارش شما ارسال شد", body: (t) => `سفارش ${order.orderNumber} ارسال شد — شماره پیگیری: ${t}` },
    DELIVERED: { type: "ORDER_PRODUCT_DELIVERED", title: "سفارش تحویل شد", body: () => `سفارش ${order.orderNumber} تحویل شد — لطفاً دریافت را تأیید کنید.` },
  };
  const notif = notificationMap[toStatus];
  if (notif) {
    await notify({
      userId: order.customer.id,
      role: order.customer.role,
      type: notif.type,
      title: notif.title,
      body: notif.body(String(body.trackingNumber ?? "").trim()),
      relatedOrderId: order.id,
    });
  }

  await writeAudit({
    actorId: session.id,
    actorName: profile.shopName,
    actorRole: "shop",
    action: "PRODUCT_ORDER_STATUS_CHANGED",
    entityType: "Order",
    entityId: order.id,
    details: { orderNumber: order.orderNumber, fromStatus, toStatus, trackingNumber: body.trackingNumber ?? null },
  });

  return NextResponse.json({ ok: true, status: toStatus });
}
