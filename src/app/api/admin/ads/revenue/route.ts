/**
 * GET /api/admin/ads/revenue — درآمد تبلیغات — بیلد 028 (S7).
 * امروز/۷ روز/۳۰ روز + تفکیک سلف‌سرویس/دستی + مقایسهٔ دورهٔ قبل.
 */

import { NextResponse } from "next/server";
import { ensureSeed } from "@/server/seed";
import { requireAdmin } from "@/server/guards";
import { getAdsRevenue } from "@/server/ads";

export async function GET() {
  await ensureSeed();
  const guard = await requireAdmin("finance.view");
  if (!guard.ok) return guard.response;

  const revenue = await getAdsRevenue();
  return NextResponse.json({ ok: true, revenue });
}
