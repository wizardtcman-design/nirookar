/**
 * POST /api/ads/campaigns/[id]/pay — پرداخت کمپین از کیف پول — بیلد 028 (S3).
 * فقط مالک کمپین؛ تراکنش با قفل وضعیت — دوباره پرداختن 409 می‌دهد.
 */

import { NextResponse } from "next/server";
import { ensureSeed } from "@/server/seed";
import { payAdCampaignFromWallet } from "@/server/ads";
import { resolveAdvertiser } from "@/server/advertiser-guard";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const guard = await resolveAdvertiser();
  if (!guard.ok) return NextResponse.json({ ok: false, error: guard.error }, { status: guard.status });

  const { id } = await params;
  const result = await payAdCampaignFromWallet(id, guard.identity.userId);
  if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true, status: result.value.status });
}
