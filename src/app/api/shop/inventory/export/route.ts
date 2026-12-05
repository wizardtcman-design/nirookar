import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { requireShopSession } from "@/server/shop-products";
import { availabilityFor } from "@/server/inventory";

/**
 * GET /api/shop/inventory/export — CSV اقلام انبار فروشگاه (بیلد 024).
 * ستون‌ها: عنوان، SKU، وضعیت ردیابی، موجودی، رزروشده، قابل فروش، آستانه، وضعیت.
 */
export async function GET() {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, profile, settings } = guard;

  const products = await db.product.findMany({
    where: { shopId: session.id, deletedAt: null },
    select: {
      title: true,
      sku: true,
      isActive: true,
      trackStock: true,
      inventoryItem: { select: { onHand: true, reserved: true, lowStockThreshold: true } },
      shop: { select: { shopProfile: { select: { inventoryEnabled: true } } } },
    },
    orderBy: { title: "asc" },
  });

  const rows = products.map((product) => {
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
    return {
      title: product.title,
      sku: product.sku ?? "",
      tracked: product.trackStock ? "بله" : "خیر",
      onHand: availability.status === "UNLIMITED" ? "" : (product.inventoryItem?.onHand ?? 0),
      reserved: availability.status === "UNLIMITED" ? "" : (product.inventoryItem?.reserved ?? 0),
      available: availability.available !== undefined ? String(availability.available) : "",
      threshold: availability.threshold !== undefined ? String(availability.threshold) : "",
      status: availability.status,
    };
  });

  const header = "عنوان,SKU,ردیابی,موجودی,رزروشده,قابل فروش,آستانه,وضعیت";
  const csv = [header, ...rows.map((row) => [row.title, row.sku, row.tracked, row.onHand, row.reserved, row.available, row.threshold, row.status].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))].join("\n");

  await writeAudit({
    actorId: session.id,
    actorName: profile.shopName,
    actorRole: "shop",
    action: "INVENTORY_EXPORTED",
    entityType: "InventoryItem",
    entityId: session.id,
    details: { shopId: session.id, rows: rows.length },
  });

  return new NextResponse(`\uFEFF${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="nirookar-inventory-${session.id}.csv"`,
    },
  });
}
