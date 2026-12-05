import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { appendOrderEvent } from "@/server/orders";
import { notify } from "@/server/escrow";
import { getSessionUser } from "@/server/session";

/**
 * POST /api/supplementary-invoices/[id]/decide — پاسخ مشتری به فاکتور متمم
 * (بیلد 017 — بخش ۹.۲): { decision: "APPROVE" } → ایجاد نیت پرداخت
 * SUPPLEMENTARY (کلاینت سپس جریان سندباکس را ادامه می‌دهد)؛
 * { decision: "REJECT" } → REJECTED و در پنل ادمین «نیاز به داوری» (بیلد 020).
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "پاسخ به فاکتور متمم فقط با حساب مشتری فعال است." }, { status: 403 });
  }

  const { id } = await context.params;

  const invoice = await db.supplementaryInvoice.findUnique({
    where: { id },
    include: {
      order: {
        include: {
          customer: { select: { id: true } },
          installer: { select: { id: true, role: true } },
        },
      },
    },
  });
  if (!invoice) {
    return NextResponse.json({ ok: false, error: "فاکتور متمم یافت نشد." }, { status: 404 });
  }
  if (invoice.order.customer.id !== session.id) {
    return NextResponse.json({ ok: false, error: "این فاکتور متعلق به سفارش شما نیست." }, { status: 403 });
  }
  if (invoice.status !== "PENDING") {
    return NextResponse.json({ ok: false, error: "به این فاکتور قبلاً پاسخ داده شده است." }, { status: 409 });
  }

  let body: { decision?: string };
  try {
    body = (await request.json()) as { decision?: string };
  } catch {
    body = {};
  }
  const decision = String(body.decision ?? "").toUpperCase();

  if (decision === "REJECT") {
    await db.supplementaryInvoice.update({
      where: { id: invoice.id },
      data: { status: "REJECTED", decidedAt: new Date() },
    });

    await appendOrderEvent({
      orderId: invoice.orderId,
      fromStatus: invoice.order.status,
      toStatus: invoice.order.status,
      eventType: "SUPPLEMENTARY_REJECTED",
      actorId: session.id,
      actorName: session.displayName,
      actorRole: session.role,
      note: invoice.reason,
      metadata: JSON.stringify({ amount: invoice.amount, invoiceId: invoice.id }),
    });

    await notify({
      userId: invoice.order.installer?.id ?? "",
      role: invoice.order.installer?.role ?? "installer",
      type: "SUPPLEMENTARY_REJECTED",
      title: "فاکتور متمم رد شد",
      body: `مشتری فاکتور متمم ${invoice.amount.toLocaleString("fa-IR")} تومانی سفارش ${invoice.order.orderNumber} را رد کرد — رسیدگی در پنل ادمین (داوری بیلد 020).`,
      relatedOrderId: invoice.orderId,
    });

    await writeAudit({
      actorId: session.id,
      actorName: session.displayName,
      actorRole: session.role,
      action: "SUPPLEMENTARY_INVOICE_REJECTED",
      entityType: "SupplementaryInvoice",
      entityId: invoice.id,
      details: { orderId: invoice.orderId, amount: invoice.amount },
    });

    return NextResponse.json({ ok: true, status: "REJECTED" });
  }

  if (decision !== "APPROVE") {
    return NextResponse.json({ ok: false, error: "تصمیم نامعتبر است — APPROVE یا REJECT." }, { status: 400 });
  }

  /* APPROVE → ایجاد نیت پرداخت متمم؛ مشتری جریان سندباکس را ادامه می‌دهد */
  const { DEFAULT_PLATFORM_SETTINGS, sanitizePlatformSettings } = await import("@shared/platform-settings");
  const settingsRow = await db.platformSettings.findUnique({ where: { id: "singleton" } });
  const settings = settingsRow
    ? sanitizePlatformSettings(JSON.parse(settingsRow.dataJson) as Partial<typeof DEFAULT_PLATFORM_SETTINGS>)
    : DEFAULT_PLATFORM_SETTINGS;

  const intent = await db.paymentIntent.create({
    data: {
      orderId: invoice.orderId,
      customerId: session.id,
      amount: invoice.amount,
      kind: "SUPPLEMENTARY",
      status: "INITIATED",
      gateway: settings.payment.mode === "SANDBOX" ? "SANDBOX" : settings.payment.gateway,
      expiresAt: new Date(Date.now() + settings.payment.intentExpiryMinutes * 60_000),
      metadata: JSON.stringify({ invoiceId: invoice.id }),
    },
  });

  const gatewayMod = await import("@/lib/payment");
  const gateway = gatewayMod.resolveGateway(settings);
  const baseUrl = settings.payment.callbackBaseUrl || process.env.NEXT_PUBLIC_APP_URL || "";
  const callbackUrl = `${baseUrl.replace(/\/$/, "")}/api/payments/callback`;

  const result = await gateway.request(invoice.amount, callbackUrl, {
    intentId: intent.id,
    orderNumber: invoice.order.orderNumber,
    kind: "SUPPLEMENTARY",
  });
  await db.paymentIntent.update({ where: { id: intent.id }, data: { authority: result.authority } });

  await writeAudit({
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    action: "SUPPLEMENTARY_INVOICE_APPROVED_PENDING_PAYMENT",
    entityType: "SupplementaryInvoice",
    entityId: invoice.id,
    details: { orderId: invoice.orderId, amount: invoice.amount, intentId: intent.id },
  });

  return NextResponse.json({
    ok: true,
    paymentIntent: {
      id: intent.id,
      amount: invoice.amount,
      status: "INITIATED",
      redirectUrl: result.redirectUrl,
    },
  });
}
