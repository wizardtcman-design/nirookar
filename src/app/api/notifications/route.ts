import { NextResponse } from "next/server";
import { NOTIFICATION_TYPE_FA, type NotificationType } from "@shared/order-core";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import { fireDueScheduledBroadcasts } from "@/server/broadcasts";
import { flushPendingPush, sweepIdlePushTokens, purgeOldAdEvents } from "@/server/push";

/**
 * GET /api/notifications — اعلان‌های درون‌برنامه‌ای (بیلد 017 — بخش ۱۳).
 * بیلد 021:
 *  - lazy cron: هر فراخوانی اول broadcastهای زمان‌دار سررسیده را ارسال می‌کند.
 *  - فیلدهای جدید broadcastId/imageUrl/linkType/linkTarget خوانده می‌شوند.
 *  - polling موبایل هر ۳۰ ثانیه.
 * بیلد 028 (S8/S10):
 *  - flushPendingPush در ابتدای مسیر (الگوی lazy cron — صف پوش داخلی DB).
 *  - فیلتر دسته (category) + فیلدهای category/deepLink/pushStatus.
 *  - lazy sweep توکن‌های بی‌فعالیت و رویدادهای قدیمی تبلیغات.
 */
export async function GET(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }

  // lazy cron اعلان گروهی — بدون cron خارجی (الگوی auto-approve)
  await fireDueScheduledBroadcasts().catch(() => undefined);
  // بیلد 028 — flush صف پوش + sweepهای دوره‌ای (بی‌صدا؛ هرگز جریان اصلی نمی‌شکند)
  await flushPendingPush().catch(() => undefined);
  await sweepIdlePushTokens().catch(() => undefined);
  await purgeOldAdEvents().catch(() => undefined);

  const url = new URL(request.url);
  const unreadOnly = url.searchParams.get("unread") === "1";
  const category = url.searchParams.get("category") ?? "";
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") ?? 30)));

  const where: Record<string, unknown> = { userId: session.id };
  if (unreadOnly) where.isRead = false;
  if (category && category !== "ALL") where.category = category;

  const [items, unreadCount] = await Promise.all([
    db.notification.findMany({
      where: where as never,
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
      // ── بیلد 028 — فیلدهای پوش ──
      category: item.category,
      deepLink: item.deepLink,
      pushStatus: item.pushStatus,
      isRead: item.isRead,
      createdAt: item.createdAt.toISOString(),
    })),
  });
}
