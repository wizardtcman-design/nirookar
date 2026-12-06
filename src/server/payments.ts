import { db } from "@/lib/db";
import { PAYMENT_KIND_FA } from "@shared/order-core";
import { writeAudit } from "@/server/audit";
import { loadPlatformSettings } from "@/server/installer-view";
import { appendOrderEvent } from "@/server/orders";
import { computeEscrowSplit, notify } from "@/server/escrow";
import { addPendingForEscrow } from "@/server/wallet";
import type { PaymentGatewayVerifyResult } from "@/lib/payment";

/**
 * موتور پرداخت — بیلد 023 (بخش ۳ دستور مالک).
 *
 * منطق ثبت پرداخت موفق (CAPTURED) یک‌جا متمرکز شده تا هم callback JSON
 * (سندباکس) و هم redirect واقعی زرین‌پال (GET با Authority) نتیجه یکسان
 * بگیرند: EscrowHold با Snapshot کمیسیون + کیف پول یکپارچه pending +
 * اعلان‌ها + رویداد سفارش + Audit.
 * Idempotency: اگر intent قبلاً CAPTURED شده، بدون تکرار با notice پاس می‌شود.
 */

export interface CaptureResult {
  ok: boolean;
  status: string;
  refId: string | null;
  kind: string;
  duplicateNotice?: boolean;
  orderId?: string;
  orderNumber?: string;
  escrowStatus?: string;
  error?: string;
  httpStatus?: number;
}

/** پردازش تراکنش تأییدشده درگاه — از هر دو مسیر POST/GET callback صدا زده می‌شود */
export async function processPaymentCapture(
  intentId: string,
  authority: string,
  verifyResult: PaymentGatewayVerifyResult,
): Promise<CaptureResult> {
  const intent = await db.paymentIntent.findUnique({
    where: { id: intentId },
    include: {
      order: {
        include: {
          customer: { select: { id: true, displayName: true, role: true } },
          referringShop: { select: { id: true, shopProfile: { select: { shopName: true } } } },
        },
      },
    },
  });
  if (!intent) {
    return { ok: false, status: "NOT_FOUND", refId: null, kind: "", error: "تراکنش یافت نشد.", httpStatus: 404 };
  }

  const settings = await loadPlatformSettings();

  /* Idempotency — verify دوباره روی intent نهایی‌شده اجازه پردازش دوباره نمی‌دهد */
  if (intent.status === "CAPTURED") {
    return {
      ok: true,
      status: "CAPTURED",
      refId: intent.refId,
      kind: intent.kind,
      duplicateNotice: true,
      orderId: intent.orderId,
      orderNumber: intent.order.orderNumber,
      escrowStatus: "HELD",
    };
  }
  if (intent.status !== "INITIATED") {
    return {
      ok: false,
      status: intent.status,
      refId: null,
      kind: intent.kind,
      error: "این تراکنش قبلاً نهایی شده است.",
      httpStatus: 409,
      orderId: intent.orderId,
      orderNumber: intent.order.orderNumber,
    };
  }
  if (intent.expiresAt.getTime() < Date.now()) {
    await db.paymentIntent.update({ where: { id: intent.id }, data: { status: "FAILED", authority } });
    return {
      ok: false,
      status: "FAILED",
      refId: null,
      kind: intent.kind,
      error: "مهلت این تراکنش به پایان رسیده است — پرداخت را از نو آغاز کنید.",
      httpStatus: 410,
      orderId: intent.orderId,
      orderNumber: intent.order.orderNumber,
    };
  }

  await db.paymentIntent.update({
    where: { id: intent.id },
    data: {
      status: "CAPTURED",
      authority,
      refId: verifyResult.refId,
      cardMask: verifyResult.cardMask,
      capturedAt: new Date(),
    },
  });

  const order = intent.order;

  /* ── فاکتور متمم ── */
  if (intent.kind === "SUPPLEMENTARY") {
    const hold = await db.escrowHold.findUnique({ where: { orderId: order.id } });
    if (hold && hold.status === "HELD") {
      const split = computeEscrowSplit(
        intent.amount,
        hold.commissionPercentSnapshot,
        hold.shopSharePercentSnapshot,
        Boolean(order.referringShopId),
      );
      await db.escrowHold.update({
        where: { id: hold.id },
        data: { amountCaptured: hold.amountCaptured + intent.amount },
      });
      if (order.installerId) {
        await addPendingForEscrow(order.installerId, "INSTALLER", split.installerShareAmount, {
          orderId: order.id,
          description: `افزایش مبلغ امانی — فاکتور متمم سفارش ${order.orderNumber}`,
        });
      }
      await appendOrderEvent({
        orderId: order.id,
        fromStatus: order.status,
        toStatus: order.status,
        eventType: "SUPPLEMENTARY_APPROVED",
        actorId: intent.customerId,
        actorName: order.customer.displayName,
        actorRole: order.customer.role,
        note: `فاکتور متمم ${intent.amount.toLocaleString("fa-IR")} تومان تأیید و پرداخت شد — ${PAYMENT_KIND_FA.SUPPLEMENTARY}`,
        metadata: JSON.stringify({ amount: intent.amount, supplementarySnapshot: split, refId: verifyResult.refId }),
      });
    }

    const invoice = await db.supplementaryInvoice.findFirst({
      where: { orderId: order.id, status: "PENDING" },
      orderBy: { createdAt: "desc" },
    });
    if (invoice) {
      await db.supplementaryInvoice.update({
        where: { id: invoice.id },
        data: { status: "APPROVED", decidedAt: new Date() },
      });
      if (order.installerId) {
        const installerUser = await db.user.findUnique({ where: { id: order.installerId }, select: { role: true } });
        await notify({
          userId: order.installerId,
          role: installerUser?.role ?? "installer",
          type: "SUPPLEMENTARY_APPROVED",
          title: "فاکتور متمم تأیید شد",
          body: `مشتری فاکتور متمم ${intent.amount.toLocaleString("fa-IR")} تومانی سفارش ${order.orderNumber} را تأیید و پرداخت کرد.`,
          relatedOrderId: order.id,
        });
      }
    }

    await writeAudit({
      actorId: intent.customerId,
      actorName: order.customer.displayName,
      actorRole: order.customer.role,
      action: "PAYMENT_CAPTURED_SUPPLEMENTARY",
      entityType: "PaymentIntent",
      entityId: intent.id,
      details: { orderId: order.id, orderNumber: order.orderNumber, amount: intent.amount, refId: verifyResult.refId },
    });

    return { ok: true, status: "CAPTURED", refId: verifyResult.refId, kind: intent.kind, orderId: order.id, orderNumber: order.orderNumber };
  }

  /* ── پرداخت امانی سفارش محصول — بیلد 022 + کیف یکپارچه بیلد 023 ── */
  if (intent.kind === "PRODUCT_PAYMENT") {
    const { computeProductCommission } = await import("@/server/shop-products");
    const commission = computeProductCommission(intent.amount, settings);

    const hold = await db.escrowHold.create({
      data: {
        orderId: order.id,
        customerId: order.customerId,
        installerId: null,
        shopId: order.shopId,
        amountCaptured: intent.amount,
        status: "HELD",
        commissionPercentSnapshot: commission.commissionPercentSnapshot,
        shopSharePercentSnapshot: commission.shopSharePercentSnapshot,
        platformShareAmount: commission.platformShareAmount,
        shopShareAmount: commission.shopShareAmount,
        installerShareAmount: 0,
        orderType: "PRODUCT",
      },
    });

    /* کیف پول یکپارچه فروشگاه — سهم فروشگاه تا تأیید دریافت در pending */
    if (order.shopId) {
      await addPendingForEscrow(order.shopId, "SHOP", commission.shopShareAmount, {
        orderId: order.id,
        description: `مبلغ امانی فروش محصول — سفارش ${order.orderNumber}`,
      });
    }

    await db.order.update({
      where: { id: order.id },
      data: { escrowStatus: "HELD", status: "PAID" },
    });

    /* بیلد 024 — قطعی‌شدن رزرو موجودی: onHand −= qty، حرکت OUT_SALE، اعلان کم‌موجودی */
    const { commitOrderReservations } = await import("@/server/inventory");
    await commitOrderReservations(order.id, intent.customerId);

    await appendOrderEvent({
      orderId: order.id,
      fromStatus: "PENDING_PAYMENT",
      toStatus: "PAID",
      eventType: "ESCROW_HELD",
      actorId: intent.customerId,
      actorName: order.customer.displayName,
      actorRole: order.customer.role,
      note: `پرداخت امانی محصول ${intent.amount.toLocaleString("fa-IR")} تومان در حساب امانی نگهداری شد — ${PAYMENT_KIND_FA.PRODUCT_PAYMENT}`,
      metadata: JSON.stringify({ amount: intent.amount, snapshot: commission, refId: verifyResult.refId }),
    });

    if (order.shopId) {
      await notify({
        userId: order.shopId,
        role: "shop",
        type: "ORDER_PRODUCT_PAID",
        title: "پرداخت سفارش محصول انجام شد",
        body: `مشتری برای سفارش ${order.orderNumber} مبلغ ${intent.amount.toLocaleString("fa-IR")} تومان پرداخت کرد — آدرس و شماره تماس گیرنده باز شد؛ سفارش را آماده کنید.`,
        relatedOrderId: order.id,
      });
    }
    await notify({
      userId: order.customerId,
      role: order.customer.role,
      type: "ORDER_PRODUCT_PAID",
      title: "پرداخت امانی ثبت شد",
      body: `مبلغ ${intent.amount.toLocaleString("fa-IR")} تومان برای سفارش ${order.orderNumber} در حساب امانی نیروکار نگهداری شد — تا تأیید دریافت محصول، پرداخت به فروشگاه نمی‌رسد.`,
      relatedOrderId: order.id,
    });
    await notify({
      userId: order.customerId,
      role: order.customer.role,
      type: "PAYMENT_SUCCESS",
      title: "پرداخت موفق",
      body: `پرداخت سفارش ${order.orderNumber} با شماره پیگیری ${verifyResult.refId ?? "—"} با موفقیت انجام شد.`,
      relatedOrderId: order.id,
    });

    await writeAudit({
      actorId: intent.customerId,
      actorName: order.customer.displayName,
      actorRole: order.customer.role,
      action: "PAYMENT_CAPTURED_PRODUCT",
      entityType: "PaymentIntent",
      entityId: intent.id,
      details: { orderId: order.id, orderNumber: order.orderNumber, amount: intent.amount, snapshot: commission, refId: verifyResult.refId, holdId: hold.id },
    });

    return {
      ok: true,
      status: "CAPTURED",
      refId: verifyResult.refId,
      kind: intent.kind,
      orderId: order.id,
      orderNumber: order.orderNumber,
      escrowStatus: "HELD",
    };
  }

  /* ── امانی اصلی خدمت — Snapshot کمیسیون لحظهٔ پرداخت (سند مادر + بیلد 027 S6) ──
   * mode لحظهٔ ثبت از snapshot سفارش خوانده می‌شود (PERCENT/FIXED/FREE) —
   * کمیسیون صفر → ردیف ledger با مقدار صفر ثبت می‌شود و کل مبلغ به ارائه‌دهنده می‌رسد. */
  const shopSharePercent = settings.referrerShopSharePercentage;
  const commissionMode = order.commissionModeSnapshot === "FIXED"
    ? "FIXED"
    : order.commissionModeSnapshot === "SUBSCRIPTION" || order.commissionModeSnapshot === "FREE"
      ? "FREE"
      : "PERCENT";
  const fixedSnapshot = order.commissionFixedSnapshot ?? 0;
  const platformShareAmount =
    commissionMode === "FIXED"
      ? Math.min(fixedSnapshot, intent.amount)
      : commissionMode === "PERCENT"
        ? Math.round((intent.amount * order.commissionPercent) / 100)
        : 0;
  const split = {
    commissionPercentSnapshot: order.commissionPercent,
    shopSharePercentSnapshot: shopSharePercent,
    platformShareAmount,
    shopShareAmount: Boolean(order.referringShopId) ? Math.round((platformShareAmount * shopSharePercent) / 100) : 0,
    installerShareAmount: Math.max(0, intent.amount - platformShareAmount),
  };

  const hold = await db.escrowHold.upsert({
    where: { orderId: order.id },
    update: { status: "HELD", amountCaptured: intent.amount },
    create: {
      orderId: order.id,
      customerId: order.customerId,
      installerId: order.installerId ?? "",
      shopId: order.referringShopId,
      amountCaptured: intent.amount,
      status: "HELD",
      commissionPercentSnapshot: split.commissionPercentSnapshot,
      shopSharePercentSnapshot: split.shopSharePercentSnapshot,
      commissionModeSnapshot: commissionMode,
      commissionFixedSnapshot: commissionMode === "FIXED" ? fixedSnapshot : 0,
      serviceKind: order.serviceKind,
      platformShareAmount: split.platformShareAmount,
      shopShareAmount: split.shopShareAmount,
      installerShareAmount: split.installerShareAmount,
    },
  });

  /* بیلد 027 — کمیسیون صفر → ردیف ledger با مقدار صفر (S6 سند مادر) */
  if (split.platformShareAmount === 0 && order.installerId) {
    await db.walletLedger.create({
      data: {
        userId: order.installerId,
        role: "INSTALLER",
        kind: "COMMISSION_ZERO",
        amount: 0,
        orderId: order.id,
        description: `کمیسیون صفر — سفارش ${order.orderNumber} (${commissionMode === "FREE" ? "رایگان" : "بدون کارمزد"})`,
        balanceAfter: 0,
      },
    });
  }

  /* بیلد 023 — کیف پول یکپارچه نصاب */
  if (order.installerId) {
    await addPendingForEscrow(order.installerId, "INSTALLER", split.installerShareAmount, {
      orderId: order.id,
      description: `مبلغ امانی سفارش ${order.orderNumber} — در انتظار تأیید مشتری`,
    });
  }

  await db.order.update({
    where: { id: order.id },
    data: { escrowStatus: "HELD" },
  });

  await appendOrderEvent({
    orderId: order.id,
    fromStatus: order.status,
    toStatus: order.status,
    eventType: "ESCROW_HELD",
    actorId: intent.customerId,
    actorName: order.customer.displayName,
    actorRole: order.customer.role,
    note: `پرداخت امانی ${intent.amount.toLocaleString("fa-IR")} تومان در حساب امانی نگهداری شد — ${PAYMENT_KIND_FA[intent.kind as keyof typeof PAYMENT_KIND_FA] ?? intent.kind}`,
    metadata: JSON.stringify({ amount: intent.amount, snapshot: split, refId: verifyResult.refId }),
  });

  /* اعلان‌ها — نصاب و مشتری */
  if (order.installerId) {
    const installerUser = await db.user.findUnique({ where: { id: order.installerId }, select: { role: true } });
    await notify({
      userId: order.installerId,
      role: installerUser?.role ?? "installer",
      type: "ESCROW_HELD",
      title: "پرداخت امانی انجام شد",
      body: `مشتری برای سفارش ${order.orderNumber} مبلغ ${intent.amount.toLocaleString("fa-IR")} تومان را پرداخت کرد — آدرس و شماره تماس باز شد.`,
      relatedOrderId: order.id,
    });
  }
  await notify({
    userId: order.customerId,
    role: order.customer.role,
    type: "ESCROW_HELD",
    title: "پرداخت امانی ثبت شد",
    body: `مبلغ ${intent.amount.toLocaleString("fa-IR")} تومان در حساب امانی نیروکار نگهداری شد — پس از تأیید کار، به نصاب پرداخت می‌شود.`,
    relatedOrderId: order.id,
  });
  await notify({
    userId: order.customerId,
    role: order.customer.role,
    type: "PAYMENT_SUCCESS",
    title: "پرداخت موفق",
    body: `پرداخت سفارش ${order.orderNumber} با شماره پیگیری ${verifyResult.refId ?? "—"} با موفقیت انجام شد.`,
    relatedOrderId: order.id,
  });

  await writeAudit({
    actorId: intent.customerId,
    actorName: order.customer.displayName,
    actorRole: order.customer.role,
    action: "PAYMENT_CAPTURED",
    entityType: "PaymentIntent",
    entityId: intent.id,
    details: { orderId: order.id, orderNumber: order.orderNumber, amount: intent.amount, snapshot: split, holdId: hold.id },
  });

  return {
    ok: true,
    status: "CAPTURED",
    refId: verifyResult.refId,
    kind: intent.kind,
    orderId: order.id,
    orderNumber: order.orderNumber,
    escrowStatus: "HELD",
  };
}

/** ثبت پرداخت ناموفق — intent FAILED + اعلان مشتری + Audit */
export async function markPaymentFailed(intentId: string, authority: string, reason: string): Promise<void> {
  const intent = await db.paymentIntent.findUnique({
    where: { id: intentId },
    include: { order: { select: { orderNumber: true } } },
  });
  if (!intent) return;
  if (intent.status === "CAPTURED") return;

  await db.paymentIntent.update({ where: { id: intentId }, data: { status: "FAILED", authority } });

  /* بیلد 024 — آزادسازی رزرو موجودی سفارش محصول (بدون تغییر onHand) */
  try {
    const { releaseOrderReservations } = await import("@/server/inventory");
    await releaseOrderReservations(intent.orderId, reason || "پرداخت ناموفق");
  } catch {
    /* رزروی وجود نداشت — سفارش خدمت؛ بی‌اثر */
  }

  await notify({
    userId: intent.customerId,
    role: "customer",
    type: "PAYMENT_FAILED",
    title: "پرداخت ناموفق بود",
    body: `پرداخت سفارش ${intent.order.orderNumber} نتیجه نگرفت${reason ? ` (${reason})` : ""} — مبلغی از حساب شما کسر نشده است. می‌توانید دوباره تلاش کنید.`,
    relatedOrderId: intent.orderId,
  });
  await writeAudit({
    actorId: intent.customerId,
    actorName: null,
    actorRole: "customer",
    action: "PAYMENT_FAILED",
    entityType: "PaymentIntent",
    entityId: intentId,
    details: { orderId: intent.orderId, orderNumber: intent.order.orderNumber, amount: intent.amount, reason },
  });
}
