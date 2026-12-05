import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import { ingestEvent } from "@/server/telemetry";

/**
 * POST /api/notifications/read — علامت‌گذاری خوانده‌شده (تک یا همه).
 * بیلد 021:
 *  - برای اعلان‌های گروهی، openedCount روی BroadcastNotification به‌روز می‌شود
 *    (فقط اعلان‌هایی که «اولین بار» خوانده می‌شوند شمرده می‌شوند — نه دوباره).
 *  - رویداد NOTIFICATION_OPENED در Telemetry ثبت می‌شود.
 */
export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }

  let body: { ids?: string[]; all?: boolean };
  try {
    body = (await request.json()) as { ids?: string[]; all?: boolean };
  } catch {
    body = {};
  }

  // آماده‌سازی آمار باز شدن — قبل از علامت‌گذاری، اعلان‌های خوانده‌نشده را می‌شماریم
  const unreadBefore = body.all
    ? await db.notification.findMany({
        where: { userId: session.id, isRead: false, broadcastId: { not: null } },
        select: { broadcastId: true },
      })
    : await db.notification.findMany({
        where: {
          userId: session.id,
          isRead: false,
          id: { in: (body.ids ?? []).map(String).slice(0, 100) },
          broadcastId: { not: null },
        },
        select: { broadcastId: true },
      });

  // شمارش هر broadcast فقط یک‌بار
  const openedBroadcastIds = [...new Set(unreadBefore.map((n) => n.broadcastId).filter((v): v is string => Boolean(v)))];

  if (body.all) {
    await db.notification.updateMany({ where: { userId: session.id, isRead: false }, data: { isRead: true } });
    await trackOpened(session.id, session.role, openedBroadcastIds);
    return NextResponse.json({ ok: true, unreadCount: 0 });
  }

  const ids = Array.isArray(body.ids) ? body.ids.map(String).filter(Boolean).slice(0, 100) : [];
  if (ids.length === 0) {
    return NextResponse.json({ ok: false, error: "شناسه اعلان یا all الزامی است." }, { status: 400 });
  }

  await db.notification.updateMany({ where: { userId: session.id, id: { in: ids } }, data: { isRead: true } });
  await trackOpened(session.id, session.role, openedBroadcastIds);
  const unreadCount = await db.notification.count({ where: { userId: session.id, isRead: false } });
  return NextResponse.json({ ok: true, unreadCount });
}

/** openedCount += 1 برای هر broadcast + رویداد Telemetry */
async function trackOpened(userId: string, role: string, broadcastIds: string[]): Promise<void> {
  for (const broadcastId of broadcastIds) {
    await db.broadcastNotification.update({ where: { id: broadcastId }, data: { openedCount: { increment: 1 } } }).catch(() => undefined);
  }
  if (broadcastIds.length > 0) {
    await ingestEvent(
      {
        eventType: "NOTIFICATION_OPENED",
        metadata: { count: broadcastIds.length },
        platform: "WEB",
      },
      { id: userId, role: role.toUpperCase() },
    ).catch(() => undefined);
  }
}
