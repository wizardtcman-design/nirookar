/**
 * کلاینت تبلیغات موبایل — بیلد 028 (S2/S6 همگام با وب).
 *
 * - deviceId پایدار در AsyncStorage؛ هش یک‌طرفه روی سرور انجام می‌شود.
 * - صف رویداد ایمپرشن/کلیک با batch هر ۴ ثانیه (حداکثر ۱۵۰ رویداد/درخواست).
 * - ایدمپوتنسی سشن ۶۰ ثانیه‌ای برای ایمپرشن (هم‌ساخت وب).
 */

import AsyncStorage from "@react-native-async-storage/async-storage";

import { apiGet, apiPost } from "./lib/api-client";

const DEVICE_KEY = "nirookar_device_id";

let deviceIdValue = "";
let initialized = false;

/** deviceId آنونیم پایدار — یک‌بار در هر اجرا مقدار می‌گیرد */
export async function ensureDeviceId(): Promise<string> {
  if (initialized && deviceIdValue) return deviceIdValue;
  try {
    const stored = await AsyncStorage.getItem(DEVICE_KEY);
    if (stored) {
      deviceIdValue = stored;
    } else {
      deviceIdValue = Math.random().toString(36).slice(2) + Date.now().toString(36);
      await AsyncStorage.setItem(DEVICE_KEY, deviceIdValue);
    }
  } catch {
    deviceIdValue = Math.random().toString(36).slice(2);
  }
  initialized = true;
  return deviceIdValue;
}

export function getDeviceId(): string {
  return deviceIdValue;
}

/* ─────────── صف رویداد ─────────── */

type PendingEvent = { campaignId: string; eventType: "IMPRESSION" | "CLICK" };
let pendingEvents: PendingEvent[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;

/** ثبت رویداد در صف — ارسال دسته‌ای */
export function queueAdEvent(campaignId: string, eventType: "IMPRESSION" | "CLICK"): void {
  pendingEvents.push({ campaignId, eventType });
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    const events = pendingEvents;
    pendingEvents = [];
    if (events.length === 0) return;
    void apiPost(`/api/ads/events?deviceId=${encodeURIComponent(getDeviceId())}`, {
      events: events.slice(0, 150),
    }).catch(() => undefined);
  }, 4000);
}

/** ایدمپوتنسی سشن — کمپین‌های ثبت‌شده در ۶۰ ثانیهٔ گذشته دوباره ثبت نمی‌شوند */
const impressionSentAt = new Map<string, number>();
const IMPRESSION_DEDUPE_MS = 60_000;

/** ایمپرشن اسلاید فعال پس از حداقل یک ثانیه در دید */
export function trackAdImpression(campaignId: string): void {
  const now = Date.now();
  const last = impressionSentAt.get(campaignId);
  if (last && now - last < IMPRESSION_DEDUPE_MS) return;
  impressionSentAt.set(campaignId, now);
  queueAdEvent(campaignId, "IMPRESSION");
}

/** کلیک روی اسلاید */
export function trackAdClick(campaignId: string): void {
  queueAdEvent(campaignId, "CLICK");
}

/* ─────────── انواع اسلاید ─────────── */

export interface AdSlide {
  kind: "CAMPAIGN" | "LEGACY" | "INTRODUCE";
  id: string;
  campaignId: string | null;
  title: string;
  subtitle: string | null;
  imageUrl: string;
  linkType: string;
  linkTarget: string | null;
  isAd: boolean;
  campaignIdForAdmin: string | null;
}

export interface HomeSliderResponse {
  ok: boolean;
  source: "CAMPAIGN" | "LEGACY";
  autoplaySeconds: number;
  aspectRatio: string;
  adsEnabled: boolean;
  slides: AdSlide[];
}

/** بارگیری اسلایدهای اسلایدر خانه — با fallback بنر legacy داخل API */
export async function fetchHomeSliderAds(): Promise<HomeSliderResponse | null> {
  try {
    const deviceId = await ensureDeviceId();
    const data = await apiGet<HomeSliderResponse>(`/api/ads/home-slider?deviceId=${encodeURIComponent(deviceId)}`);
    return data.ok ? data : null;
  } catch {
    return null;
  }
}
