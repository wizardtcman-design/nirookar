import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { cancelStaleProductOrders, requireShopSession } from "@/server/shop-products";

/**
 * GET /api/shop/dashboard — داشبورد خانه فروشگاه (بیلد 022، بخش ۶.۵).
 * KPIها + آخرین سفارش‌ها + محصولات در حال اتمام موجودی + تخفیف‌های فعال.
 */
export async function GET() {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, profile, settings } = guard;

  void cancelStaleProductOrders();

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const [
    activeProducts,
    newOrders,
    lowStockCount,
    monthRevenueOrders,
    activeDiscounts,
    recentOrders,
    lowStockProducts,
  ] = await Promise.all([
    db.product.count({ where: { shopId: session.id, deletedAt: null, isActive: true } }),
    db.order.count({ where: { orderType: "PRODUCT", shopId: session.id, status: { in: ["PAID", "PREPARING"] } } }),
    db.product.count({ where: { shopId: session.id, deletedAt: null, isActive: true, stock: { gt: 0, lte: settings.product.lowStockThreshold } } }),
    db.order.findMany({
      where: { orderType: "PRODUCT", shopId: session.id, status: "COMPLETED", completedAt: { gte: monthStart } },
      select: { productTotal: true },
    }),
    db.discount.findMany({
      where: { shopId: session.id, isActive: true },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    db.order.findMany({
      where: { orderType: "PRODUCT", shopId: session.id },
      orderBy: { createdAt: "desc" },
      take: 5,
      include: { customer: { select: { displayName: true } }, items: { take: 2 } },
    }),
    db.product.findMany({
      where: { shopId: session.id, deletedAt: null, isActive: true, stock: { lte: settings.product.lowStockThreshold } },
      orderBy: { stock: "asc" },
      take: 6,
      select: { id: true, title: true, stock: true, photos: true, price: true },
    }),
  ]);

  return NextResponse.json({
    ok: true,
    shopName: profile.shopName,
    profileStatus: profile.status,
    kpis: {
      activeProducts,
      newOrders,
      lowStockCount,
      monthRevenue: monthRevenueOrders.reduce((sum, o) => sum + (o.productTotal ?? 0), 0),
      activeDiscounts: activeDiscounts.length,
    },
    recentOrders: recentOrders.map((order) => ({
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      productTotal: order.productTotal,
      customerName: order.customer.displayName,
      createdAt: order.createdAt.toISOString(),
      items: order.items.map((item) => ({ productTitle: item.productTitle, quantity: item.quantity })),
    })),
    lowStockProducts: lowStockProducts.map((product) => {
      let cover: string | null = null;
      try {
        const parsed = JSON.parse(product.photos) as unknown;
        if (Array.isArray(parsed)) cover = String(parsed[0] ?? "") || null;
      } catch {
        cover = null;
      }
      return { id: product.id, title: product.title, stock: product.stock, cover, price: product.price };
    }),
    activeDiscounts: activeDiscounts.map((d) => ({
      id: d.id,
      title: d.title,
      type: d.type,
      value: d.value,
      isCoupon: d.isCoupon,
    })),
    quickLinks: {
      products: true,
      discounts: true,
      orders: true,
      installers: true,
      profile: true,
    },
  });
}
