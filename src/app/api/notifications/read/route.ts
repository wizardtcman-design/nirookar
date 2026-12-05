import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";

/** POST /api/notifications/read — علامت‌گذاری خوانده‌شده (تک یا همه) */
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

  if (body.all) {
    await db.notification.updateMany({ where: { userId: session.id, isRead: false }, data: { isRead: true } });
    return NextResponse.json({ ok: true, unreadCount: 0 });
  }

  const ids = Array.isArray(body.ids) ? body.ids.map(String).filter(Boolean).slice(0, 100) : [];
  if (ids.length === 0) {
    return NextResponse.json({ ok: false, error: "شناسه اعلان یا all الزامی است." }, { status: 400 });
  }

  await db.notification.updateMany({ where: { userId: session.id, id: { in: ids } }, data: { isRead: true } });
  const unreadCount = await db.notification.count({ where: { userId: session.id, isRead: false } });
  return NextResponse.json({ ok: true, unreadCount });
}
