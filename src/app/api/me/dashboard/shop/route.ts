import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireShopSession } from "@/server/shop-products";
import { toPersianDigits } from "@shared/installer-catalog";

/**
 * بیلد 026 — GET /api/me/dashboard/shop
 * آمار پنل فروشگاه — فقط داده خودش (هیچ داده نصاب/وانت بار).
 */
export async function GET() {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, profile } = guard;

  const monthStart = new Date();
  monthStart.setDate(monthStart.getDate() - 30);

  const [activeProducts, activeOrders, monthRevenueOrders, wallet, openComplaints, unreadNotifications] =
    await Promise.all([
      db.product.count({ where: { shopId: session.id, deletedAt: null, isActive: true } }),
      db.order.count({
        where: { orderType: "PRODUCT", shopId: session.id, status: { in: ["PAID", "PREPARING"] } },
      }),
      db.order.aggregate({
        where: { orderType: "PRODUCT", shopId: session.id, status: "COMPLETED", completedAt: { gte: monthStart } },
        _sum: { productTotal: true },
      }),
      db.wallet.findFirst({
        where: { userId: session.id, role: "SHOP" },
        select: { availableBalance: true, pendingBalance: true },
      }),
      db.objection.count({
        where: { againstShopId: session.id, status: { in: ["OPEN", "UNDER_REVIEW", "NEED_INFO"] } },
      }),
      db.notification.count({ where: { userId: session.id, isRead: false } }),
    ]);

  return NextResponse.json({
    ok: true,
    dashboardType: "SHOP",
    shopName: profile.shopName,
    status: profile.status,
    inventoryEnabled: profile.inventoryEnabled,
    stats: {
      activeProducts,
      activeOrders,
      monthRevenue: monthRevenueOrders._sum.productTotal ?? 0,
      walletAvailable: wallet?.availableBalance ?? 0,
      walletPending: wallet?.pendingBalance ?? 0,
      openComplaints,
      unreadNotifications,
    },
    display: {
      activeProductsFa: toPersianDigits(activeProducts),
      activeOrdersFa: toPersianDigits(activeOrders),
    },
  });
}
