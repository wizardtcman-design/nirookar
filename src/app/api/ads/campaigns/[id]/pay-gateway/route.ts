/**
 * POST /api/ads/campaigns/[id]/pay-gateway — پرداخت کمپین با درگاه — بیلد 028 (S3 مرحلهٔ ۵).
 *
 * فقط مالک کمپین؛ کمپین باید در وضعیت APPROVED_PENDING_PAYMENT باشد.
 * نیت پرداخت در AdPaymentIntent ساخته می‌شود و redirectUrl درگاه (سندباکس
 * یا واقعی) برمی‌گردد. موفقیت نهایی در /api/ads/payments/callback ثبت می‌شود.
 */

import { NextResponse } from "next/server";
import { ensureSeed } from "@/server/seed";
import { createAdGatewayPayment } from "@/server/ads";
import { resolveAdvertiser } from "@/server/advertiser-guard";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const guard = await resolveAdvertiser();
  if (!guard.ok) return NextResponse.json({ ok: false, error: guard.error }, { status: guard.status });

  const { id } = await params;
  const origin = new URL(request.url).origin;
  const result = await createAdGatewayPayment(id, guard.identity.userId, origin);
  if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true, ...result.value });
}
