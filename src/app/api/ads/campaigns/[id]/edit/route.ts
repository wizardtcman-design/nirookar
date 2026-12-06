/**
 * PUT /api/ads/campaigns/[id]/edit — ویرایش خلاقیت کمپین تا قبل از شروع — بیلد 028 (S3).
 * فقط مالک؛ فقط عنوان/زیرعنوان/تصویر/لینک — تاریخ و مبلغ snapshot تغییر نمی‌کند.
 */

import { NextResponse } from "next/server";
import { ensureSeed } from "@/server/seed";
import { db } from "@/lib/db";
import { loadPlatformSettings } from "@/server/installer-view";
import { resolveAdvertiser } from "@/server/advertiser-guard";
import { writeAudit } from "@/server/audit";

interface EditBody {
  title?: string;
  subtitle?: string;
  imageUrl?: string;
  linkType?: string;
  linkTarget?: string;
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const guard = await resolveAdvertiser();
  if (!guard.ok) return NextResponse.json({ ok: false, error: guard.error }, { status: guard.status });

  const { id } = await params;
  const campaign = await db.adCampaign.findUnique({ where: { id } });
  if (!campaign || campaign.advertiserUserId !== guard.identity.userId) {
    return NextResponse.json({ ok: false, error: "کمپین یافت نشد یا متعلق به شما نیست." }, { status: 404 });
  }
  if (campaign.startAt.getTime() <= Date.now()) {
    return NextResponse.json({ ok: false, error: "ویرایش خلاقیت فقط تا قبل از شروع کمپین ممکن است." }, { status: 409 });
  }

  const settings = await loadPlatformSettings();
  const body = (await request.json().catch(() => null)) as EditBody | null;
  if (!body) return NextResponse.json({ ok: false, error: "بدنه نامعتبر است." }, { status: 400 });

  const data: Record<string, unknown> = {};
  if (typeof body.title === "string") {
    const title = body.title.trim();
    if (title.length < 3 || title.length > settings.ads.maxTitleLength) {
      return NextResponse.json(
        { ok: false, error: `عنوان باید بین ۳ تا ${settings.ads.maxTitleLength} کاراکتر باشد.` },
        { status: 400 },
      );
    }
    data.title = title;
  }
  if (typeof body.subtitle === "string") {
    if (body.subtitle.length > settings.ads.maxSubtitleLength) {
      return NextResponse.json(
        { ok: false, error: `زیرعنوان حداکثر ${settings.ads.maxSubtitleLength} کاراکتر است.` },
        { status: 400 },
      );
    }
    data.subtitle = body.subtitle.trim() || null;
  }
  if (typeof body.imageUrl === "string" && body.imageUrl.trim()) data.imageUrl = body.imageUrl.trim();
  if (typeof body.linkType === "string") data.linkType = body.linkType;
  if (typeof body.linkTarget === "string") data.linkTarget = body.linkTarget.trim() || null;

  await db.adCampaign.update({ where: { id }, data });
  await writeAudit({
    actorId: guard.identity.userId,
    actorRole: guard.identity.type.toLowerCase(),
    action: "AD_CAMPAIGN_CREATED",
    entityType: "AdCampaign",
    entityId: id,
    details: { event: "creative_edited", fields: Object.keys(data) },
  });

  return NextResponse.json({ ok: true });
}
