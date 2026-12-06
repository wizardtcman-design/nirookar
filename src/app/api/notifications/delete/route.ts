/**
 * POST /api/notifications/delete — حذف تکی و گروهی اعلان — بیلد 028 (S10).
 * فقط اعلان‌های خود کاربر حذف می‌شوند؛ حذف دیگران 403.
 */

import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";

interface DeleteBody {
  ids?: string[];
}

export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as DeleteBody | null;
  const ids = (body?.ids ?? []).map(String).slice(0, 200);
  if (ids.length === 0) {
    return NextResponse.json({ ok: false, error: "شناسه اعلان الزامی است." }, { status: 400 });
  }

  const result = await db.notification.deleteMany({
    where: { id: { in: ids }, userId: session.id },
  });

  const unreadCount = await db.notification.count({ where: { userId: session.id, isRead: false } });
  return NextResponse.json({ ok: true, deleted: result.count, unreadCount });
}
