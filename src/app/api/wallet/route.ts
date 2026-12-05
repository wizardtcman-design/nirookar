import { NextResponse } from "next/server";
import { WALLET_LEDGER_KIND_FA, type WalletLedgerKind } from "@shared/order-core";
import { db } from "@/lib/db";
import { loadPlatformSettings } from "@/server/installer-view";
import { getOrCreateInstallerWallet } from "@/server/escrow";
import { getSessionUser } from "@/server/session";

/**
 * GET /api/wallet — کیف پول نصاب (بیلد 017 — بخش ۱۱، فقط مشاهده).
 * سه کارت: موجودی قابل برداشت / در انتظار تأیید / درآمد کل + دفتر تراکنش
 * Append-Only با تایم‌استمپ. تسویه شبا رزرو صادقانه بیلد 019 است.
 */
export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "installer") {
    return NextResponse.json({ ok: false, error: "کیف پول فقط برای حساب نصاب فعال است." }, { status: 403 });
  }

  const wallet = await getOrCreateInstallerWallet(session.id);
  const settings = await loadPlatformSettings();

  const ledger = await db.walletLedger.findMany({
    where: { userId: session.id },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return NextResponse.json({
    ok: true,
    wallet: {
      availableBalance: wallet.availableBalance,
      pendingBalance: wallet.pendingBalance,
      totalEarned: wallet.totalEarned,
      totalWithdrawn: wallet.totalWithdrawn,
      updatedAt: wallet.updatedAt.toISOString(),
    },
    ledger: ledger.map((entry) => ({
      id: entry.id,
      kind: entry.kind,
      kindLabel: WALLET_LEDGER_KIND_FA[entry.kind as WalletLedgerKind] ?? entry.kind,
      amount: entry.amount,
      orderId: entry.orderId,
      description: entry.description,
      balanceAfter: entry.balanceAfter,
      createdAt: entry.createdAt.toISOString(),
    })),
    payoutLockedNotice: "🚧 تسویه به شبا در بیلد 019 فعال می‌شود",
    currencyNote: settings.payment.mode === "SANDBOX" ? "محیط آزمایشی پرداخت — مبالغ شبیه‌سازی‌شده" : null,
  });
}
