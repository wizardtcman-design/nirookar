import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { csvResponse, parseReportRequest } from "@/server/reports";

/**
 * GET /api/admin/reports/orders — روند سفارش بر اساس نوع/وضعیت/روش قیمت‌گذاری (بیلد 025).
 */
export async function GET(request: Request) {
  const guard = await requireAdmin("reports.view");
  if (!guard.ok) return guard.response;
  const ctx = await parseReportRequest(request);

  const orders = await db.order.findMany({
    where: ctx.since ? { createdAt: { gte: ctx.since } } : {},
    select: { orderType: true, status: true, pricingMethod: true, createdAt: true, productTotal: true, estimatedAmount: true },
  });

  /* گروه‌بندی روزانه بر اساس کلید桶 */
  const byDay = new Map<string, number>();
  for (const order of orders) {
    const day = order.createdAt.toISOString().slice(0, 10);
    byDay.set(day, (byDay.get(day) ?? 0) + 1);
  }
  const trend = [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([day, count]) => ({ day, count }));

  const groupBy = <K extends string>(keyFn: (o: (typeof orders)[number]) => K) => {
    const map = new Map<K, number>();
    for (const o of orders) {
      const key = keyFn(o);
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return Object.fromEntries(map);
  };

  const byType = groupBy((o) => o.orderType as string);
  const byStatus = groupBy((o) => o.status as string);
  const byPricing = groupBy((o) => o.pricingMethod as string);

  const csvRows: Array<[string, number, string]> = [];
  for (const [status, count] of Object.entries(byStatus)) {
    csvRows.push([status, count, "وضعیت"]);
  }
  for (const [type, count] of Object.entries(byType)) {
    csvRows.push([type, count, "نوع"]);
  }
  for (const [method, count] of Object.entries(byPricing)) {
    csvRows.push([method, count, "روش قیمت‌گذاری"]);
  }

  if (ctx.wantCsv) {
    return csvResponse(
      `nirookar-orders-${ctx.range}.csv`,
      ["کلید", "تعداد", "دسته"],
      csvRows,
      ctx.maxExportRows,
    );
  }

  return NextResponse.json({
    ok: true,
    range: ctx.range,
    total: orders.length,
    byType,
    byStatus,
    byPricing,
    trend,
    emptyNotice: orders.length === 0 ? "در این بازه سفارشی ثبت نشده است." : null,
  });
}
