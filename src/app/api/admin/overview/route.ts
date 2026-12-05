import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readRecentAudit } from "@/server/audit";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";
import { ADMIN_ROLES } from "@/server/session";
import { getSearchStatsForAdmin } from "@/server/search-indexer";

/**
 * GET /api/admin/overview — آمار واقعی داشبورد از دیتابیس (بدون داده نمایشی).
 * بیلد 015: شمارنده‌های سفارش واقعی اضافه شد.
 * بیلد 016: آمار قانون ۲ ساعته (X سفارش اولویت فروشگاه فعال، Y آزادشده در ۲۴ ساعت) + شمار پیشنهادها.
 */
export async function GET() {
  await ensureSeed();
  const guard = await requireAdmin("dashboard.view");
  if (!guard.ok) return guard.response;

  const since24h = new Date(Date.now() - 24 * 3_600_000);
  const startOfToday = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00");
  const [
    totalUsers,
    customers,
    installersPending,
    installersActive,
    installersIncomplete,
    shopsPending,
    shopsActive,
    shopsIncomplete,
    recentAudit,
    ordersAwaiting,
    ordersAccepted,
    ordersCompleted,
    ordersCancelled,
    ordersTotal,
    priorityActive,
    priorityReleased24h,
    proposals24h,
    // ── بیلد 017 — کارت‌های حساب امانی ──
    escrowTotalHeld,
    escrowSettledToday,
    escrowOpenObjections,
    escrowReleasedTotal,
    searchStats,
  ] = await Promise.all([
    db.user.count({ where: { role: { notIn: [...ADMIN_ROLES] } } }),
    db.user.count({ where: { role: "customer" } }),
    db.installerProfile.count({ where: { status: "PENDING_VERIFICATION" } }),
    db.installerProfile.count({ where: { status: "ACTIVE" } }),
    db.installerProfile.count({ where: { status: "INCOMPLETE" } }),
    db.shopProfile.count({ where: { status: "PENDING_VERIFICATION" } }),
    db.shopProfile.count({ where: { status: "ACTIVE" } }),
    db.shopProfile.count({ where: { status: "INCOMPLETE" } }),
    readRecentAudit(8),
    db.order.count({ where: { status: "AWAITING_INSTALLER" } }),
    db.order.count({ where: { status: "INSTALLER_ACCEPTED" } }),
    db.order.count({ where: { status: "COMPLETED" } }),
    db.order.count({ where: { status: "CANCELLED" } }),
    db.order.count(),
    db.order.count({ where: { priorityStatus: "SHOP_EXCLUSIVE", shopPriorityUntil: { gt: new Date() } } }),
    db.orderEvent.count({ where: { eventType: "PRIORITY_EXPIRED", createdAt: { gte: since24h } } }),
    db.priceProposal.count({ where: { createdAt: { gte: since24h } } }),
    db.escrowHold.aggregate({ where: { status: "HELD" }, _sum: { amountCaptured: true } }),
    db.escrowHold.aggregate({ where: { status: "RELEASED", releasedAt: { gte: startOfToday } }, _sum: { amountReleased: true } }),
    db.objection.count({ where: { status: "OPEN" } }),
    db.escrowHold.aggregate({ where: { status: "RELEASED" }, _sum: { amountReleased: true } }),
    // ── بیلد 019 — آمار جستجو (دو کارت جدید داشبورد) ──
    getSearchStatsForAdmin(),
  ]);

  return NextResponse.json({
    ok: true,
    stats: {
      users: totalUsers,
      customers,
      installersPending,
      installersActive,
      installersIncomplete,
      shopsPending,
      shopsActive,
      shopsIncomplete,
      orders: ordersTotal,
      // بیلد 015 — شمارنده‌های واقعی موتور سفارش (دستور مالک: داشبورد از دیتابیس)
      ordersAwaiting,
      ordersAccepted,
      ordersCompleted,
      ordersCancelled,
      // بیلد 016 — قانون ۲ ساعته و پیشنهاد قیمت
      ordersPriorityActive: priorityActive,
      ordersPriorityReleased24h: priorityReleased24h,
      proposalsLast24h: proposals24h,
      // ── بیلد 017 — حساب امانی، تسویه امروز، اعتراض باز ──
      escrowTotalHeld: escrowTotalHeld._sum.amountCaptured ?? 0,
      escrowSettledToday: escrowSettledToday._sum.amountReleased ?? 0,
      escrowOpenObjections,
      escrowReleasedTotal: escrowReleasedTotal._sum.amountReleased ?? 0,
      // ── بیلد 019 — جستجو و کشف ──
      search: searchStats,
    },
    recentAudit,
  });
}
