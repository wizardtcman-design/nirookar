/**
 * آداپتر NOOP — وقتی هیچ provider پیکربندی نشده یا FCM در دسترس نیست (S8).
 * هیچ ارسالی انجام نمی‌شود؛ نتیجهٔ موفق با پرچم noop برمی‌گرداند تا صف
 * داخلی گیر نکند و اعلان درون‌برنامه‌ای همیشه کار کند.
 */

import type { PushPayload, PushProviderId, PushTokenSendResult } from "@shared/push-core";

import type { PushAdapter } from "./types";

export class NoopPushAdapter implements PushAdapter {
  readonly id: PushProviderId = "NOOP";
  readonly ready = false;
  readonly readyReason: string;

  constructor(reason: string) {
    this.readyReason = reason;
  }

  async send(tokens: string[], _payload: PushPayload): Promise<PushTokenSendResult[]> {
    console.log(`[push] NOOP — ارسال واقعی غیرفعال (${this.readyReason}). ${tokens.length} توکن نادیده گرفته شد.`);
    return tokens.map((token) => ({ token, ok: true, error: "noop" }));
  }
}
