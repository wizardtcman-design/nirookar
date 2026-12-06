/**
 * GET: فهرست کمپین‌ها برای پنل ادمین — فیلتر وضعیت/جایگاه/جستجو + CTR (S7).
 * POST: approve | reject | pause | resume | cancel | create (EXTERNAL دستی).
 */

import { NextResponse } from "next/server";
import { ensureSeed } from "@/server/seed";
import { requireAdmin } from "@/server/guards";
import { ctrPercent } from "@shared/ads-core";
import { db } from "@/lib/db";
import {
  adminApproveCampaign,
  adminRejectCampaign,
  adminSetCampaignStatus,
  cancelAdCampaign,
  createAdCampaign,
} from "@/server/ads";
import type { AdLinkType, AdPlacement } from "@shared/ads-core";

export async function GET(request: Request) {
  await ensureSeed();
  const guard = await requireAdmin("orders.view");
  if (!guard.ok) return guard.response;

  const url = new URL(request.url);
  const status = url.searchParams.get("status") ?? "";
  const placement = url.searchParams.get("placement") ?? "";
  const search = (url.searchParams.get("search") ?? "").trim();

  const where: Record<string, unknown> = {};
  if (status) where.status = status;
  if (placement) where.placement = placement;
  if (search) where.OR = [{ title: { contains: search } }, { externalAdvertiserName: { contains: search } }];

  const campaigns = await db.adCampaign.findMany({
    where: where as never,
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  const stats = await db.adImpression.groupBy({
    by: ["campaignId"],
    where: { campaignId: { in: campaigns.map((c) => c.id) } },
    _sum: { impressions: true, uniqueImpressions: true, clicks: true, uniqueClicks: true },
  });
  const statMap = new Map<string, { impressions?: number | null; uniqueImpressions?: number | null; clicks?: number | null; uniqueClicks?: number | null }>(
    stats.map((row) => [row.campaignId, row._sum]),
  );

  return NextResponse.json({
    ok: true,
    campaigns: campaigns.map((campaign) => {
      const sums = statMap.get(campaign.id) ?? {};
      return {
        id: campaign.id,
        title: campaign.title,
        subtitle: campaign.subtitle,
        imageUrl: campaign.imageUrl,
        advertiserType: campaign.advertiserType,
        advertiserName: campaign.externalAdvertiserName,
        placement: campaign.placement,
        position: campaign.position,
        status: campaign.status,
        source: campaign.source,
        startAt: campaign.startAt.toISOString(),
        endAt: campaign.endAt.toISOString(),
        priceTotal: campaign.priceTotal,
        discountApplied: campaign.discountApplied,
        pricePaid: campaign.pricePaid,
        rejectionReason: campaign.rejectionReason,
        adminNote: campaign.adminNote,
        impressions: sums.impressions ?? 0,
        uniqueImpressions: sums.uniqueImpressions ?? 0,
        clicks: sums.clicks ?? 0,
        ctr: ctrPercent(sums.uniqueClicks ?? 0, sums.uniqueImpressions ?? 0),
      };
    }),
  });
}

interface AdminActionBody {
  action?: "approve" | "reject" | "pause" | "resume" | "cancel" | "create";
  campaignId?: string;
  reason?: string;
  /* create — کمپین EXTERNAL دستی */
  title?: string;
  subtitle?: string;
  imageUrl?: string;
  placement?: string;
  position?: number;
  days?: number;
  externalName?: string;
  externalPhone?: string;
  externalRef?: string;
  manualPaidAmount?: number;
  linkType?: string;
  linkTarget?: string;
}

export async function POST(request: Request) {
  await ensureSeed();
  const guard = await requireAdmin("orders.manage");
  if (!guard.ok) return guard.response;
  const admin = { id: guard.user.id, displayName: guard.user.displayName };

  const body = (await request.json().catch(() => null)) as AdminActionBody | null;
  if (!body?.action) return NextResponse.json({ ok: false, error: "عملیات نامعتبر است." }, { status: 400 });

  switch (body.action) {
    case "approve": {
      if (!body.campaignId) return NextResponse.json({ ok: false, error: "شناسه کمپین الزامی است." }, { status: 400 });
      const result = await adminApproveCampaign(body.campaignId, admin);
      if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
      return NextResponse.json({ ok: true, status: result.value.status });
    }
    case "reject": {
      if (!body.campaignId) return NextResponse.json({ ok: false, error: "شناسه کمپین الزامی است." }, { status: 400 });
      const result = await adminRejectCampaign(body.campaignId, admin, String(body.reason ?? ""));
      if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
      return NextResponse.json({ ok: true, refunded: result.value.refunded });
    }
    case "pause":
    case "resume": {
      if (!body.campaignId) return NextResponse.json({ ok: false, error: "شناسه کمپین الزامی است." }, { status: 400 });
      const result = await adminSetCampaignStatus(body.campaignId, admin, body.action === "pause" ? "PAUSE" : "RESUME");
      if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
      return NextResponse.json({ ok: true, status: result.value.status });
    }
    case "cancel": {
      if (!body.campaignId) return NextResponse.json({ ok: false, error: "شناسه کمپین الزامی است." }, { status: 400 });
      const result = await cancelAdCampaign(body.campaignId, { userId: admin.id, isAdmin: true, adminId: admin.id });
      if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
      return NextResponse.json({ ok: true });
    }
    case "create": {
      /* کمپین EXTERNAL دستی — نام و شمارهٔ تبلیغ‌دهنده اجباری (S4) */
      const title = String(body.title ?? "").trim();
      const imageUrl = String(body.imageUrl ?? "").trim();
      const externalName = String(body.externalName ?? "").trim();
      const externalPhone = String(body.externalPhone ?? "").trim();
      if (!title || !imageUrl) {
        return NextResponse.json({ ok: false, error: "عنوان و تصویر الزامی است." }, { status: 400 });
      }
      if (!externalName || !externalPhone) {
        return NextResponse.json({ ok: false, error: "نام و شمارهٔ تبلیغ‌دهنده برای کمپین بیرونی اجباری است." }, { status: 400 });
      }
      const startAt = new Date();
      const days = Math.max(1, Math.round(Number(body.days ?? 30) || 30));
      const result = await createAdCampaign({
        advertiserType: "EXTERNAL",
        advertiserUserId: "",
        packageId: "",
        placement: String(body.placement ?? "HOME_SLIDER") as AdPlacement,
        position: Math.max(1, Math.round(Number(body.position ?? 1) || 1)),
        title,
        subtitle: body.subtitle?.trim() || null,
        imageUrl,
        linkType: String(body.linkType ?? "NONE") as AdLinkType,
        linkTarget: body.linkTarget?.trim() || null,
        startAt,
        days,
        source: "ADMIN_CREATED",
        adminId: admin.id,
        adminNote: "کمپین دستی ادمین — تبلیغ‌دهندهٔ بیرونی",
        manualPaidAmount: Number.isFinite(Number(body.manualPaidAmount)) ? Math.max(0, Math.round(Number(body.manualPaidAmount))) : null,
        externalName,
        externalPhone,
        externalRef: body.externalRef?.trim() || null,
      });
      if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
      return NextResponse.json({ ok: true, ...result.value });
    }
    default:
      return NextResponse.json({ ok: false, error: "عملیات نامعتبر است." }, { status: 400 });
  }
}
