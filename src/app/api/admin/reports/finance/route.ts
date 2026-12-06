import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { csvResponse, parseReportRequest } from "@/server/reports";

/**
 * GET /api/admin/reports/finance — escrow held/released/refunded، کمیسیون
 * پلتفرم، سهم معرف، کیف پول‌ها، تسویه‌ها (بیلد 025).
 */
export async function GET(request: Request) {
  const guard = await requireAdmin("finance.view");
  if (!guard.ok) return guard.response;
  const ctx = await parseReportRequest(request);
  const sinceWhere = ctx.since ? { createdAt: { gte: ctx.since } } : {};

  const [escrowByStatus, commission, referral, walletsByRole, withdrawalsByStatus] = await Promise.all([
    db.escrowHold.groupBy({
      by: ["status"],
      _sum: { amountCaptured: true, amountReleased: true },
      where: sinceWhere,
    }),
    db.walletLedger.aggregate({ _sum: { amount: true }, where: { kind: "COMMISSION_PLATFORM", ...sinceWhere } }),
    db.walletLedger.aggregate({ _sum: { amount: true }, where: { kind: { in: ["REFERRAL_BONUS_PLATFORM_SHARE", "REFERRAL_BONUS_SHOP_SHARE"] }, ...sinceWhere } }),
    db.wallet.groupBy({ by: ["role"], _sum: { availableBalance: true, pendingBalance: true } }),
    db.withdrawalRequest.groupBy({ by: ["status"], _count: { _all: true }, _sum: { amount: true }, where: ctx.since ? { requestedAt: { gte: ctx.since } } : {} }),
  ]);

  /* کیف پول با موجودی منفی = بدهی (قانون allowNegativeRecovery) */
  const negativeWallets = await db.wallet.findMany({
    where: { availableBalance: { lt: 0 } },
    select: { userId: true, role: true, availableBalance: true },
    take: 100,
  });

  if (ctx.wantCsv) {
    const rows: Array<[string, number]> = [];
    for (const row of escrowByStatus) {
      rows.push([`امانی ${row.status} — captured`, row._sum.amountCaptured ?? 0]);
      rows.push([`امانی ${row.status} — released`, row._sum.amountReleased ?? 0]);
    }
    rows.push(["کمیسیون پلتفرم", commission._sum.amount ?? 0]);
    rows.push(["سهم معرف", referral._sum.amount ?? 0]);
    for (const row of walletsByRole) {
      rows.push([`کیف پول ${row.role} — قابل برداشت`, row._sum.availableBalance ?? 0]);
      rows.push([`کیف پول ${row.role} — در انتظار`, row._sum.pendingBalance ?? 0]);
    }
    for (const row of withdrawalsByStatus) {
      rows.push([`تسویه ${row.status}`, row._sum.amount ?? 0]);
    }
    return csvResponse(`nirookar-finance-${ctx.range}.csv`, ["شاخص", "مبلغ (تومان)"], rows, ctx.maxExportRows);
  }

  return NextResponse.json({
    ok: true,
    range: ctx.range,
    escrowByStatus: escrowByStatus.map((row) => ({
      status: row.status,
      captured: row._sum.amountCaptured ?? 0,
      released: row._sum.amountReleased ?? 0,
    })),
    commissionTotal: commission._sum.amount ?? 0,
    referralTotal: referral._sum.amount ?? 0,
    wallets: walletsByRole.map((row) => ({
      role: row.role,
      available: row._sum.availableBalance ?? 0,
      pending: row._sum.pendingBalance ?? 0,
    })),
    withdrawals: withdrawalsByStatus.map((row) => ({
      status: row.status,
      count: row._count._all,
      amount: row._sum.amount ?? 0,
    })),
    debts: negativeWallets,
    emptyNotice: escrowByStatus.length === 0 ? "در این بازه تراکنش مالی ثبت نشده است." : null,
  });
}
