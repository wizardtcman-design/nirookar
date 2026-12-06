import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { notify } from "@/server/escrow";
import { auditComplaintAction } from "@/server/complaints";
import { canTransitionComplaintStatus, COMPLAINT_STATUS_FA, type ComplaintStatus } from "@shared/complaint-core";

/**
 * PATCH /api/admin/complaints/[id] — تغییر وضعیت پرونده توسط ادمین (بیلد 025).
 * گذارهای مجاز با canTransitionComplaintStatus هسته مشترک کنترل می‌شود؛
 * تغییر وضعیت با Audit COMPLAINT_STATUS_CHANGED + اعلان طرفین.
 */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin("violations.view");
  if (!guard.ok) return guard.response;
  const admin = guard.user;

  const { id } = await context.params;
  const complaint = await db.objection.findUnique({
    where: { id },
    select: {
      id: true,
      orderId: true,
      status: true,
      order: { select: { orderNumber: true, customerId: true, installerId: true, shopId: true } },
    },
  });
  if (!complaint) {
    return NextResponse.json({ ok: false, error: "پرونده یافت نشد." }, { status: 404 });
  }

  let body: { status?: string; note?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const toStatus = String(body.status ?? "").toUpperCase() as ComplaintStatus;
  const validStatuses: ComplaintStatus[] = [
    "OPEN",
    "UNDER_REVIEW",
    "NEED_INFO",
    "RESOLVED_REJECTED",
    "RESOLVED_REFUND",
    "RESOLVED_PARTIAL",
    "RESOLVED_PENALTY",
    "CLOSED",
  ];
  if (!validStatuses.includes(toStatus)) {
    return NextResponse.json({ ok: false, error: "وضعیت نامعتبر است." }, { status: 422 });
  }
  if (!canTransitionComplaintStatus(complaint.status, toStatus)) {
    return NextResponse.json(
      { ok: false, error: `گذار از «${COMPLAINT_STATUS_FA[complaint.status as ComplaintStatus] ?? complaint.status}» به «${COMPLAINT_STATUS_FA[toStatus]}» مجاز نیست.` },
      { status: 409 },
    );
  }

  const now = new Date();
  const data: Record<string, unknown> = { status: toStatus };
  const closedStatuses = ["RESOLVED_REJECTED", "RESOLVED_REFUND", "RESOLVED_PARTIAL", "RESOLVED_PENALTY", "CLOSED"];
  if (closedStatuses.includes(toStatus)) {
    data.closedAt = now;
    if (!complaint.order) data.resolvedAt = now;
  }

  await db.objection.update({ where: { id }, data });

  await auditComplaintAction("COMPLAINT_STATUS_CHANGED", { id: admin.id, name: admin.displayName, role: admin.role }, id, {
    fromStatus: complaint.status,
    toStatus,
    note: body.note ?? null,
  });

  /* اعلان به طرفین سفارش */
  if (complaint.order) {
    const recipients = new Set<string>();
    if (complaint.order.customerId) recipients.add(complaint.order.customerId);
    if (complaint.order.installerId) recipients.add(complaint.order.installerId);
    if (complaint.order.shopId) recipients.add(complaint.order.shopId);
    for (const userId of recipients) {
      const user = await db.user.findUnique({ where: { id: userId }, select: { role: true } });
      await notify({
        userId,
        role: user?.role ?? "customer",
        type: "COMPLAINT_STATUS_CHANGED",
        title: "وضعیت پرونده شکایت تغییر کرد",
        body: `وضعیت پرونده سفارش ${complaint.order.orderNumber} به «${COMPLAINT_STATUS_FA[toStatus]}» تغییر کرد.`,
        relatedOrderId: complaint.orderId,
      });
    }
  }

  return NextResponse.json({ ok: true, status: toStatus });
}
