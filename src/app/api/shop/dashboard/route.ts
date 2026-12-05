import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireShopSession } from "@/server/shop-products";
import { availabilityFor, sweepExpiredReservations } from "@/server/inventory";
import { getProductAvailability } from "@shared/inventory-core";

/**
 * GET /api/shop/dashboard — داشبورد خانه فروشگاه (بیلد 022 + انبار 024).
 * KPI واقعی از دیتابیس؛ کم‌موجود/ناموجود فقط از اقلام انباردار (trackStock=true)
 * با helper مشترک هسته — فیلد قدیمی stock خوانده نمی‌شود.
 */
export async function GET() {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, profile, settings } = guard;

  /* lazy sweep رزروهای منقضی — وضعیت انبار تازه */
  void sweepExpiredReservations();

  const monthStart = new Date();
  monthStart.setDate(monthStart.getDate() - 30);

  /* اقلام انباردار فروشگاه — پایه KPIهای انبار */
  const inventoryRows = await db.product.findMany({
    where: { shopId: session.id, deletedAt: null, isActive: true, trackStock: true },
    select: {
      id: true,
      title: true,
      photos: true,
      price: true,
      inventoryItem: { select: { onHand: true, reserved: true, lowStockThreshold: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  let lowStockCount = 0;
  const lowStockList: { id: string; title: string; available: number; cover: string | null; price: number }[] = [];
  for (const row of inventoryRows) {
    const availability = availabilityFor(
      {
        trackStock: true,
        shopInventoryEnabled: profile.inventoryEnabled,
        onHand: row.inventoryItem?.onHand,
        reserved: row.inventoryItem?.reserved,
        lowStockThreshold: row.inventoryItem?.lowStockThreshold,
      },
      settings,
    );
    if (availability.status === "LOW_STOCK" || availability.status === "OUT_OF_STOCK") {
      lowStockCount += 1;
      if (lowStockList.length < 6) {
        let cover: string | null = null;
        try {
          const parsed = JSON.parse(row.photos) as unknown;
          if (Array.isArray(parsed)) cover = String(parsed[0] ?? "") || null;
        } catch {
          cover = null;
        }
        lowStockList.push({ id: row.id, title: row.title, available: availability.available ?? 0, cover, price: row.price });
      }
    }
  }

  const [activeProducts, newOrders, monthRevenueOrders, activeDiscounts, recentOrders] = await Promise.all([
    db.product.count({ where: { shopId: session.id, deletedAt: null, isActive: true } }),
    db.order.count({ where: { orderType: "PRODUCT", shopId: session.id, status: { in: ["PAID", "PREPARING"] } } }),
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
  ]);

  return NextResponse.json({
    ok: true,
    shopName: profile.shopName,
    profileStatus: profile.status,
    kpis: {
      activeProducts,
      newOrders,
      /* بیلد 024 — کم‌موجودی از انبار (helper مشترک) */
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
    /* بیلد 024 — اقلام کم‌موجود/ناموجود از انبار؛ هرگز onHand خام (فقط available) */
    lowStockProducts: lowStockList.map((item) => {
      const availability = getProductAvailability({
        inventoryEnabled: true,
        trackStock: true,
        onHand: item.available,
        reserved: 0,
        lowStockThreshold: null,
        defaultThreshold: settings.shopInventory.defaultLowStockThreshold,
      });
      return {
        id: item.id,
        title: item.title,
        available: item.available,
        cover: item.cover,
        price: item.price,
        status: availability.status,
        label: item.available <= 0 ? "ناموجود" : "کم‌موجود",
      };
    }),
    activeDiscounts: activeDiscounts.map((d) => ({
      id: d.id,
      title: d.title,
      type: d.type,
      value: d.value,
      isCoupon: d.isCoupon,
    })),
  });
}
