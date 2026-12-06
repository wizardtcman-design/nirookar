import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { csvResponse, parseReportRequest } from "@/server/reports";

/**
 * GET /api/admin/reports/users — رشد ثبت‌نام به تفکیک نقش، فعال روزانه/هفتگی/
 * ماهانی (بر اساس ردیف‌های تله‌متری/رویداد)، نسبت تبدیل (بیلد 025).
 */
export async function GET(request: Request) {
  const guard = await requireAdmin("reports.view");
  if (!guard.ok) return guard.response;
  const ctx = await parseReportRequest(request);
  const sinceWhere = ctx.since ? { createdAt: { gte: ctx.since } } : {};

  const [byRoleRaw, weeklyActive, monthlyActive] = await Promise.all([
    db.user.groupBy({ by: ["role"], _count: { _all: true }, where: sinceWhere }),
    db.appEvent.findFirst({ where: { eventType: "SESSION", createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } }, select: { id: true } }),
    db.appEvent.findFirst({ where: { eventType: "SESSION", createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }, select: { id: true } }),
  ]);

  const dailySessions = await db.appEvent.groupBy({
    by: ["userId"],
    _count: { _all: true },
    where: { eventType: "SESSION", createdAt: { gte: new Date(Date.now() - 86_400_000) }, userId: { not: null } },
  });

  const byRole = Object.fromEntries(byRoleRaw.map((r) => [r.role, r._count._all]));
  const totalUsers = byRoleRaw.reduce((sum, r) => sum + r._count._all, 0);
  const customers = byRole.customer ?? 0;
  const installers = byRole.installer ?? 0;
  const shops = byRole.shop ?? 0;
  /* نسبت تبدیل — نصاب+فروشگاه در برابر مشتری */
  const conversionRate = customers > 0 ? Math.round(((installers + shops) / customers) * 100) : 0;

  if (ctx.wantCsv) {
    const rows: Array<[string, number]> = [
      ["ثبت‌نام مشتری", customers],
      ["ثبت‌نام نصاب", installers],
      ["ثبت‌نام فروشگاه", shops],
      ["فعال روزانه (نشست)", dailySessions.length],
      ["فعال هفتگی (نشست)", weeklyActive ? 1 : 0],
      ["فعال ماهانه (نشست)", monthlyActive ? 1 : 0],
      ["نسبت تبدیل (٪)", conversionRate],
    ];
    return csvResponse(`nirookar-users-${ctx.range}.csv`, ["شاخص", "مقدار"], rows, ctx.maxExportRows);
  }

  return NextResponse.json({
    ok: true,
    range: ctx.range,
    byRole,
    totalUsers,
    conversionRate,
    active: {
      dailySessions: dailySessions.length,
      weekly: Boolean(weeklyActive),
      monthly: Boolean(monthlyActive),
    },
    emptyNotice: totalUsers === 0 ? "در این بازه ثبت‌نامی انجام نشده است." : null,
  });
}
