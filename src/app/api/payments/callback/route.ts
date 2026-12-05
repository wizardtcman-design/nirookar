import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { loadPlatformSettings } from "@/server/installer-view";
import { processPaymentCapture, markPaymentFailed } from "@/server/payments";
import { getSessionUser } from "@/server/session";
import { writeAudit } from "@/server/audit";

/**
 * POST /api/payments/callback — تأیید/رد تراکنش درگاه (بیلد 017 — بخش ۴.۳).
 *
 * این مسیر بدون Session است (callback درگاه واقعی)؛ امنیت با authority +
 * وضعیت INITIATED + انقضا تضمین می‌شود. در سندباکس صفحه تأیید شبیه‌سازی همین
 * مسیر را با intentId + authority صدا می‌زند.
 *
 * بیلد 023 — GET: مسیر بازگشت واقعی زرین‌پال با ?Authority=...&Status=OK|NOK.
 * موفق → CAPTURED + escrow + کیف پول یکپارچه → redirect به /payments/success.
 * Idempotency: verify code=101 (قبلاً تأییدشده) accepted — بدون duplicate notice.
 *
 * منطق ثبت پرداخت موفق در src/server/payments.ts متمرکز است تا هر دو مسیر
 * (سندباکس JSON و redirect واقعی) نتیجه یکسان بگیرند.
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
        },
      },
    },
  });
  if (!intent) {
    return NextResponse.json({ ok: false, error: "تراکنش یافت نشد." }, { status: 404 });
  }

  const settings = await loadPlatformSettings();
  const gatewayMod = await import("@/lib/payment");
  const gateway = gatewayMod.resolveGateway(settings);

  const success = Boolean(body.success);
  const authority = String(body.authority ?? intent.authority ?? "");

  if (!success) {
    await markPaymentFailed(intent.id, authority, "انصراف یا شکست در درگاه");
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
    await markPaymentFailed(intent.id, authority, "تأیید درگاه ناموفق");
    return NextResponse.json({ ok: false, error: "پرداخت در درگاه تأیید نشد." }, { status: 402 });
  }

  const result = await processPaymentCapture(intent.id, authority, verifyResult);
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error ?? "ثبت پرداخت ناموفق بود." }, { status: result.httpStatus ?? 500 });
  }

  return NextResponse.json({
    ok: true,
    status: result.status,
    refId: result.refId,
    kind: result.kind,
    duplicateNotice: result.duplicateNotice ?? false,
    orderId: result.orderId,
    escrowStatus: result.escrowStatus,
  });
}

/**
 * GET /api/payments/callback — مسیر بازگشت واقعی زرین‌پال (بیلد 023).
 * زرین‌پال پس از پرداخت کاربر را به این آدرس هدایت می‌کند؛ سپس کاربر با
 * redirect به صفحات /payments/success یا /payments/failed می‌رود.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const authority = url.searchParams.get("Authority") ?? url.searchParams.get("authority") ?? "";
  const status = (url.searchParams.get("Status") ?? url.searchParams.get("status") ?? "").toUpperCase();
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || url.origin;

  if (!authority) {
    return NextResponse.redirect(`${baseUrl}/payments/failed?reason=missing_authority`);
  }

  const intent = await db.paymentIntent.findFirst({ where: { authority }, orderBy: { createdAt: "desc" } });

  if (status !== "OK") {
    if (intent) await markPaymentFailed(intent.id, authority, "کاربر از درگاه بازگشت (NOK)");
    return NextResponse.redirect(`${baseUrl}/payments/failed?orderId=${intent?.orderId ?? ""}`);
  }
  if (!intent) {
    return NextResponse.redirect(`${baseUrl}/payments/failed?reason=unknown_authority`);
  }

  const settings = await loadPlatformSettings();
  const gatewayMod = await import("@/lib/payment");
  const gateway = gatewayMod.resolveGateway(settings);

  let verifyResult;
  try {
    verifyResult = await gateway.verify(authority, intent.amount);
  } catch (error) {
    await writeAudit({
      actorId: null,
      actorName: "درگاه",
      actorRole: null,
      action: "PAYMENT_VERIFY_ERROR",
      entityType: "PaymentIntent",
      entityId: intent.id,
      details: { orderId: intent.orderId, error: String(error instanceof Error ? error.message : error) },
    });
    return NextResponse.redirect(`${baseUrl}/payments/failed?orderId=${intent.orderId}&reason=verify_error`);
  }

  if (!verifyResult.success) {
    await markPaymentFailed(intent.id, authority, "تأیید درگاه ناموفق");
    return NextResponse.redirect(`${baseUrl}/payments/failed?orderId=${intent.orderId}`);
  }

  const result = await processPaymentCapture(intent.id, authority, verifyResult);
  if (!result.ok) {
    return NextResponse.redirect(`${baseUrl}/payments/failed?orderId=${intent.orderId}&reason=capture`);
  }

  const refIdParam = result.refId ? `&refId=${encodeURIComponent(result.refId)}` : "";
  const dupParam = result.duplicateNotice ? "&dup=1" : "";
  return NextResponse.redirect(
    `${baseUrl}/payments/success?orderId=${result.orderId ?? ""}&orderNumber=${encodeURIComponent(result.orderNumber ?? "")}${refIdParam}${dupParam}`,
  );
}
