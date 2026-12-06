import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";
import { fireDueScheduledBroadcasts, parseAudiencePayload, audienceTypeLabel } from "@/server/broadcasts";
import { loadPlatformSettings } from "@/server/installer-view";
import {
  BROADCAST_BODY_MAX,
  BROADCAST_LINK_TYPE_FA,
  BROADCAST_TITLE_MAX,
  summarizeAudience,
  type BroadcastAudienceType,
  type BroadcastLinkType,
} from "@shared/broadcast-core";

/**
 * GET  /api/admin/broadcasts — لیست اعلان‌های گروهی با فیلتر status و بازه تاریخ
 * POST /api/admin/broadcasts — ایجاد (draft یا scheduled) — بیلد 021 بخش ۴.۲
 */

const LINK_TYPES = ["EXTERNAL", "SHOP", "INSTALLER", "POST", "ORDER", "NONE"];
const AUDIENCE_TYPES = ["ALL", "ROLE", "CITY", "TRADE", "SHOP_CATEGORY", "CUSTOM"];

export async function GET(request: Request) {
  await ensureSeed();
  const guard = await requireAdmin("users.manage");
  if (!guard.ok) return guard.response;

  // lazy cron — زمان‌دارهای سررسیده همین‌جا هم fire می‌شوند
  await fireDueScheduledBroadcasts().catch(() => undefined);

  const url = new URL(request.url);
  const status = url.searchParams.get("status") ?? "all";
  const days = Number(url.searchParams.get("days") ?? 0);

  const where: Record<string, unknown> = {};
  if (status !== "all") where.status = status;
  if (days > 0) where.createdAt = { gte: new Date(Date.now() - days * 86_400_000) };

  const broadcasts = await db.broadcastNotification.findMany({
    where: where as never,
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { creator: { select: { displayName: true } } },
  });

  return NextResponse.json({
    ok: true,
    broadcasts: broadcasts.map((item) => ({
      id: item.id,
      title: item.title,
      body: item.body,
      imageUrl: item.imageUrl,
      linkType: item.linkType,
      linkTypeLabel: BROADCAST_LINK_TYPE_FA[item.linkType as BroadcastLinkType] ?? item.linkType,
      linkTarget: item.linkTarget,
      audienceType: item.audienceType,
      audienceTypeLabel: audienceTypeLabel(item.audienceType),
      audienceSummary: summarizeAudience(item.audienceType as BroadcastAudienceType, parseAudiencePayload(item.audiencePayload)),
      scheduledAt: item.scheduledAt?.toISOString() ?? null,
      sentAt: item.sentAt?.toISOString() ?? null,
      status: item.status,
      recipientCount: item.recipientCount,
      openedCount: item.openedCount,
      clickedCount: item.clickedCount,
      creatorName: item.creator.displayName,
      createdAt: item.createdAt.toISOString(),
      /* بیلد 028 — گیت تأیید دوم SUPER_ADMIN (S12) */
      creatorId: item.creatorId,
      needsSuperApproval: item.needsSuperApproval,
      superApprovedByName: item.superApprovedByName,
    })),
  });
}

export async function POST(request: Request) {
  await ensureSeed();
  const guard = await requireAdmin("users.manage");
  if (!guard.ok) return guard.response;

  let body: {
    title?: string;
    body?: string;
    imageUrl?: string | null;
    linkType?: string;
    linkTarget?: string | null;
    audienceType?: string;
    audiencePayload?: unknown;
    scheduledAt?: string | null;
    sendNow?: boolean;
    /** بیلد 028 — دستهٔ پوش گروهی: SYSTEM یا PROMO (S12) */
    pushCategory?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const title = (body.title ?? "").trim();
  const text = (body.body ?? "").trim();
  if (!title || title.length > BROADCAST_TITLE_MAX) {
    return NextResponse.json({ ok: false, error: `عنوان الزامی است و حداکثر ${BROADCAST_TITLE_MAX} کاراکتر.` }, { status: 400 });
  }
  if (!text || text.length > BROADCAST_BODY_MAX) {
    return NextResponse.json({ ok: false, error: `متن الزامی است و حداکثر ${BROADCAST_BODY_MAX} کاراکتر.` }, { status: 400 });
  }

  const linkType = LINK_TYPES.includes(body.linkType ?? "") ? (body.linkType as string) : "NONE";
  const linkTarget = linkType === "NONE" ? null : ((body.linkTarget ?? "").trim() || null);
  if (linkType !== "NONE" && !linkTarget) {
    return NextResponse.json({ ok: false, error: "هدف لینک برای این نوع لینک الزامی است." }, { status: 400 });
  }

  const audienceType = AUDIENCE_TYPES.includes(body.audienceType ?? "") ? (body.audienceType as string) : null;
  if (!audienceType) {
    return NextResponse.json({ ok: false, error: "نوع مخاطب نامعتبر است." }, { status: 400 });
  }

  const payloadJson = JSON.stringify(body.audiencePayload ?? {});
  const scheduledAt = body.scheduledAt ? new Date(body.scheduledAt) : null;
  if (scheduledAt && Number.isNaN(scheduledAt.getTime())) {
    return NextResponse.json({ ok: false, error: "زمان‌بندی نامعتبر است." }, { status: 400 });
  }

  /* ── بیلد 028 (S12) — دستهٔ پوش، سقف روزانه و تأیید دوم SUPER_ADMIN ── */
  const pushCategory = body.pushCategory === "PROMO" ? "PROMO" : "SYSTEM";
  const settings = await loadPlatformSettings();

  const fromDay = new Date();
  fromDay.setUTCHours(0, 0, 0, 0);
  const sentToday = await db.broadcastNotification.count({
    where: { creatorId: guard.user.id, sentAt: { gte: fromDay } },
  });

  if (body.sendNow && sentToday >= settings.push.adminBroadcastMaxPerDay && guard.adminRole !== "super_admin") {
    return NextResponse.json(
      {
        ok: false,
        error: `سقف ${settings.push.adminBroadcastMaxPerDay} ارسال گروهی در روز پر شده است. برای ارسال بیشتر، تأیید مدیر کل لازم است.`,
        requiresSuperAdmin: true,
      },
      { status: 403 },
    );
  }

  /* برآورد گیرندگان پیش از ارسال (S12) — برای قفل تأیید دوم */
  const { estimateAudience } = await import("@/server/broadcasts");
  const estimated = await estimateAudience(audienceType as never, payloadJson);
  if (body.sendNow && estimated > settings.push.requireConfirmationOver && guard.adminRole !== "super_admin") {
    return NextResponse.json(
      {
        ok: false,
        error: `تعداد گیرندگان (${estimated}) بیش از سقف ${settings.push.requireConfirmationOver} است — ارسال نیاز به تأیید مدیر کل دارد.`,
        requiresSuperAdmin: true,
        estimated,
      },
      { status: 403 },
    );
  }

  const created = await db.broadcastNotification.create({
    data: {
      title,
      body: text,
      imageUrl: body.imageUrl ?? null,
      linkType,
      linkTarget,
      audienceType,
      audiencePayload: payloadJson,
      pushCategory,
      scheduledAt: scheduledAt && scheduledAt.getTime() > Date.now() ? scheduledAt : null,
      status: scheduledAt && scheduledAt.getTime() > Date.now() ? "SCHEDULED" : "DRAFT",
      creatorId: guard.user.id,
    },
  });

  // ارسال فوری در صورت درخواست
  if (body.sendNow) {
    const { sendBroadcastNow } = await import("@/server/broadcasts");
    const result = await sendBroadcastNow(created.id, { id: guard.user.id, displayName: guard.user.displayName, role: guard.user.role });
    if (result.status === "BLOCKED_SUPER_APPROVAL") {
      return NextResponse.json({ ok: true, id: created.id, blockedSuperApproval: true, reason: result.reason, estimated: result.estimated });
    }
    if (result.status === "SENT") {
      return NextResponse.json({ ok: true, id: created.id, sentTo: result.sentTo, capped: result.capped });
    }
    return NextResponse.json({ ok: true, id: created.id });
  }

  return NextResponse.json({ ok: true, id: created.id });
}
