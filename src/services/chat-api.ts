/**
 * سرویس کلاینت چت امن — بیلد ۰۱۸ (دستور مالک، بخش ۱.۳).
 * متصل به /api/chat/* — هر دو پلتفرم وب و موبایل همین قرارداد را مصرف می‌کنند.
 * هیچ داده تماسی از این سرویس خارج نمی‌شود؛ متن پیام‌ها همیشه پس از سانسور سرور است.
 */

export interface ChatThreadItem {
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

export interface ChatThreadDetail {
  id: string;
  orderId: string | null;
  peerRole: string;
  peerId: string;
  peerName: string;
  peerAvatar: string;
  customerName: string;
  status: string;
  unlocked: boolean;
  unreadCount: number;
}

export interface ChatMessageItem {
  id: string;
  senderId: string;
  senderRole: string;
  body: string | null;
  attachmentUrl: string | null;
  attachmentSizeKb: number | null;
  censorStatus: string;
  readAt: string | null;
  createdAt: string;
  mine: boolean;
}

export interface ChatThreadSettings {
  maxMessageLength: number;
  maxAttachmentKb: number;
  pollIntervalSeconds: number;
  censorActive: boolean;
  unlockOnEscrow: boolean;
}

export interface ChatThreadDetailResult {
  thread: ChatThreadDetail;
  settings: ChatThreadSettings;
  messages: ChatMessageItem[];
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    credentials: "same-origin",
  });

  const data = (await response.json().catch(() => null)) as (T & { ok?: boolean; error?: string }) | null;
  if (!response.ok || !data || data.ok === false) {
    const message = data && typeof data.error === "string" ? data.error : "خطای ارتباط با سرور. دوباره تلاش کنید.";
    throw new Error(message);
  }
  return data;
}

export const chatApi = {
  /** لیست گفتگوهای کاربر + تنظیمات چت (pollInterval برای هر دو پلتفرم) */
  async listThreads(): Promise<{ threads: ChatThreadItem[]; totalUnread: number; settings: ChatSettingsPublic }> {
    return requestJson("/api/chat/threads");
  },

  /** ایجاد/بازگشت گفتگوی یکتا با یک نصاب/فروشگاه — دکمه «شروع گفتگو» */
  async openThread(peerRole: "INSTALLER" | "SHOP", peerId: string, orderId?: string | null): Promise<ChatThreadItem> {
    const result = await requestJson<{ thread: ChatThreadItem; created: boolean }>("/api/chat/threads", {
      method: "POST",
      body: JSON.stringify({ peerRole, peerId, orderId: orderId ?? undefined }),
    });
    return result.thread;
  },

  /** پیام‌های گفتگو — paginated با cursor «before» */
  async getThread(threadId: string, before?: string | null): Promise<ChatThreadDetailResult> {
    const query = before ? `?before=${encodeURIComponent(before)}&limit=40` : "?limit=40";
    return requestJson(`/api/chat/threads/${encodeURIComponent(threadId)}${query}`);
  },

  /** ارسال پیام متنی */
  async sendMessage(
    threadId: string,
    body: string,
  ): Promise<{ message: ChatMessageItem; censor: { wasCensored: boolean; warning: string | null }; unlocked: boolean }> {
    return requestJson(`/api/chat/threads/${encodeURIComponent(threadId)}/messages`, {
      method: "POST",
      body: JSON.stringify({ body }),
    });
  },

  /** ارسال پیام عکس (فشرده‌ساز ۲۰۰KB مشترک قبلاً سمت کلاینت اجرا شده) */
  async sendAttachment(
    threadId: string,
    attachmentUrl: string,
    body?: string,
  ): Promise<{ message: ChatMessageItem; sizeKb: number }> {
    return requestJson(`/api/chat/threads/${encodeURIComponent(threadId)}/attachments`, {
      method: "POST",
      body: JSON.stringify({ attachmentUrl, body: body ?? "" }),
    });
  },

  /** علامت‌گذاری «دیده‌شده» */
  async markRead(threadId: string): Promise<void> {
    await requestJson(`/api/chat/threads/${encodeURIComponent(threadId)}/read`, { method: "POST" });
  },
};

/** تنظیمات عمومی چت در لیست گفتگوها */
export interface ChatSettingsPublic {
  chatEnabled: boolean;
  censorEnabled: boolean;
  censorWarningThreshold: number;
  unlockOnEscrow: boolean;
  maxMessageLength: number;
  maxAttachmentKb: number;
  pollIntervalSeconds: number;
}
