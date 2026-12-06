/**
 * GET /api/ads/boost?category=code — محصول‌های ارتقایافتهٔ PRODUCT_GRID_BOOST — بیلد 028 (S2).
 * فقط محصول‌های فعالِ همان دسته برمی‌گردند؛ کلاینت آن‌ها را با بج
 * «پیشنهاد ویژه» بالای نتایج طبیعی می‌گذارد — بدون حذف نتایج طبیعی.
 */

import { NextResponse } from "next/server";
import { ensureSeed } from "@/server/seed";
import { getBoostedProductIds } from "@/server/ads";

export async function GET(request: Request) {
  await ensureSeed();
  const url = new URL(request.url);
  const category = url.searchParams.get("category") ?? "";
  if (!category) return NextResponse.json({ ok: false, error: "دسته الزامی است." }, { status: 400 });
  const { productIds, campaignIds } = await getBoostedProductIds(category);
  return NextResponse.json({ ok: true, category, productIds, campaignIds });
}
