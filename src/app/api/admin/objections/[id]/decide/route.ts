import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { appendOrderEvent } from "@/server/orders";
import { notify } from "@/server/escrow";
import { requireAdmin } from "@/server/guards";
import { restockOrderItems } from "@/server/inventory";

/**
 * PATCH /api/admin/objections/[id]/decide — داوری ادمین روی اعتراض/مرجوعی (بیلد 024).
 * بدنه: { decision: "APPROVED" | "REJECTED", note?: string }
 *
 * مرجوعی محصول تأییدشده (PRODUCT_RETURN):
 * - بازگشت موجودی طبق restockOnApprovedReturn + حرکت IN_RETURN (موتور انبار)
 * - بازگشت مبلغ امانی به مشتری (escrowHold → REFUNDED) در سفارش‌های PRODUCT
 * - اعلان به مشتری و فروشگاه + Audit کامل
 */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin("shops.manage");
  if (!guard.ok) return guard.response;
  const { id } = await context.params;

  let body: { decision?: string; note?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }
  const decision = String(body.decision ?? "").toUpperCase();
  if (!["APPROVED", "REJECTED"].includes(decision)) {
    return NextResponse.json({ ok: false, error: "تصمیم باید APPROVED یا REJECTED باشد." }, { status: 400 });
  }
  const note = String(body.note ?? "").trim().slice(0, 400) || null;

  const objection = await db.objection.findUnique({
    where: { id },
    include: {
      order: {
        select: {
          id: true,
          orderNumber: true,
          customerId: true,
          customer: { select: { id: true, displayName: true, role: true } },
          shopId: true,
          orderType: true,
          status: true,
          escrowStatus: true,
          escrowHold: { select: { id: true, status: true } },
        },
      },
    },
  });
  if (!objection) {
    return NextResponse.json({ ok: false, error: "اعتراض یافت نشد." }, { status: 404 });
  }
  if (objection.status !== "OPEN" && objection.status !== "ESCALATED") {
    return NextResponse.json({ ok: false, error: "این اعتراض قبلاً داوری شده است." }, { status: 409 });
  }

  const order = objection.order;

  await db.$transaction(async (tx) => {
    await tx.objection.update({
      where: { id },
      data: { status: "RESOLVED", resolvedAt: new Date(), resolutionNote: note ?? (decision === "APPROVED" ? "درخواست تأیید شد" : "درخواست رد شد") },
    });

    if (decision === "APPROVED" && order.orderType === "PRODUCT" && order.escrowHold && order.escrowHold.status === "HELD") {
      await tx.escrowHold.update({
        where: { id: order.escrowHold.id },
        data: { status: "REFUNDED", refundedAt: new Date(), reason: "مرجوعی تأییدشده ادمین" },
      });
      await tx.order.update({
        where: { id: order.id },
        data: { status: "RETURNED", escrowStatus: "REFUNDED" },
      });
    }
  });

  let restocked = 0;
  if (decision === "APPROVED" && order.orderType === "PRODUCT") {
    restocked = await restockOrderItems(order.id, {
      kind: "APPROVED_RETURN",
      actorUserId: guard.user.id,
      actorName: guard.user.displayName,
      actorRole: guard.user.role,
    });
  }

  await appendOrderEvent({
    orderId: order.id,
    fromStatus: order.status,
    toStatus: decision === "APPROVED" ? "RETURNED" : order.status,
    eventType: decision === "APPROVED" ? "RETURN_APPROVED" : "RETURN_REJECTED",
    actorId: guard.user.id,
    actorName: guard.user.displayName,
    actorRole: guard.user.role,
    note: `داوری ادمین: ${decision === "APPROVED" ? "مرجوعی تأیید شد" : "مرجوعی رد شد"}${note ? ` — ${note}` : ""}`,
    metadata: JSON.stringify({ objectionId: id, decision, restocked }),
  });

  if (decision === "APPROVED") {
    await notify({
      userId: order.customerId,
      role: order.customer.role,
      type: "RETURN_APPROVED",
      title: "درخواست مرجوعی شما تأیید شد",
      body: `سفارش ${order.orderNumber} — مبلغ امانی بازگردانده می‌شود و کالا به فروشگاه برگشت داده شد.`,
      relatedOrderId: order.id,
    });
    if (order.shopId) {
      await notify({
        userId: order.shopId,
        role: "shop",
        type: "RETURN_APPROVED",
        title: "مرجوعی سفارش تأیید شد",
        body: `سفارش ${order.orderNumber} به موجب داوری ادمین مرجوع شد${restocked > 0 ? " و موجودی کالا بازگشت داده شد" : ""}.`,
        relatedOrderId: order.id,
      });
    }
  } else if (order.customerId) {
    await notify({
      userId: order.customerId,
      role: order.customer.role,
      type: "RETURN_REJECTED",
      title: "درخواست مرجوعی رد شد",
      body: `سفارش ${order.orderNumber} — داوری ادمین به نتیجه نرسید${note ? `: ${note}` : "."}`,
      relatedOrderId: order.id,
    });
  }

  await writeAudit({
    actorId: guard.user.id,
    actorName: guard.user.displayName,
    actorRole: guard.user.role,
    action: decision === "APPROVED" ? "RETURN_APPROVED" : "RETURN_REJECTED",
    entityType: "Objection",
    entityId: id,
    details: { orderId: order.id, orderNumber: order.orderNumber, decision, note, restocked },
  });

  return NextResponse.json({ ok: true, decision, restocked });
}
