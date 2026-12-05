import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser, isAdminRole } from "@/server/session";
import {
  getChatSettings,
  getOrCreateThread,
  getPeerDisplayName,
  peerAvatarEmoji,
  syncThreadUnlock,
} from "@/server/chat";
import type { ChatThread } from "@prisma/client";

/**
 * چت امن — بیلد ۰۱۸ (دستور مالک، بخش ۱.۳).
 * GET  /api/chat/threads — لیست گفتگوهای کاربر (مشتری یا طرف مقابل)
 * POST /api/chat/threads — ایجاد/بازگشت گفتگوی یکتا با { peerRole, peerId, orderId? }
 */

/** خروجی لیست گفتگو برای کلاینت — وب و موبایل یکی */
export interface ChatThreadListItem {
  id: string;
  orderId: string | null;
  peerRole: "INSTALLER" | "SHOP";
  peerId: string;
  peerName: string;
  peerAvatar: string;
  status: string;
  unlocked: boolean;
  lastMessagePreview: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
  createdAt: string;
}

async function serializeThread(
  thread: ChatThread & { messages?: { body: string | null; attachmentUrl: string | null; censorStatus: string; createdAt: Date; senderId: string; senderRole: string }[] },
  viewerId: string,
  viewerRole: string,
): Promise<ChatThreadListItem> {
  const isCustomer = viewerRole === "customer";
  const unreadCount = isCustomer ? thread.customerUnreadCount : thread.peerUnreadCount;
  const peerName = await getPeerDisplayName(thread.peerRole, thread.peerId);
  const lastMessage = thread.messages?.[0];
  const preview = lastMessage
    ? lastMessage.attachmentUrl && !lastMessage.body
      ? "📷 عکس"
      : (lastMessage.body ?? "")
    : null;

  return {
    id: thread.id,
    orderId: thread.orderId,
    peerRole: thread.peerRole as "INSTALLER" | "SHOP",
    peerId: thread.peerId,
    peerName,
    peerAvatar: peerAvatarEmoji(thread.peerRole),
    status: thread.status,
    unlocked: Boolean(thread.unlockedAt),
    lastMessagePreview: preview,
    lastMessageAt: thread.lastMessageAt?.toISOString() ?? null,
    unreadCount,
    createdAt: thread.createdAt.toISOString(),
  };
}

export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (isAdminRole(session.role)) {
    return NextResponse.json({ ok: false, error: "لیست گفتگوها فقط برای حساب‌های مشتری/نصاب/فروشگاه است." }, { status: 403 });
  }

  const settings = await getChatSettings();

  /* گفتگوهایی که کاربر در آن‌ها مشتری است یا طرف مقابل */
  const where =
    session.role === "customer"
      ? { customerId: session.id }
      : { peerRole: session.role === "installer" ? "INSTALLER" : "SHOP", peerId: session.id };

  const threads = await db.chatThread.findMany({
    where,
    orderBy: { lastMessageAt: "desc" },
    include: {
      messages: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });

  /* همگام‌سازی حالت آزاد امانی (computed-on-read) */
  for (const thread of threads) {
    await syncThreadUnlock(thread);
  }

  const items = await Promise.all(threads.map((thread) => serializeThread(thread, session.id, session.role)));

  const totalUnread = items.reduce((sum, item) => sum + item.unreadCount, 0);
  return NextResponse.json({ ok: true, threads: items, totalUnread, settings });
}

export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }

  let body: { peerRole?: string; peerId?: string; orderId?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const settings = await getChatSettings();
  if (!settings.chatEnabled) {
    return NextResponse.json({ ok: false, error: "چت پلتفرم در حال حاضر توسط مدیریت خاموش است." }, { status: 409 });
  }

  const peerRole = body.peerRole === "SHOP" ? "SHOP" : body.peerRole === "INSTALLER" ? "INSTALLER" : null;
  const peerId = typeof body.peerId === "string" ? body.peerId.trim() : "";
  if (!peerRole || !peerId) {
    return NextResponse.json({ ok: false, error: "طرف مقابل گفتگو مشخص نیست." }, { status: 400 });
  }

  /* فقط مشتری گفتگو را شروع می‌کند؛ نصاب/فروشگاه پیام را در همان گفتگو می‌بیند */
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "شروع گفتگوی جدید فقط از حساب مشتری فعال است." }, { status: 403 });
  }

  /* اعتبارسنجی طرف مقابل — باید نصاب/فروشگاه واقعی باشد */
  if (peerRole === "INSTALLER") {
    const peer = await db.installerProfile.findUnique({ where: { userId: peerId }, select: { userId: true, fullName: true } });
    if (!peer) return NextResponse.json({ ok: false, error: "نصاب مورد نظر یافت نشد." }, { status: 404 });
  } else {
    const peer = await db.shopProfile.findUnique({ where: { userId: peerId }, select: { userId: true, shopName: true } });
    if (!peer) return NextResponse.json({ ok: false, error: "فروشگاه مورد نظر یافت نشد." }, { status: 404 });
  }

  /* اگر سفارش داده شده، پیوند بزنیم */
  let orderId: string | null = null;
  if (typeof body.orderId === "string" && body.orderId) {
    const order = await db.order.findFirst({
      where: { id: body.orderId, customerId: session.id },
      select: { id: true, installerId: true },
    });
    if (!order) return NextResponse.json({ ok: false, error: "سفارش مورد نظر یافت نشد." }, { status: 404 });
    orderId = order.id;
    /* گفتگوی با نصاب دیگر — سفارش پیوند نمی‌شود تا امانی فرد غریبه قفل را باز نکند */
    if (peerRole === "INSTALLER" && order.installerId && order.installerId !== peerId) {
      orderId = null;
    }
  }

  const thread = await getOrCreateThread({
    customerId: session.id,
    peerRole,
    peerId,
    orderId,
  });

  const serialized = await serializeThread(
    await db.chatThread.findUniqueOrThrow({
      where: { id: thread.id },
      include: { messages: { orderBy: { createdAt: "desc" }, take: 1 } },
    }),
    session.id,
    session.role,
  );

  return NextResponse.json({ ok: true, thread: serialized, created: thread.created });
}
