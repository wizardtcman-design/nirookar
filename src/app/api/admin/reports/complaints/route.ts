import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { csvResponse, parseReportRequest } from "@/server/reports";

/**
 * GET /api/admin/reports/complaints — تعداد، نوع، میانگین زمان پاسخ/حل،
 * نرخ حل به نفع مشتری (بیلد 025).
 */
export async function GET(request: Request) {
  const guard = await requireAdmin("violations.view");
  if (!guard.ok) return guard.response;
  const ctx = await parseReportRequest(request);
  const sinceWhere = ctx.since ? { createdAt: { gte: ctx.since } } : {};

  const complaints = await db.objection.findMany({
    where: sinceWhere,
    select: {
      type: true,
      priority: true,
      status: true,
      createdAt: true,
      firstResponseAt: true,
      resolvedAt: true,
      resolutionType: true,
      customerId: true,
      openedByRole: true,
    },
  });

  const byType = new Map<string, number>();
  const byStatus = new Map<string, number>();
  const byPriority = new Map<string, number>();
  let responseTimeSum = 0;
  let responseTimeCount = 0;
  let resolutionTimeSum = 0;
  let resolutionTimeCount = 0;
  let inCustomerFavor = 0;
  let resolvedCount = 0;

  for (const c of complaints) {
    byType.set(c.type ?? "OTHER", (byType.get(c.type ?? "OTHER") ?? 0) + 1);
    byStatus.set(c.status, (byStatus.get(c.status) ?? 0) + 1);
    byPriority.set(c.priority ?? "NORMAL", (byPriority.get(c.priority ?? "NORMAL") ?? 0) + 1);
    if (c.firstResponseAt) {
      responseTimeSum += c.firstResponseAt.getTime() - c.createdAt.getTime();
      responseTimeCount += 1;
    }
    if (c.resolvedAt) {
      resolutionTimeSum += c.resolvedAt.getTime() - c.createdAt.getTime();
      resolutionTimeCount += 1;
      resolvedCount += 1;
      if (["RESOLVED_REFUND", "RESOLVED_PARTIAL", "RESOLVED_PENALTY"].includes(c.resolutionType ?? "")) {
        inCustomerFavor += 1;
      }
    }
  }

  const avgResponseHours = responseTimeCount > 0 ? Math.round((responseTimeSum / responseTimeCount / 3_600_000) * 10) / 10 : null;
  const avgResolutionHours = resolutionTimeCount > 0 ? Math.round((resolutionTimeSum / resolutionTimeCount / 3_600_000) * 10) / 10 : null;
  const customerFavorRate = resolvedCount > 0 ? Math.round((inCustomerFavor / resolvedCount) * 100) : null;

  if (ctx.wantCsv) {
    const rows: Array<[string, string | number]> = [
      ["تعداد شکایت", complaints.length],
      ["میانگین زمان اولین پاسخ (ساعت)", avgResponseHours ?? "—"],
      ["میانگین زمان حل (ساعت)", avgResolutionHours ?? "—"],
      ["نرخ حل به نفع مشتری (٪)", customerFavorRate ?? "—"],
      ...[...byType.entries()].map(([k, v]) => [`نوع: ${k}`, v] as [string, number]),
      ...[...byStatus.entries()].map(([k, v]) => [`وضعیت: ${k}`, v] as [string, number]),
      ...[...byPriority.entries()].map(([k, v]) => [`اولویت: ${k}`, v] as [string, number]),
    ];
    return csvResponse(`nirookar-complaints-${ctx.range}.csv`, ["شاخص", "مقدار"], rows, ctx.maxExportRows);
  }

  return NextResponse.json({
    ok: true,
    range: ctx.range,
    total: complaints.length,
    byType: Object.fromEntries(byType),
    byStatus: Object.fromEntries(byStatus),
    byPriority: Object.fromEntries(byPriority),
    avgResponseHours,
    avgResolutionHours,
    customerFavorRate,
    resolvedCount,
    emptyNotice: complaints.length === 0 ? "در این بازه شکایتی ثبت نشده است." : null,
  });
}
