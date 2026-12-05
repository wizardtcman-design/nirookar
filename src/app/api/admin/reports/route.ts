import { NextResponse } from "next/server";
import { addDaysIso, todayDateIso } from "@shared/order-core";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";

/**
 * GET /api/admin/reports — گزارش‌های زنده از دیتابیس (بیلد 016 — دستور مالک).
 *
 *  ۱) تعداد پیشنهادهای ارسالی در ۲۴ ساعت گذشته؛
 *  ۲) میانگین قیمت پیشنهادی به‌ازای هر شغل؛
 *  ۳) تعداد سفارش‌های آزادشده از اولویت فروشگاه (کل + ۲۴ ساعت)؛
 *  ۴) سفارش‌های داخل پنجره اولویت فروشگاه؛
 *  ۵) آمار تقویم — نصاب‌های با/بدون شیفت این هفته.
 *
 * همه اعداد زنده از دیتابیس — هیچ عدد نمایشی جعلی.
 */
export async function GET() {
  await ensureSeed();
  const guard = await requireAdmin("reports.view");
  if (!guard.ok) return guard.response;

  const since24h = new Date(Date.now() - 24 * 3_600_000);
  const today = todayDateIso();
  const weekEnd = addDaysIso(7);

  const [
    proposals24h,
    proposalsByTrade,
    releasedTotal,
    released24h,
    activePriority,
    acceptedProposals24h,
    activeInstallers,
    slotsThisWeek,
    ordersTotal,
    // ── بیلد 017 — فاکتور متمم ──
    supplementaryTotal,
    supplementaryAvg,
  ] = await Promise.all([
    db.priceProposal.count({ where: { createdAt: { gte: since24h } } }),
    db.priceProposal.groupBy({
      by: ["amount"],
      where: { createdAt: { gte: since24h } },
      _count: { _all: true },
    }),
    db.order.count({ where: { priorityStatus: "CITY_WIDE", referringShopId: { not: null } } }),
    db.orderEvent.count({ where: { eventType: "PRIORITY_EXPIRED", createdAt: { gte: since24h } } }),
    db.order.count({ where: { priorityStatus: "SHOP_EXCLUSIVE", shopPriorityUntil: { gt: new Date() } } }),
    db.priceProposal.count({ where: { status: "ACCEPTED", decidedAt: { gte: since24h } } }),
    db.installerProfile.findMany({ where: { status: "ACTIVE" }, select: { userId: true } }),
    db.availabilitySlot.groupBy({
      by: ["installerId"],
      where: { date: { gte: today, lte: weekEnd } },
      _count: { _all: true },
    }),
    db.order.count(),
    db.supplementaryInvoice.count(),
    db.supplementaryInvoice.aggregate({ _avg: { amount: true } }),
  ]);

  /* میانگین قیمت پیشنهادی هر شغل — join از Order برای tradeCode */
  const recentProposals = await db.priceProposal.findMany({
    where: { createdAt: { gte: since24h } },
    select: { amount: true, order: { select: { tradeCode: true } } },
    take: 500,
  });
  const byTrade = new Map<string, { total: number; count: number }>();
  for (const proposal of recentProposals) {
    const key = proposal.order.tradeCode ?? "—";
    const entry = byTrade.get(key) ?? { total: 0, count: 0 };
    entry.total += proposal.amount;
    entry.count += 1;
    byTrade.set(key, entry);
  }
  const avgByTrade = [...byTrade.entries()].map(([tradeCode, entry]) => ({
    tradeCode,
    averageAmount: Math.round(entry.total / Math.max(1, entry.count)),
    count: entry.count,
  }));

  const withSlots = new Set(slotsThisWeek.map((row) => row.installerId));
  const withSlotsCount = activeInstallers.filter((installer) => withSlots.has(installer.userId)).length;

  /* بیلد 017 — دو گزارش جدید فاکتور متمم (دستور مالک) */
  const supplementaryReports = {
    totalIssued: supplementaryTotal,
    averageAmount: Math.round(supplementaryAvg._avg.amount ?? 0),
  };

  return NextResponse.json({
    ok: true,
    reports: {
      proposalsLast24h: proposals24h,
      acceptedProposalsLast24h: acceptedProposals24h,
      /** میانگین قیمت پیشنهادی برای هر شغل — ۲۴ ساعت گذشته */
      averageProposalByTrade: avgByTrade,
      priority: {
        /** سفارش‌های داخل پنجره اولویت فروشگاه */
        activeShopPriority: activePriority,
        /** سفارش‌های آزادشده از اولویت فروشگاه */
        releasedTotal,
        releasedLast24h: released24h,
      },
      availability: {
        activeInstallers: activeInstallers.length,
        withSlotsThisWeek: withSlotsCount,
        withoutSlotsThisWeek: activeInstallers.length - withSlotsCount,
      },
      ordersTotal,
      /* بیلد 017 — فاکتور متمم */
      supplementaryReports,
      generatedAt: new Date().toISOString(),
    },
  });
}
