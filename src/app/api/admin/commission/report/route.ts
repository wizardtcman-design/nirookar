import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { loadPlatformSettings } from "@/server/installer-view";
import { csvResponse, parseReportRequest } from "@/server/reports";
import { commissionTradeOptions } from "@shared/commission-core";
import { getTradeLabel } from "@shared/trades";

/**
 * GET /api/admin/commission/report?format=csv — گزارش کمیسیون به تفکیک حرفه
 * و بازهٔ زمانی (S6 سند مادر) — خروجی CSV فارسی با BOM.
 * مبنای گزارش: EscrowHoldهای RELEASED در بازه — snapshot دست‌نخوردهٔ هر سفارش.
 */
export async function GET(request: Request) {
  const guard = await requireAdmin("reports.view");
  if (!guard.ok) return guard.response;

  const ctx = await parseReportRequest(request);
  const settings = await loadPlatformSettings();
  const trades = commissionTradeOptions();
  const from = ctx.since ?? new Date(0);
  const to = ctx.until;

  const holds = await db.escrowHold.findMany({
    where: {
      status: { in: ["RELEASED", "PARTIALLY_FORFEITED"] },
      createdAt: { gte: from, lte: to },
    },
    select: {
      id: true,
      createdAt: true,
      amountCaptured: true,
      platformShareAmount: true,
      commissionPercentSnapshot: true,
      commissionModeSnapshot: true,
      commissionFixedSnapshot: true,
      serviceKind: true,
      orderType: true,
      order: { select: { orderNumber: true, tradeCode: true } },
    },
    take: Math.max(1, Math.min(50_000, settings.reports.maxExportRows ?? 10_000)),
  });

  /* تجمیع به تفکیک حرفه */
  const byTrade = new Map<string, { orders: number; amount: number; commission: number }>();
  for (const hold of holds) {
    if (hold.orderType === "PRODUCT") continue;
    const tradeKey = hold.serviceKind === "TRANSPORT" ? "pickup_truck_driver" : (hold.order.tradeCode ?? "");
    if (!tradeKey) continue;
    const row = byTrade.get(tradeKey) ?? { orders: 0, amount: 0, commission: 0 };
    row.orders += 1;
    row.amount += hold.amountCaptured;
    row.commission += hold.platformShareAmount;
    byTrade.set(tradeKey, row);
  }

  const headers = ["حرفه", "نوع", "تعداد سفارش", "جمع مبلغ سفارش‌ها (تومان)", "جمع کمیسیون (تومان)"] as const;
  const rows = trades
    .filter((trade) => byTrade.has(trade.key))
    .map((trade) => {
      const row = byTrade.get(trade.key)!;
      return [trade.label, trade.kind === "TRANSPORT" ? "وانت بار" : "نصاب خدمات", row.orders, row.amount, row.commission];
    });

  if (ctx.wantCsv) {
    return csvResponse("commission-report.csv", headers, rows, settings.reports.maxExportRows ?? 10_000);
  }

  return NextResponse.json({
    ok: true,
    range: { from: from.toISOString(), to: to.toISOString() },
    rows: rows.map(([label, kind, orders, amount, commission]) => ({
      tradeLabel: label,
      kind,
      orders,
      amount,
      commission,
    })),
    display: { ordersFa: ordersFa(rows) },
  });
}

function ordersFa(rows: readonly (readonly unknown[])[]): string {
  const total = rows.reduce((sum, row) => sum + (Number(row[2]) || 0), 0);
  return new Intl.NumberFormat("fa-IR").format(total);
}
