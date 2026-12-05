import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireShopSession } from "@/server/shop-products";
import { availabilityFor, availabilityLabel, sweepExpiredReservations } from "@/server/inventory";

/**
 * GET /api/shop/inventory/low-stock — اقلام کم‌موجود و ناموجود فروشگاه (بیلد 024).
 * برای اعلان فعال و گزارش سریع.
 */
export async function GET() {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, profile, settings } = guard;

  await sweepExpiredReservations();

  const products = await db.product.findMany({
    where: { shopId: session.id, deletedAt: null, isActive: true, trackStock: true },
    select: {
      id: true,
      title: true,
      sku: true,
      inventoryItem: {
        select: { onHand: true, reserved: true, lowStockThreshold: true, lastMovementAt: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const rows = products
    .map((product) => {
      const availability = availabilityFor(
        {
          trackStock: true,
          shopInventoryEnabled: profile.inventoryEnabled,
          onHand: product.inventoryItem?.onHand,
          reserved: product.inventoryItem?.reserved,
          lowStockThreshold: product.inventoryItem?.lowStockThreshold,
        },
        settings,
      );
      return { product, availability, label: availabilityLabel(availability, settings) };
    })
    .filter((entry) => entry.availability.status === "LOW_STOCK" || entry.availability.status === "OUT_OF_STOCK");

  return NextResponse.json({
    ok: true,
    items: rows.map(({ product, availability, label }) => ({
      productId: product.id,
      title: product.title,
      sku: product.sku,
      available: availability.available ?? 0,
      threshold: availability.threshold ?? null,
      status: availability.status,
      label,
      lastMovementAt: product.inventoryItem?.lastMovementAt?.toISOString() ?? null,
    })),
    total: rows.length,
  });
}
