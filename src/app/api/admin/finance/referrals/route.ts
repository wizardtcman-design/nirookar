import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";

/**
 * GET /api/admin/finance/referrals — گزارش معرف به تفکیک فروشگاه (بیلد 023 — ۵.۴ تب ۵).
 * شامل معرف‌های منقضی برای تاریخچه (بخش ۹ دستور مالک).
 */
export async function GET() {
  await ensureSeed();
  const guard = await requireAdmin("finance.view");
  if (!guard.ok) return guard.response;

  const now = new Date();
  const attributions = await db.referralAttribution.groupBy({
    by: ["shopId"],
    _count: true,
    _sum: { totalCommissionShared: true, totalOrdersFromReferral: true },
    orderBy: { shopId: "asc" },
  });

  const shopIds = attributions.map((a) => a.shopId);
  const shops = await db.user.findMany({
    where: { id: { in: shopIds } },
    select: {
      id: true,
      displayName: true,
      shopProfile: { select: { shopName: true } },
      referralCode: { select: { code: true } },
    },
  });

  const activeCounts = await db.referralAttribution.groupBy({
    by: ["shopId"],
    where: { expiresAt: { gt: now } },
    _count: true,
  });

  const rows = attributions.map((a) => {
    const shop = shops.find((s) => s.id === a.shopId);
    return {
      shopId: a.shopId,
      shopName: shop?.shopProfile?.shopName ?? shop?.displayName ?? "—",
      code: shop?.referralCode?.code ?? null,
      registrations: a._count,
      activeRegistrations: activeCounts.find((c) => c.shopId === a.shopId)?._count ?? 0,
      expiredRegistrations: a._count - (activeCounts.find((c) => c.shopId === a.shopId)?._count ?? 0),
      ordersFromReferral: a._sum.totalOrdersFromReferral ?? 0,
      totalCommissionShared: a._sum.totalCommissionShared ?? 0,
    };
  });
  rows.sort((x, y) => y.totalCommissionShared - x.totalCommissionShared);

  return NextResponse.json({ ok: true, referrals: rows });
}
