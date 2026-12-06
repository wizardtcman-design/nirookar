/**
 * GET /api/ads/placement/[placement] — کمپین‌های جایگاه اشتراکی — بیلد 028 (S2/S5).
 * CATEGORY_TOP و SEARCH_FEATURED با چرخش وزن‌دار؛ جدا از نتایج طبیعی نمایش
 * داده می‌شوند (کلاینت پس‌زمینهٔ ملایم متفاوت می‌دهد).
 */

import { NextResponse } from "next/server";
import { ensureSeed } from "@/server/seed";
import { loadPlatformSettings } from "@/server/installer-view";
import { getSessionUser } from "@/server/session";
import { getSharedPlacementAds, hashDeviceId } from "@/server/ads";
import type { AdPlacement } from "@shared/ads-core";

const VALID: AdPlacement[] = ["CATEGORY_TOP", "SEARCH_FEATURED"];

export async function GET(request: Request, { params }: { params: Promise<{ placement: string }> }) {
  await ensureSeed();
  const { placement } = await params;
  if (!VALID.includes(placement as AdPlacement)) {
    return NextResponse.json({ ok: false, error: "جایگاه نامعتبر است." }, { status: 400 });
  }
  const settings = await loadPlatformSettings();
  const url = new URL(request.url);
  const deviceId = url.searchParams.get("deviceId");
  const sessionUser = await getSessionUser().catch(() => null);

  const slides = await getSharedPlacementAds(placement as AdPlacement, {
    settings,
    userId: sessionUser?.id ?? null,
    deviceIdHash: deviceId ? hashDeviceId(deviceId) : null,
  });

  return NextResponse.json({ ok: true, placement, slides });
}
