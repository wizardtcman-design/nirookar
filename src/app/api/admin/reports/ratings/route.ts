import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { csvResponse, parseReportRequest } from "@/server/reports";
import { RATING_CRITERIA_REGISTRY, ratingDistribution } from "@shared/rating";

/**
 * GET /api/admin/reports/ratings — توزیع، میانگین معیارها، روند (بیلد 025).
 */
export async function GET(request: Request) {
  const guard = await requireAdmin("reports.view");
  if (!guard.ok) return guard.response;
  const ctx = await parseReportRequest(request);
  const sinceWhere = ctx.since ? { createdAt: { gte: ctx.since } } : {};

  const ratings = await db.rating.findMany({
    where: { status: "ACTIVE", ...sinceWhere },
    select: { overallScore: true, criteriaScores: true, orderType: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });

  const distribution = ratingDistribution(ratings.map((r) => r.overallScore));
  const average = ratings.length > 0 ? Math.round((ratings.reduce((sum, r) => sum + r.overallScore, 0) / ratings.length) * 100) / 100 : null;

  const criteriaSums = new Map<string, { total: number; count: number }>();
  for (const r of ratings) {
    try {
      const scores = JSON.parse(r.criteriaScores) as Record<string, number>;
      for (const [code, value] of Object.entries(scores)) {
        criteriaSums.set(code, criteriaSums.get(code) ?? { total: 0, count: 0 });
        const agg = criteriaSums.get(code);
        if (agg) {
          agg.total += Number(value) || 0;
          agg.count += 1;
        }
      }
    } catch {
      /* ردیف خراب — نادیده */
    }
  }
  const criteriaAverages = Object.fromEntries(
    [...criteriaSums.entries()].map(([code, agg]) => [
      code,
      agg.count > 0 ? Math.round((agg.total / agg.count) * 100) / 100 : null,
    ]),
  );

  const byDay = new Map<string, number>();
  for (const r of ratings) {
    const day = r.createdAt.toISOString().slice(0, 10);
    byDay.set(day, (byDay.get(day) ?? 0) + 1);
  }
  const trend = [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([day, count]) => ({ day, count }));

  if (ctx.wantCsv) {
    const rows: Array<[string, string | number]> = [
      ["تعداد امتیاز", ratings.length],
      ["میانگین کل", average ?? "—"],
      ...Object.entries(distribution).map(([star, count]) => [`${star} ستاره`, count] as [string, number]),
      ...Object.entries(criteriaAverages).map(([code, avg]) => [
        `میانگین معیار ${RATING_CRITERIA_REGISTRY.find((c) => c.code === code)?.labelFa ?? code}`,
        avg ?? "—",
      ] as [string, string | number]),
    ];
    return csvResponse(`nirookar-ratings-${ctx.range}.csv`, ["شاخص", "مقدار"], rows, ctx.maxExportRows);
  }

  return NextResponse.json({
    ok: true,
    range: ctx.range,
    total: ratings.length,
    average,
    distribution,
    criteriaAverages,
    trend,
    emptyNotice: ratings.length === 0 ? "در این بازه امتیازی ثبت نشده است." : null,
  });
}
