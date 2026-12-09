/**
 * هسته سرور شکایات و داوری — بیلد 025.
 *
 * - جدول موازی وجود ندارد؛ مدل Objection بیلد ۰۱۷/۰۲۲ گسترش یافته است.
 * - SLA محاسبه lazy است (بدون cron): sweepComplaintSla در ابتدای endpointهای
 *   ادمین و لیست شکایات صدا زده می‌شود؛ عبور از SLA → escalatedAt + اعلان ادمین.
 * - قفل امانی: وقتی freezeEscrowOnOpen روشن است و پرونده بازی روی سفارش داریم،
 *   تأیید/تکمیل خودکار سفارش باید متوقف شود (isOrderFrozenByComplaint).
 * - اقدام مالی حل شکایت (REFUND/PARTIAL/PENALTY) همیشه داخل prisma.$transaction
 *   با دفتر کیف پول (WalletLedger بیلد ۰۲۳) و Audit اجرا می‌شود؛ مبالغ بالای
 *   complaints.dualApprovalAmount نیاز به تأیید دوم مدیر ارشد دارند.
 */

import type { PrismaClient } from "@prisma/client";
import type { WalletRole } from "@shared/order-core";
import { db } from "@/lib/db";
import {
  computeSlaDueAt,
  needsDualApproval,
  type ComplaintPriority,
  type ComplaintResolutionType,
  type ComplaintStatus,
} from "@shared/complaint-core";
import { loadPlatformSettings } from "@/server/installer-view";
import { writeAudit } from "@/server/audit";
import { notify } from "@/server/escrow";

type PrismaTx = PrismaClient | Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

/** کیف پول داخل تراکنش — upsert با client تراکنش (نه db سراسری) */
async function getOrCreateWalletTx(tx: PrismaTx, userId: string, role: WalletRole) {
  const client = tx as PrismaClient;
  const existing = await client.wallet.findUnique({
    where: { userId_role: { userId, role } },
  });
  if (existing) return existing;
  try {
    return await client.wallet.create({ data: { userId, role } });
  } catch {
    const again = await client.wallet.findUnique({
      where: { userId_role: { userId, role } },
    });
    if (!again) throw new Error("ساخت کیف پول ناموفق بود");
    return again;
  }
}

/** وضعیت‌های باز پرونده — مبنای سقف و قفل امانی */
export const OPEN_COMPLAINT_STATUSES: readonly string[] = ["OPEN", "UNDER_REVIEW", "NEED_INFO", "ESCALATED"];

/* ─────────── SLA (lazy sweep) ─────────── */

/**
 * شناسایی پرونده‌های عبورکرده از SLA و ثبت escalatedAt + اعلان ادمین.
 * idempotent: پرونده‌های escalated قبلاً دوباره اعلان نمی‌گیرند.
 */
export async function sweepComplaintSla(): Promise<number> {
  const settings = await loadPlatformSettings();
  if (!settings.complaints.enabled) return 0;

  const now = new Date();
  const candidates = await db.objection.findMany({
    where: {
      status: { in: [...OPEN_COMPLAINT_STATUSES] },
      slaDueAt: { not: null, lt: now },
      escalatedAt: null,
    },
    select: {
      id: true,
      orderId: true,
      status: true,
      order: { select: { orderNumber: true } },
    },
    take: 50,
  });

  let escalated = 0;
  for (const complaint of candidates) {
    await db.objection.update({
      where: { id: complaint.id },
      data: { escalatedAt: now, status: complaint.status === "OPEN" ? "UNDER_REVIEW" : complaint.status },
    });
    await writeAudit({
      actorId: null,
      actorName: "سامانه (sweep خودکار)",
      actorRole: "SYSTEM",
      action: "COMPLAINT_ESCALATED",
      entityType: "Objection",
      entityId: complaint.id,
      details: { orderId: complaint.orderId, orderNumber: complaint.order?.orderNumber ?? null, slaDueAt: now.toISOString() },
    });
    /* اعلان به همه ادمین‌ها */
    const admins = await db.user.findMany({
      where: { role: { in: ["SUPER_ADMIN", "SUPPORT", "ACCOUNTANT"] } },
      select: { id: true, role: true },
    });
    for (const admin of admins) {
      await notify({
        userId: admin.id,
        role: admin.role,
        type: "COMPLAINT_SLA_BREACHED",
        title: "عبور از مهلت رسیدگی شکایت",
        body: `پرونده سفارش ${complaint.order?.orderNumber ?? complaint.orderId} از مهلت SLA عبور کرده است.`,
        relatedOrderId: complaint.orderId,
      });
    }
    escalated += 1;
  }
  return escalated;
}

/* ─────────── قفل امانی ─────────── */

/**
 * آیا سفارش به‌خاطر شکایت باز قفل شده؟ — فقط وقتی تنظیمات روشن باشد.
 * نتیجه false یعنی هیچ مانعی نیست؛ true یعنی تأیید/تکمیل خودکار باید متوقف شود.
 */
export async function isOrderFrozenByComplaint(orderId: string): Promise<boolean> {
  const settings = await loadPlatformSettings();
  if (!settings.complaints.enabled || !settings.complaints.freezeEscrowOnOpen) return false;
  const open = await db.objection.findFirst({
    where: { orderId, status: { in: [...OPEN_COMPLAINT_STATUSES] } },
    select: { id: true },
  });
  return Boolean(open);
}

/* ─────────── سقف شکایت باز ─────────── */

/** شمار شکایت‌های باز کاربر — مبنای سقف complaints.maxOpenPerUser */
export async function countOpenComplaints(userId: string): Promise<number> {
  return db.objection.count({
    where: {
      OR: [{ openedByUserId: userId }, { customerId: userId }],
      status: { in: [...OPEN_COMPLAINT_STATUSES] },
    },
  });
}

/* ─────────── اهداف شکایت از سفارش ─────────── */

export interface ComplaintParties {
  customerId: string;
  customerRole: string;
  installerId: string | null;
  installerRole: string | null;
  shopId: string | null;
  shopRole: string | null;
  againstUserId: string | null;
  againstShopId: string | null;
}

/** تعیین طرف مقابل شکایت از سفارش — هر طرف فقط علیه دو طرف دیگر */
export function resolveComplaintParties(
  order: {
    customerId: string;
    customer: { role: string } | null;
    installerId: string | null;
    installer: { role: string } | null;
    shopId: string | null;
    shop: { role: string } | null;
  },
  openerRole: "CUSTOMER" | "INSTALLER" | "SHOP",
): ComplaintParties {
  const againstUserId = openerRole === "CUSTOMER" ? order.installerId : order.customerId;
  const againstShopId = openerRole === "CUSTOMER" && order.shopId ? order.shopId : null;
  return {
    customerId: order.customerId,
    customerRole: order.customer?.role ?? "customer",
    installerId: order.installerId,
    installerRole: order.installer?.role ?? null,
    shopId: order.shopId,
    shopRole: order.shop?.role ?? null,
    againstUserId,
    againstShopId,
  };
}

/** کاهش pending داخل تراکنش — سهم escrow طرف دریافت‌کننده با برگشت وجه صفر می‌شود */
async function dropPendingTx(tx: PrismaTx, userId: string, role: WalletRole, amount: number): Promise<void> {
  if (amount <= 0) return;
  const client = tx as PrismaClient;
  const wallet = await getOrCreateWalletTx(tx, userId, role);
  const newPending = Math.max(0, wallet.pendingBalance - amount);
  await client.wallet.update({
    where: { id: wallet.id },
    data: { pendingBalance: newPending },
  });
  await client.walletLedger.create({
    data: {
      walletId: wallet.id,
      userId,
      role,
      kind: "ESCROW_REFUND",
      direction: "DEBIT",
      amount,
      description: "سهم امانی با حل شکایت برگشت شد — کاهش انتظار دریافتی",
      balanceAfter: newPending,
    },
  });
}

/* ─────────── اقدام مالی حل شکایت ─────────── */

export interface FinancialResolutionInput {
  resolutionType: ComplaintResolutionType;
  refundAmount: number;
  penaltyAmount: number;
  /** مشتری که مبلغ به کیفش برمی‌گردد */
  customerId: string;
  customerRole: string;
  /** طرف مقابل که جریمه از کیفش کسر می‌شود (نصاب یا فروشگاه) */
  againstUserId: string | null;
  againstRole: string | null;
  shopId: string | null;
  /** بیلد 025 — شناسه نصاب سفارش (برای گزارش و لاگ مالی) */
  installerId?: string | null;
  orderId: string;
  orderNumber: string;
  /** مقصد جریمه طبق تنظیمات */
  penaltyRecipient: "CUSTOMER" | "PLATFORM";
  /** اجازه بدهی منفی وقتی موجودی کافی نیست */
  allowNegativeRecovery: boolean;
}

export interface FinancialResolutionResult {
  refundedToCustomer: number;
  fromEscrow: number;
  fromCounterpartyWallet: number;
  penaltyCharged: number;
  penaltyShortfall: number;
  ledgerKinds: string[];
}

/**
 * اجرای اقدام مالی داخل تراکنش — REFUND/PARTIAL به کیف پول مشتری؛
 * PENALTY از کیف پول طرف مقابل تا سقف موجودی؛ مابقی فقط با
 * allowNegativeRecovery=true به‌صورت بدهی ثبت می‌شود و در گزارش بدهی
 * (کیف پول با availableBalance منفی) دیده می‌شود.
 *
 * ⚠️ باید داخل prisma.$transaction صدا زده شود — قفل منطقی سفارش همان تراکنش است.
 */
export async function applyFinancialResolution(
  tx: PrismaTx,
  input: FinancialResolutionInput,
): Promise<FinancialResolutionResult> {
  const result: FinancialResolutionResult = {
    refundedToCustomer: 0,
    fromEscrow: 0,
    fromCounterpartyWallet: 0,
    penaltyCharged: 0,
    penaltyShortfall: 0,
    ledgerKinds: [],
  };
  const client = tx as PrismaClient;

  /* برگشت وجه به مشتری — اول از escrow نگه‌داشته‌شده؛ کمبود از کیف پول طرف مقابل تا سقف موجودی */
  if ((input.resolutionType === "REFUND" || input.resolutionType === "PARTIAL") && input.refundAmount > 0) {
    /* گام ۱ — برداشت از escrow باز */
    let fromEscrow = 0;
    const hold = await client.escrowHold.findUnique({ where: { orderId: input.orderId } });
    if (hold && hold.status === "HELD") {
      const escrowRemaining = Math.max(0, hold.amountCaptured - hold.amountReleased);
      fromEscrow = Math.min(input.refundAmount, escrowRemaining);
      const newReleased = hold.amountReleased + fromEscrow;
      const escrowExhausted = newReleased >= hold.amountCaptured;
      await client.escrowHold.update({
        where: { id: hold.id },
        data: {
          amountReleased: newReleased,
          status: escrowExhausted ? "REFUNDED" : "PARTIALLY_FORFEITED",
          refundedAt: escrowExhausted ? new Date() : hold.refundedAt,
          reason: `حل شکایت — ${input.resolutionType === "REFUND" ? "برگشت کامل" : "برگشت جزئی"}`,
        },
      });
      /* پاک‌سازی pending طرف دریافت‌کننده escrow تا دوباره‌پرداخت نشود */
      if (input.shopId) {
        await dropPendingTx(tx, input.shopId, "SHOP", Math.min(fromEscrow, hold.shopShareAmount));
      } else if (input.installerId) {
        await dropPendingTx(tx, input.installerId, "INSTALLER", Math.min(fromEscrow, hold.installerShareAmount));
      }
    }

    /* گام ۲ — اعتبار به کیف پول مشتری */
    const wallet = await getOrCreateWalletTx(tx, input.customerId, "CUSTOMER");
    const newAvailable = wallet.availableBalance + input.refundAmount;
    await client.wallet.update({
      where: { id: wallet.id },
      data: { availableBalance: newAvailable, totalRefunded: wallet.totalRefunded + input.refundAmount },
    });
    await client.walletLedger.create({
      data: {
        walletId: wallet.id,
        userId: input.customerId,
        role: "CUSTOMER",
        kind: input.resolutionType === "REFUND" ? "COMPLAINT_REFUND" : "COMPLAINT_PARTIAL_REFUND",
        direction: "CREDIT",
        amount: input.refundAmount,
        orderId: input.orderId,
        description: `${input.resolutionType === "REFUND" ? "برگشت کامل وجه" : "برگشت جزئی وجه"} — پرونده شکایت سفارش ${input.orderNumber}`,
        balanceAfter: newAvailable,
      },
    });
    result.refundedToCustomer = input.refundAmount;
    result.fromEscrow = fromEscrow;
    result.fromCounterpartyWallet = input.refundAmount - fromEscrow;
    result.ledgerKinds.push(input.resolutionType === "REFUND" ? "COMPLAINT_REFUND" : "COMPLAINT_PARTIAL_REFUND");
  }

  /* جریمه از کیف پول طرف مقابل */
  if (input.resolutionType === "PENALTY" && input.penaltyAmount > 0 && input.againstUserId) {
    const againstRole: WalletRole = input.againstRole === "shop" ? "SHOP" : "INSTALLER";
    const wallet = await getOrCreateWalletTx(tx, input.againstUserId, againstRole);
    const charged = input.allowNegativeRecovery
      ? input.penaltyAmount
      : Math.min(input.penaltyAmount, Math.max(0, wallet.availableBalance));
    const newAvailable = wallet.availableBalance - charged;
    await client.wallet.update({
      where: { id: wallet.id },
      data: { availableBalance: newAvailable },
    });
    await client.walletLedger.create({
      data: {
        walletId: wallet.id,
        userId: input.againstUserId,
        role: againstRole,
        kind: "COMPLAINT_PENALTY",
        direction: "DEBIT",
        amount: charged,
        orderId: input.orderId,
        description: `جریمه داوری — پرونده شکایت سفارش ${input.orderNumber}`,
        balanceAfter: newAvailable,
      },
    });
    result.penaltyCharged = charged;
    result.penaltyShortfall = input.penaltyAmount - charged;
    result.ledgerKinds.push("COMPLAINT_PENALTY");

    /* واریز جریمه به مقصد طبق تنظیمات */
    if (charged > 0) {
      if (input.penaltyRecipient === "CUSTOMER") {
        const customerWallet = await getOrCreateWalletTx(tx, input.customerId, "CUSTOMER");
        const customerNew = customerWallet.availableBalance + charged;
        await client.wallet.update({
          where: { id: customerWallet.id },
          data: { availableBalance: customerNew, totalRefunded: customerWallet.totalRefunded + charged },
        });
        await client.walletLedger.create({
          data: {
            walletId: customerWallet.id,
            userId: input.customerId,
            role: "CUSTOMER",
            kind: "COMPLAINT_PENALTY_CREDIT",
            direction: "CREDIT",
            amount: charged,
            orderId: input.orderId,
            description: `واریز جریمه داوری — سفارش ${input.orderNumber}`,
            balanceAfter: customerNew,
          },
        });
        result.ledgerKinds.push("COMPLAINT_PENALTY_CREDIT");
      } else {
        /* پلتفرم — ردیف ledger بدون wallet (userId = null یعنی پلتفرم) */
        await client.walletLedger.create({
          data: {
            walletId: null,
            userId: null,
            role: "PLATFORM",
            kind: "COMPLAINT_PENALTY_CREDIT",
            direction: "CREDIT",
            amount: charged,
            orderId: input.orderId,
            description: `جریمه داوری به پلتفرم — سفارش ${input.orderNumber}`,
            balanceAfter: 0,
          },
        });
        result.ledgerKinds.push("COMPLAINT_PENALTY_CREDIT");
      }
    }
  }

  return result;
}

/* ─────────── تأیید دوم ─────────── */

/** آیا این اقدام مالی نیاز به تأیید دوم دارد؟ */
export function resolutionNeedsSecondApproval(totalAmount: number, dualApprovalAmount: number): boolean {
  return needsDualApproval(totalAmount, dualApprovalAmount);
}

/* ─────────── اعلان‌های استاندارد شکایت ─────────── */

/** اعلان به همه ادمین‌ها — ثبت شکایت جدید و عبور SLA */
export async function notifyAdmins(
  type: "COMPLAINT_OPENED" | "COMPLAINT_SLA_BREACHED",
  title: string,
  body: string,
  relatedOrderId: string | null,
): Promise<void> {
  const admins = await db.user.findMany({
    where: { role: { in: ["SUPER_ADMIN", "SUPPORT", "ACCOUNTANT"] } },
    select: { id: true, role: true },
  });
  for (const admin of admins) {
    await notify({ userId: admin.id, role: admin.role, type, title, body, relatedOrderId });
  }
}

/** مهلت SLA از اولویت — همان فرمول هسته مشترک با تنظیمات زنده */
export async function slaDueAtForPriority(createdAt: Date, priority: ComplaintPriority): Promise<Date> {
  const settings = await loadPlatformSettings();
  return computeSlaDueAt(createdAt, priority, settings.complaints.slaHours);
}

/** Audit استاندارد شکایت */
export async function auditComplaintAction(
  action: string,
  actor: { id: string | null; name: string; role: string },
  complaintId: string,
  details: Record<string, unknown>,
): Promise<void> {
  await writeAudit({
    actorId: actor.id,
    actorName: actor.name,
    actorRole: actor.role,
    action,
    entityType: "Objection",
    entityId: complaintId,
    details,
  });
}

/** سریال‌سازی وضعیت برای خروجی UI — برچسب فارسی از هسته مشترک */
export function complaintStatusOf(status: string): ComplaintStatus | null {
  const all: ComplaintStatus[] = [
    "OPEN",
    "UNDER_REVIEW",
    "NEED_INFO",
    "RESOLVED_REJECTED",
    "RESOLVED_REFUND",
    "RESOLVED_PARTIAL",
    "RESOLVED_PENALTY",
    "CLOSED",
  ];
  return all.includes(status as ComplaintStatus) ? (status as ComplaintStatus) : null;
}
