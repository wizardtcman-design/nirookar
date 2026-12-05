import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { loadPlatformSettings } from "@/server/installer-view";
import { sweepExpiredReservations } from "@/server/inventory";

/**
 * GET /api/admin/inventory/overview — نمای کلی انبار برای داشبورد ادمین (بیلد 024).
 * خروجی: SKU انباردار، کم‌موجود، ناموجود، رزرو فعال + به تفکیک فروشگاه.
 */
export async function GET() {
  const guard = await requireAdmin("shops.view");
  if (!guard.ok) return guard.response;

  const settings = await loadPlatformSettings();
  await sweepExpiredReservations();

  const items = await db.inventoryItem.findMany({
    select: {
      shopId: true,
      productId: true,
      onHand: true,
      reserved: true,
      lowStockThreshold: true,
      lastMovementAt: true,
      product: {
        select: {
          id: true,
          title: true,
          isActive: true,
          deletedAt: true,
          trackStock: true,
          shop: { select: { shopProfile: { select: { shopName: true, status: true } } } },
        },
      },
    },
  });

  let trackedSkus = 0;
  let lowCount = 0;
  let outCount = 0;
  const shopAgg = new Map<string, { shopId: string; shopName: string; tracked: number; low: number; out: number; reserved: number }>();

  for (const item of items) {
    if (!item.product || item.product.deletedAt) continue;
    const shopEnabled = Boolean(item.product.shop.shopProfile && item.product.trackStock);
    const shopName = item.product.shop.shopProfile?.shopName ?? "فروشگاه";
    const threshold =
      item.lowStockThreshold ??
      /* آستانه فروشگاه از پروفایل؛ فقط نام در select بود — از تنظیمات جهانی استفاده می‌کنیم */
      settings.shopInventory.defaultLowStockThreshold;
    const available = Math.max(0, item.onHand - item.reserved);

    if (!item.product.trackStock || !shopEnabled) continue;
    trackedSkus += 1;

    const agg = shopAgg.get(item.shopId) ?? { shopId: item.shopId, shopName, tracked: 0, low: 0, out: 0, reserved: 0 };
    agg.tracked += 1;
    agg.reserved += item.reserved;
    if (available <= 0) {
      outCount += 1;
      agg.out += 1;
    } else if (available <= threshold) {
      lowCount += 1;
      agg.low += 1;
    }
    shopAgg.set(item.shopId, agg);
  }

  const activeReservations = await db.stockReservation.count({ where: { status: "ACTIVE" } });

  return NextResponse.json({
    ok: true,
    kpi: {
      trackedSkus,
      lowStock: lowCount,
      outOfStock: outCount,
      activeReservations,
      inventoryEnabledShops: shopAgg.size,
      globalEnabled: settings.shopInventory.enabled,
    },
    shops: [...shopAgg.values()].sort((a, b) => b.tracked - a.tracked),
  });
}
