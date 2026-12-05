import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { requireAdmin } from "@/server/guards";
import { loadPlatformSettings } from "@/server/installer-view";
import { availabilityFor, sweepExpiredReservations } from "@/server/inventory";

/**
 * GET /api/admin/inventory/export — CSV گزارش «انبار و موجودی» (بیلد 024).
 * فقط اقلام کم‌موجود و ناموجود فروشگاه‌های انباردار — برای گزارش عملیاتی ادمین.
 */
export async function GET() {
  const guard = await requireAdmin("reports.view");
  if (!guard.ok) return guard.response;

  const settings = await loadPlatformSettings();
  await sweepExpiredReservations();

  const items = await db.inventoryItem.findMany({
    where: { product: { trackStock: true, deletedAt: null } },
    include: {
      product: { select: { title: true, sku: true, isActive: true, trackStock: true, shop: { select: { shopProfile: { select: { shopName: true } } } } } },
      shop: { select: { shopProfile: { select: { lowStockThresholdDefault: true } } } },
    },
    orderBy: [{ onHand: "asc" }],
  });

  const rows = items
    .map((item) => {
      const availability = availabilityFor(
        {
          trackStock: item.product.trackStock,
          shopInventoryEnabled: true,
          onHand: item.onHand,
          reserved: item.reserved,
          lowStockThreshold: item.lowStockThreshold,
        },
        settings,
      );
      const threshold =
        item.lowStockThreshold ?? item.shop.shopProfile?.lowStockThresholdDefault ?? settings.shopInventory.defaultLowStockThreshold;
      return {
        shopName: item.product.shop.shopProfile?.shopName ?? "",
        title: item.product.title,
        sku: item.product.sku ?? "",
        available: availability.available ?? 0,
        threshold,
        status: availability.status,
      };
    })
    .filter((row) => row.status === "LOW_STOCK" || row.status === "OUT_OF_STOCK");

  const header = "فروشگاه,کالا,SKU,قابل فروش,آستانه,وضعیت";
  const csv = [header, ...rows.map((row) => [row.shopName, row.title, row.sku, row.available, row.threshold, row.status].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))].join("\n");

  await writeAudit({
    actorId: guard.user.id,
    actorName: guard.user.displayName,
    actorRole: guard.user.role,
    action: "INVENTORY_REPORT_EXPORTED",
    entityType: "InventoryItem",
    entityId: null,
    details: { rows: rows.length },
  });

  return new NextResponse(`\uFEFF${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="nirookar-inventory-report.csv"`,
    },
  });
}
