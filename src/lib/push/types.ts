/**
 * لایهٔ پوش — بیلد 028 (S8 سند مادر): قراردادها و ساخت payload.
 * هیچ کتابخانهٔ سروری پوش مجاز نیست؛ فقط fetch به Expo Push API.
 */

import type { PushCategory, PushPayload, PushProviderId, PushTokenSendResult } from "@shared/push-core";

/** قرارداد آداپتر پوش — انتخاب در index.ts بر اساس PlatformSettings.pushProvider */
export interface PushAdapter {
  readonly id: PushProviderId;
  /** آیا آمادهٔ ارسال واقعی است (EXPO بدون FCM → false) */
  readonly ready: boolean;
  /** دلیل عدم آمادگی — برای /api/push/status و لاگ */
  readonly readyReason?: string;
  send(tokens: string[], payload: PushPayload): Promise<PushTokenSendResult[]>;
}

/** ساخت payload پوش از محتوای اعلان — متن ملایم و کوتاه؛ بدون داده حساس (S15) */
export function buildPushPayload(input: {
  title: string;
  body: string;
  deepLink?: string | null;
  category: string;
  notificationId?: string;
  ttlSeconds: number;
  maxTitleLength: number;
  maxBodyLength: number;
}): PushPayload {
  const category = (["SYSTEM", "ORDER", "CHAT", "PROMO", "SECURITY", "TRANSPORT"].includes(input.category)
    ? input.category
    : "SYSTEM") as PushCategory;
  return {
    title: String(input.title ?? "").slice(0, Math.max(1, input.maxTitleLength)),
    body: String(input.body ?? "").slice(0, Math.max(1, input.maxBodyLength)),
    data: {
      deepLink: input.deepLink ?? "nirookar://notification/list",
      category,
      notificationId: input.notificationId,
    },
    ttlSeconds: input.ttlSeconds,
  };
}

/** نتیجهٔ بررسی رسیدهای اکسپو — S8 receipts */
export interface PushReceiptSummary {
  checked: number;
  ok: number;
  failed: number;
  details: Array<{ receiptId: string; ok: boolean; error?: string; token?: string }>;
}
