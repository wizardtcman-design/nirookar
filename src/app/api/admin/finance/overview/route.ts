import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";
import { loadPlatformSettings } from "@/server/installer-view";

/**
 * GET /api/admin/finance/overview — داشبورد مالی کامل ادمین (بیلد 023 — بخش ۵.۱).
 *
 * KPI Cards:
 *  - totalEscrowHeld (پول امانی نگه‌داشته‌شده) / totalReleased / totalRefunded
 *  - platformCommissionTotal / referralPaidTotal
 *  - pendingWithdrawalsCount + pendingWithdrawalsAmount
 *  - totalWalletLiability (مجموع available+pending همه کیف‌ها — بدهی ما به کاربران)
 * نمودار ۳۰ روز: درآمد کمیسیون روزانه از WalletLedger kind=COMMISSION_PLATFORM
 * و ردیف‌های FORFEIT_CREDIT پلتفرم.
 */
export async function GET() {
  await ensureSeed();
  const guard = await requireAdmin("finance.view");
  if (!guard.ok) return guard.response;

  const [held, released, refunded, commissionLedger, referralPaid, pendingWithdrawals, wallets, settings] =
    await Promise.all([
      db.escrowHold.aggregate({ where: { status: "HELD" }, _sum: { amountCaptured: true }, _count: true }),
      db.escrowHold.aggregate({ where: { status: "RELEASED" }, _sum: { amountReleased: true } }),
      db.escrowHold.aggregate({ where: { status: "REFUNDED" }, _sum: { amountCaptured: true } }),
      db.walletLedger.aggregate({
        where: { kind: { in: ["COMMISSION_PLATFORM", "FORFEIT_CREDIT"] }, role: { in: ["platform", "admin"] } },
        _sum: { amount: true },
      }),
      db.referralEarning.aggregate({ _sum: { shopShareAmount: true } }),
      db.withdrawalRequest.aggregate({ where: { status: { in: ["PENDING", "APPROVED"] } }, _sum: { amount: true }, _count: true }),
      db.wallet.aggregate({ _sum: { availableBalance: true, pendingBalance: true } }),
      loadPlatformSettings(),
    ]);

  /* نمودار ۳۰ روز — درآمد کمیسیون روزانه (تاومان) از دفتر تراکنش */
  const since = new Date(Date.now() - 30 * 86_400_000);
  const ledgerRows = await db.walletLedger.findMany({
    where: {
      kind: { in: ["COMMISSION_PLATFORM", "FORFEIT_CREDIT"] },
      role: { in: ["platform", "admin"] },
      createdAt: { gte: since },
    },
    select: { amount: true, createdAt: true },
    take: 5000,
  });
  const daily = new Map<string, number>();
  for (let i = 29; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86_400_000);
    daily.set(d.toISOString().slice(0, 10), 0);
  }
  for (const row of ledgerRows) {
    const key = row.createdAt.toISOString().slice(0, 10);
    if (daily.has(key)) daily.set(key, (daily.get(key) ?? 0) + row.amount);
  }
  const commissionChart = Array.from(daily.entries()).map(([date, amount]) => ({ date, amount }));

  /* درآمد کمیسیون امروز — برای کارت داشبورد اصلی */
  const todayKey = new Date().toISOString().slice(0, 10);
  const commissionToday = daily.get(todayKey) ?? 0;

  return NextResponse.json({
    ok: true,
    kpi: {
      totalEscrowHeld: held._sum.amountCaptured ?? 0,
      escrowHeldCount: held._count,
      totalReleased: released._sum.amountReleased ?? 0,
      totalRefunded: refunded._sum.amountCaptured ?? 0,
      platformCommissionTotal: commissionLedger._sum.amount ?? 0,
      referralPaidTotal: referralPaid._sum.shopShareAmount ?? 0,
      pendingWithdrawalsCount: pendingWithdrawals._count,
      pendingWithdrawalsAmount: pendingWithdrawals._sum.amount ?? 0,
      totalWalletLiability:
        (wallets._sum.availableBalance ?? 0) + (wallets._sum.pendingBalance ?? 0),
      commissionToday,
    },
    chart: commissionChart,
    paymentMode: settings.payment.mode,
    withdrawal: settings.withdrawal,
    referral: settings.referral,
  });
}
