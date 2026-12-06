/**
 * POST /api/ads/campaigns/[id]/extend — تمدید کمپین منقضی — بیلد 028 (S3).
 * همان خلاقیت با تاریخ‌های جدید — بدون آپلود دوباره؛ اگر تاريخ تمدید با
 * جایگاهی تداخل داشت 409 می‌دهد.
 */

import { NextResponse } from "next/server";
import { ensureSeed } from "@/server/seed";
import { db } from "@/lib/db";
import { loadPlatformSettings } from "@/server/installer-view";
import { resolveAdvertiser } from "@/server/advertiser-guard";
import { createAdCampaign } from "@/server/ads";
import type { AdLinkType } from "@shared/ads-core";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const guard = await resolveAdvertiser();
  if (!guard.ok) return NextResponse.json({ ok: false, error: guard.error }, { status: guard.status });

  const { id } = await params;
  const campaign = await db.adCampaign.findUnique({ where: { id } });
  if (!campaign || campaign.advertiserUserId !== guard.identity.userId) {
    return NextResponse.json({ ok: false, error: "کمپین یافت نشد یا متعلق به شما نیست." }, { status: 404 });
  }

  const body = (await request.json().catch(() => null)) as { startDate?: string; days?: number } | null;
  const settings = await loadPlatformSettings();
  const days = Math.round(Number(body?.days ?? campaign.daysBooked) || campaign.daysBooked);
  const startAt = body?.startDate ? new Date(body.startDate) : new Date(Date.now() + 86_400_000);
  if (!Number.isFinite(startAt.getTime())) {
    return NextResponse.json({ ok: false, error: "تاریخ شروع نامعتبر است." }, { status: 400 });
  }

  const result = await createAdCampaign({
    advertiserType: guard.identity.type,
    advertiserUserId: guard.identity.userId,
    advertiserShopId: guard.identity.shopId,
    packageId: campaign.packageId ?? "",
    position: campaign.position,
    title: campaign.title,
    subtitle: campaign.subtitle,
    imageUrl: campaign.imageUrl,
    linkType: campaign.linkType as AdLinkType,
    linkTarget: campaign.linkTarget,
    startAt,
    days,
    source: "SELF_SERVE",
  });

  if (!result.ok) {
    /* خطای برخورد تاریخ با پیام روشن برمی‌گردد */
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }
  return NextResponse.json({ ok: true, ...result.value, requireApproval: settings.ads.requireApproval });
}
