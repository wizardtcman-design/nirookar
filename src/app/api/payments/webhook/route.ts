import { NextResponse } from "next/server";
import { writeAudit } from "@/server/audit";

/**
 * POST /api/payments/webhook — Webhook نگه‌دار درگاه پرداخت (بیلد 023 — بخش ۳.۵).
 *
 * در این بیلد فعال نمی‌شود؛ ساختار آماده پرداخت‌های ناتمام است. احراز هویت با
 * هدرهای X-Zarinpal-Webhook-* انجام می‌شود؛ کلید مقایسه از env خوانده می‌شود
 * (ZARINPAL_WEBHOOK_SECRET) — تا پیکربندی، هر درخواست 503 می‌گیرد.
 * هیچ عدد یا کلیدی هاردکد نیست.
 */
export async function POST(request: Request) {
  const secret = process.env.ZARINPAL_WEBHOOK_SECRET ?? "";
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: "webhook پیکربندی نشده است." },
      { status: 503 },
    );
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const signature = request.headers.get("x-zarinpal-webhook-signature") ?? "";
  if (!authHeader.includes(secret) && !signature.includes(secret)) {
    await writeAudit({
      actorId: null,
      actorName: "ناشناس",
      actorRole: null,
      action: "PAYMENT_WEBHOOK_UNAUTHORIZED",
      entityType: "PaymentWebhook",
      entityId: "unknown",
      details: {},
    });
    return NextResponse.json({ ok: false, error: "احراز هویت webhook نامعتبر است." }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  await writeAudit({
    actorId: null,
    actorName: "درگاه",
    actorRole: null,
    action: "PAYMENT_WEBHOOK_RECEIVED",
    entityType: "PaymentWebhook",
    entityId: String(body.authority ?? body.refId ?? "unknown"),
    details: { type: body.type ?? body.event ?? "unknown", keys: Object.keys(body) },
  });

  /* در بیلد 023 فقط ثبت Audit — پردازش واقعی در بیلد بعد فعال می‌شود */
  return NextResponse.json({ ok: true, processed: false, note: "webhook نگه‌دار — پردازش از بیلد بعد فعال می‌شود" });
}
