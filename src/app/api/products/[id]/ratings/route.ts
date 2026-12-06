import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { loadPlatformSettings } from "@/server/installer-view";
import { ratingDisplayGate } from "@shared/rating";
import { serializePublicRating } from "@/server/ratings";
import { toPersianDigits } from "@shared/installer-catalog";

/**
 * GET /api/products/[id]/ratings — خروجی عمومی امتیازهای محصول (بیلد 025).
 * امتیازهای کالای حذف‌شده/غیرفعال حفظ و همین‌جا نمایش داده می‌شوند (اگر محصول
 * با شناسه یافت شود)؛ بدون شماره/آدرس/شناسه — ناشناس کامل.
 */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const settings = await loadPlatformSettings();

  const product = await db.product.findUnique({ where: { id }, select: { id: true, deletedAt: true, isActive: true } });
  if (!product) {
    return NextResponse.json({ ok: false, error: "محصول یافت نشد." }, { status: 404 });
  }

  const url = new URL(request.url);
  const page = Math.max(1, Math.round(Number(url.searchParams.get("page") ?? "1") || 1));
  const pageSize = Math.min(20, Math.max(1, Math.round(Number(url.searchParams.get("pageSize") ?? "10") || 10)));

  const where = { targetProductId: id, status: "ACTIVE" as const };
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

  const all = await db.rating.findMany({ where, select: { overallScore: true } });
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } as Record<1 | 2 | 3 | 4 | 5, number>;
  for (const row of all) {
    const key = Math.min(5, Math.max(1, Math.round(row.overallScore))) as 1 | 2 | 3 | 4 | 5;
    distribution[key] += 1;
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
    productRemoved: product.deletedAt != null,
    page,
    pageSize,
    total: count,
    ratings: ratings.map(serializePublicRating),
    messageFa: gate.displayable
      ? null
      : `${gate.labelFa} — حداقل ${toPersianDigits(settings.rating.minRatingsToDisplay)} امتیاز لازم است.`,
  });
}
