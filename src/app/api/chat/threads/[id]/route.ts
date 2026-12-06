import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser, isAdminRole } from "@/server/session";
import {
  auditAdminThreadView,
  getChatSettings,
  getPeerDisplayName,
  peerAvatarEmoji,
  recordThreadPresence,
  syncThreadUnlock,
} from "@/server/chat";

/**
 * چت امن — بیلد ۰۱۸ (دستور مالک، بخش ۱.۳).
 * GET /api/chat/threads/[id] — پیام‌های گفتگو (paginated، فقط دو طرف؛
 * ادمین view only با ثبت در Audit Log).
 */

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }

  const { id } = await context.params;
  const thread = await db.chatThread.findUnique({ where: { id } });
  if (!thread) {
    return NextResponse.json({ ok: false, error: "گفتگو یافت نشد." }, { status: 404 });
  }

  const isParty = thread.customerId === session.id || thread.peerId === session.id;
  const adminView = isAdminRole(session.role);
  if (!isParty && !adminView) {
    return NextResponse.json({ ok: false, error: "دسترسی به این گفتگو ندارید." }, { status: 403 });
  }
  if (adminView && !isParty) {
    /* ادمین همه را view only می‌بیند — با ثبت در Audit (دستور مالک) */
    await auditAdminThreadView(
      { id: session.id, role: session.role, displayName: session.displayName, isAdmin: true },
      thread.id,
    );
  }

  /* بیلد 028 — حضور در thread برای قطع پوش وقتی کاربر روی صفحه است (S13) */
  if (isParty) recordThreadPresence(session.id, thread.id);

  /* همگام‌سازی حالت آزاد امانی (computed-on-read) */
  const unlocked = await syncThreadUnlock(thread);
  const settings = await getChatSettings();

  const url = new URL(request.url);
  const limit = Math.min(100, Math.max(10, Number(url.searchParams.get("limit") ?? 40)));
  const beforeRaw = url.searchParams.get("before");
  const before = beforeRaw ? new Date(beforeRaw) : null;

  const messages = await db.chatMessage.findMany({
    where: {
      threadId: thread.id,
      ...(before && !Number.isNaN(before.getTime()) ? { createdAt: { lt: before } } : {}),
    },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  /* نام نمایشی طرف مقابل برای سرصفحه */
  const peerName = await getPeerDisplayName(thread.peerRole, thread.peerId);
  const customer = await db.user.findUnique({ where: { id: thread.customerId }, select: { displayName: true } });

  const isCustomerViewer = session.role === "customer" && thread.customerId === session.id;
  const myUnread = isCustomerViewer ? thread.customerUnreadCount : thread.peerUnreadCount;

  return NextResponse.json({
    ok: true,
    thread: {
      id: thread.id,
      orderId: thread.orderId,
      peerRole: thread.peerRole,
      peerId: thread.peerId,
      peerName,
      peerAvatar: peerAvatarEmoji(thread.peerRole),
      customerName: customer?.displayName ?? "مشتری",
      status: thread.status,
      unlocked: unlocked || Boolean(thread.unlockedAt),
      unreadCount: myUnread,
    },
    settings: {
      maxMessageLength: settings.maxMessageLength,
      maxAttachmentKb: settings.maxAttachmentKb,
      pollIntervalSeconds: settings.pollIntervalSeconds,
      censorActive: !thread.unlockedAt && settings.censorEnabled,
      unlockOnEscrow: settings.unlockOnEscrow,
    },
    messages: messages.map((message) => ({
      id: message.id,
      senderId: message.senderId,
      senderRole: message.senderRole,
      body: message.body,
      attachmentUrl: message.attachmentUrl,
      attachmentSizeKb: message.attachmentSizeKb,
      censorStatus: message.censorStatus,
      readAt: message.readAt?.toISOString() ?? null,
      createdAt: message.createdAt.toISOString(),
      mine:
        (message.senderRole === "CUSTOMER" && message.senderId === thread.customerId && isCustomerViewer) ||
        (message.senderId === session.id && message.senderRole !== "SYSTEM"),
    })),
  });
}
