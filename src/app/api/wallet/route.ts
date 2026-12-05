import { NextResponse } from "next/server";
import {
  WALLET_LEDGER_KIND_FA,
  WALLET_ROLE_FA,
  type WalletLedgerKind,
} from "@shared/order-core";
import { sessionRoleToWalletRole } from "@shared/wallet-core";
import { db } from "@/lib/db";
import { loadPlatformSettings } from "@/server/installer-view";
import { getSessionUser } from "@/server/session";
import { findWallet, getOrCreateWallet, migrateLegacyWallets } from "@/server/wallet";

/**
 * GET /api/wallet — کیف پول یکپارچه ۳ نقش (بیلد 023 — بخش ۶ دستور مالک).
 * مشتری/نصاب/فروشگاه هر سه تب «کیف پول» دارند؛ نقش‌های مدیریتی پاسخ 403.
 * مهاجرت یک‌بارمصرف کیف‌های قدیمی اینجا هم اجرا می‌شود (idempotent).
 */
export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  const walletRole = sessionRoleToWalletRole(session.role);
  if (!walletRole) {
    return NextResponse.json({ ok: false, error: "کیف پول برای این نقش فعال نیست." }, { status: 403 });
  }

  /* بیلد 023 — مهاجرت یک‌بارمصرف از CustomerWallet/InstallerWallet */
  await migrateLegacyWallets();

  const wallet = (await findWallet(session.id, walletRole)) ?? (await getOrCreateWallet(session.id, walletRole));
  const settings = await loadPlatformSettings();

  const ledger = await db.walletLedger.findMany({
    where: { userId: session.id },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  const withdrawals = await db.withdrawalRequest.findMany({
    where: { userId: session.id },
    orderBy: { requestedAt: "desc" },
    take: 20,
  });

  const pendingWithdrawals = withdrawals.filter((w) => w.status === "PENDING" || w.status === "APPROVED").length;

  const isCustomer = walletRole === "CUSTOMER";
  const isSeller = walletRole === "INSTALLER" || walletRole === "SHOP";

  /* آمار معرف — فقط فروشگاه */
  let referralSummary: {
    enabled: boolean;
    hasLink: boolean;
    registrations: number;
    totalEarned: number;
  } | null = null;
  if (walletRole === "SHOP") {
    const referral = await db.referralEarning.aggregate({
      where: { shopId: session.id },
      _sum: { shopShareAmount: true },
    });
    const hasLink = await db.referralCode.findUnique({ where: { shopId: session.id }, select: { code: true } });
    referralSummary = {
      enabled: settings.referral.enabled,
      hasLink: Boolean(hasLink),
      registrations: await db.referralAttribution.count({ where: { shopId: session.id } }),
      totalEarned: referral._sum.shopShareAmount ?? 0,
    };
  }

  return NextResponse.json({
    ok: true,
    wallet: {
      role: walletRole,
      roleLabel: WALLET_ROLE_FA[walletRole],
      availableBalance: wallet.availableBalance,
      pendingBalance: wallet.pendingBalance,
      totalEarned: wallet.totalEarned,
      totalWithdrawn: wallet.totalWithdrawn,
      totalCommissionPaid: wallet.totalCommissionPaid,
      totalRefunded: wallet.totalRefunded,
      updatedAt: wallet.updatedAt.toISOString(),
    },
    /* شبا — فقط برای نقش‌های فروشنده؛ ماسک‌شده برای دیگران هیچ‌وقت برنمی‌گردد چون endpoint شخصی است */
    sheba: isSeller
      ? {
          configured: Boolean(wallet.shebaNumber),
          shebaNumber: wallet.shebaNumber,
          holderName: wallet.shebaHolderName,
          verified: wallet.shebaVerified,
          verifiedAt: wallet.shebaVerifiedAt?.toISOString() ?? null,
        }
      : null,
    bnpl: isCustomer
      ? {
          enabled: settings.bnpl.enabled,
          approved: wallet.bnplApproved,
          limit: wallet.bnplLimit,
          label: settings.bnpl.label,
        }
      : null,
    referral: referralSummary,
    withdrawal: isSeller
      ? {
          enabled: settings.withdrawal.enabled,
          minAmount: settings.withdrawal.minAmount,
          roundToToman: settings.withdrawal.roundToToman,
          maxPerRequest: settings.withdrawal.maxPerRequest,
          processingDays: settings.withdrawal.processingDays,
          pendingRequests: pendingWithdrawals,
        }
      : null,
    withdrawals: withdrawals.map((w) => ({
      id: w.id,
      amount: w.amount,
      status: w.status,
      requestedAt: w.requestedAt.toISOString(),
      decidedAt: w.decidedAt?.toISOString() ?? null,
      sentAt: w.sentAt?.toISOString() ?? null,
      bankRefId: w.bankRefId,
      rejectionReason: w.rejectionReason,
    })),
    ledger: ledger.map((entry) => ({
      id: entry.id,
      kind: entry.kind,
      kindLabel: WALLET_LEDGER_KIND_FA[entry.kind as WalletLedgerKind] ?? entry.kind,
      direction: entry.direction,
      amount: entry.amount,
      orderId: entry.orderId,
      description: entry.description,
      balanceAfter: entry.balanceAfter,
      createdAt: entry.createdAt.toISOString(),
    })),
    currencyNote:
      settings.payment.mode === "SANDBOX"
        ? "محیط آزمایشی پرداخت — مبالغ شبیه‌سازی‌شده"
        : null,
  });
}
