/**
 * GET /api/ads/config — تنظیمات عمومی تبلیغات برای فرم خرید — بیلد 028 (S3/S14).
 * فقط کلیدهای لازم فرم (بدون کلیدهای حساس) — صفر هاردکد: همه از PlatformSettings.
 */

import { NextResponse } from "next/server";
import { ensureSeed } from "@/server/seed";
import { loadPlatformSettings } from "@/server/installer-view";

export async function GET() {
  await ensureSeed();
  const settings = await loadPlatformSettings();
  return NextResponse.json({
    ok: true,
    settings: {
      enabled: settings.ads.enabled,
      requireApproval: settings.ads.requireApproval,
      allowWalletPayment: settings.ads.allowWalletPayment,
      allowGatewayPayment: settings.ads.allowGatewayPayment,
      durationDiscountTiers: settings.ads.durationDiscountTiers,
      maxTitleLength: settings.ads.maxTitleLength,
      maxSubtitleLength: settings.ads.maxSubtitleLength,
      maxImageSizeKb: settings.ads.maxImageSizeKb,
      maxActiveCampaignsPerAdvertiser: settings.ads.maxActiveCampaignsPerAdvertiser,
      refundPolicyOnCancelMidRun: settings.ads.refundPolicyOnCancelMidRun,
      sliderAutoplaySeconds: settings.ads.sliderAutoplaySeconds,
      imageAspectRatio: settings.ads.imageAspectRatio,
    },
  });
}
