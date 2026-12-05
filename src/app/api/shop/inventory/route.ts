import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireShopSession } from "@/server/shop-products";
import { availabilityFor, availabilityLabel, sweepExpiredReservations } from "@/server/inventory";
import { INVENTORY_STATUS_FILTER_FA, type InventoryItemStatusFilter } from "@shared/inventory-core";

/**
 * GET /api/shop/inventory?q=&status=&page= — لیست اقلام انبار فروشگاه خودم (بیلد 024).
 * status: all | tracked | low | out | untracked (کلیدهای مشترک هسته).
 * خروجی شامل onHand/reserved/available/آستانه/وضعیت/آخرین حرکت — هرگز برای عمومی نیست.
 */
export async function GET(request: Request) {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, profile, settings } = guard;

  /* بیلد 024 — lazy sweep انقضای رزروها در ابتدای مسیر خواندن انبار */
  await sweepExpiredReservations();

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim();
  const statusParam = (searchParams.get("status") ?? "all").trim() as InventoryItemStatusFilter;
  const page = Math.max(1, Math.min(1000, Number(searchParams.get("page") ?? 1) || 1));
  const pageSize = Math.max(1, Math.min(100, Number(searchParams.get("pageSize") ?? 25) || 25));

  const products = await db.product.findMany({
    where: {
      shopId: session.id,
      deletedAt: null,
      ...(q ? { OR: [{ title: { contains: q } }, { sku: { contains: q.toUpperCase() } }] } : {}),
    },
    select: {
      id: true,
      title: true,
      sku: true,
      isActive: true,
      trackStock: true,
      photos: true,
      shop: { select: { shopProfile: { select: { inventoryEnabled: true } } } },
      inventoryItem: {
        select: { onHand: true, reserved: true, lowStockThreshold: true, lastMovementAt: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const inventoryActive = settings.shopInventory.enabled && profile.inventoryEnabled;
  const statusFilter = (INVENTORY_STATUS_FILTER_FA as Record<string, string>)[statusParam] !== undefined ? statusParam : "all";

  const enriched = products
    .map((product) => {
      const availability = availabilityFor(
        {
          trackStock: product.trackStock,
          shopInventoryEnabled: product.shop?.shopProfile?.inventoryEnabled ?? false,
          onHand: product.inventoryItem?.onHand,
          reserved: product.inventoryItem?.reserved,
          lowStockThreshold: product.inventoryItem?.lowStockThreshold,
        },
        settings,
      );
      return { product, availability, label: availabilityLabel(availability, settings) };
    })
    .filter((entry) => {
      switch (statusFilter) {
        case "tracked":
          return entry.availability.status !== "UNLIMITED";
        case "low":
          return entry.availability.status === "LOW_STOCK";
        case "out":
          return entry.availability.status === "OUT_OF_STOCK";
        case "untracked":
          return entry.availability.status === "UNLIMITED";
        default:
          return true;
      }
    });

  /* KPI بالای صفحه */
  let tracked = 0;
  let low = 0;
  let out = 0;
  for (const entry of enriched) {
    if (entry.availability.status === "UNLIMITED") continue;
    tracked += 1;
    if (entry.availability.status === "LOW_STOCK") low += 1;
    if (entry.availability.status === "OUT_OF_STOCK") out += 1;
  }

  const total = enriched.length;
  const rows = enriched.slice((page - 1) * pageSize, (page - 1) * pageSize + pageSize);

  const items = rows.map(({ product, availability, label }) => ({
    productId: product.id,
    title: product.title,
    sku: product.sku,
    isActive: product.isActive,
    trackStock: product.trackStock,
    onHand: availability.status === "UNLIMITED" ? null : (product.inventoryItem?.onHand ?? 0),
    reserved: availability.status === "UNLIMITED" ? null : (product.inventoryItem?.reserved ?? 0),
    available: availability.available ?? null,
    threshold: availability.threshold ?? null,
    status: availability.status,
    label,
    lastMovementAt: product.inventoryItem?.lastMovementAt?.toISOString() ?? null,
  }));

  return NextResponse.json({
    ok: true,
    items,
    total,
    page,
    pageSize,
    kpi: { tracked, low, out },
    inventoryActive,
    statusFilters: INVENTORY_STATUS_FILTER_FA,
    defaultThreshold: profile.lowStockThresholdDefault ?? settings.shopInventory.defaultLowStockThreshold,
    bulkAdjustMaxItems: settings.shopInventory.bulkAdjustMaxItems,
  });
}
