/**
 * POST /api/ads/campaigns/[id]/cancel — لغو کمپین توسط مالک — بیلد 028 (S3).
 * قبل از شروع: بازگشت کامل وجه؛ بعد از شروع: طبق ads.refundPolicyOnCancelMidRun.
 * بازگشت وجه فقط با WalletLedger kind=AD_REFUND.
 */

import { NextResponse } from "next/server";
import { ensureSeed } from "@/server/seed";
import { cancelAdCampaign } from "@/server/ads";
import { resolveAdvertiser } from "@/server/advertiser-guard";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const guard = await resolveAdvertiser();
  if (!guard.ok) return NextResponse.json({ ok: false, error: guard.error }, { status: guard.status });

  const { id } = await params;
  const result = await cancelAdCampaign(id, { userId: guard.identity.userId, isAdmin: false });
  if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  /* مبلغ بازگشت وجه در پاسخ — نمایش شفاف به تبلیغ‌دهنده */
  return NextResponse.json({ ok: true, refund: result.value.refund });
}
