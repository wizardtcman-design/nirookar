import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { loadPlatformSettings } from "@/server/installer-view";
import { availabilityFor, availabilityLabel, sweepExpiredReservations } from "@/server/inventory";

/**
 * GET /api/admin/shops/[id]/inventory — اقلام انبار یک فروشگاه از دید ادمین (بیلد 024).
 * [id] = userId مالک فروشگاه (الگوی shopId در کد).
 */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin("shops.view");
  if (!guard.ok) return guard.response;
  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const page = Math.max(1, Math.min(1000, Number(searchParams.get("page") ?? 1) || 1));
  const pageSize = Math.max(1, Math.min(100, Number(searchParams.get("pageSize") ?? 25) || 25));

  const settings = await loadPlatformSettings();
  await sweepExpiredReservations();

  const shopUser = await db.user.findFirst({
    where: { id, role: "shop", deletedAt: null },
    select: { id: true, shopProfile: { select: { shopName: true, inventoryEnabled: true, lowStockThresholdDefault: true, status: true } } },
  });
  if (!shopUser) {
    return NextResponse.json({ ok: false, error: "فروشگاه یافت نشد." }, { status: 404 });
  }

  const [rows, activeReservations] = await Promise.all([
    db.product.findMany({
      where: { shopId: id, deletedAt: null },
      select: {
        id: true,
        title: true,
        sku: true,
        isActive: true,
        trackStock: true,
        inventoryItem: { select: { onHand: true, reserved: true, lowStockThreshold: true, lastMovementAt: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.stockReservation.count({ where: { shopId: id, status: "ACTIVE" } }),
  ]);

  const items = rows.map((row) => {
    const availability = availabilityFor(
      {
        trackStock: row.trackStock,
        shopInventoryEnabled: shopUser.shopProfile?.inventoryEnabled ?? false,
        onHand: row.inventoryItem?.onHand,
        reserved: row.inventoryItem?.reserved,
        lowStockThreshold: row.inventoryItem?.lowStockThreshold,
      },
      settings,
    );
    return {
      productId: row.id,
      title: row.title,
      sku: row.sku,
      isActive: row.isActive,
      trackStock: row.trackStock,
      onHand: availability.status === "UNLIMITED" ? null : (row.inventoryItem?.onHand ?? 0),
      reserved: availability.status === "UNLIMITED" ? null : (row.inventoryItem?.reserved ?? 0),
      available: availability.available ?? null,
      threshold: availability.threshold ?? null,
      status: availability.status,
      label: availabilityLabel(availability, settings),
      lastMovementAt: row.inventoryItem?.lastMovementAt?.toISOString() ?? null,
    };
  });

  return NextResponse.json({
    ok: true,
    shop: {
      id: shopUser.id,
      shopName: shopUser.shopProfile?.shopName ?? "",
      inventoryEnabled: shopUser.shopProfile?.inventoryEnabled ?? false,
      lowStockThresholdDefault: shopUser.shopProfile?.lowStockThresholdDefault ?? null,
      status: shopUser.shopProfile?.status ?? "",
    },
    items,
    page,
    pageSize,
    activeReservations,
    globalEnabled: settings.shopInventory.enabled,
  });
}
