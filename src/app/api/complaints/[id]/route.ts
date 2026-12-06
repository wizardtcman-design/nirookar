import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import { isAdminRole } from "@/server/session";
import { sweepComplaintSla } from "@/server/complaints";

/**
 * GET /api/complaints/[id] — پرونده شکایت با گفتگو و تایم‌لاین (بیلد 025).
 * RBAC: فقط طرفین سفارش و ادمین. یادداشت داخلی ادمین (isInternal) هرگز در
 * خروجی کاربران نمی‌آید. تایم‌لاین = تغییر وضعیت‌ها از Audit (بدون دستکاری).
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای دیدن پرونده باید وارد شوید." }, { status: 401 });
  }

  const { id } = await context.params;
  const complaint = await db.objection.findUnique({
    where: { id },
    select: {
      id: true,
      orderId: true,
      order: { select: { id: true, orderNumber: true, orderType: true, customerId: true, installerId: true, shopId: true } },
      customerId: true,
      type: true,
      priority: true,
      status: true,
      subject: true,
      description: true,
      reason: true,
      objectionType: true,
      openedByUserId: true,
      openedByRole: true,
      createdAt: true,
      slaDueAt: true,
      escalatedAt: true,
      closedAt: true,
      resolvedAt: true,
      resolutionType: true,
      resolutionNote: true,
      resolutionNotes: true,
      refundAmount: true,
      penaltyAmount: true,
      penaltyPoints: true,
      firstResponseAt: true,
      assignedAdminId: true,
      secondApprovalAdminId: true,
      pendingResolutionJson: true,
    },
  });
  if (!complaint) {
    return NextResponse.json({ ok: false, error: "پرونده یافت نشد." }, { status: 404 });
  }

  const admin = isAdminRole(session.role);
  const order = complaint.order;
  const isParty =
    order &&
    (order.customerId === session.id ||
      order.installerId === session.id ||
      order.shopId === session.id ||
      complaint.openedByUserId === session.id);
  if (!admin && !isParty) {
    return NextResponse.json({ ok: false, error: "دسترسی به این پرونده فقط برای طرفین سفارش است." }, { status: 403 });
  }

  /* sweep کسری SLA — lazy */
  await sweepComplaintSla();

  const messages = await db.complaintMessage.findMany({
    where: { complaintId: id, ...(admin ? {} : { isInternal: false }) },
    orderBy: { createdAt: "asc" },
    take: 100,
    select: {
      id: true,
      senderUserId: true,
      senderRole: true,
      sender: { select: { displayName: true } },
      body: true,
      attachmentUrl: true,
      isInternal: true,
      createdAt: true,
    },
  });

  /* تایم‌لاین از Audit — فقط رویدادهای همین پرونده */
  const audits = await db.auditLog.findMany({
    where: { entityType: "Objection", entityId: id },
    orderBy: { createdAt: "asc" },
    take: 50,
    select: { id: true, action: true, actorName: true, actorRole: true, createdAt: true, details: true },
  });

  const now = new Date();
  return NextResponse.json({
    ok: true,
    complaint: {
      id: complaint.id,
      orderId: complaint.orderId,
      orderNumber: order?.orderNumber ?? null,
      orderType: (order?.orderType ?? "SERVICE") as "SERVICE" | "PRODUCT",
      type: complaint.type,
      priority: complaint.priority,
      status: complaint.status,
      subject: complaint.subject || "اعتراض سفارش",
      description: complaint.description || complaint.reason,
      openedByRole: complaint.openedByRole,
      createdAt: complaint.createdAt.toISOString(),
      slaDueAt: complaint.slaDueAt?.toISOString() ?? null,
      escalatedAt: complaint.escalatedAt?.toISOString() ?? null,
      closedAt: complaint.closedAt?.toISOString() ?? null,
      resolvedAt: complaint.resolvedAt?.toISOString() ?? null,
      resolutionType: complaint.resolutionType,
      resolutionNote: admin ? (complaint.resolutionNotes ?? complaint.resolutionNote) : complaint.resolutionNote,
      refundAmount: complaint.refundAmount,
      penaltyAmount: complaint.penaltyAmount,
      penaltyPoints: complaint.penaltyPoints,
      firstResponseAt: complaint.firstResponseAt?.toISOString() ?? null,
      slaOverdue:
        complaint.slaDueAt != null &&
        now.getTime() > complaint.slaDueAt.getTime() &&
        !["RESOLVED_REJECTED", "RESOLVED_REFUND", "RESOLVED_PARTIAL", "RESOLVED_PENALTY", "CLOSED"].includes(complaint.status),
      /* پیش‌نویس اقدام مالی در انتظار تأیید دوم — فقط ادمین */
      pendingResolution: admin && complaint.pendingResolutionJson ? JSON.parse(complaint.pendingResolutionJson) : null,
      secondApproved: admin ? Boolean(complaint.secondApprovalAdminId) : undefined,
    },
    messages: messages.map((m) => ({
      id: m.id,
      senderUserId: m.senderUserId,
      senderRole: m.senderRole,
      senderName: m.sender?.displayName ?? null,
      body: m.body,
      attachmentUrl: m.attachmentUrl,
      isInternal: admin ? m.isInternal : false,
      createdAt: m.createdAt.toISOString(),
    })),
    timeline: audits.map((a) => ({
      id: a.id,
      action: a.action,
      actorName: a.actorName,
      actorRole: a.actorRole,
      createdAt: a.createdAt.toISOString(),
    })),
  });
}
