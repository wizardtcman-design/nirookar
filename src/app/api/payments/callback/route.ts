import { NextResponse } from "next/server";
import { PAYMENT_KIND_FA } from "@shared/order-core";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { loadPlatformSettings } from "@/server/installer-view";
import { appendOrderEvent } from "@/server/orders";
import {
  computeEscrowSplit,
  getOrCreateInstallerWallet,
  notify,
} from "@/server/escrow";

/**
 * POST /api/payments/callback — تأیید/رد تراکنش درگاه (بیلد 017 — بخش ۴.۳).
 *
 * این مسیر بدون Session است (callback درگاه واقعی)؛ امنیت با authority +
 * وضعیت INITIATED + انقضا تضمین می‌شود. در سندباکس صفحه تأیید شبیه‌سازی همین
 * مسیر را با intentId + authority صدا می‌زند.
 *
 * موفق → PaymentIntent CAPTURED + EscrowHold با Snapshot کمیسیون + کیف پول
 * pending + HELD + باز شدن قفل آدرس/شماره + اعلان + رویداد ESCROW_HELD.
 * برای kind = SUPPLEMENTARY: فاکتور متمم APPROVED + EscrowHold.amountCaptured
 * += amount (Snapshot متمم در metadata جداگانه ثبت می‌شود).
 */
export async function POST(request: Request) {
  let body: { intentId?: string; authority?: string; success?: boolean };
  try {
    body = (await request.json()) as { intentId?: string; authority?: string; success?: boolean };
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const intentId = String(body.intentId ?? "").trim();
  if (!intentId) {
    return NextResponse.json({ ok: false, error: "شناسه تراکنش الزامی است." }, { status: 400 });
  }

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
    return NextResponse.json({ ok: false, error: "تراکنش یافت نشد." }, { status: 404 });
  }
  if (intent.status !== "INITIATED") {
    return NextResponse.json({ ok: false, error: "این تراکنش قبلاً نهایی شده است.", intentStatus: intent.status }, { status: 409 });
  }
  if (intent.expiresAt.getTime() < Date.now()) {
    await db.paymentIntent.update({ where: { id: intent.id }, data: { status: "FAILED" } });
    return NextResponse.json({ ok: false, error: "مهلت این تراکنش به پایان رسیده است — پرداخت را از نو آغاز کنید." }, { status: 410 });
  }

  const settings = await loadPlatformSettings();
  const gatewayMod = await import("@/lib/payment");
  const gateway = gatewayMod.resolveGateway(settings);

  const success = Boolean(body.success);
  const authority = String(body.authority ?? intent.authority ?? "");

  if (!success) {
    await db.paymentIntent.update({
      where: { id: intent.id },
      data: { status: "FAILED", authority },
    });
    await writeAudit({
      actorId: intent.customerId,
      actorName: intent.order.customer.displayName,
      actorRole: intent.order.customer.role,
      action: "PAYMENT_FAILED",
      entityType: "PaymentIntent",
      entityId: intent.id,
      details: { orderId: intent.orderId, orderNumber: intent.order.orderNumber, amount: intent.amount },
    });
    return NextResponse.json({ ok: false, error: "پرداخت ناموفق بود — مبلغی از حساب شما کسر نشده است. می‌توانید دوباره تلاش کنید." }, { status: 402 });
  }

  /* تأیید درگاه */
  let verifyResult;
  try {
    verifyResult = await gateway.verify(authority, intent.amount);
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "تأیید درگاه ناموفق بود." },
      { status: 502 },
    );
  }
  if (!verifyResult.success) {
    await db.paymentIntent.update({ where: { id: intent.id }, data: { status: "FAILED", authority } });
    return NextResponse.json({ ok: false, error: "پرداخت در درگاه تأیید نشد." }, { status: 402 });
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

  if (intent.kind === "SUPPLEMENTARY") {
    /* فاکتور متمم — تأیید + افزودن به حساب امانی موجود (Snapshot متمم جداگانه) */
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
        const wallet = await getOrCreateInstallerWallet(order.installerId);
        await db.installerWallet.update({
          where: { installerId: order.installerId },
          data: { pendingBalance: wallet.pendingBalance + split.installerShareAmount },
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
        const installerUser = order.installerId ? await db.user.findUnique({ where: { id: order.installerId }, select: { role: true } }) : null;
        await notify({
          userId: order.installerId as string,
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

    return NextResponse.json({ ok: true, status: "CAPTURED", refId: verifyResult.refId, kind: intent.kind });
  }

  /* ═══ بیلد 022 — پرداخت امانی سفارش محصول ═══ */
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

    await db.order.update({
      where: { id: order.id },
      data: { escrowStatus: "HELD", status: "PAID" },
    });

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

    /* اعلان‌ها — فروشگاه (باز شدن آدرس/تلفن گیرنده) و مشتری */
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

    await writeAudit({
      actorId: intent.customerId,
      actorName: order.customer.displayName,
      actorRole: order.customer.role,
      action: "PAYMENT_CAPTURED_PRODUCT",
      entityType: "PaymentIntent",
      entityId: intent.id,
      details: { orderId: order.id, orderNumber: order.orderNumber, amount: intent.amount, snapshot: commission, refId: verifyResult.refId, holdId: hold.id },
    });

    return NextResponse.json({ ok: true, status: "CAPTURED", refId: verifyResult.refId, kind: intent.kind, escrowStatus: "HELD" });
  }

  /* امانی اصلی — Snapshot کمیسیون لحظه پرداخت (سند مادر) */
  const shopSharePercent = settings.referrerShopSharePercentage;
  const split = computeEscrowSplit(intent.amount, order.commissionPercent, shopSharePercent, Boolean(order.referringShopId));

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
      platformShareAmount: split.platformShareAmount,
      shopShareAmount: split.shopShareAmount,
      installerShareAmount: split.installerShareAmount,
    },
  });

  if (order.installerId) {
    const wallet = await getOrCreateInstallerWallet(order.installerId);
    await db.installerWallet.update({
      where: { installerId: order.installerId },
      data: { pendingBalance: wallet.pendingBalance + split.installerShareAmount },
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

  /* اعلان‌ها — نصاب (باز شدن آدرس) و مشتری */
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

  await writeAudit({
    actorId: intent.customerId,
    actorName: order.customer.displayName,
    actorRole: order.customer.role,
    action: "PAYMENT_CAPTURED",
    entityType: "PaymentIntent",
    entityId: intent.id,
    details: { orderId: order.id, orderNumber: order.orderNumber, amount: intent.amount, snapshot: split, holdId: hold.id },
  });

  return NextResponse.json({ ok: true, status: "CAPTURED", refId: verifyResult.refId, kind: intent.kind, escrowStatus: "HELD" });
}
