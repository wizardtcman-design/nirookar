import { db } from "@/lib/db";
import {
  censorChatMessage,
  isCensoredStatus,
  type CensorResult,
  type ChatSettings,
} from "@shared/censor";
import { NOTIFICATION_TYPE_FA } from "@shared/order-core";
import { loadPlatformSettings } from "./installer-view";
import { writeAudit } from "./audit";
import { notifyWithPush } from "./push";

/**
 * سرور چت امن — بیلد 018 (دستور مالک، بخش ۱).
 *
 * قواعد یک‌جا:
 * - سانسور پیش از ذخیره: متن اصلی هرگز در DB قابل‌خواندن برای طرف مقابل نمی‌ماند؛
 *   فقط censorMeta (پیش‌نمایش محدود) برای ادمین ذخیره می‌شود.
 * - حالت آزاد: thread.unlockedAt (پرداخت امانی HELD/RELEASED روی سفارش مرتبط) —
 *   computed-on-read: هر خواندن thread، اگر unlockOnEscrow روشن باشد و امانی
 *   سفارش HELD/RELEASED شده باشد، unlockedAt یک‌بار ست می‌شود.
 * - هیچ پیامی ویرایش/حذف نمی‌شود (Append-Only).
 * - اعلان CHAT_MESSAGE برای طرف مقابل با هر پیام جدید.
 */

export interface ChatSessionInfo {
  id: string;
  role: string;
  displayName: string;
  isAdmin: boolean;
}

/** خواندن تنظیمات چت از PlatformSettings — صفر هاردکد */
export async function getChatSettings(): Promise<ChatSettings> {
  const settings = await loadPlatformSettings();
  return settings.chat;
}

/**
 * همگام‌سازی حالت آزاد گفتگو — computed-on-read (بدون cron).
 * اگر unlockOnEscrow روشن باشد و سفارش مرتبط امانی HELD/RELEASED داشته باشد،
 * unlockedAt ست می‌شود (یک‌بار برای همیشه؛ برگشت‌پذیر نیست طبق قانون امانی).
 */
export async function syncThreadUnlock(thread: {
  id: string;
  orderId: string | null;
  unlockedAt: Date | null;
}): Promise<boolean> {
  if (thread.unlockedAt) return true;
  if (!thread.orderId) return false;
  const settings = await getChatSettings();
  if (!settings.unlockOnEscrow) return false;
  const order = await db.order.findUnique({
    where: { id: thread.orderId },
    select: { escrowStatus: true },
  });
  if (!order) return false;
  const unlocked = order.escrowStatus === "HELD" || order.escrowStatus === "RELEASED";
  if (!unlocked) return false;
  await db.chatThread.update({
    where: { id: thread.id },
    data: { unlockedAt: new Date() },
  });
  thread.unlockedAt = new Date();
  return true;
}

/** آیا سانسور برای این گفتگو فعال است؟ (حالت آزاد امانی + سوئیچ ادمین) */
export async function isCensorActiveForThread(thread: {
  id: string;
  orderId: string | null;
  unlockedAt: Date | null;
}): Promise<boolean> {
  const settings = await getChatSettings();
  if (!settings.censorEnabled) return false;
  if (settings.unlockOnEscrow) {
    const unlocked = await syncThreadUnlock(thread);
    if (unlocked) return false;
  }
  return true;
}

/** اجرای سانسور با تنظیمات زنده */
export async function runCensor(rawBody: string, censorActive: boolean): Promise<CensorResult & { maxLength: number }> {
  const settings = await getChatSettings();
  return {
    ...censorChatMessage(rawBody, {
      maxBodyLength: settings.maxMessageLength,
      enabled: censorActive,
    }),
    maxLength: settings.maxMessageLength,
  };
}

/** نام نمایشی طرف مقابل — نصاب (پروفایل) یا فروشگاه (نام فروشگاه) */
export async function getPeerDisplayName(peerRole: string, peerId: string): Promise<string> {
  if (peerRole === "SHOP") {
    const shop = await db.shopProfile.findUnique({ where: { userId: peerId }, select: { shopName: true } });
    return shop?.shopName ?? "فروشگاه";
  }
  const installer = await db.installerProfile.findUnique({ where: { userId: peerId }, select: { fullName: true } });
  return installer?.fullName ?? "نصاب";
}

/** آواتار ایموجی طرف مقابل */
export function peerAvatarEmoji(peerRole: string): string {
  return peerRole === "SHOP" ? "🏪" : "👷";
}

/** ساخت/بازگرداندن گفتگوی یکتا بین مشتری و طرف مقابل */
export async function getOrCreateThread(input: {
  customerId: string;
  peerRole: "INSTALLER" | "SHOP";
  peerId: string;
  orderId?: string | null;
}) {
  const existing = await db.chatThread.findUnique({
    where: {
      customerId_peerRole_peerId: {
        customerId: input.customerId,
        peerRole: input.peerRole,
        peerId: input.peerId,
      },
    },
  });
  if (existing) {
    /* اگر گفتگو بدون سفارش بوده و حالا سفارش داده شده، پیوند سفارش را کامل می‌کنیم */
    if (!existing.orderId && input.orderId) {
      const updated = await db.chatThread.update({
        where: { id: existing.id },
        data: { orderId: input.orderId },
      });
      await syncThreadUnlock(updated);
      return { ...updated, created: false as const };
    }
    await syncThreadUnlock(existing);
    return { ...existing, created: false as const };
  }

  const created = await db.chatThread.create({
    data: {
      customerId: input.customerId,
      peerRole: input.peerRole,
      peerId: input.peerId,
      orderId: input.orderId ?? null,
    },
  });
  await syncThreadUnlock(created);
  return { ...created, created: true as const };
}

/** پیام سیستمی در گفتگو (Sansور/آزادسازی/...) — فرستنده SYSTEM */
export async function appendSystemMessage(threadId: string, body: string): Promise<void> {
  await db.chatMessage.create({
    data: {
      threadId,
      senderId: "system",
      senderRole: "SYSTEM",
      body,
      censorStatus: "CLEAN",
    },
  });
  await db.chatThread.update({
    where: { id: threadId },
    data: { lastMessageAt: new Date() },
  });
}

/** اعلان درون‌برنامه‌ای + پوش پیام جدید — بیلد 028 (S13): تابع مشترک notifyWithPush */
export async function notifyChatMessage(input: {
  threadId: string;
  orderId: string | null;
  recipientId: string;
  recipientRole: string;
  senderName: string;
  preview: string;
}): Promise<void> {
  const fa = NOTIFICATION_TYPE_FA.CHAT_MESSAGE;
  /* S13 — اگر گیرنده همین الان روی صفحهٔ همین thread است، پوش ارسال نشود */
  if (isRecipientOnThread(input.recipientId, input.threadId)) return;

  await notifyWithPush({
    userId: input.recipientId,
    role: input.recipientRole,
    type: "CHAT_MESSAGE",
    title: fa.title,
    body: `${input.senderName}: ${input.preview}`.slice(0, 300),
    relatedOrderId: input.orderId,
    category: "CHAT",
    deepLink: `nirookar://chat/thread/${input.threadId}`,
    threadKey: `nirookar://chat/thread/${input.threadId}`,
    transactional: true,
  });
}

/* ── بیلد 028 — حضور کلاینت در thread برای قطع پوش بی‌مورد (S13) ── */

interface ThreadPresence {
  threadId: string;
  at: number;
}

const threadPresence = new Map<string, ThreadPresence>();
const PRESENCE_TTL_MS = 20_000;

/** ثبت حضور — endpoint خواندن پیام‌ها فراخوانی می‌کند */
export function recordThreadPresence(userId: string, threadId: string): void {
  threadPresence.set(userId, { threadId, at: Date.now() });
  /* پاک‌سازی دوره‌ای */
  if (threadPresence.size > 5_000) {
    const now = Date.now();
    for (const [key, value] of threadPresence) {
      if (now - value.at > PRESENCE_TTL_MS) threadPresence.delete(key);
    }
  }
}

/** آیا گیرنده همین الان روی صفحهٔ همین thread است؟ */
function isRecipientOnThread(userId: string, threadId: string): boolean {
  const presence = threadPresence.get(userId);
  if (!presence) return false;
  if (Date.now() - presence.at > PRESENCE_TTL_MS) return false;
  return presence.threadId === threadId;
}

/**
 * شمارش پیام‌های سانسورشده این فرستنده در این گفتگو — برای آستانه هشدار
 * settings.chat.censorWarningThreshold (پیش‌فرض ۳).
 */
export async function countSenderCensoredInThread(threadId: string, senderId: string): Promise<number> {
  return db.chatMessage.count({
    where: { threadId, senderId, censorStatus: { not: "CLEAN" } },
  });
}

/** آیا این کاربر اجازه دسترسی به این گفتگو دارد؟ (دو طرف + ادمین فقط-خواندن) */
export async function canAccessThread(
  thread: { customerId: string; peerId: string },
  session: ChatSessionInfo,
): Promise<boolean> {
  return thread.customerId === session.id || thread.peerId === session.id;
}

/** ثبت Audit برای مشاهده ادمین — view only با ثبت (دستور مالک) */
export async function auditAdminThreadView(admin: ChatSessionInfo, threadId: string): Promise<void> {
  await writeAudit({
    actorId: admin.id,
    actorName: admin.displayName,
    actorRole: admin.role,
    action: "CHAT_THREAD_VIEWED",
    entityType: "ChatThread",
    entityId: threadId,
    details: { note: "مشاهده مدیریتی گفتگو (view only)" },
  });
}

/** خروجی وضعیت سانسور برای کلاینت */
export function isCensored(status: string): boolean {
  return isCensoredStatus(status);
}
