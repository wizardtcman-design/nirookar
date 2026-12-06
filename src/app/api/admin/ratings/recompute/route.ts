import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { recomputeTargetAggregates, type RecomputeTargetType } from "@/server/ratings";

/**
 * POST /api/admin/ratings/recompute — بازمحاسبه تجمیعی امتیازها (بیلد 025).
 * بدنه: { targetType: "INSTALLER"|"SHOP"|"PRODUCT", targetId } یا بدون بدنه =
 * بازمحاسبه همه اهداف دارای امتیاز. idempotent؛ پس از تغییر وزن معیارها
 * از ادمین صدا زده می‌شود + Audit RATINGS_RECOMPUTED.
 */
export async function POST(request: Request) {
  const guard = await requireAdmin("users.manage");
  if (!guard.ok) return guard.response;
  const admin = guard.user;

  let body: { targetType?: string; targetId?: string } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  const results: Array<{ targetType: string; targetId: string; recomputed: boolean; ratingCount: number; reason: string | null }> = [];

  if (body.targetType && body.targetId) {
    const targetType = String(body.targetType).toUpperCase() as RecomputeTargetType;
    if (!["INSTALLER", "SHOP", "PRODUCT"].includes(targetType)) {
      return NextResponse.json({ ok: false, error: "targetType باید INSTALLER، SHOP یا PRODUCT باشد." }, { status: 400 });
    }
    const result = await recomputeTargetAggregates(targetType, body.targetId);
    results.push({ targetType, targetId: body.targetId, ...result });
  } else {
    /* بازمحاسبه همه اهداف — نصاب‌ها، فروشگاه‌ها و محصول‌های دارای امتیاز فعال */
    const targets = await db.rating.findMany({
      where: { status: "ACTIVE" },
      select: { targetUserId: true, targetShopId: true, targetProductId: true },
      distinct: ["targetUserId", "targetShopId", "targetProductId"],
    });

    const installerIds = new Set<string>();
    const shopIds = new Set<string>();
    const productIds = new Set<string>();
    for (const t of targets) {
      if (t.targetUserId) installerIds.add(t.targetUserId);
      if (t.targetShopId) shopIds.add(t.targetShopId);
      if (t.targetProductId) productIds.add(t.targetProductId);
    }

    for (const targetId of installerIds) {
      const r = await recomputeTargetAggregates("INSTALLER", targetId);
      results.push({ targetType: "INSTALLER", targetId, ...r });
    }
    for (const targetId of shopIds) {
      const r = await recomputeTargetAggregates("SHOP", targetId);
      results.push({ targetType: "SHOP", targetId, ...r });
    }
    for (const targetId of productIds) {
      const r = await recomputeTargetAggregates("PRODUCT", targetId);
      results.push({ targetType: "PRODUCT", targetId, ...r });
    }
  }

  const recomputedCount = results.filter((r) => r.recomputed).length;

  await db.auditLog.create({
    data: {
      actorId: admin.id,
      actorName: admin.displayName,
      actorRole: admin.role,
      action: "RATINGS_RECOMPUTED",
      entityType: "Rating",
      entityId: null,
      details: JSON.stringify({ recomputedCount, totalScanned: results.length }),
    },
  });

  return NextResponse.json({ ok: true, recomputedCount, results });
}
