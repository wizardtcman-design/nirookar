/**
 * GET /api/admin/ads/export — خروجی CSV آمار تبلیغات — بیلد 028 (S6).
 * ستون‌ها: کمپین، جایگاه، تبلیغ‌دهنده، روز، impression، unique، click، ctr، هزینه.
 * UTF-8 با BOM و سرستون فارسی.
 */

import { ensureSeed } from "@/server/seed";
import { requireAdmin } from "@/server/guards";
import { ctrPercent } from "@shared/ads-core";
import { db } from "@/lib/db";

export async function GET() {
  await ensureSeed();
  const guard = await requireAdmin("reports.view");
  if (!guard.ok) return guard.response;

  const rows = await db.adImpression.findMany({
    orderBy: [{ date: "desc" }],
    take: 10_000,
  });
  const campaigns = await db.adCampaign.findMany({
    where: { id: { in: rows.map((row) => row.campaignId) } },
    select: { id: true, title: true, placement: true, advertiserType: true, externalAdvertiserName: true, pricePaid: true },
  });
  const campaignMap = new Map(campaigns.map((campaign) => [campaign.id, campaign]));

  const header = ["کمپین", "جایگاه", "تبلیغ‌دهنده", "روز", "نمایش", "نمایش یکتا", "کلیک", "CTR", "هزینه (تومان)"];
  const lines = [header.join(",")];
  for (const row of rows) {
    const campaign = campaignMap.get(row.campaignId);
    if (!campaign) continue;
    const advertiser = campaign.advertiserType === "EXTERNAL" ? "بیرونی" : campaign.advertiserType;
    lines.push(
      [
        `"${campaign.title.replace(/"/g, "”")}"`,
        campaign.placement,
        advertiser,
        row.date.toISOString().slice(0, 10),
        row.impressions,
        row.uniqueImpressions,
        row.clicks,
        ctrPercent(row.uniqueClicks, row.uniqueImpressions).toFixed(2),
        campaign.pricePaid,
      ].join(","),
    );
  }

  const csv = `\uFEFF${lines.join("\r\n")}`;
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="nirookar-ads-stats.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
