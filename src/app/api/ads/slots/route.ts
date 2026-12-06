/**
 * GET /api/ads/slots?placement&position&days — تقویم افقی ۳۰ روزهٔ خرید — بیلد 028 (S3).
 * روزهای فروخته‌شده برای همان جایگاه با برچسب «رزرو شده» غیرفعال می‌شوند.
 */

import { NextResponse } from "next/server";
import { ensureSeed } from "@/server/seed";
import { getBookedDays } from "@/server/ads";
import type { AdPlacement } from "@shared/ads-core";

export async function GET(request: Request) {
  await ensureSeed();
  const url = new URL(request.url);
  const placement = (url.searchParams.get("placement") ?? "HOME_SLIDER") as AdPlacement;
  const position = Math.max(1, Math.round(Number(url.searchParams.get("position") ?? "1") || 1));
  const horizonDays = Math.min(60, Math.max(7, Math.round(Number(url.searchParams.get("days") ?? "30") || 30)));

  const bookedDays = await getBookedDays(placement, position, horizonDays);
  return NextResponse.json({ ok: true, placement, position, horizonDays, bookedDays });
}
