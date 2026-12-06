import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { loadPlatformSettings } from "@/server/installer-view";
import { ratingDisplayGate } from "@shared/rating";
import { serializePublicRating } from "@/server/ratings";
import { toPersianDigits } from "@shared/installer-catalog";

/**
 * GET /api/installers/[id]/ratings — خروجی عمومی امتیازهای نصاب (بیلد 025).
 * میانگین، تعداد، توزیع ۱..۵، آخرین N نظر با پاسخ، درصد رضایت و تفکیک معیارها.
 * هیچ شماره/آدرس/شناسه‌ای خارج نمی‌شود؛ امتیاز ناشناس بدون هویت است؛
 * کمتر از حداقل تعداد → «امتیاز کافی ثبت نشده» نه عدد ساختگی.
 */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const settings = await loadPlatformSettings();

  const profile = await db.installerProfile.findUnique({ where: { userId: id }, select: { userId: true } });
  if (!profile) {
    return NextResponse.json({ ok: false, error: "فروشگاه یافت نشد." }, { status: 404 });
  }

  const url = new URL(request.url);
  const page = Math.max(1, Math.round(Number(url.searchParams.get("page") ?? "1") || 1));
  const pageSize = Math.min(20, Math.max(1, Math.round(Number(url.searchParams.get("pageSize") ?? "10") || 10)));

  const where = { targetShopId: id, status: "ACTIVE" as const };
  const [count, ratings] = await Promise.all([
    db.rating.count({ where }),
    db.rating.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        overallScore: true,
        criteriaScores: true,
        comment: true,
        isAnonymous: true,
        rater: { select: { displayName: true } },
        replyBody: true,
        repliedAt: true,
        createdAt: true,
        order: { select: { orderNumber: true } },
      },
    }),
  ]);

  const all = await db.rating.findMany({ where, select: { overallScore: true, criteriaScores: true } });
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } as Record<1 | 2 | 3 | 4 | 5, number>;
  const criteriaSums: Record<string, { total: number; count: number }> = {};
  for (const row of all) {
    const key = Math.min(5, Math.max(1, Math.round(row.overallScore))) as 1 | 2 | 3 | 4 | 5;
    distribution[key] += 1;
    try {
      const scores = JSON.parse(row.criteriaScores) as Record<string, number>;
      for (const [code, value] of Object.entries(scores)) {
        criteriaSums[code] = criteriaSums[code] ?? { total: 0, count: 0 };
        criteriaSums[code].total += Number(value) || 0;
        criteriaSums[code].count += 1;
      }
    } catch {
      /* ردیف خراب — نادیده */
    }
  }

  const average = count > 0 ? all.reduce((sum, r) => sum + r.overallScore, 0) / count : null;
  const gate = ratingDisplayGate(count, settings.rating.minRatingsToDisplay);
  const satisfied = all.filter((r) => r.overallScore >= 4).length;
  const satisfactionPercent = count > 0 ? Math.round((satisfied / count) * 100) : 0;

  return NextResponse.json({
    ok: true,
    average: gate.displayable ? (average != null ? Math.round(average * 100) / 100 : null) : null,
    count,
    displayGate: gate,
    averageLabelFa: gate.displayable ? null : gate.labelFa,
    distribution,
    satisfactionPercent,
    criteriaAverages: Object.fromEntries(
      Object.entries(criteriaSums).map(([code, agg]) => [
        code,
        agg.count > 0 ? Math.round((agg.total / agg.count) * 100) / 100 : null,
      ]),
    ),
    page,
    pageSize,
    total: count,
    ratings: ratings.map(serializePublicRating),
    messageFa: gate.displayable
      ? null
      : `${gate.labelFa} — حداقل ${toPersianDigits(settings.rating.minRatingsToDisplay)} امتیاز لازم است.`,
  });
}
