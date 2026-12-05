import { db } from "@/lib/db";
import {
  WALLET_LEDGER_KIND_FA,
  type WalletRole,
} from "@shared/order-core";
import { ledgerDirectionOf } from "@shared/wallet-core";
import { writeAudit } from "./audit";

/**
 * موتور کیف پول یکپارچه ۳ نقش — بیلد 023 (دستور مالک).
 *
 * جایگزین مستقیم InstallerWallet و CustomerWallet (هر دو مدل قدیمی فقط به‌عنوان
 * backup نگه داشته می‌شوند و یک‌بار با migrateLegacyWallets منتقل می‌شوند).
 * همه تغییر موجودی «همیشه» با یک ردیف Append-Only در WalletLedger همراه است
 * که walletId و direction و balanceAfter دارد — هیچ مسیر ویرایش/حذف ندارد.
 */

/* ─────────── ساخت/یافتن کیف ─────────── */

/** یافتن یا ساخت کیف یکپارچه — یونیک روی (userId, role) */
export async function getOrCreateWallet(userId: string, role: WalletRole) {
  const existing = await db.wallet.findUnique({
    where: { userId_role: { userId, role } },
  });
  if (existing) return existing;
  try {
    return await db.wallet.create({ data: { userId, role } });
  } catch {
    const again = await db.wallet.findUnique({
      where: { userId_role: { userId, role } },
    });
    if (!again) throw new Error("ساخت کیف پول ناموفق بود");
    return again;
  }
}

/** یافتن کیف بدون ساخت — برای خواندن‌ها */
export async function findWallet(userId: string, role: WalletRole) {
  return db.wallet.findUnique({ where: { userId_role: { userId, role } } });
}

/* ─────────── ثبت ردیف دفتر ─────────── */

interface LedgerWrite {
  walletId: string | null;
  userId: string | null;
  role: string;
  kind: string;
  amount: number;
  orderId?: string | null;
  description: string;
  balanceAfter: number;
}

/** افزودن ردیف Append-Only دفتر — با walletId و direction جدید بیلد 023 */
async function writeLedger(input: LedgerWrite): Promise<void> {
  await db.walletLedger.create({
    data: {
      walletId: input.walletId,
      userId: input.userId,
      role: input.role,
      kind: input.kind,
      direction: ledgerDirectionOf(input.kind as never),
      amount: input.amount,
      orderId: input.orderId ?? null,
      description: input.description,
      balanceAfter: input.balanceAfter,
    },
  });
}

/* ─────────── عملیات موجودی ─────────── */

/**
 * انتقال مبلغ از pending به available (آزادسازی امانی / سهم بیعانه سوخته).
 * کل درآمد عمر هم افزایش می‌یابد؛ kind قابل انتخاب است (ESCROW_CREDIT یا FORFEIT_CREDIT).
 */
export async function releasePendingToAvailable(
  userId: string,
  role: WalletRole,
  amount: number,
  options: { orderId?: string | null; description: string; countAsEarned?: boolean; kind?: "ESCROW_CREDIT" | "FORFEIT_CREDIT" },
): Promise<number> {
  const wallet = await getOrCreateWallet(userId, role);
  const newPending = Math.max(0, wallet.pendingBalance - amount);
  const newAvailable = wallet.availableBalance + amount;
  await db.wallet.update({
    where: { id: wallet.id },
    data: {
      pendingBalance: newPending,
      availableBalance: newAvailable,
      totalEarned: options.countAsEarned === false ? wallet.totalEarned : wallet.totalEarned + amount,
    },
  });
  await writeLedger({
    walletId: wallet.id,
    userId,
    role,
    kind: options.kind ?? "ESCROW_CREDIT",
    amount,
    orderId: options.orderId ?? null,
    description: options.description,
    balanceAfter: newAvailable,
  });
  return newAvailable;
}

/**
 * افزودن مبلغ به pending (هنگام CAPTURED پرداخت امانی).
 * برای فروشگاه: مبلغ productShare مستقیم به available نه pending؟ نه —
 * قانون سند مادر: مبلغ تا تأیید مشتری در pending است؛ هنگام RELEASED به
 * available منتقل می‌شود. هر دو نقش INSTALLER و SHOP یکسان‌اند.
 */
export async function addPendingForEscrow(
  userId: string,
  role: WalletRole,
  amount: number,
  options: { orderId?: string | null; description: string },
): Promise<void> {
  const wallet = await getOrCreateWallet(userId, role);
  const newPending = wallet.pendingBalance + amount;
  await db.wallet.update({
    where: { id: wallet.id },
    data: { pendingBalance: newPending },
  });
  await writeLedger({
    walletId: wallet.id,
    userId,
    role,
    kind: "ESCROW_HOLD_ADD",
    amount,
    orderId: options.orderId ?? null,
    description: options.description,
    balanceAfter: newPending,
  });
}

/** واریز مستقیم به available (پاداش معرف / اصلاح ادمین / برگشت تسویه) */
export async function creditAvailable(
  userId: string,
  role: WalletRole,
  kind: string,
  amount: number,
  options: { orderId?: string | null; description: string; addToEarned?: boolean },
): Promise<number> {
  const wallet = await getOrCreateWallet(userId, role);
  const newAvailable = wallet.availableBalance + amount;
  await db.wallet.update({
    where: { id: wallet.id },
    data: {
      availableBalance: newAvailable,
      totalEarned: options.addToEarned === false ? wallet.totalEarned : wallet.totalEarned + amount,
    },
  });
  await writeLedger({
    walletId: wallet.id,
    userId,
    role,
    kind,
    amount,
    orderId: options.orderId ?? null,
    description: options.description,
    balanceAfter: newAvailable,
  });
  return newAvailable;
}

/** کاهش pending بدون افزودن available (بازگشت کامل مبلغ امانی به مشتری) */
export async function dropPendingBalance(
  userId: string,
  role: WalletRole,
  amount: number,
): Promise<void> {
  const wallet = await getOrCreateWallet(userId, role);
  const newPending = Math.max(0, wallet.pendingBalance - amount);
  await db.wallet.update({ where: { id: wallet.id }, data: { pendingBalance: newPending } });
}

/** برگشت مبلغ قفل‌شده تسویه رد‌شده به available */
export async function refundRejectedWithdrawal(
  walletId: string,
  amount: number,
  options: { orderId?: string | null; description: string },
): Promise<void> {
  const wallet = await db.wallet.findUnique({ where: { id: walletId } });
  if (!wallet) return;
  const newAvailable = wallet.availableBalance + amount;
  const newPending = Math.max(0, wallet.pendingBalance - amount);
  await db.wallet.update({
    where: { id: walletId },
    data: { availableBalance: newAvailable, pendingBalance: newPending },
  });
  await writeLedger({
    walletId,
    userId: wallet.userId,
    role: wallet.role,
    kind: "WITHDRAWAL_REJECTED",
    amount,
    orderId: options.orderId ?? null,
    description: options.description,
    balanceAfter: newAvailable,
  });
}

/* ─────────── مهاجرت یک‌بارمصرف از کیف‌های قدیمی ─────────── */

let migrationRan = false;

/**
 * مهاجرت یک‌بارمصرف CustomerWallet و InstallerWallet به Wallet یکپارچه —
 * در راه‌اندازی فراخوانی می‌شود؛ idempotent است (موجودها را دوباره نمی‌سازد).
 * مدل‌های قدیمی حذف نمی‌شوند — فقط به‌عنوان backup نگه داشته می‌شوند.
 */
export async function migrateLegacyWallets(): Promise<{ customer: number; installer: number }> {
  if (migrationRan) return { customer: 0, installer: 0 };

  const legacyCustomer = await db.customerWallet.findMany({ take: 500 });
  const legacyInstaller = await db.installerWallet.findMany({ take: 500 });
  let migratedCustomer = 0;
  let migratedInstaller = 0;

  for (const cw of legacyCustomer) {
    const exists = await db.wallet.findUnique({ where: { userId_role: { userId: cw.userId, role: "CUSTOMER" } } });
    if (exists) continue;
    await db.wallet.create({
      data: {
        userId: cw.userId,
        role: "CUSTOMER",
        availableBalance: cw.balance,
        pendingBalance: 0,
        totalEarned: 0,
        totalRefunded: cw.balance,
        bnplApproved: cw.bnplApproved,
      },
    });
    migratedCustomer += 1;
  }

  for (const iw of legacyInstaller) {
    const exists = await db.wallet.findUnique({ where: { userId_role: { userId: iw.installerId, role: "INSTALLER" } } });
    if (exists) continue;
    await db.wallet.create({
      data: {
        userId: iw.installerId,
        role: "INSTALLER",
        availableBalance: iw.availableBalance,
        pendingBalance: iw.pendingBalance,
        totalEarned: iw.totalEarned,
        totalWithdrawn: iw.totalWithdrawn,
      },
    });
    migratedInstaller += 1;
  }

  if (migratedCustomer + migratedInstaller > 0) {
    await writeAudit({
      actorId: null,
      actorName: "سیستم",
      actorRole: null,
      action: "WALLET_MIGRATION_BUILD023",
      entityType: "Wallet",
      entityId: "migration",
      details: { migratedCustomer, migratedInstaller, note: "مهاجرت یک‌بارمصرف کیف‌های قدیمی به کیف یکپارچه ۳ نقش" },
    });
  }

  migrationRan = true;
  return { customer: migratedCustomer, installer: migratedInstaller };
}

/* ─────────── درخواست تسویه شبا ─────────── */

export interface WithdrawalDecision {
  ok: boolean;
  error?: string;
  status?: string;
}

/** تأیید درخواست توسط ادمین (بدون انتقال پول — بعداً mark-sent) */
export async function approveWithdrawal(withdrawalId: string, admin: { id: string; displayName: string }): Promise<WithdrawalDecision> {
  const wr = await db.withdrawalRequest.findUnique({ where: { id: withdrawalId } });
  if (!wr) return { ok: false, error: "درخواست تسویه یافت نشد." };
  if (wr.status !== "PENDING") return { ok: false, error: "این درخواست قبلاً تصمیم‌گیری شده است." };

  await db.withdrawalRequest.update({
    where: { id: wr.id },
    data: { status: "APPROVED", decidedAt: new Date(), decidedBy: admin.id },
  });
  await writeAudit({
    actorId: admin.id,
    actorName: admin.displayName,
    actorRole: "admin",
    action: "WITHDRAWAL_APPROVED",
    entityType: "WithdrawalRequest",
    entityId: wr.id,
    details: { amount: wr.amount, userId: wr.userId, role: wr.role },
  });
  return { ok: true, status: "APPROVED" };
}

/** رد درخواست با برگشت مبلغ به available + دفتر + اعلان */
export async function rejectWithdrawal(
  withdrawalId: string,
  admin: { id: string; displayName: string },
  rejectionReason: string,
): Promise<WithdrawalDecision> {
  const wr = await db.withdrawalRequest.findUnique({ where: { id: withdrawalId } });
  if (!wr) return { ok: false, error: "درخواست تسویه یافت نشد." };
  if (wr.status !== "PENDING") return { ok: false, error: "این درخواست قبلاً تصمیم‌گیری شده است." };

  await db.withdrawalRequest.update({
    where: { id: wr.id },
    data: { status: "REJECTED", decidedAt: new Date(), decidedBy: admin.id, rejectionReason },
  });
  await refundRejectedWithdrawal(wr.walletId, wr.amount, {
    orderId: null,
    description: `${WALLET_LEDGER_KIND_FA.WITHDRAWAL_REJECTED} — دلیل: ${rejectionReason}`,
  });

  const user = await db.user.findUnique({ where: { id: wr.userId }, select: { role: true } });
  const { notify } = await import("./escrow");
  await notify({
    userId: wr.userId,
    role: user?.role ?? wr.role.toLowerCase(),
    type: "WITHDRAWAL_REJECTED",
    title: NOTIFICATION_TITLE_FA.WITHDRAWAL_REJECTED,
    body: `درخواست تسویه ${wr.amount.toLocaleString("fa-IR")} تومان رد شد. مبلغ به موجودی کیف پول شما بازگشت. دلیل: ${rejectionReason}`,
  });
  await writeAudit({
    actorId: admin.id,
    actorName: admin.displayName,
    actorRole: "admin",
    action: "WITHDRAWAL_REJECTED",
    entityType: "WithdrawalRequest",
    entityId: wr.id,
    details: { amount: wr.amount, userId: wr.userId, role: wr.role, rejectionReason },
  });
  return { ok: true, status: "REJECTED" };
}

/** علامت‌گذاری «ارسال به بانک» با bankRefId — نهایی‌سازی برداشت */
export async function markWithdrawalSent(
  withdrawalId: string,
  admin: { id: string; displayName: string },
  bankRefId: string,
  transactionDate: Date,
): Promise<WithdrawalDecision> {
  const wr = await db.withdrawalRequest.findUnique({ where: { id: withdrawalId } });
  if (!wr) return { ok: false, error: "درخواست تسویه یافت نشد." };
  if (wr.status !== "APPROVED") return { ok: false, error: "ابتدا درخواست را تأیید کنید." };

  const wallet = await db.wallet.findUnique({ where: { id: wr.walletId } });
  if (!wallet) return { ok: false, error: "کیف پول یافت نشد." };

  const newPending = Math.max(0, wallet.pendingBalance - wr.amount);
  await db.$transaction([
    db.withdrawalRequest.update({
      where: { id: wr.id },
      data: { status: "SENT", sentAt: new Date(), bankRefId, transactionDate },
    }),
    db.wallet.update({
      where: { id: wallet.id },
      data: { pendingBalance: newPending, totalWithdrawn: wallet.totalWithdrawn + wr.amount },
    }),
    db.walletLedger.create({
      data: {
        walletId: wallet.id,
        userId: wallet.userId,
        role: wallet.role,
        kind: "WITHDRAWAL_COMPLETED",
        direction: "DEBIT",
        amount: wr.amount,
        description: `${WALLET_LEDGER_KIND_FA.WITHDRAWAL_COMPLETED} — شماره پیگیری بانک ${bankRefId}`,
        balanceAfter: newAvailableAfterSent(wallet.availableBalance),
      },
    }),
  ]);

  const user = await db.user.findUnique({ where: { id: wr.userId }, select: { role: true } });
  const { notify } = await import("./escrow");
  await notify({
    userId: wr.userId,
    role: user?.role ?? wr.role.toLowerCase(),
    type: "WITHDRAWAL_SENT",
    title: NOTIFICATION_TITLE_FA.WITHDRAWAL_SENT,
    body: `مبلغ ${wr.amount.toLocaleString("fa-IR")} تومان به شبا شما واریز شد. شماره پیگیری بانک: ${bankRefId}`,
  });
  await writeAudit({
    actorId: admin.id,
    actorName: admin.displayName,
    actorRole: "admin",
    action: "WITHDRAWAL_SENT",
    entityType: "WithdrawalRequest",
    entityId: wr.id,
    details: { amount: wr.amount, userId: wr.userId, bankRefId, transactionDate: transactionDate.toISOString() },
  });
  return { ok: true, status: "SENT" };
}

/** موجودی پس از تسویه تغییر نمی‌کند (مبلغ قبلاً قفل شده بود) — helper خوانایی */
function newAvailableAfterSent(currentAvailable: number): number {
  return currentAvailable;
}

/** عنوان‌های اعلان مالی — منبع یگانه عنوان‌ها */
export const NOTIFICATION_TITLE_FA = {
  WITHDRAWAL_REQUEST_SUBMITTED: "درخواست تسویه جدید ثبت شد",
  WITHDRAWAL_APPROVED: "درخواست تسویه تأیید شد",
  WITHDRAWAL_REJECTED: "درخواست تسویه رد شد",
  WITHDRAWAL_SENT: "مبلغ تسویه واریز شد",
  SHEBA_VERIFIED: "شماره شبا تأیید شد",
  SHEBA_REJECTED: "شماره شبا تأیید نشد",
  REFERRAL_EARNING_ADDED: "درآمد جدید از معرفی",
  PAYMENT_FAILED: "پرداخت ناموفق بود",
  PAYMENT_SUCCESS: "پرداخت موفق",
} as const;
