import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import { sweepComplaintSla } from "@/server/complaints";
import { loadPlatformSettings } from "@/server/installer-view";
import { COMPLAINT_PRIORITY_FA, COMPLAINT_STATUS_FA, COMPLAINT_TYPE_FA } from "@shared/complaint-core";
import type { ComplaintPriority, ComplaintStatus, ComplaintType } from "@shared/complaint-core";

/**
 * GET /api/complaints/me — فهرست شکایت‌های کاربر جاری (بیلد 025).
 * هر طرف فقط پرونده‌های خودش؛ بدون یادداشت داخلی ادمین؛ SLA lazy sweep
 * در ابتدای خواندن اجرا می‌شود (بدون cron).
 */
export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای دیدن شکایت‌ها باید وارد شوید." }, { status: 401 });
  }

  /* sweep کسری SLA — lazy و idempotent */
  await sweepComplaintSla();

  const complaints = await db.objection.findMany({
    where: {
      OR: [
        { openedByUserId: session.id },
        { customerId: session.id },
        { againstUserId: session.id },
        { againstShopId: session.id },
        { customer: { userId: session.id } },
      ],
    },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      orderId: true,
      order: { select: { orderNumber: true, orderType: true } },
      type: true,
      priority: true,
      status: true,
      subject: true,
      description: true,
      reason: true,
      objectionType: true,
      openedByRole: true,
      createdAt: true,
      slaDueAt: true,
      escalatedAt: true,
      closedAt: true,
      resolvedAt: true,
      resolutionType: true,
      resolutionNote: true,
      refundAmount: true,
      penaltyAmount: true,
      messages: { where: { isInternal: false }, select: { id: true }, take: 1 },
    },
  });

  const settings = await loadPlatformSettings();
  const now = new Date();

  return NextResponse.json({
    ok: true,
    complaintsEnabled: settings.complaints.enabled,
    complaints: complaints.map((c) => ({
      id: c.id,
      orderId: c.orderId,
      orderNumber: c.order?.orderNumber ?? null,
      orderType: (c.order?.orderType ?? "SERVICE") as "SERVICE" | "PRODUCT",
      type: (c.type as ComplaintType) ?? "OTHER",
      typeFa: COMPLAINT_TYPE_FA[(c.type as ComplaintType) ?? "OTHER"],
      legacyObjectionType: c.objectionType,
      priority: (c.priority as ComplaintPriority) ?? "NORMAL",
      priorityFa: COMPLAINT_PRIORITY_FA[(c.priority as ComplaintPriority) ?? "NORMAL"],
      status: (c.status as ComplaintStatus),
      statusFa: COMPLAINT_STATUS_FA[(c.status as ComplaintStatus) ?? "OPEN"] ?? c.status,
      subject: c.subject || "اعتراض سفارش",
      description: c.description || c.reason,
      openedByRole: c.openedByRole,
      createdAt: c.createdAt.toISOString(),
      slaDueAt: c.slaDueAt?.toISOString() ?? null,
      escalated: c.escalatedAt != null,
      closedAt: c.closedAt?.toISOString() ?? null,
      resolutionType: c.resolutionType,
      resolutionNote: c.resolutionNote,
      refundAmount: c.refundAmount,
      penaltyAmount: c.penaltyAmount,
      hasMessages: c.messages.length > 0,
      slaOverdue:
        c.slaDueAt != null &&
        now.getTime() > c.slaDueAt.getTime() &&
        !["RESOLVED_REJECTED", "RESOLVED_REFUND", "RESOLVED_PARTIAL", "RESOLVED_PENALTY", "CLOSED"].includes(c.status),
    })),
  });
}
