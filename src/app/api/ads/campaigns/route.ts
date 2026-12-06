/**
 * /api/ads/campaigns — کمپین‌های تبلیغ‌دهنده + ایجاد کمپین — بیلد 028 (S3/S15).
 *
 * GET: فقط کمپین‌های خود کاربر (advertiserUserId) — کمپین دیگری 403 نمی‌شود
 * چون اصلاً در خروجی نمی‌آید.
 * POST: ایجاد کمپین سلف‌سرویس با validation کامل مالکیت لینک، سقف کمپین فعال،
 * برخورد تاریخ (تراکنش) و rate limit.
 */

import { NextResponse } from "next/server";
import { ensureSeed } from "@/server/seed";
import { resolveAdvertiser } from "@/server/advertiser-guard";
import { createAdCampaign, getAdvertiserStats, type CreateCampaignInput } from "@/server/ads";
import { loadPlatformSettings } from "@/server/installer-view";
import type { AdLinkType } from "@shared/ads-core";

export async function GET() {
  await ensureSeed();
  const guard = await resolveAdvertiser();
  if (!guard.ok) return NextResponse.json({ ok: false, error: guard.error }, { status: guard.status });

  const campaigns = await getAdvertiserStats(guard.identity.userId);
  return NextResponse.json({ ok: true, campaigns });
}

interface CreateBody {
  packageId?: string;
  position?: number;
  title?: string;
  subtitle?: string;
  imageUrl?: string;
  linkType?: string;
  linkTarget?: string;
  startDate?: string;
  days?: number;
}

export async function POST(request: Request) {
  await ensureSeed();
  const guard = await resolveAdvertiser();
  if (!guard.ok) return NextResponse.json({ ok: false, error: guard.error }, { status: guard.status });

  const body = (await request.json().catch(() => null)) as CreateBody | null;
  if (!body) return NextResponse.json({ ok: false, error: "بدنه نامعتبر است." }, { status: 400 });

  const settings = await loadPlatformSettings();

  const title = String(body.title ?? "").trim();
  if (title.length < 3) return NextResponse.json({ ok: false, error: "عنوان تبلیغ الزامی است." }, { status: 400 });
  if (title.length > settings.ads.maxTitleLength) {
    return NextResponse.json(
      { ok: false, error: `عنوان حداکثر ${settings.ads.maxTitleLength} کاراکتر است.` },
      { status: 400 },
    );
  }
  if (body.subtitle && body.subtitle.length > settings.ads.maxSubtitleLength) {
    return NextResponse.json(
      { ok: false, error: `زیرعنوان حداکثر ${settings.ads.maxSubtitleLength} کاراکتر است.` },
      { status: 400 },
    );
  }
  const imageUrl = String(body.imageUrl ?? "").trim();
  if (!imageUrl) return NextResponse.json({ ok: false, error: "تصویر تبلیغ الزامی است." }, { status: 400 });

  const linkType = String(body.linkType ?? "NONE") as AdLinkType;
  if (linkType === "EXTERNAL") {
    const target = String(body.linkTarget ?? "").trim();
    if (!/^https?:\/\/.+/.test(target)) {
      return NextResponse.json({ ok: false, error: "لینک بیرونی باید با http یا https شروع شود." }, { status: 400 });
    }
  }

  const startDate = body.startDate ? new Date(body.startDate) : new Date();
  if (!Number.isFinite(startDate.getTime())) {
    return NextResponse.json({ ok: false, error: "تاریخ شروع نامعتبر است." }, { status: 400 });
  }

  const input: CreateCampaignInput = {
    advertiserType: guard.identity.type,
    advertiserUserId: guard.identity.userId,
    advertiserShopId: guard.identity.shopId,
    packageId: String(body.packageId ?? ""),
    position: Math.max(1, Math.round(Number(body.position ?? 1) || 1)),
    title,
    subtitle: body.subtitle?.trim() || null,
    imageUrl,
    linkType,
    linkTarget: body.linkTarget?.trim() || null,
    startAt: startDate,
    days: Math.round(Number(body.days ?? 1) || 1),
    source: "SELF_SERVE",
  };

  const result = await createAdCampaign(input);
  if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: result.status });

  return NextResponse.json({ ok: true, ...result.value });
}
