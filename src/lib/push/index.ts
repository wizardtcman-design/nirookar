/**
 * انتخاب آداپتر پوش بر اساس PlatformSettings.pushProvider (S8 index.ts).
 *
 * قوانین خاموشی محترمانه:
 *  - push.pushEnabled=false → NOOP
 *  - pushProvider=EXPO ولی google-services.json موجود نیست → NOOP با پیام
 *    روشن «FCM پیکربندی نشده» در لاگ؛ /api/push/status هم همین را می‌دهد.
 *  - CUSTOM → فعلاً NOOP (بدون پیکربندی مشخص — رزرو گام بعدی)
 */

import type { PlatformSettings } from "@shared/platform-settings";

import { ExpoPushAdapter, isFcmConfigured } from "./expo";
import { NoopPushAdapter } from "./noop";
import { SandboxPushAdapter } from "./sandbox";
import type { PushAdapter } from "./types";

export { buildPushPayload } from "./types";
export type { PushAdapter, PushReceiptSummary } from "./types";
export { checkExpoReceipts } from "./receipts";
export { isFcmConfigured } from "./expo";

export function resolvePushAdapter(settings: PlatformSettings): PushAdapter {
  if (!settings.push.pushEnabled) {
    return new NoopPushAdapter("پوش از تنظیمات ادمین خاموش است (notifications.pushEnabled=false)");
  }
  switch (settings.pushProvider) {
    case "EXPO": {
      if (!isFcmConfigured()) {
        return new NoopPushAdapter("FCM پیکربندی نشده");
      }
      return new ExpoPushAdapter(settings.push.batchSize);
    }
    case "SANDBOX":
      return new SandboxPushAdapter();
    case "CUSTOM":
      return new NoopPushAdapter("ارائه‌دهندهٔ سفارشی پیکربندی نشده است");
    case "NOOP":
    default:
      return new NoopPushAdapter("ارائه‌دهندهٔ پوش NOOP است");
  }
}

/** وضعیت پوش برای /api/push/status */
export function pushStatusFor(settings: PlatformSettings): { ready: boolean; reason?: string; provider: string } {
  const adapter = resolvePushAdapter(settings);
  return { ready: adapter.ready, reason: adapter.readyReason, provider: adapter.id };
}
