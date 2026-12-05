import { NextResponse } from "next/server";
import { NOTIFICATION_TYPE_FA, type NotificationType } from "@shared/order-core";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import { fireDueScheduledBroadcasts } from "@/server/broadcasts";
import { ingestEvent } from "@/server/telemetry";

/**
 * GET /api/notifications — اعلان‌های درون‌برنامه‌ای (بیلد 017 — بخش ۱۳).
 * بیلد 021:
 *  - lazy cron: هر فراخوانی اول broadcastهای زمان‌دار سررسیده را ارسال می‌کند.
 *  - فیلدهای جدید broadcastId/imageUrl/linkType/linkTarget خوانده می‌شوند.
 *  - polling موبایل هر ۳۰ ثانیه.
 */
export async function GET(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }

  // lazy cron اعلان گروهی — بدون cron خارجی (الگوی auto-approve)
  await fireDueScheduledBroadcasts().catch(() => undefined);

  const url = new URL(request.url);
  const unreadOnly = url.searchParams.get("unread") === "1";
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") ?? 30)));

  const where: Record<string, unknown> = { userId: session.id };
  if (unreadOnly) where.isRead = false;

  const [items, unreadCount] = await Promise.all([
    db.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
    }),
    db.notification.count({ where: { userId: session.id, isRead: false } }),
  ]);

  return NextResponse.json({
    ok: true,
    unreadCount,
    notifications: items.map((item) => ({
      id: item.id,
      type: item.type,
      typeLabel: NOTIFICATION_TYPE_FA[item.type as NotificationType]?.title ?? (item.type === "BROADCAST" ? "اعلان پلتفرم" : item.type),
      emoji: NOTIFICATION_TYPE_FA[item.type as NotificationType]?.emoji ?? (item.type === "BROADCAST" ? "📨" : "🔔"),
      title: item.title,
      body: item.body,
      relatedOrderId: item.relatedOrderId,
      // ── بیلد 021 — فیلدهای اعلان گروهی ──
      broadcastId: item.broadcastId,
      imageUrl: item.imageUrl,
      linkType: item.linkType,
      linkTarget: item.linkTarget,
      isRead: item.isRead,
      createdAt: item.createdAt.toISOString(),
    })),
  });
}
