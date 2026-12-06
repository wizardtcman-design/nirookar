import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { serializePublicRating } from "@/server/ratings";

/**
 * GET /api/admin/ratings — فهرست امتیازها برای پنل ادمین (بیلد 025).
 * فیلتر: هدف/معیار/وضعیت/بازه. شامل هویت واقعی مشتری حتی ناشناس
 * (ادمین ناشناس را می‌بیند — طبق دستور) ولی هیچ شماره/آدرسی نیست.
 */
export async function GET(request: Request) {
  const guard = await requireAdmin("users.view");
  if (!guard.ok) return guard.response;

  const url = new URL(request.url);
  const status = url.searchParams.get("status") ?? "";
  const targetType = url.searchParams.get("targetType") ?? "";
  const criterion = url.searchParams.get("criterion") ?? "";
  const since = url.searchParams.get("since") ?? "";
  const page = Math.max(1, Math.round(Number(url.searchParams.get("page") ?? "1") || 1));
  const pageSize = Math.min(50, Math.max(1, Math.round(Number(url.searchParams.get("pageSize") ?? "20") || 20)));

  const where: Record<string, unknown> = {};
  if (["ACTIVE", "HIDDEN_BY_ADMIN", "REMOVED"].includes(status)) where.status = status;
  if (["SERVICE", "PRODUCT"].includes(targetType)) where.orderType = targetType;
  if (since && !Number.isNaN(Date.parse(since))) where.createdAt = { gte: new Date(since) };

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
        /* ادمین حتی برای امتیاز ناشناس، هویت واقعی را در فیلد جدا می‌بیند */
        raterUserId: true,
        targetUserId: true,
        targetShopId: true,
        targetProductId: true,
        status: true,
        hiddenReason: true,
      },
    }),
  ]);

  /* فیلتر معیار پس از خواندن — JSON است؛ سقف صفحه کم است و عملی */
  const filtered = criterion
    ? ratings.filter((r) => {
        try {
          return Object.keys(JSON.parse(r.criteriaScores) as Record<string, unknown>).includes(criterion);
        } catch {
          return false;
        }
      })
    : ratings;

  const enriched = filtered.map((r) => {
    const base = serializePublicRating(r);
    return {
      ...base,
      /* ادمین هویت واقعی را می‌بیند — حتی ناشناس */
      adminRaterDisplayName: r.rater?.displayName ?? null,
      adminRaterUserId: r.raterUserId,
      targetUserId: r.targetUserId,
      targetShopId: r.targetShopId,
      targetProductId: r.targetProductId,
      status: r.status,
      hiddenReason: r.hiddenReason,
    };
  });

  return NextResponse.json({ ok: true, total: count, page, pageSize, ratings: enriched });
}
