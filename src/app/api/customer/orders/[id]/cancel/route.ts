import { NextResponse } from "next/server";
import { canCustomerCancel } from "@shared/order-core";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { loadPlatformSettings } from "@/server/installer-view";
import { appendOrderEvent } from "@/server/orders";
import { settleCustomerCancellation } from "@/server/escrow";
import { getSessionUser } from "@/server/session";

/**
 * POST /api/customer/orders/[id]/cancel — لغو سفارش توسط مشتری (بیلد 015 + 017).
 *
 * بیلد 017 — بخش ۱۰: لغو تا قبل از شروع کار (IN_PROGRESS) ممکن است. اگر امانی
 * HELD باشد، تسویه شفاف انجام می‌شود:
 * - IN_PERSON_VISIT → بیعانه طبق escrow.forfeitSplitOnCancel بین پلتفرم و نصاب
 *   تقسیم می‌شود (PARTIALLY_FORFEITED + دو ردیف WalletLedger).
 * - CALCULATOR / PHOTO_VISIT → بازگشت کامل به مشتری (REFUNDED).
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "لغو سفارش فقط برای حساب مشتری فعال است." }, { status: 403 });
  }

  const { id } = await context.params;

  let body: { reason?: string } = {};
  try {
    body = (await request.json()) as { reason?: string };
  } catch {
    body = {};
  }
  const reason = String(body.reason ?? "").trim().slice(0, 300) || "لغو توسط مشتری";

  const order = await db.order.findUnique({ where: { id } });
  if (!order || order.customerId !== session.id) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد." }, { status: 404 });
  }
  if (!canCustomerCancel(order.status)) {
    return NextResponse.json(
      { ok: false, error: "سفارش در حین کار یا پس از آن قابل لغو نیست — از «اعتراض دارم» در مرحله تأیید استفاده کنید." },
      { status: 400 },
    );
  }

  const settings = await loadPlatformSettings();

  /* بیلد 024 — چرخهٔ رزرو موجودی:
   * - سفارش محصول پرداخت‌نشده (ACTIVE رزرو) → آزادسازی بدون تغییر onHand
   * - سفارش محصول پرداخت‌شده (COMMITTED) → بازگشت موجودی طبق restockOnCancel */
  try {
    const { releaseOrderReservations, restockOrderItems } = await import("@/server/inventory");
    if (order.escrowStatus === "HELD") {
      await restockOrderItems(order.id, {
        kind: "CANCEL",
        actorUserId: session.id,
        actorName: session.displayName,
        actorRole: session.role,
      });
    } else {
      await releaseOrderReservations(order.id, reason);
    }
  } catch {
    /* سفارش خدمت — رزروی وجود ندارد؛ بی‌اثر */
  }

  const updated = await db.order.update({
    where: { id: order.id },
    data: {
      status: "CANCELLED",
      cancelReason: reason,
      cancelBy: "customer",
    },
  });

  await appendOrderEvent({
    orderId: order.id,
    fromStatus: order.status,
    toStatus: "CANCELLED",
    eventType: "CANCELLED",
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    note: `سفارش توسط مشتری لغو شد — دلیل: ${reason}`,
  });

  /* تسویه امانی طبق روش سفارش — قبل از لغو، امانی HELD است
   * بیلد 027 — سفارش حمل: هزینهٔ لغو درصد از تنظیمات (S11) */
  await settleCustomerCancellation(
    {
      id: order.id,
      orderNumber: order.orderNumber,
      customerId: order.customerId,
      installerId: order.installerId,
      pricingMethod: order.pricingMethod,
      escrowStatus: order.escrowStatus,
      serviceKind: order.serviceKind,
    },
    { id: session.id, name: session.displayName, role: session.role },
    settings,
  );

  await writeAudit({
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    action: "ORDER_CANCELLED",
    entityType: "Order",
    entityId: order.id,
    details: { orderNumber: order.orderNumber, reason, cancelBy: "customer", escrowStatusBefore: order.escrowStatus },
  });

  return NextResponse.json({ ok: true, status: updated.status });
}
