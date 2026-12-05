import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";

/**
 * چت امن — بیلد ۰۱۸ (دستور مالک، بخش ۱.۳).
 * POST /api/chat/threads/[id]/read — علامت‌گذاری پیام‌های طرف مقابل به «دیده‌شده»
 * و صفر کردن شمارنده خوانده‌نشده خودِ کاربر.
 */

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }

  const { id } = await context.params;
  const thread = await db.chatThread.findUnique({ where: { id } });
  if (!thread) {
    return NextResponse.json({ ok: false, error: "گفتگو یافت نشد." }, { status: 404 });
  }

  const isCustomer = thread.customerId === session.id;
  const isPeer = thread.peerId === session.id;
  if (!isCustomer && !isPeer) {
    return NextResponse.json({ ok: false, error: "دسترسی به این گفتگو ندارید." }, { status: 403 });
  }

  const now = new Date();

  await db.$transaction([
    /* پیام‌های خوانده‌نشده طرف مقابل (که کاربر ندیده) → دیده‌شده */
    db.chatMessage.updateMany({
      where: {
        threadId: thread.id,
        readAt: null,
        senderId: { notIn: [session.id] },
        senderRole: { not: "SYSTEM" },
      },
      data: { readAt: now },
    }),
    db.chatThread.update({
      where: { id: thread.id },
      data: isCustomer ? { customerUnreadCount: 0 } : { peerUnreadCount: 0 },
    }),
  ]);

  return NextResponse.json({ ok: true });
}
