import { NextResponse } from "next/server";
import { isEscrowUnlocked, PAYMENT_KIND_FA, type PaymentIntentKind } from "@shared/order-core";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { loadPlatformSettings } from "@/server/installer-view";
import { appendOrderEvent } from "@/server/orders";
import { getSessionUser } from "@/server/session";

/**
 * POST /api/payments/intents — ایجاد نیت پرداخت امانی (بیلد 017 — بخش ۴).
 *
 * شرایط ورود: سفارش INSTALLER_ACCEPTED و escrowStatus = NONE و مالکیت مشتری.
 * مبلغ بر اساس pricingMethod (صفر هاردکد — همه از تنظیمات/سفارش):
 * - IN_PERSON_VISIT → depositAmount سفارش (بیعانه بازدید) — kind VISIT_DEPOSIT
 * - CALCULATOR → estimatedAmount — kind FINAL_SETTLEMENT
 * - PHOTO_VISIT → مبلغ پیشنهاد پذیرفته‌شده — kind FINAL_SETTLEMENT
 *
 * پاسخ شامل redirectUrl درگاه است — در سندباکس صفحه تأیید شبیه‌سازی.
 * هیچ آدرس/شماره‌ای در این پاسخ نیست (قانون ضد لو دادن حتی در خطاها).
 */
export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای پرداخت باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "پرداخت امانی فقط با حساب مشتری فعال است." }, { status: 403 });
  }

  let body: { orderId?: string };
  try {
    body = (await request.json()) as { orderId?: string };
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const orderId = String(body.orderId ?? "").trim();
  if (!orderId) {
    return NextResponse.json({ ok: false, error: "شناسه سفارش الزامی است." }, { status: 400 });
  }

  const order = await db.order.findUnique({
    where: { id: orderId },
  });
  if (!order || order.customerId !== session.id) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد." }, { status: 404 });
  }

  /* بیلد 022 — سفارش محصول: پرداخت از لحظه ثبت (PENDING_PAYMENT) */
  const isProductOrder = order.orderType === "PRODUCT";
  if (isProductOrder) {
    if (order.status !== "PENDING_PAYMENT") {
      return NextResponse.json({ ok: false, error: "این سفارش در مرحله پرداخت نیست." }, { status: 400 });
    }
  } else if (order.status !== "INSTALLER_ACCEPTED") {
    return NextResponse.json({ ok: false, error: "سفارش در مرحله پرداخت امانی نیست — ابتدا نصاب باید سفارش را بپذیرد." }, { status: 400 });
  }
  if (order.escrowStatus !== "NONE" || isEscrowUnlocked(order.escrowStatus)) {
    return NextResponse.json({ ok: false, error: "پرداخت امانی این سفارش قبلاً انجام شده است." }, { status: 409 });
  }

  const existingHold = await db.escrowHold.findUnique({ where: { orderId: order.id }, select: { id: true, status: true } });
  if (existingHold && existingHold.status === "HELD") {
    return NextResponse.json({ ok: false, error: "این سفارش قبلاً در حساب امانی است." }, { status: 409 });
  }

  const settings = await loadPlatformSettings();

  /* مبلغ بر اساس روش قیمت‌گذاری */
  let amount = 0;
  let kind: PaymentIntentKind = "FINAL_SETTLEMENT";
  if (isProductOrder) {
    /* بیلد 022 — سفارش محصول: مبلغ نهایی از snapshot چک‌اوت */
    amount = order.productTotal ?? 0;
    kind = "PRODUCT_PAYMENT";
  } else if (order.pricingMethod === "IN_PERSON_VISIT") {
    amount = order.depositAmount ?? 0;
    kind = "VISIT_DEPOSIT";
  } else if (order.pricingMethod === "CALCULATOR") {
    amount = order.estimatedAmount ?? 0;
  } else if (order.pricingMethod === "PHOTO_VISIT") {
    const accepted = order.acceptedProposalId
      ? await db.priceProposal.findUnique({ where: { id: order.acceptedProposalId }, select: { amount: true } })
      : null;
    amount = accepted?.amount ?? 0;
  }

  if (amount <= 0) {
    return NextResponse.json(
      { ok: false, error: "مبلغ پرداخت مشخص نیست — لطفاً با پشتیبانی تماس بگیرید یا سفارش را از نو ثبت کنید." },
      { status: 422 },
    );
  }

  const gatewayMod = await import("@/lib/payment");
  const gateway = gatewayMod.resolveGateway(settings);

  const expiresAt = new Date(Date.now() + settings.payment.intentExpiryMinutes * 60_000);
  const intent = await db.paymentIntent.create({
    data: {
      orderId: order.id,
      customerId: session.id,
      amount,
      kind,
      status: "INITIATED",
      gateway: settings.payment.mode === "SANDBOX" ? "SANDBOX" : settings.payment.gateway,
      expiresAt,
    },
  });

  const baseUrl = settings.payment.callbackBaseUrl || process.env.NEXT_PUBLIC_APP_URL || "";
  const callbackUrl = `${baseUrl.replace(/\/$/, "")}/api/payments/callback`;

  try {
    const result = await gateway.request(amount, callbackUrl, {
      intentId: intent.id,
      orderNumber: order.orderNumber,
      kind,
    });
    await db.paymentIntent.update({
      where: { id: intent.id },
      data: { authority: result.authority },
    });

    await writeAudit({
      actorId: session.id,
      actorName: session.displayName,
      actorRole: session.role,
      action: "PAYMENT_INTENT_CREATED",
      entityType: "PaymentIntent",
      entityId: intent.id,
      details: { orderId: order.id, orderNumber: order.orderNumber, amount, kind, gateway: gateway.id },
    });

    return NextResponse.json({
      ok: true,
      intent: {
        id: intent.id,
        amount,
        kind,
        kindLabel: PAYMENT_KIND_FA[kind],
        status: intent.status,
        redirectUrl: result.redirectUrl,
        expiresAt: expiresAt.toISOString(),
      },
      orderNumber: order.orderNumber,
    });
  } catch (error) {
    await db.paymentIntent.update({
      where: { id: intent.id },
      data: { status: "FAILED", metadata: JSON.stringify({ error: String(error instanceof Error ? error.message : error) }) },
    });
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "ایجاد تراکنش در درگاه ناموفق بود." },
      { status: 502 },
    );
  }
}
