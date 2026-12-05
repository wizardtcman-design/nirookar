import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";
import { ADMIN_ROLES } from "@/server/session";
import { loadPlatformSettings } from "@/server/installer-view";
import { bootstrapTelemetryOnce, runRetentionCleanupIfDue } from "@/server/telemetry";
import { APP_EVENT_TYPE_FA, type AppEventType } from "@shared/telemetry";

/**
 * GET /api/admin/analytics/overview — آمار خودکار پلتفرم (بیلد 021، بخش ۲.۱).
 *
 * بازه‌ها: today | 7d | 30d | 90d | all — پارامتر range.
 * همه اعداد واقعی از AppEvent + جدول‌های اصلی (بدون هیچ عدد ساختگی — بخش ۶).
 * growth نسبت به دوره قبل از همین دو بازه محاسبه می‌شود.
 * هر فراخوانی: bootstrap یک‌باره + پاک‌سازی lazy ۲۴ ساعته + fire broadcastهای سررسیده.
 */

export type AnalyticsRange = "today" | "7d" | "30d" | "90d" | "all";

function rangeStart(range: AnalyticsRange): Date | null {
  const now = Date.now();
  switch (range) {
    case "today": {
      // شروع روز به وقت محلی سرور
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      return d;
    }
    case "7d":
      return new Date(now - 7 * 86_400_000);
    case "30d":
      return new Date(now - 30 * 86_400_000);
    case "90d":
      return new Date(now - 90 * 86_400_000);
    case "all":
      return null;
    default:
      return new Date(now - 7 * 86_400_000);
  }
}

function isRange(value: string | null): value is AnalyticsRange {
  return value === "today" || value === "7d" || value === "30d" || value === "90d" || value === "all";
}

export async function GET(request: Request) {
  await ensureSeed();
  const guard = await requireAdmin("dashboard.view");
  if (!guard.ok) return guard.response;

  // backfill تاریخی + پاک‌سازی نگهداری + ارسال broadcastهای سررسیده (lazy cron)
  await bootstrapTelemetryOnce().catch(() => undefined);
  await runRetentionCleanupIfDue().catch(() => undefined);

  const url = new URL(request.url);
  const rangeParam = url.searchParams.get("range");
  const range: AnalyticsRange = isRange(rangeParam) ? rangeParam : "7d";
  const start = rangeStart(range);
  const rangeFilter = start ? { createdAt: { gte: start } } : {};

  // دوره قبل برای محاسبه growth — طول همان دوره قبل از start
  const previousFilter = start
    ? {
        createdAt: {
          gte: new Date(start.getTime() - (Date.now() - start.getTime())),
          lt: start,
        },
      }
    : null;

  const now = new Date();
  const startOfToday = (() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  })();
  const since24h = new Date(Date.now() - 86_400_000);
  const since7d = new Date(Date.now() - 7 * 86_400_000);
  const since30d = new Date(Date.now() - 30 * 86_400_000);

  const whereAdmin = { role: { notIn: [...ADMIN_ROLES] }, deletedAt: null };

  const [
    // ── نصب‌ها ──
    totalInstalls,
    newInstallsInRange,
    androidInstalls,
    iosInstalls,
    webInstalls,
    newInstallsPrev,
    // ── کاربران ──
    totalUsers,
    customers,
    installers,
    shops,
    admins,
    newUsersInRange,
    newUsersPrev,
    pendingVerification,
    // ── فعال‌ها (AppEvent) ──
    dauRows,
    activeLast7d,
    activeLast30d,
    dauYesterdayRows,
    // ── تعامل ──
    totalOrders,
    ordersInRange,
    ordersPrev,
    ordersCompleted,
    ordersCancelled,
    escrowHeldTotal,
    escrowReleasedTotal,
    totalChats,
    chatsToday,
    totalPosts,
    openPosts,
    totalPortfolios,
    // ── ثبت‌نام‌های سفارش‌دهنده (نرخ تبدیل) ──
    customersWithOrders,
    // ── درآمد (سندباکس) ──
    walletLedgerSum,
    // ── بیلد 022 — بازار محصولات ──
    activeProducts,
    shopsWithProductsRows,
    productOrders24h,
    // ── جداول لیست ──
    recentEvents,
  ] = await Promise.all([
    db.deviceInstall.count(),
    db.deviceInstall.count({ where: { firstSeenAt: { ...(start ? { gte: start } : {}) } } }),
    db.deviceInstall.count({ where: { platform: "ANDROID" } }),
    db.deviceInstall.count({ where: { platform: "IOS" } }),
    db.deviceInstall.count({ where: { platform: "WEB" } }),
    previousFilter ? db.deviceInstall.count({ where: { firstSeenAt: previousFilter.createdAt } }) : Promise.resolve(0),

    db.user.count({ where: whereAdmin }),
    db.user.count({ where: { ...whereAdmin, role: "customer" } }),
    db.user.count({ where: { ...whereAdmin, role: "installer" } }),
    db.user.count({ where: { ...whereAdmin, role: "shop" } }),
    db.user.count({ where: { role: { in: [...ADMIN_ROLES] } } }),
    db.user.count({ where: { ...whereAdmin, ...(start ? { createdAt: { gte: start } } : {}) } }),
    previousFilter ? db.user.count({ where: { ...whereAdmin, createdAt: previousFilter.createdAt } }) : Promise.resolve(0),
    db.installerProfile.count({ where: { status: "PENDING_VERIFICATION" } }),

    // کاربران یکتا با رویداد در هر بازه — DAU / WAU / MAU + دوره قبل
    db.appEvent.groupBy({
      by: ["userId"],
      where: { createdAt: { gte: startOfToday }, userId: { not: null } },
    }),
    db.appEvent.groupBy({ by: ["userId"], where: { createdAt: { gte: since7d }, userId: { not: null } } }),
    db.appEvent.groupBy({ by: ["userId"], where: { createdAt: { gte: since30d }, userId: { not: null } } }),
    // دیروز — دوره قبل DAU برای growth صادقانه
    db.appEvent.groupBy({
      by: ["userId"],
      where: {
        createdAt: { gte: new Date(startOfToday.getTime() - 86_400_000), lt: startOfToday },
        userId: { not: null },
      },
    }),

    db.order.count(),
    db.order.count({ where: rangeFilter as never }),
    previousFilter ? db.order.count({ where: previousFilter as never }) : Promise.resolve(0),
    db.order.count({ where: { status: "COMPLETED" } }),
    db.order.count({ where: { status: "CANCELLED" } }),
    db.escrowHold.aggregate({ where: { status: "HELD" }, _sum: { amountCaptured: true } }),
    db.escrowHold.aggregate({ where: { status: "RELEASED" }, _sum: { amountReleased: true } }),
    db.chatThread.count(),
    db.chatThread.count({ where: { lastMessageAt: { gte: startOfToday } } }),
    db.customerPost.count(),
    db.customerPost.count({ where: { status: "OPEN" } }),
    db.portfolioItem.count().catch(() => 0),

    // مشتری‌هایی که حداقل یک سفارش دارند — مبنای registerToOrderRate
    db.order.groupBy({ by: ["customerId"] }),

    // درآمد پلتفرم (سندباکس) — ردیف‌های «platform» دفتر کیف پول (userId = null)
    db.walletLedger.aggregate({ where: { userId: null }, _sum: { amount: true } }),

    // ── بیلد 022 — بازار محصولات: محصول فعال / فروشگاه دارای محصول / سفارش محصول ۲۴ ساعت ──
    db.product.count({ where: { deletedAt: null, isActive: true } }),
    db.product.groupBy({ by: ["shopId"], where: { deletedAt: null, isActive: true } }),
    db.order.count({ where: { orderType: "PRODUCT", createdAt: { gte: since24h } } }),

    db.appEvent.findMany({
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, eventType: true, userId: true, role: true, platform: true, metadata: true, createdAt: true },
    }),
  ]);

  // نام کاربر رویدادهای آخر — نمایش «چه کسی»
  const eventUserIds = [...new Set(recentEvents.map((e) => e.userId).filter((v): v is string => Boolean(v)))];
  const eventUsers = eventUserIds.length
    ? await db.user.findMany({ where: { id: { in: eventUserIds } }, select: { id: true, displayName: true } })
    : [];
  const userNameById = new Map(eventUsers.map((u) => [u.id, u.displayName]));

  // محاسبه growth — نسبت به دوره قبل؛ اگر دوره قبل صفر بود و دوره فعلی > 0 → 100%
  const growth = (current: number, previous: number): number | null => {
    if (previous <= 0) return current > 0 ? 100 : null;
    return Math.round(((current - previous) / previous) * 100);
  };

  const dau = dauRows.length;
  const dauYesterday = dauYesterdayRows.length;
  const revenueCurrent = walletLedgerSum._sum.amount ?? 0;
  const revenuePrev = previousFilter
    ? await db.walletLedger
        .aggregate({ where: { userId: null, createdAt: previousFilter.createdAt }, _sum: { amount: true } })
        .then((r) => r._sum.amount ?? 0)
        .catch(() => 0)
    : 0;

  const registerToOrderRate =
    customers > 0 ? Math.round((customersWithOrders.length / customers) * 100) : null;
  const orderCompletionRate =
    totalOrders > 0 ? Math.round((ordersCompleted / totalOrders) * 100) : null;

  return NextResponse.json({
    ok: true,
    range,
    generatedAt: now.toISOString(),
    stats: {
      installs: {
        total: totalInstalls,
        newInRange: newInstallsInRange,
        growth: growth(newInstallsInRange, newInstallsPrev),
        android: androidInstalls,
        ios: iosInstalls,
        web: webInstalls,
      },
      users: {
        total: totalUsers,
        byRole: { customer: customers, installer: installers, shop: shops },
        admins,
        newInRange: newUsersInRange,
        growth: growth(newUsersInRange, newUsersPrev),
        pendingVerification,
      },
      active: {
        dau,
        dauGrowth: growth(dau, dauYesterday),
        wau: activeLast7d.length,
        mau: activeLast30d.length,
      },
      engagement: {
        totalOrders,
        ordersInRange,
        ordersGrowth: growth(ordersInRange, ordersPrev),
        ordersCompleted,
        ordersCancelled,
        escrowHeldTotal: escrowHeldTotal._sum.amountCaptured ?? 0,
        escrowReleasedTotal: escrowReleasedTotal._sum.amountReleased ?? 0,
        revenuePlatform: revenueCurrent,
        revenueGrowth: growth(revenueCurrent, revenuePrev),
        totalChats,
        chatsToday,
        totalPosts,
        openPosts,
        totalPortfolios,
      },
      conversion: {
        registerToOrderRate,
        orderCompletionRate,
      },
    },
    /* ── بیلد 022 — بازار محصولات (کارت‌های داشبورد) ── */
    market: {
      activeProducts,
      productOrders24h,
      shopsWithProducts: shopsWithProductsRows.length,
    },
    recentEvents: recentEvents.map((event) => ({
      id: event.id,
      eventType: event.eventType,
      eventLabel: APP_EVENT_TYPE_FA[event.eventType as AppEventType]?.label ?? event.eventType,
      eventEmoji: APP_EVENT_TYPE_FA[event.eventType as AppEventType]?.emoji ?? "📌",
      userName: event.userId ? (userNameById.get(event.userId) ?? "کاربر حذف‌شده") : "مهمان",
      role: event.role,
      platform: event.platform,
      path: safeParsePath(event.metadata),
      createdAt: event.createdAt.toISOString(),
    })),
  });
}

function safeParsePath(metadata: string): string | null {
  try {
    const parsed = JSON.parse(metadata) as { path?: string };
    return typeof parsed.path === "string" ? parsed.path : null;
  } catch {
    return null;
  }
}
