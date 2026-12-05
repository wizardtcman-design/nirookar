import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";

/**
 * GET /api/admin/finance/commissions — گزارش کمیسیون سفارش به سفارش (بیلد 023 — ۵.۴ تب ۴).
 * از EscrowHold با Snapshot — شامل وضعیت، سهم پلتفرم/فروشگاه معرف/نصاب.
 */
export async function GET(request: Request) {
  await ensureSeed();
  const guard = await requireAdmin("finance.view");
  if (!guard.ok) return guard.response;

  const url = new URL(request.url);
  const status = url.searchParams.get("status") ?? "";
  const where: Record<string, unknown> = {};
  if (status && ["HELD", "RELEASED", "REFUNDED", "PARTIALLY_FORFEITED"].includes(status)) where.status = status;

  const holds = await db.escrowHold.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      order: { select: { orderNumber: true, orderType: true } },
    },
  });

  return NextResponse.json({
    ok: true,
    commissions: holds.map((h) => ({
      id: h.id,
      orderNumber: h.order.orderNumber,
      orderType: h.orderType,
      status: h.status,
      amountCaptured: h.amountCaptured,
      amountReleased: h.amountReleased,
      commissionPercentSnapshot: h.commissionPercentSnapshot,
      platformShareAmount: h.platformShareAmount,
      shopShareAmount: h.shopShareAmount,
      installerShareAmount: h.installerShareAmount,
      createdAt: h.createdAt.toISOString(),
      releasedAt: h.releasedAt?.toISOString() ?? null,
    })),
  });
}
