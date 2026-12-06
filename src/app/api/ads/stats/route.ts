/**
 * GET /api/ads/stats — آمار کمپین‌های تبلیغ‌دهنده — بیلد 028 (S6).
 * کارت‌های Impression، Click، CTR، Cost per Click، هزینهٔ کل و مدت باقی‌مانده.
 */

import { NextResponse } from "next/server";
import { ensureSeed } from "@/server/seed";
import { resolveAdvertiser } from "@/server/advertiser-guard";
import { getAdvertiserStats } from "@/server/ads";

export async function GET() {
  await ensureSeed();
  const guard = await resolveAdvertiser();
  if (!guard.ok) return NextResponse.json({ ok: false, error: guard.error }, { status: guard.status });

  const campaigns = await getAdvertiserStats(guard.identity.userId);
  const totals = campaigns.reduce(
    (acc, campaign) => {
      acc.impressions += campaign.impressions;
      acc.uniqueImpressions += campaign.uniqueImpressions;
      acc.clicks += campaign.clicks;
      acc.uniqueClicks += campaign.uniqueClicks;
      acc.spend += campaign.pricePaid;
      return acc;
    },
    { impressions: 0, uniqueImpressions: 0, clicks: 0, uniqueClicks: 0, spend: 0 },
  );

  return NextResponse.json({
    ok: true,
    totals: {
      ...totals,
      ctr: totals.uniqueImpressions > 0 ? Math.round((totals.uniqueClicks / totals.uniqueImpressions) * 100 * 100) / 100 : 0,
      costPerClick: totals.uniqueClicks > 0 ? Math.round(totals.spend / totals.uniqueClicks) : 0,
    },
    campaigns,
  });
}
