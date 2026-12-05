import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

import { apiPost } from "./api-client";
import {
  TELEMETRY_BATCH_MAX,
  TELEMETRY_FLUSH_INTERVAL_MS,
  TELEMETRY_FLUSH_THRESHOLD,
  type AppEventType,
  type TelemetryEventInput,
} from "@shared/telemetry";
import { APP_BUILD, APP_VERSION } from "@shared/version-core";

/**
 * ماژول Telemetry اپ موبایل — بیلد 021 (دستور مالک بخش ۱.۳).
 *
 *  - trackEvent(type, metadata) رویداد را در صف محلی (AsyncStorage) می‌ریزد.
 *  - هر ۳۰ ثانیه یا وقتی صف به ۲۰ رسید → flush() با POST /api/telemetry/batch.
 *  - deviceId یکتا: UUID ذخیره‌شده در AsyncStorage (پایدار برای عمر نصب؛
 *    معیار DeviceInstall و «نصب جدید» — بدون وابستگی جدید برای حجم APK).
 *  - APP_LAUNCH در اولین mount (در app/_layout) + DeviceInstall سرور ساخته می‌شود.
 *  - APP_FOREGROUND / APP_BACKGROUND با AppState listener (در app/_layout).
 *  - خطاهای شبکه هرگز اپ را نمی‌شکنند — رویداد در صف می‌ماند و دوباره تلاش می‌شود.
 */

const QUEUE_KEY = "nirookar_telemetry_queue";
const DEVICE_ID_KEY = "nirookar_device_id";
const SESSION_ID_KEY = "nirookar_session_id";
const LAUNCHED_KEY = "nirookar_app_launch_sent";

const platform: TelemetryEventInput["platform"] =
  Platform.OS === "android" ? "ANDROID" : Platform.OS === "ios" ? "IOS" : "WEB";

/** شناسه یکتای دستگاه — UUID پایدار ذخیره‌شده در AsyncStorage (یک رکورد DeviceInstall = یک نصب) */
export async function getDeviceId(): Promise<string> {
  try {
    const saved = await AsyncStorage.getItem(DEVICE_ID_KEY);
    if (saved) return saved;
    const generated = `mobile-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    await AsyncStorage.setItem(DEVICE_ID_KEY, generated);
    return generated;
  } catch {
    return "mobile-unknown";
  }
}

/** شناسه سشن اجرای فعلی */
async function getSessionId(): Promise<string> {
  try {
    const saved = await AsyncStorage.getItem(SESSION_ID_KEY);
    if (saved) return saved;
    const generated = `session-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    await AsyncStorage.setItem(SESSION_ID_KEY, generated);
    return generated;
  } catch {
    return "session-unknown";
  }
}

interface QueuedEvent extends TelemetryEventInput {
  queuedAt: number;
}

/** خواندن صف از AsyncStorage — بدنه helper */
async function readQueue(): Promise<QueuedEvent[]> {
  try {
    const raw = await AsyncStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedEvent[]) : [];
  } catch {
    return [];
  }
}

async function writeQueue(queue: QueuedEvent[]): Promise<void> {
  try {
    // صف بیشینه ۱۵۰ رویداد — قدیمی‌ها دور ریخته می‌شوند (ضد انباشت بی‌پایان)
    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queue.slice(-150)));
  } catch {
    /* storage پر — بی‌صدا */
  }
}

/** ثبت رویداد در صف محلی — هرگز throw نمی‌کند */
export async function trackEvent(
  eventType: AppEventType,
  metadata?: Record<string, unknown>,
): Promise<void> {
  try {
    const [deviceId, sessionId] = await Promise.all([getDeviceId(), getSessionId()]);
    const queue = await readQueue();
    queue.push({
      eventType,
      metadata: metadata ?? {},
      deviceId,
      platform,
      appVersion: APP_VERSION,
      appBuild: APP_BUILD,
      sessionId,
      clientTimestamp: new Date().toISOString(),
      queuedAt: Date.now(),
    });
    await writeQueue(queue);
    if (queue.length >= TELEMETRY_FLUSH_THRESHOLD) {
      void flush();
    }
  } catch {
    /* Telemetry هرگز UX را نمی‌شکند */
  }
}

/** ارسال صف به /api/telemetry/batch — دسته‌های حداکثر ۵۰تایی */
export async function flush(): Promise<void> {
  try {
    const queue = await readQueue();
    if (queue.length === 0) return;

    let remaining = [...queue];
    while (remaining.length > 0) {
      const batch = remaining.slice(0, TELEMETRY_BATCH_MAX);
      remaining = remaining.slice(TELEMETRY_BATCH_MAX);
      try {
        await apiPost("/api/telemetry/batch", {
          events: batch.map(({ queuedAt: _queuedAt, ...event }) => event),
        });
      } catch {
        // خطای شبکه — رویدادهای این دسته به صف برمی‌گردند (اول لیست)
        remaining = [...batch, ...remaining];
        break;
      }
    }
    await writeQueue(remaining);
  } catch {
    /* بی‌صدا */
  }
}

/** آیا این اجرا اولین launch در این دستگاه است؟ (برای APP_LAUNCH یک‌باره) */
export async function shouldSendLaunch(): Promise<boolean> {
  try {
    const sent = await AsyncStorage.getItem(LAUNCHED_KEY);
    if (sent === "1") return false;
    await AsyncStorage.setItem(LAUNCHED_KEY, "1");
    return true;
  } catch {
    return true;
  }
}

/** راه‌اندازی flush دوره‌ای — یک‌بار در _layout صدا زده می‌شود؛ تابع پاک‌ساز را برمی‌گرداند */
export function startTelemetryTimer(): () => void {
  const timer = setInterval(() => void flush(), TELEMETRY_FLUSH_INTERVAL_MS);
  return () => clearInterval(timer);
}

/** SCREEN_VIEW برای هر صفحه (با useFocusEffect صدا زده می‌شود) */
export function trackScreenView(path: string): void {
  void trackEvent("SCREEN_VIEW", { path });
}
