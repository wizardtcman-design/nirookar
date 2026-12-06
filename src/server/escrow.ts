import { db } from "@/lib/db";
import {
  ORDER_EVENT_FA,
  WALLET_LEDGER_KIND_FA,
  isEscrowUnlocked,
  type OrderEscrowStatus,
} from "@shared/order-core";
import type { PlatformSettings } from "@shared/platform-settings";
import { appendOrderEvent } from "./orders";
import { writeAudit } from "./audit";
import { loadPlatformSettings } from "./installer-view";
import { OPEN_COMPLAINT_STATUSES } from "./complaints";
import { creditAvailable, dropPendingBalance, releasePendingToAvailable } from "./wallet";

/**
 * موتور پرداخت امانی — بیلد 017 (دستور مالک).
 *
 * قانون‌های سند مادر که اینجا یک‌جا اعمال می‌شوند:
 * - Snapshot کمیسیون‌ها هنگام CAPTURED — تغییر تنظیمات ادمین بعداً هیچ
 *   EscrowHold قبلی را تغییر نمی‌دهد.
 * - سهم فروشگاه معرف از محل کارمزد پلتفرم پرداخت می‌شود نه سهم نصاب.
 * - آدرس/شماره تماس فقط با escrowStatus = HELD | RELEASED برای طرفین باز است
 *   (helper مشترک maskOrderContact — هیچ endpointی قبل از HELD لو نمی‌دهد).
 * - تأیید خودکار بدون cron — computed on read با checkAndAutoApprove؛
 *   اعتراض OPEN تایمر را متوقف می‌کند (داوری بیلد 020).
 * - دفتر تراکنش کیف پول Append-Only است؛ هیچ مسیر ویرایش/حذف ندارد.
 */

/* ─────────── اعلان درون‌برنامه‌ای ─────────── */

export interface NotifyInput {
  userId: string;
  role: string;
  type: string;
  title: string;
  body: string;
  relatedOrderId?: string | null;
}

/** ثبت اعلان — بدون پیامک (SMS بیلد 019) */
export async function notify(input: NotifyInput): Promise<void> {
  try {
    await db.notification.create({
      data: {
        userId: input.userId,
        role: input.role,
        type: input.type,
        title: input.title,
        body: input.body,
        relatedOrderId: input.relatedOrderId ?? null,
      },
    });
  } catch {
    // اعلان هرگز جریان اصلی را نمی‌شکند
  }
}

/* ─────────── قفل/باز شدن آدرس و شماره تماس ─────────── */

export const CONTACT_LOCK_HINT_FA = "🔒 پس از پرداخت امانی توسط مشتری";

export interface OrderContactMask {
  address: string | null;
  phone: string | null;
  unlockHint: string | null;
}

/**
 * helper مشترک maskOrderContact (دستور مالک — بخش ۵.۱):
 * escrowStatus = HELD | RELEASED → آدرس و شماره کامل برای نصاب و ادمین.
 * قبل از پرداخت → { address: null, phone: null, unlockHint }.
 * برای مشتری شماره و آدرس نصاب هم پس از پرداخت باز می‌شود.
 */
export function maskOrderContact(
  order: { escrowStatus?: string | null; pricingPayload?: string },
  viewerRole: "customer" | "installer" | "admin",
  fullContact: { address: string | null; phone: string | null },
): OrderContactMask {
  const unlocked = isEscrowUnlocked(order.escrowStatus);
  if (unlocked || viewerRole === "admin" || viewerRole === "customer") {
    // مشتری همیشه آدرس خودش را می‌بیند؛ شماره نصاب پس از پرداخت باز می‌شود
    if (viewerRole === "customer") {
      return {
        address: fullContact.address,
        phone: unlocked ? fullContact.phone : null,
        unlockHint: unlocked ? null : CONTACT_LOCK_HINT_FA,
      };
    }
    return { address: fullContact.address, phone: fullContact.phone, unlockHint: null };
  }
  // نصاب — قبل از پرداخت
  return { address: null, phone: null, unlockHint: CONTACT_LOCK_HINT_FA };
}

/* ─────────── کیف پول ─────────── */

export async function getOrCreateInstallerWallet(installerUserId: string) {
  const existing = await db.installerWallet.findUnique({ where: { installerId: installerUserId } });
  if (existing) return existing;
  try {
    return await db.installerWallet.create({ data: { installerId: installerUserId } });
  } catch {
    const again = await db.installerWallet.findUnique({ where: { installerId: installerUserId } });
    if (!again) throw new Error("ساخت کیف پول نصاب ناموفق بود");
    return again;
  }
}

/** افزودن ردیف Append-Only دفتر تراکنش */
async function writeLedger(input: {
  userId: string | null;
  role: string;
  kind: string;
  amount: number;
  orderId?: string | null;
  description: string;
  balanceAfter: number;
}): Promise<void> {
  await db.walletLedger.create({
    data: {
      userId: input.userId,
      role: input.role,
      kind: input.kind,
      amount: input.amount,
      orderId: input.orderId ?? null,
      description: input.description,
      balanceAfter: input.balanceAfter,
    },
  });
}

/* ─────────── محاسبه Snapshot کمیسیون ─────────── */

export interface EscrowSplit {
  commissionPercentSnapshot: number;
  shopSharePercentSnapshot: number;
  platformShareAmount: number;
  shopShareAmount: number;
  installerShareAmount: number;
}

/** گرد کردن به nearest تومان */
function roundToman(value: number): number {
  return Math.max(0, Math.round(value));
}

/**
 * محاسبه سهم‌ها طبق Snapshot تنظیمات لحظه پرداخت (سند مادر):
 * platformShare = amount × commissionPercent
 * shopShare = platformShare × shopSharePercent (از جیب پلتفرم)
 * installerShare = amount − platformShare
 */
export function computeEscrowSplit(
  amount: number,
  commissionPercent: number,
  shopSharePercent: number,
  hasReferringShop: boolean,
): EscrowSplit {
  const platformShareAmount = roundToman((amount * commissionPercent) / 100);
  const shopShareAmount = hasReferringShop ? roundToman((platformShareAmount * shopSharePercent) / 100) : 0;
  const installerShareAmount = Math.max(0, amount - platformShareAmount);
  return {
    commissionPercentSnapshot: commissionPercent,
    shopSharePercentSnapshot: hasReferringShop ? shopSharePercent : 0,
    platformShareAmount,
    shopShareAmount,
    installerShareAmount,
  };
}

/* ─────────── گارانتی ─────────── */

async function generateUniqueWarrantySerial(prefix: string): Promise<string> {
  const year = new Date().getFullYear();
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const serial = `${prefix}-${year}-${String(Math.floor(10000 + Math.random() * 90000))}`;
    const exists = await db.order.findUnique({ where: { warrantySerial: serial }, select: { id: true } });
    if (!exists) return serial;
  }
  return `${prefix}-${year}-${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

/**
 * صدور گواهی گارانتی پس از RELEASED — فقط اگر warranty.enabled و مدت شغل > ۰.
 * سریال یکتا «{serialPrefix}-{YYYY}-{5رقم}».
 */
export async function issueWarrantyForOrder(
  order: { id: string; orderNumber: string; tradeCode: string | null; customerId: string; installerId: string | null },
  settings: PlatformSettings,
): Promise<string | null> {
  if (!settings.warranty.enabled) return null;
  /* بیلد 022: سفارش محصول tradeCode ندارد — گارانتی شغلی ندارد */
  const months = order.tradeCode ? (settings.warranty.perTradeMonths[order.tradeCode] ?? 0) : 0;
  if (months <= 0) return null;

  const existing = await db.order.findUnique({ where: { id: order.id }, select: { warrantySerial: true, warrantyMonths: true } });
  if (existing?.warrantySerial) return existing.warrantySerial;

  const serial = await generateUniqueWarrantySerial(settings.warranty.serialPrefix);
  await db.order.update({
    where: { id: order.id },
    data: { warrantyMonths: months, warrantyIssuedAt: new Date(), warrantySerial: serial },
  });

  await appendOrderEvent({
    orderId: order.id,
    fromStatus: "AWAITING_CUSTOMER_APPROVAL",
    toStatus: "COMPLETED",
    eventType: "WARRANTY_ISSUED",
    metadata: JSON.stringify({ warrantySerial: serial, warrantyMonths: months }),
  });

  const customer = await db.user.findUnique({ where: { id: order.customerId }, select: { role: true } });
  await notify({
    userId: order.customerId,
    role: customer?.role ?? "customer",
    type: "WARRANTY_ISSUED",
    title: "گواهی گارانتی صادر شد",
    body: `گواهی گارانتی ${months.toLocaleString("fa-IR")} ماهه سفارش ${order.orderNumber} با سریال ${serial} صادر شد.`,
    relatedOrderId: order.id,
  });

  return serial;
}

/* ─────────── آزادسازی امانی (تأیید مشتری یا خودکار) ─────────── */

interface ApproveActor {
  id: string | null;
  name: string;
  role: string;
}

async function releaseEscrowInternal(order: {
  id: string;
  orderNumber: string;
  customerId: string;
  installerId: string | null;
  tradeCode: string | null;
  orderType?: string;
  shopId?: string | null;
}): Promise<number | null> {
  const hold = await db.escrowHold.findUnique({ where: { orderId: order.id } });
  if (!hold || hold.status !== "HELD") return null;

  /* ── بیلد 022 — سفارش محصول: آزادسازی به فروشگاه (بدون نصاب) ── */
  if (hold.orderType === "PRODUCT") {
    await db.escrowHold.update({
      where: { id: hold.id },
      data: { status: "RELEASED", amountReleased: hold.amountCaptured, releasedAt: new Date() },
    });
    if (order.shopId) {
      /* بیلد 023 — کیف پول یکپارچه فروشگاه: pending → available + دفتر با walletId */
      await releasePendingToAvailable(order.shopId, "SHOP", hold.shopShareAmount, {
        orderId: order.id,
        description: `${WALLET_LEDGER_KIND_FA.ESCROW_CREDIT} — سفارش ${order.orderNumber} (پس از کارمزد پلتفرم)`,
      });
      /* بیلد 023 — بخش ۴.۲: کمیسیون معرف فروشگاه هنگام آزادسازی escrow */
      const { issueReferralEarning } = await import("./referral");
      await issueReferralEarning(order.id);
    }
    /* افزایش salesCount محصولات این سفارش — آمار پرفروش */
    const items = await db.orderItem.findMany({ where: { orderId: order.id }, select: { productId: true, quantity: true } });
    for (const item of items) {
      if (!item.productId) continue;
      await db.product.updateMany({
        where: { id: item.productId },
        data: { salesCount: { increment: item.quantity } },
      });
    }
    return hold.shopShareAmount;
  }

  if (!order.installerId) return null;

  await db.escrowHold.update({
    where: { id: hold.id },
    data: { status: "RELEASED", amountReleased: hold.amountCaptured, releasedAt: new Date() },
  });

  /* بیلد 023 — کیف پول یکپارچه نصاب */
  await releasePendingToAvailable(order.installerId, "INSTALLER", hold.installerShareAmount, {
    orderId: order.id,
    description: `${WALLET_LEDGER_KIND_FA.ESCROW_CREDIT} — سفارش ${order.orderNumber}`,
  });

  return hold.installerShareAmount;
}

/** تأیید مشتری یا تأیید خودکار — وضعیت COMPLETED + تسویه + گارانتی */
async function approveOrderInternal(
  order: {
    id: string;
    orderNumber: string;
    status: string;
    customerId: string;
    installerId: string | null;
    shopId?: string | null;
    orderType?: string;
    tradeCode: string | null;
    customerApprovedAt: Date | null;
    autoApprovedAt: Date | null;
  },
  actor: ApproveActor | null,
  auto: boolean,
): Promise<void> {
  const now = new Date();
  await db.order.update({
    where: { id: order.id },
    data: {
      status: "COMPLETED",
      completedAt: now,
      customerApprovedAt: auto ? (order.customerApprovedAt ?? now) : now,
      autoApprovedAt: auto ? now : (order.autoApprovedAt ?? null),
      escrowStatus: "RELEASED",
    },
  });

  await appendOrderEvent({
    orderId: order.id,
    fromStatus: order.status,
    toStatus: "COMPLETED",
    eventType: auto ? "AUTO_APPROVED" : "CUSTOMER_APPROVED",
    actorId: actor?.id ?? null,
    actorName: auto ? null : (actor?.name ?? null),
    actorRole: actor?.role ?? null,
    note: auto ? "مهلت تأیید مشتری بدون پاسخ گذشت — تأیید خودکار" : "مشتری کار را تأیید کرد",
  });

  const released = await releaseEscrowInternal({ ...order, orderType: order.orderType ?? "SERVICE", shopId: order.shopId });
  if (released !== null) {
    await appendOrderEvent({
      orderId: order.id,
      fromStatus: order.status,
      toStatus: "COMPLETED",
      eventType: "ESCROW_RELEASED",
      metadata: JSON.stringify({ releasedAmount: released }),
    });
  }

  const settings = await loadPlatformSettings();
  const serial = await issueWarrantyForOrder(
    {
      id: order.id,
      orderNumber: order.orderNumber,
      tradeCode: order.tradeCode,
      customerId: order.customerId,
      installerId: order.installerId,
    },
    settings,
  );

  if (order.installerId) {
    const installer = await db.user.findUnique({ where: { id: order.installerId }, select: { role: true } });
    await notify({
      userId: order.installerId,
      role: installer?.role ?? "installer",
      type: auto ? "AUTO_APPROVED" : "CUSTOMER_APPROVED",
      title: auto ? "تأیید خودکار سفارش" : "مشتری کار را تأیید کرد",
      body: `سفارش ${order.orderNumber} تأیید و مبلغ امانی به کیف پول شما اضافه شد.${serial ? " گواهی گارانتی نیز صادر شد." : ""}`,
      relatedOrderId: order.id,
    });
  }
  /* بیلد 022 — اعلان فروشگاه پس از آزادسازی درآمد محصول */
  if (order.orderType === "PRODUCT" && order.shopId) {
    await notify({
      userId: order.shopId,
      role: "shop",
      type: auto ? "AUTO_APPROVED" : "CUSTOMER_APPROVED",
      title: auto ? "تسویه خودکار سفارش محصول" : "مشتری دریافت محصول را تأیید کرد",
      body: `سفارش ${order.orderNumber} تکمیل شد و مبلغ امانی پس از کسر کارمزد پلتفرم به درآمد فروشگاه شما اضافه شد.`,
      relatedOrderId: order.id,
    });
  }
}

/**
 * تأیید خودکار computed-on-read — در هر خواندن سفارش صدا زده می‌شود (بدون cron).
 * شرط‌ها: وضعیت AWAITING_CUSTOMER_APPROVAL + مهلت گذشته + بدون تأیید قبلی +
 * بدون اعتراض OPEN + نیت پرداخت CAPTURED موجود.
 */
export async function checkAndAutoApprove(orderId: string): Promise<void> {
  await runAutoApprovalCheck(orderId);
}

async function runAutoApprovalCheck(orderId: string): Promise<void> {
  const order = await db.order.findUnique({ where: { id: orderId } });
  if (!order) return;

  /* ── بیلد 022 — پیشرفت خودکار سفارش محصول (computed-on-read) ──
     SHIPPED + سپری‌شدن deliveryWindowHours → DELIVERED خودکار + deadline تأیید؛
     سپس مانند خدمت: گذر deadline بدون اعتراض → تأیید خودکار COMPLETED. */
  if (order.orderType === "PRODUCT") {
    if (order.status === "SHIPPED" && order.shippedAt && !order.customerApprovedAt && !order.autoApprovedAt) {
      const settings = await loadPlatformSettings();
      const deliveredDue = order.shippedAt.getTime() + settings.product.deliveryWindowHours * 60 * 60 * 1000;
      if (Date.now() > deliveredDue) {
        const deadline = new Date(Date.now() + settings.escrow.approvalWindowHours * 60 * 60 * 1000);
        await db.order.update({
          where: { id: order.id },
          data: { status: "DELIVERED", deliveredAt: new Date(), customerApprovalDeadline: deadline },
        });
        await appendOrderEvent({
          orderId: order.id,
          fromStatus: "SHIPPED",
          toStatus: "DELIVERED",
          eventType: "PRODUCT_DELIVERED",
          actorId: null,
          actorName: "سیستم",
          actorRole: "SYSTEM",
          note: "مهلت ارسال فروشگاه سپری شد — تحویل خودکار ثبت شد.",
        });
        await notify({
          userId: order.customerId,
          role: "customer",
          type: "ORDER_PRODUCT_DELIVERED",
          title: "سفارش تحویل شد",
          body: `سفارش ${order.orderNumber} پس از مهلت ارسال، تحویل‌شده ثبت شد — لطفاً دریافت را تأیید کنید.`,
          relatedOrderId: order.id,
        });
        await notify({
          userId: order.shopId ?? "",
          role: "shop",
          type: "ORDER_PRODUCT_DELIVERED",
          title: "تحویل خودکار سفارش",
          body: `سفارش ${order.orderNumber} با سپری‌شدن مهلت ارسال (${settings.product.deliveryWindowHours.toLocaleString("fa-IR")} ساعت) تحویل‌شده ثبت شد.`,
          relatedOrderId: order.id,
        });
        return; /* چرخه در فراخوانی بعدی ادامه می‌یابد */
      }
    }
  }

  if (order.status !== "AWAITING_CUSTOMER_APPROVAL") return;
  if (!order.customerApprovalDeadline) return;
  if (order.customerApprovedAt || order.autoApprovedAt) return;
  if (Date.now() <= order.customerApprovalDeadline.getTime()) return;

  /* بیلد 020 — تایمر با اعتراض متوقف می‌شود؛ بیلد 025 — همه وضعیت‌های باز شکایت */
  const openObjection = await db.objection.findFirst({
    where: { orderId: order.id, status: { in: [...OPEN_COMPLAINT_STATUSES] } },
    select: { id: true },
  });
  if (openObjection) return; /* بیلد 025 — شکایت باز سفارش را از تکمیل خودکار متوقف می‌کند */

  const captured = await db.paymentIntent.findFirst({
    where: { orderId: order.id, status: "CAPTURED" },
    select: { id: true },
  });
  if (!captured) return; // بدون پرداخت معتبر، تسویه خودکار ممنوع

  await approveOrderInternal(
    {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      customerId: order.customerId,
      installerId: order.installerId,
      shopId: order.shopId,
      orderType: order.orderType,
      tradeCode: order.tradeCode,
      customerApprovedAt: order.customerApprovedAt,
      autoApprovedAt: order.autoApprovedAt,
    },
    null,
    true,
  );

  await writeAudit({
    actorId: null,
    actorName: "سیستم",
    actorRole: null,
    action: "ORDER_AUTO_APPROVED",
    entityType: "Order",
    entityId: order.id,
    details: { orderNumber: order.orderNumber, deadline: order.customerApprovalDeadline?.toISOString() ?? null },
  });
}

/** اجرای تأیید خودکار روی همه سفارش‌های مهلت‌گذشته (فراخوانی در list endpoints) */
export async function runAutoApprovalSweep(): Promise<number> {
  const due = await db.order.findMany({
    where: {
      status: "AWAITING_CUSTOMER_APPROVAL",
      customerApprovalDeadline: { lt: new Date() },
      customerApprovedAt: null,
      autoApprovedAt: null,
    },
    select: { id: true },
    take: 20,
  });
  for (const row of due) {
    await runAutoApprovalCheck(row.id);
  }
  return due.length;
}

/** تأیید دستی مشتری — با کنترل پرداخت معتبر (HTTP 409 منطق) */
export async function approveByCustomer(
  orderId: string,
  customer: { id: string; displayName: string; role: string },
): Promise<{ ok: boolean; error?: string; status?: string }> {
  const order = await db.order.findUnique({ where: { id: orderId } });
  if (!order || order.customerId !== customer.id) {
    return { ok: false, error: "سفارش یافت نشد." };
  }
  /* بیلد 022 — سفارش محصول: تأیید از DELIVERED یا AWAITING_CUSTOMER_APPROVAL */
  const allowedApproveStatuses = order.orderType === "PRODUCT"
    ? ["DELIVERED", "AWAITING_CUSTOMER_APPROVAL"]
    : ["AWAITING_CUSTOMER_APPROVAL"];
  if (!allowedApproveStatuses.includes(order.status)) {
    return { ok: false, error: "سفارش در مرحله تأیید مشتری نیست." };
  }
  if (order.escrowStatus !== "HELD") {
    return { ok: false, error: "پرداخت شما معتبر نیست." };
  }
  const captured = await db.paymentIntent.findFirst({
    where: { orderId: order.id, status: "CAPTURED" },
    select: { id: true },
  });
  if (!captured) {
    return { ok: false, error: "پرداخت شما معتبر نیست." };
  }
  /* بیلد 020 — اعتراض باز تأیید را می‌بندد؛ بیلد 025 — قفل امانی طبق تنظیمات freezeEscrowOnOpen */
  const complaintSettingsForApprove = await loadPlatformSettings();
  const openObjectionForApprove = await db.objection.findFirst({
    where: { orderId: order.id, status: { in: [...OPEN_COMPLAINT_STATUSES] } },
    select: { id: true },
  });
  if (openObjectionForApprove && complaintSettingsForApprove.complaints.freezeEscrowOnOpen) {
    return { ok: false, error: "پرونده شکایت باز روی این سفارش وجود دارد — تا حل داوری امکان تأیید نیست." };
  }

  await approveOrderInternal(
    {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      customerId: order.customerId,
      installerId: order.installerId,
      shopId: order.shopId,
      orderType: order.orderType,
      tradeCode: order.tradeCode,
      customerApprovedAt: order.customerApprovedAt,
      autoApprovedAt: order.autoApprovedAt,
    },
    { id: customer.id, name: customer.displayName, role: customer.role },
    false,
  );

  await writeAudit({
    actorId: customer.id,
    actorName: customer.displayName,
    actorRole: customer.role,
    action: "ORDER_CUSTOMER_APPROVED",
    entityType: "Order",
    entityId: order.id,
    details: { orderNumber: order.orderNumber },
  });

  return { ok: true, status: "COMPLETED" };
}

/* ─────────── لغو و تسویه بیعانه ─────────── */

export interface CancelSettlementPreview {
  canCancel: boolean;
  escrowStatus: OrderEscrowStatus;
  /** مبلغ بازگشتی به مشتری */
  refundToCustomer: number;
  /** سهم پلتفرم از بیعانه سوخته */
  platformShare: number;
  /** سهم نصاب از بیعانه سوخته */
  installerShare: number;
  /** مبلغ امانی گرفته‌شده */
  amountCaptured: number;
  /** روش تسویه */
  settlement: "NONE" | "FULL_REFUND" | "PARTIALLY_FORFEITED";
  message: string;
}

/** پیش‌نمایش شفاف تسویه لغو — عیناً مطابق بخش ۱۰.۳ دستور مالک */
export async function buildCancelPreview(
  order: {
    id: string;
    status: string;
    escrowStatus: string;
    pricingMethod: string;
    orderNumber: string;
  },
  settings: PlatformSettings,
): Promise<CancelSettlementPreview> {
  const hold = await db.escrowHold.findUnique({ where: { orderId: order.id } });
  const amountCaptured = hold && hold.status === "HELD" ? hold.amountCaptured : 0;
  const split = settings.escrow.forfeitSplitOnCancel;

  if (amountCaptured === 0) {
    return {
      canCancel: true,
      escrowStatus: (order.escrowStatus as OrderEscrowStatus) ?? "NONE",
      refundToCustomer: 0,
      platformShare: 0,
      installerShare: 0,
      amountCaptured: 0,
      settlement: "NONE",
      message:
        "هنوز پرداخت امانی انجام نشده — سفارش بدون تسویه مالی لغو می‌شود.",
    };
  }

  if (order.pricingMethod === "IN_PERSON_VISIT") {
    const platformShare = roundToman((amountCaptured * split.platform) / 100);
    const installerShare = amountCaptured - platformShare;
    return {
      canCancel: true,
      escrowStatus: "HELD",
      refundToCustomer: 0,
      platformShare,
      installerShare,
      amountCaptured,
      settlement: "PARTIALLY_FORFEITED",
      message:
        `اگر لغو کنید، بیعانه ${amountCaptured.toLocaleString("fa-IR")} تومان به‌صورت شفاف تقسیم می‌شود: ` +
        `${platformShare.toLocaleString("fa-IR")} تومان به پلتفرم و ${installerShare.toLocaleString("fa-IR")} تومان به نصاب ` +
        `(تقسیم ${split.platform.toLocaleString("fa-IR")}٪ / ${split.installer.toLocaleString("fa-IR")}٪ طبق تنظیمات).`,
    };
  }

  return {
    canCancel: true,
    escrowStatus: "HELD",
    refundToCustomer: amountCaptured,
    platformShare: 0,
    installerShare: 0,
    amountCaptured,
    settlement: "FULL_REFUND",
    message:
      `اگر لغو کنید، کل مبلغ ${amountCaptured.toLocaleString("fa-IR")} تومان به کارت شما بازمی‌گردد ` +
      `(بازگشت وجه سندباکس — درگاه واقعی پس از پیکربندی).`,
  };
}

/** تسویه لغو مشتری — طبق روش سفارش (بخش ۱۰.۱) */
export async function settleCustomerCancellation(
  order: {
    id: string;
    orderNumber: string;
    customerId: string;
    installerId: string | null;
    pricingMethod: string;
    escrowStatus: string;
    serviceKind?: string;
  },
  actor: { id: string; name: string; role: string },
  settings: PlatformSettings,
): Promise<void> {
  const hold = await db.escrowHold.findUnique({ where: { orderId: order.id } });
  if (!hold || hold.status !== "HELD") return;

  /* ── بیلد 027 — لغو سفر حمل پس از پرداخت امانی (S11 سند مادر) ──
   * هزینهٔ لغو درصد از تنظیمات (vanetbar.cancelFeePercentAfterHeld)؛
   * باقی مبلغ به مشتری برگردانده و هزینه در ledger پلتفرم ثبت می‌شود. */
  if (order.serviceKind === "TRANSPORT") {
    const percent = Math.min(50, Math.max(0, Math.round(settings.vanetbar.cancelFeePercentAfterHeld)));
    const cancelFee = percent > 0 ? roundToman((hold.amountCaptured * percent) / 100) : 0;
    const refund = Math.max(0, hold.amountCaptured - cancelFee);

    await db.escrowHold.update({
      where: { id: hold.id },
      data: {
        status: "REFUNDED",
        refundedAt: new Date(),
        reason: `لغو سفر توسط مشتری — هزینهٔ لغو ${percent}٪`,
      },
    });

    const gatewayMod = await import("@/lib/payment");
    const gateway = gatewayMod.resolveGateway(settings);
    const intents = await db.paymentIntent.findMany({ where: { orderId: order.id, status: "CAPTURED" } });
    for (const intent of intents) {
      await gateway.refund(intent.refId ?? "", refund);
      await db.paymentIntent.update({
        where: { id: intent.id },
        data: { status: "REFUNDED" },
      });
    }

    if (order.installerId) {
      await dropPendingBalance(order.installerId, "INSTALLER", hold.installerShareAmount);
    }

    /* برگشت به مشتری کم‌شدهٔ هزینهٔ لغو */
    if (refund > 0) {
      await writeLedger({
        userId: order.customerId,
        role: "customer",
        kind: "REFUND",
        amount: refund,
        orderId: order.id,
        description: `بازگشت مبلغ امانی سفر — لغو ${order.orderNumber} (کم‌شدهٔ هزینهٔ لغو ${percent}٪)`,
        balanceAfter: 0,
      });
    }
    /* هزینهٔ لغو → پلتفرم */
    if (cancelFee > 0) {
      await writeLedger({
        userId: null,
        role: "platform",
        kind: "TRANSPORT_CANCEL_FEE",
        amount: cancelFee,
        orderId: order.id,
        description: `هزینهٔ لغو سفر ${order.orderNumber} — ${percent}٪ از تنظیمات`,
        balanceAfter: 0,
      });
    }

    await appendOrderEvent({
      orderId: order.id,
      fromStatus: order.escrowStatus,
      toStatus: "CANCELLED",
      eventType: "ESCROW_REFUNDED",
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role,
      note: `لغو سفر — هزینهٔ لغو ${cancelFee.toLocaleString("fa-IR")} و بازگشت ${refund.toLocaleString("fa-IR")} تومان`,
      metadata: JSON.stringify({ cancelFee, refund, percent }),
    });
    return;
  }

  if (order.pricingMethod === "IN_PERSON_VISIT") {
    const split = settings.escrow.forfeitSplitOnCancel;
    const platformShare = roundToman((hold.amountCaptured * split.platform) / 100);
    const installerShare = hold.amountCaptured - platformShare;

    await db.escrowHold.update({
      where: { id: hold.id },
      data: {
        status: "PARTIALLY_FORFEITED",
        forfeitPlatformAmount: platformShare,
        forfeitInstallerAmount: installerShare,
        refundedAt: new Date(),
        reason: "لغو توسط مشتری — تقسیم بیعانه طبق تنظیمات",
      },
    });

    // سهم نصاب به کیف پول — بیلد 023 (کیف یکپارچه)
    if (order.installerId) {
      await releasePendingToAvailable(order.installerId, "INSTALLER", installerShare, {
        orderId: order.id,
        kind: "FORFEIT_CREDIT",
        description: `${WALLET_LEDGER_KIND_FA.FORFEIT_CREDIT} — لغو سفارش ${order.orderNumber} توسط مشتری`,
      });
    }

    // ردیف پلتفرم (userId = null)
    await writeLedger({
      userId: null,
      role: "platform",
      kind: "FORFEIT_CREDIT",
      amount: platformShare,
      orderId: order.id,
      description: `سهم پلتفرم از بیعانه سوخته — لغو سفارش ${order.orderNumber}`,
      balanceAfter: 0,
    });

    await appendOrderEvent({
      orderId: order.id,
      fromStatus: order.escrowStatus,
      toStatus: "CANCELLED",
      eventType: "ESCROW_REFUNDED",
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role,
      note: `بیعانه سوخت — سهم پلتفرم ${platformShare.toLocaleString("fa-IR")} / سهم نصاب ${installerShare.toLocaleString("fa-IR")} تومان`,
      metadata: JSON.stringify({ platformShare, installerShare, settlement: "PARTIALLY_FORFEITED" }),
    });
  } else {
    // بازگشت کامل به مشتری
    await db.escrowHold.update({
      where: { id: hold.id },
      data: { status: "REFUNDED", refundedAt: new Date(), reason: "لغو توسط مشتری — بازگشت کامل مبلغ" },
    });

    const gatewayMod = await import("@/lib/payment");
    const gateway = gatewayMod.resolveGateway(settings);
    const intents = await db.paymentIntent.findMany({ where: { orderId: order.id, status: "CAPTURED" } });
    for (const intent of intents) {
      await gateway.refund(intent.refId ?? "", intent.amount);
      await db.paymentIntent.update({
        where: { id: intent.id },
        data: { status: "REFUNDED" },
      });
    }

    if (order.installerId) {
      await dropPendingBalance(order.installerId, "INSTALLER", hold.installerShareAmount);
    }

    await writeLedger({
      userId: order.customerId,
      role: "customer",
      kind: "REFUND",
      amount: hold.amountCaptured,
      orderId: order.id,
      description: `بازگشت کامل مبلغ امانی — لغو سفارش ${order.orderNumber}`,
      balanceAfter: 0,
    });

    await appendOrderEvent({
      orderId: order.id,
      fromStatus: order.escrowStatus,
      toStatus: "CANCELLED",
      eventType: "ESCROW_REFUNDED",
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role,
      note: `بازگشت کامل ${hold.amountCaptured.toLocaleString("fa-IR")} تومان به مشتری`,
      metadata: JSON.stringify({ refund: hold.amountCaptured, settlement: "FULL_REFUND" }),
    });

    const customer = await db.user.findUnique({ where: { id: order.customerId }, select: { role: true } });
    await notify({
      userId: order.customerId,
      role: customer?.role ?? "customer",
      type: "ESCROW_REFUNDED",
      title: "بازگشت مبلغ امانی",
      body: `مبلغ ${hold.amountCaptured.toLocaleString("fa-IR")} تومان سفارش ${order.orderNumber} به شما بازگشت داده شد.`,
      relatedOrderId: order.id,
    });
  }

  await db.order.update({ where: { id: order.id }, data: { escrowStatus: "REFUNDED" } });
}

/** لغو توسط نصاب — همیشه بازگشت کامل به مشتری (بخش ۱۰.۲) */
export async function settleInstallerCancellation(
  order: {
    id: string;
    orderNumber: string;
    customerId: string;
    installerId: string | null;
    escrowStatus: string;
    status: string;
    createdAt: Date;
  },
  actor: { id: string; name: string; role: string },
  settings: PlatformSettings,
): Promise<void> {
  const hold = await db.escrowHold.findUnique({ where: { orderId: order.id } });
  if (hold && hold.status === "HELD") {
    await db.escrowHold.update({
      where: { id: hold.id },
      data: { status: "REFUNDED", refundedAt: new Date(), reason: "لغو توسط نصاب — بازگشت کامل مبلغ" },
    });

    const gatewayMod = await import("@/lib/payment");
    const gateway = gatewayMod.resolveGateway(settings);
    const intents = await db.paymentIntent.findMany({ where: { orderId: order.id, status: "CAPTURED" } });
    for (const intent of intents) {
      await gateway.refund(intent.refId ?? "", intent.amount);
      await db.paymentIntent.update({ where: { id: intent.id }, data: { status: "REFUNDED" } });
    }

    if (order.installerId) {
      await dropPendingBalance(order.installerId, "INSTALLER", hold.installerShareAmount);
    }

    await writeLedger({
      userId: order.customerId,
      role: "customer",
      kind: "REFUND",
      amount: hold.amountCaptured,
      orderId: order.id,
      description: `بازگشت کامل مبلغ امانی — لغو سفارش ${order.orderNumber} توسط نصاب`,
      balanceAfter: 0,
    });

    await db.order.update({ where: { id: order.id }, data: { escrowStatus: "REFUNDED" } });

    const customer = await db.user.findUnique({ where: { id: order.customerId }, select: { role: true } });
    await notify({
      userId: order.customerId,
      role: customer?.role ?? "customer",
      type: "ESCROW_REFUNDED",
      title: "بازگشت مبلغ امانی",
      body: `نصاب سفارش ${order.orderNumber} را لغو کرد؛ مبلغ ${hold.amountCaptured.toLocaleString("fa-IR")} تومان به شما بازگشت داده شد.`,
      relatedOrderId: order.id,
    });
  }

  await appendOrderEvent({
    orderId: order.id,
    fromStatus: order.status,
    toStatus: "CANCELLED",
    eventType: "CANCELLED_BY_INSTALLER",
    actorId: actor.id,
    actorName: actor.name,
    actorRole: actor.role,
    note: "نصاب سفارش را لغو کرد — بازگشت کامل مبلغ به مشتری",
  });

  // شمارش لغوهای ۳۰ روز نصاب — ثبت برای جریمه بیلد 020 (آستانه از تنظیمات)
  const threshold = settings.escrow.installerCancelPenaltyThreshold;
  if (order.installerId) {
    const since = new Date(Date.now() - 30 * 86_400_000);
    const cancels = await db.orderEvent.count({
      where: { eventType: "CANCELLED_BY_INSTALLER", actorId: order.installerId, createdAt: { gte: since } },
    });
    await writeAudit({
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role,
      action: "ORDER_CANCELLED_BY_INSTALLER",
      entityType: "Order",
      entityId: order.id,
      details: {
        orderNumber: order.orderNumber,
        cancelsLast30Days: cancels,
        penaltyThreshold: threshold,
        penaltyWillApplyInBuild020: cancels > threshold,
      },
    });
  }
}
