import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { csvResponse, parseReportRequest } from "@/server/reports";
import { loadPlatformSettings } from "@/server/installer-view";

/**
 * GET /api/admin/reports/shops — فروش، محصولات، تخفیف، مرجوعی، موجودی کم
 * (در صورت فعال بودن انبار) به‌ازای هر فروشگاه (بیلد 025).
 */
export async function GET(request: Request) {
  const guard = await requireAdmin("reports.view");
  if (!guard.ok) return guard.response;
  const ctx = await parseReportRequest(request);
  const settings = await loadPlatformSettings();
  const sinceWhere = ctx.since ? { createdAt: { gte: ctx.since } } : {};

  const shops = await db.user.findMany({
    where: { role: "shop" },
    select: { id: true, displayName: true, shopProfile: { select: { shopName: true } } },
    take: 200,
  });

  const rows: Array<{
    shopId: string;
    name: string;
    products: number;
    orders: number;
    completedSales: number;
    revenue: number;
    discounts: number;
    returns: number;
    lowStock: number;
  }> = [];

  const inventoryEnabled = settings.shopInventory.enabled;

  for (const shop of shops) {
    const [products, orders, completed, revenue, discounts, returns, lowStock] = await Promise.all([
      db.product.count({ where: { shopId: shop.id, deletedAt: null } }),
      db.order.count({ where: { shopId: shop.id, orderType: "PRODUCT", ...sinceWhere } }),
      db.order.count({ where: { shopId: shop.id, orderType: "PRODUCT", status: "COMPLETED", ...sinceWhere } }),
      db.order.aggregate({ _sum: { productTotal: true }, where: { shopId: shop.id, orderType: "PRODUCT", status: "COMPLETED", ...sinceWhere } }),
      db.discount.count({ where: { shopId: shop.id, ...sinceWhere } }),
      db.objection.count({ where: { againstShopId: shop.id, type: "PRODUCT_RETURN", ...sinceWhere } }),
      inventoryEnabled
        ? db.inventoryItem.count({ where: { shopId: shop.id, onHand: { lte: 5 } } })
        : Promise.resolve(0),
    ]);
    if (products === 0 && orders === 0 && discounts === 0) continue;
    rows.push({
      shopId: shop.id,
      name: shop.shopProfile?.shopName ?? shop.displayName,
      products,
      orders,
      completedSales: completed,
      revenue: revenue._sum.productTotal ?? 0,
      discounts,
      returns,
      lowStock,
    });
  }

  rows.sort((a, b) => b.revenue - a.revenue);

  if (ctx.wantCsv) {
    return csvResponse(
      `nirookar-shops-${ctx.range}.csv`,
      ["فروشگاه", "محصولات", "سفارش‌ها", "فروش تکمیل‌شده", "درآمد (تومان)", "تخفیف‌ها", "مرجوعی‌ها", "موجودی کم"],
      rows.map((r) => [r.name, r.products, r.orders, r.completedSales, r.revenue, r.discounts, r.returns, inventoryEnabled ? r.lowStock : "انبار خاموش"]),
      ctx.maxExportRows,
    );
  }

  return NextResponse.json({
    ok: true,
    range: ctx.range,
    inventoryEnabled,
    shops: rows,
    emptyNotice: rows.length === 0 ? "در این بازه فعالیتی برای فروشگاه‌ها ثبت نشده است." : null,
  });
}
