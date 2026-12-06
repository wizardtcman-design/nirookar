/**
 * GET /api/ads/home-slider — اسلایدهای اسلایدر خانه مشتری — بیلد 028 (S2).
 *
 * ترتیب منبع داده: ابتدا AdCampaign فعالِ HOME_SLIDER؛ اگر نمایشی نبود
 * بنر legacy (بیلد 020). هیچ‌وقت هر دو با هم قاطی نمی‌شوند.
 * عمومی — بدون نشست؛ userId برای کپ فرکانس از نشست اختیاری.
 */

import { NextResponse } from "next/server";
import { ensureSeed } from "@/server/seed";
import { loadPlatformSettings } from "@/server/installer-view";
import { getSessionUser, isAdminRole } from "@/server/session";
import {
  getHomeSliderAds,
  migrateLegacyBanners,
  expireCampaignsSweep,
  ensureAdPackages,
  hashDeviceId,
} from "@/server/ads";
import { purgeOldAdEvents } from "@/server/push";

export async function GET(request: Request) {
  await ensureSeed();
  const settings = await loadPlatformSettings();

  /* lazy sweepهای بیلد 028 — پایان کمپین‌ها، مهاجرت بنر، پاک‌سازی رویداد */
  await expireCampaignsSweep().catch(() => undefined);
  await ensureAdPackages().catch(() => undefined);
  await migrateLegacyBanners().catch(() => undefined);
  await purgeOldAdEvents().catch(() => undefined);

  const url = new URL(request.url);
  const deviceId = url.searchParams.get("deviceId");
  const sessionUser = await getSessionUser().catch(() => null);

  const { slides, source } = await getHomeSliderAds({
    settings,
    userId: sessionUser?.id ?? null,
    deviceIdHash: deviceId ? hashDeviceId(deviceId) : null,
    isAdmin: sessionUser ? isAdminRole(sessionUser.role) : false,
  });

  return NextResponse.json({
    ok: true,
    source,
    autoplaySeconds: settings.ads.sliderAutoplaySeconds,
    aspectRatio: settings.ads.imageAspectRatio,
    adsEnabled: settings.ads.enabled,
    slides: slides.map((slide) => ({
      kind: slide.kind,
      id: slide.id,
      campaignId: slide.campaignId ?? null,
      title: slide.title,
      subtitle: slide.subtitle,
      imageUrl: slide.imageUrl,
      linkType: slide.linkType,
      linkTarget: slide.linkTarget,
      isAd: slide.isAd,
      campaignIdForAdmin: slide.campaignIdForAdmin ?? null,
    })),
  });
}
