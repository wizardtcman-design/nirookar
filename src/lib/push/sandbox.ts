/**
 * آداپتر SANDBOX — ثبت لاگ بدون ارسال واقعی (S8 سند مادر).
 * برای تست جریان صف/رسید بدون توکن واقعی — همیشه ok می‌دهد.
 */

import type { PushPayload, PushProviderId, PushTokenSendResult } from "@shared/push-core";

import type { PushAdapter } from "./types";

export class SandboxPushAdapter implements PushAdapter {
  readonly id: PushProviderId = "SANDBOX";
  readonly ready = true;
  readonly readyReason?: string = undefined;

  async send(tokens: string[], payload: PushPayload): Promise<PushTokenSendResult[]> {
    console.log(
      `[push] SANDBOX — ${tokens.length} توکن | title="${payload.title}" | category=${payload.data.category} | deepLink=${payload.data.deepLink}`,
    );
    return tokens.map((token) => ({ token, ok: true, receiptId: `SBX-${Date.now().toString(36)}-${token.slice(0, 8)}` }));
  }
}
