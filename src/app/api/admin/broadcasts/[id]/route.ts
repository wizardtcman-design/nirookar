import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";
import { auditBroadcast, parseAudiencePayload } from "@/server/broadcasts";
import { BROADCAST_TITLE_MAX, BROADCAST_BODY_MAX, BROADCAST_LINK_TYPE_FA, summarizeAudience, type BroadcastAudienceType } from "@shared/broadcast-core";

/**
 * GET    /api/admin/broadcasts/[id] — جزئیات + آمار (بیلد 021 بخش ۴.۲)
 * PATCH  /api/admin/broadcasts/[id] — ویرایش draft/scheduled
 * DELETE /api/admin/broadcasts/[id] — حذف draft
 */

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const guard = await requireAdmin("users.manage");
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const broadcast = await db.broadcastNotification.findUnique({
    where: { id },
    include: { creator: { select: { displayName: true } } },
  });
  if (!broadcast) {
    return NextResponse.json({ ok: false, error: "اعلان یافت نشد." }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    broadcast: {
      id: broadcast.id,
      title: broadcast.title,
      body: broadcast.body,
      imageUrl: broadcast.imageUrl,
      linkType: broadcast.linkType,
      linkTypeLabel: BROADCAST_LINK_TYPE_FA[broadcast.linkType as keyof typeof BROADCAST_LINK_TYPE_FA] ?? broadcast.linkType,
      linkTarget: broadcast.linkTarget,
      audienceType: broadcast.audienceType,
      audienceSummary: summarizeAudience(broadcast.audienceType as BroadcastAudienceType, parseAudiencePayload(broadcast.audiencePayload)),
      scheduledAt: broadcast.scheduledAt?.toISOString() ?? null,
      sentAt: broadcast.sentAt?.toISOString() ?? null,
      status: broadcast.status,
      recipientCount: broadcast.recipientCount,
      openedCount: broadcast.openedCount,
      clickedCount: broadcast.clickedCount,
      creatorName: broadcast.creator.displayName,
      createdAt: broadcast.createdAt.toISOString(),
    },
  });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const guard = await requireAdmin("users.manage");
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const broadcast = await db.broadcastNotification.findUnique({ where: { id } });
  if (!broadcast) {
    return NextResponse.json({ ok: false, error: "اعلان یافت نشد." }, { status: 404 });
  }
  if (broadcast.status !== "DRAFT" && broadcast.status !== "SCHEDULED") {
    return NextResponse.json(
      { ok: false, error: "فقط پیش‌نویس یا اعلان زمان‌دار قابل ویرایش است." },
      { status: 400 },
    );
  }

  let body: {
    title?: string;
    body?: string;
    imageUrl?: string | null;
    linkType?: string;
    linkTarget?: string | null;
    scheduledAt?: string | null;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const data: Record<string, unknown> = {};
  if (body.title !== undefined) {
    const title = body.title.trim();
    if (!title || title.length > BROADCAST_TITLE_MAX) {
      return NextResponse.json({ ok: false, error: `عنوان الزامی است و حداکثر ${BROADCAST_TITLE_MAX} کاراکتر.` }, { status: 400 });
    }
    data.title = title;
  }
  if (body.body !== undefined) {
    const text = body.body.trim();
    if (!text || text.length > BROADCAST_BODY_MAX) {
      return NextResponse.json({ ok: false, error: `متن الزامی است و حداکثر ${BROADCAST_BODY_MAX} کاراکتر.` }, { status: 400 });
    }
    data.body = text;
  }
  if (body.imageUrl !== undefined) data.imageUrl = body.imageUrl;
  if (body.linkType !== undefined) data.linkType = body.linkType;
  if (body.linkTarget !== undefined) data.linkTarget = body.linkTarget;
  if (body.scheduledAt !== undefined) {
    const scheduledAt = body.scheduledAt ? new Date(body.scheduledAt) : null;
    if (scheduledAt && Number.isNaN(scheduledAt.getTime())) {
      return NextResponse.json({ ok: false, error: "زمان‌بندی نامعتبر است." }, { status: 400 });
    }
    data.scheduledAt = scheduledAt && scheduledAt.getTime() > Date.now() ? scheduledAt : null;
    data.status = data.scheduledAt ? "SCHEDULED" : "DRAFT";
  }

  const updated = await db.broadcastNotification.update({ where: { id }, data });
  await auditBroadcast({ id: guard.user.id, displayName: guard.user.displayName, role: guard.user.role }, "BROADCAST_UPDATED", id, {
    title: updated.title,
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const guard = await requireAdmin("users.manage");
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const broadcast = await db.broadcastNotification.findUnique({ where: { id } });
  if (!broadcast) {
    return NextResponse.json({ ok: false, error: "اعلان یافت نشد." }, { status: 404 });
  }
  if (broadcast.status !== "DRAFT") {
    return NextResponse.json({ ok: false, error: "فقط پیش‌نویس قابل حذف است." }, { status: 400 });
  }

  await db.broadcastNotification.delete({ where: { id } });
  await auditBroadcast({ id: guard.user.id, displayName: guard.user.displayName, role: guard.user.role }, "BROADCAST_DELETED", id, {
    title: broadcast.title,
  });

  return NextResponse.json({ ok: true });
}
