import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { sweepComplaintSla } from "@/server/complaints";
import { COMPLAINT_PRIORITY_ORDER, COMPLAINT_PRIORITY_FA, COMPLAINT_STATUS_FA, COMPLAINT_TYPE_FA } from "@shared/complaint-core";
import type { ComplaintPriority, ComplaintStatus, ComplaintType } from "@shared/complaint-core";

/**
 * GET /api/admin/complaints — صف شکایات برای ادمین (بیلد 025).
 * فیلتر نوع/وضعیت/اولویت/بازه/فروشگاه/نصاب؛ مرتب‌سازی بر اساس اولویت سپس
 * قدیمی‌ترین؛ sweep کسری SLA در ابتدای خواندن (بدون cron).
 */
export async function GET(request: Request) {
  const guard = await requireAdmin("violations.view");
  if (!guard.ok) return guard.response;

  /* sweep کسری SLA — lazy و idempotent */
  const escalatedCount = await sweepComplaintSla();

  const url = new URL(request.url);
  const status = url.searchParams.get("status") ?? "";
  const type = url.searchParams.get("type") ?? "";
  const priority = url.searchParams.get("priority") ?? "";
  const since = url.searchParams.get("since") ?? "";
  const shopId = url.searchParams.get("shopId") ?? "";
  const installerId = url.searchParams.get("installerId") ?? "";
  const page = Math.max(1, Math.round(Number(url.searchParams.get("page") ?? "1") || 1));
  const pageSize = Math.min(50, Math.max(1, Math.round(Number(url.searchParams.get("pageSize") ?? "25") || 25)));

  const where: Record<string, unknown> = {};
  if (status) where.status = { in: status.split(",").map((s) => s.trim()).filter(Boolean) };
  if (type) where.type = type;
  if (priority) where.priority = priority;
  if (shopId) where.againstShopId = shopId;
  if (installerId) where.againstUserId = installerId;
  if (since && !Number.isNaN(Date.parse(since))) {
    where.createdAt = { gte: new Date(since) };
  }

  const [count, complaints] = await Promise.all([
    db.objection.count({ where }),
    db.objection.findMany({
      where,
      orderBy: [{ createdAt: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        orderId: true,
        order: { select: { orderNumber: true, orderType: true } },
        customerId: true,
        customer: { select: { displayName: true } },
        againstUserId: true,
        againstUser: { select: { displayName: true } },
        againstShopId: true,
        againstShop: { select: { displayName: true } },
        type: true,
        priority: true,
        status: true,
        subject: true,
        description: true,
        reason: true,
        openedByRole: true,
        createdAt: true,
        slaDueAt: true,
        escalatedAt: true,
        resolvedAt: true,
        closedAt: true,
        resolutionType: true,
        refundAmount: true,
        penaltyAmount: true,
        assignedAdmin: { select: { displayName: true } },
        messages: { select: { isInternal: true, createdAt: true } },
      },
    }),
  ]);

  const now = new Date();
  const openStatuses = ["OPEN", "UNDER_REVIEW", "NEED_INFO", "ESCALATED"];

  /* مرتب‌سازی صف: اولویت سپس SLA نزدیک‌تر */
  const priorityRank = (p: string) => COMPLAINT_PRIORITY_ORDER.indexOf(p as ComplaintPriority);
  const sorted = [...complaints].sort((a, b) => {
    const pr = priorityRank(a.priority) - priorityRank(b.priority);
    if (pr !== 0) return pr;
    return a.createdAt.getTime() - b.createdAt.getTime();
  });

  return NextResponse.json({
    ok: true,
    total: count,
    page,
    pageSize,
    escalatedInSweep: escalatedCount,
    complaints: sorted.map((c) => ({
      id: c.id,
      orderId: c.orderId,
      orderNumber: c.order?.orderNumber ?? null,
      orderType: (c.order?.orderType ?? "SERVICE") as "SERVICE" | "PRODUCT",
      customerName: c.customer?.displayName ?? null,
      againstName: c.againstUser?.displayName ?? c.againstShop?.displayName ?? null,
      type: (c.type as ComplaintType) ?? "OTHER",
      typeFa: COMPLAINT_TYPE_FA[(c.type as ComplaintType) ?? "OTHER"],
      priority: (c.priority as ComplaintPriority) ?? "NORMAL",
      priorityFa: COMPLAINT_PRIORITY_FA[(c.priority as ComplaintPriority) ?? "NORMAL"],
      status: (c.status as ComplaintStatus),
      statusFa: COMPLAINT_STATUS_FA[(c.status as ComplaintStatus) ?? "OPEN"] ?? c.status,
      subject: c.subject || "اعتراض سفارش",
      description: c.description || c.reason,
      openedByRole: c.openedByRole,
      createdAt: c.createdAt.toISOString(),
      slaDueAt: c.slaDueAt?.toISOString() ?? null,
      escalatedAt: c.escalatedAt?.toISOString() ?? null,
      closedAt: c.closedAt?.toISOString() ?? null,
      resolvedAt: c.resolvedAt?.toISOString() ?? null,
      resolutionType: c.resolutionType,
      refundAmount: c.refundAmount,
      penaltyAmount: c.penaltyAmount,
      assignedAdminName: c.assignedAdmin?.displayName ?? null,
      messageCount: c.messages.length,
      firstResponseAt: c.messages.filter((m) => !m.isInternal).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())[0]?.createdAt.toISOString() ?? null,
      slaOverdue:
        c.slaDueAt != null &&
        now.getTime() > c.slaDueAt.getTime() &&
        openStatuses.includes(c.status),
      slaRemainingHours:
        c.slaDueAt != null ? Math.round((c.slaDueAt.getTime() - now.getTime()) / 3_600_000) : null,
    })),
  });
}
