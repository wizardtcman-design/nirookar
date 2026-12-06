/**
 * POST/GET /api/ads/payments/callback — ثبت نتیجهٔ پرداخت درگاه تبلیغ — بیلد 028.
 *
 * POST (سندباکس): بدنهٔ JSON { intentId, authority, success } — مانند callback
 * سفارش‌ها؛ پاسخ JSON با رسید واقعی.
 *
 * GET (redirect درگاه واقعی زرین‌پال): ?Authority=...&Status=OK|NOK —
 * تأیید می‌کند و به صفحهٔ رسید تبلیغ در SPA (#/ads/payments/sandbox/<intentId>)
 * برمی‌گرداند.
 */

import { NextResponse } from "next/server";
import { ensureSeed } from "@/server/seed";
import { captureAdGatewayPayment, failAdGatewayPayment } from "@/server/ads";
import { db } from "@/lib/db";
import { loadPlatformSettings } from "@/server/installer-view";

async function verifyWithGateway(authority: string, amount: number): Promise<{ success: boolean; refId: string | null; cardMask: string | null } | { gatewayError: string }> {
  const settings = await loadPlatformSettings();
  const gatewayMod = await import("@/lib/payment");
  const gateway = gatewayMod.resolveGateway(settings);
  try {
    return await gateway.verify(authority, amount);
  } catch (error) {
    return { gatewayError: error instanceof Error ? error.message : "تأیید درگاه ناموفق بود." };
  }
}

export async function POST(request: Request) {
  await ensureSeed();
  let body: { intentId?: string; authority?: string; success?: boolean };
  try {
    body = (await request.json()) as { intentId?: string; authority?: string; success?: boolean };
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const intentId = String(body.intentId ?? "").trim();
  if (!intentId) return NextResponse.json({ ok: false, error: "شناسه تراکنش الزامی است." }, { status: 400 });

  const intent = await db.adPaymentIntent.findUnique({ where: { id: intentId } });
  if (!intent) return NextResponse.json({ ok: false, error: "تراکنش یافت نشد." }, { status: 404 });

  const success = Boolean(body.success);
  const authority = String(body.authority ?? intent.authority ?? "");

  if (!success) {
    await failAdGatewayPayment(intentId, authority, "انصراف یا شکست در درگاه");
    return NextResponse.json({ ok: false, error: "پرداخت ناموفق بود — مبلغی از حساب شما کسر نشده است. می‌توانید دوباره تلاش کنید." }, { status: 402 });
  }

  const verifyResult = await verifyWithGateway(authority, intent.amount);
  if ("gatewayError" in verifyResult) {
    return NextResponse.json({ ok: false, error: verifyResult.gatewayError }, { status: 502 });
  }
  if (!verifyResult.success) {
    await failAdGatewayPayment(intentId, authority, "تأیید درگاه ناموفق");
    return NextResponse.json({ ok: false, error: "پرداخت در درگاه تأیید نشد." }, { status: 402 });
  }

  const result = await captureAdGatewayPayment(intentId, authority, verifyResult);
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error ?? "ثبت پرداخت ناموفق بود." }, { status: result.httpStatus ?? 500 });
  }
  return NextResponse.json({ ok: true, campaignId: result.campaignId, refId: result.refId ?? null, cardMask: verifyResult.cardMask });
}

/** مسیر بازگشت درگاه واقعی — تأیید و redirect به رسید تبلیغ در SPA */
export async function GET(request: Request) {
  await ensureSeed();
  const url = new URL(request.url);
  const authority = url.searchParams.get("Authority") ?? url.searchParams.get("authority") ?? "";
  const status = url.searchParams.get("Status") ?? url.searchParams.get("status") ?? "";
  const intent = authority ? await db.adPaymentIntent.findFirst({ where: { authority } }) : null;
  if (!intent) {
    return NextResponse.redirect(new URL("/payments/failed", url.origin));
  }

  const failRedirect = NextResponse.redirect(new URL(`/#/ads/payments/sandbox/${intent.id}`, url.origin));
  if (status.toUpperCase() !== "OK") {
    await failAdGatewayPayment(intent.id, authority, "انصراف کاربر در درگاه");
    return failRedirect;
  }

  const verifyResult = await verifyWithGateway(authority, intent.amount);
  if ("gatewayError" in verifyResult || !verifyResult.success) {
    if (!("gatewayError" in verifyResult)) await failAdGatewayPayment(intent.id, authority, "تأیید درگاه ناموفق");
    return failRedirect;
  }

  await captureAdGatewayPayment(intent.id, authority, verifyResult);
  return NextResponse.redirect(new URL(`/#/ads/payments/sandbox/${intent.id}`, url.origin));
}
