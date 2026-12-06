/**
 * آداپتر EXPO — ارسال واقعی با fetch مستقیم به Expo Push API (S8 سند مادر).
 *
 * قوانین:
 *  - بدون SDK سروری؛ فقط https://exp.host/--/api/v2/push/send
 *  - batch حداکثر ۱۰۰ توکن در هر درخواست (notifications.batchSize از تنظیمات،
 *    سقف مطلق ۱۰۰ طبق مستندات اکسپو)
 *  - بدون FCM پیکربندی‌شده (google-services.json موجود نیست) → ready=false و
 *    پیام روشن «FCM پیکربندی نشده» — بیلد نباید به دلیل FCM بشکند.
 */

import type { PushPayload, PushProviderId, PushTokenSendResult } from "@shared/push-core";

import type { PushAdapter } from "./types";

const EXPO_SEND_URL = "https://exp.host/--/api/v2/push/send";
/** سقف مطلق توکن در هر درخواست اکسپو — مستندات رسمی */
const EXPO_MAX_BATCH = 100;

interface ExpoPushTicket {
  status: "ok" | "error";
  id?: string;
  message?: string;
  details?: { error?: string };
}

interface ExpoSendResponse {
  data?: ExpoPushTicket[];
  errors?: Array<{ message?: string }>;
}

/** بررسی وجود فایل google-services.json — شرط آمادگی پوش اندروید (S8) */
export function isFcmConfigured(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require("node:fs") as typeof import("node:fs");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require("node:path") as typeof import("node:path");
    const candidate = path.join(process.cwd(), "apps", "mobile", "google-services.json");
    return fs.existsSync(candidate);
  } catch {
    return false;
  }
}

export class ExpoPushAdapter implements PushAdapter {
  readonly id: PushProviderId = "EXPO";
  readonly ready: boolean;
  readonly readyReason?: string;
  private readonly batchSize: number;
  private readonly accessToken: string | null;

  constructor(batchSize: number) {
    this.batchSize = Math.min(EXPO_MAX_BATCH, Math.max(1, Math.round(batchSize) || EXPO_MAX_BATCH));
    this.accessToken = process.env.EXPO_ACCESS_TOKEN ?? null;
    this.ready = isFcmConfigured();
    this.readyReason = this.ready ? undefined : "FCM پیکربندی نشده";
    if (!this.ready) {
      console.log("[push] EXPO — google-services.json یافت نشد؛ پوش واقعی اندروید غیرفعال می‌ماند (خاموشی محترمانه).");
    }
  }

  async send(tokens: string[], payload: PushPayload): Promise<PushTokenSendResult[]> {
    const results: PushTokenSendResult[] = [];
    if (!this.ready) {
      return tokens.map((token) => ({ token, ok: true, error: "FCM پیکربندی نشده" }));
    }

    const messages = tokens.map((token) => ({
      to: token,
      title: payload.title,
      body: payload.body,
      data: payload.data,
      ttl: Math.max(60, Math.round(payload.ttlSeconds)),
      sound: "default" as const,
      priority: "normal" as const,
      channelId: "default",
    }));

    for (let offset = 0; offset < messages.length; offset += this.batchSize) {
      const batch = messages.slice(offset, offset + this.batchSize);
      try {
        const response = await fetch(EXPO_SEND_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(this.accessToken ? { Authorization: `Bearer ${this.accessToken}` } : {}),
          },
          body: JSON.stringify(batch),
        });
        if (!response.ok) {
          const errorText = await response.text().catch(() => "");
          for (const message of batch) {
            results.push({ token: message.to, ok: false, error: `HTTP ${response.status} ${errorText.slice(0, 120)}` });
          }
          continue;
        }
        const json = (await response.json()) as ExpoSendResponse;
        if (json.errors?.length) {
          for (const message of batch) {
            results.push({ token: message.to, ok: false, error: json.errors?.[0]?.message ?? "خطای اکسپو" });
          }
          continue;
        }
        (json.data ?? []).forEach((ticket, index) => {
          const token = batch[index]?.to ?? "";
          if (ticket.status === "ok" && ticket.id) {
            results.push({ token, ok: true, receiptId: ticket.id });
          } else {
            results.push({ token, ok: false, error: ticket.message ?? "خطای نامشخص اکسپو" });
          }
        });
      } catch (sendError) {
        const message = sendError instanceof Error ? sendError.message : "خطای شبکه در ارسال پوش";
        for (const item of batch) {
          results.push({ token: item.to, ok: false, error: message });
        }
      }
    }
    return results;
  }
}
