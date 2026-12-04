import { NextResponse } from "next/server";
import { ORDER_STATUSES, ORDER_PRICING_METHODS, type OrderPricingMethod, type OrderStatus } from "@shared/order-core";
import { TRADES_REGISTRY } from "@shared/trades";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { serializeOrderCard } from "@/server/orders";
import { ensureSeed } from "@/server/seed";

/**
 * GET /api/admin/orders — همه سفارش‌ها با فیلتر (بیلد 015 — دستور مالک).
 *
 * فیلترها: status، tradeCode، pricingMethod، from/to (ISO تاریخ ثبت).
 * پاسخ برای نقش ادمین سریال می‌شود — یعنی آدرس و شماره مشتری بدون قفل
 * (فقط در مسیر جزئیات؛ کارت‌ها داده تماسی ندارند).
 */
export async function GET(request: Request) {
  await ensureSeed();
  const guard = await requireAdmin("orders.view");
  if (!guard.ok) return guard.response;

  const url = new URL(request.url);
  const status = url.searchParams.get("status") ?? "";
  const tradeCode = url.searchParams.get("tradeCode") ?? "";
  const pricingMethod = url.searchParams.get("pricingMethod") ?? "";
  const from = url.searchParams.get("from") ?? "";
  const to = url.searchParams.get("to") ?? "";

  const where: Record<string, unknown> = {};
  if ((ORDER_STATUSES as readonly string[]).includes(status)) where.status = status;
  if (TRADES_REGISTRY.some((trade) => trade.key === tradeCode)) where.tradeCode = tradeCode;
  if ((ORDER_PRICING_METHODS as readonly string[]).includes(pricingMethod)) where.pricingMethod = pricingMethod;
  const createdAt: { gte?: Date; lte?: Date } = {};
  if (from) {
    const fromDate = new Date(`${from}T00:00:00`);
    if (!Number.isNaN(fromDate.getTime())) createdAt.gte = fromDate;
  }
  if (to) {
    const toDate = new Date(`${to}T23:59:59.999`);
    if (!Number.isNaN(toDate.getTime())) createdAt.lte = toDate;
  }
  if (createdAt.gte || createdAt.lte) where.createdAt = createdAt;

  const orders = await db.order.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 300,
    include: {
      customer: { select: { displayName: true } },
      installer: {
        select: { displayName: true, installerProfile: { select: { fullName: true } } },
      },
    },
  });

  const cards = orders.map((order) =>
    serializeOrderCard(
      {
        ...order,
        installer: {
          displayName: order.installer?.displayName ?? null,
          fullName: order.installer?.installerProfile?.fullName ?? null,
        },
      },
      "admin",
    ),
  );

  // شمارنده‌های وضعیت روی کل دیتابیس (بدون فیلتر) برای داشبورد و هدر بخش
  const grouped = await db.order.groupBy({ by: ["status"], _count: { _all: true } });
  const counts: Record<string, number> = {};
  let total = 0;
  for (const row of grouped) {
    counts[row.status] = row._count._all;
    total += row._count._all;
  }

  return NextResponse.json({
    ok: true,
    orders: cards,
    counts,
    total,
  });
}

/** نمونه تایپ خروجی برای مستندسازی — استفاده runtime ندارد */
export type AdminOrderFilters = { status: OrderStatus | ""; pricingMethod: OrderPricingMethod | "" };
