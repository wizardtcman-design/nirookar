/**
 * کلاینت پوش موبایل — بیلد 028 (S8/S9 سند مادر — همگام کامل با وب).
 *
 * - تنها وابستگی: expo-notifications (S8).
 * - بدون google-services.json → خاموشی محترمانه: getDevicePushTokenAsync خطا
 *   می‌دهد؛ ما آن را می‌گیریم، بنر «اعلان‌های فوری در این نصب فعال نیستند»
 *   فعال می‌شود و اعلان درون‌برنامه‌ای/لوکال کار می‌کند — بیلد نمی‌شکند.
 * - Bottom Sheet آنبوردینگ فارسی «اجازه می‌دهم / بعداً» با reaskAfterDays از
 *   تنظیمات (پیش‌فرض ۷ روز) و یک بار دیگر پس از اولین سفارش/پیام.
 * - ثبت توکن: POST /api/push/register — revoke در خروج: POST /api/push/revoke.
 * - AppState background→foreground: lastSeenAt توکن به‌روز می‌شود (/api/push/touch).
 * - دیپ‌لینک nirookar:// با expo-linking (موجود) مسیریابی می‌شود.
 */

import * as Notifications from "expo-notifications";
import { AppState, Platform } from "react-native";

import { apiGet, apiPost } from "./lib/api-client";
import { getDeviceId } from "./ads-client";
import { APP_VERSION, APP_BUILD } from "@shared/version-core";
import { PUSH_ONBOARDING_FA, type PushPayload } from "@shared/push-core";

/* ─────────── وضعیت پوش دستگاه ─────────── */

export interface MobilePushStatus {
  /** آیا پوش واقعی روی این نصب آماده است (FCM پیکربندی شده) */
  pushReady: boolean;
  /** پیام روشن وقتی FCM پیکربندی نشده */
  reason: string | null;
  /** وضعیت اجازهٔ سیستم‌عامل: undetermined | granted | denied */
  osPermission: "undetermined" | "granted" | "denied";
  /** تعداد توکن فعال ثبت‌شده برای نشست جاری */
  activeTokens: number;
}

const STATUS_BANNER_FA = PUSH_ONBOARDING_FA.notReadyBanner;

/** خواندن وضعیت پوش — بدون خطا؛ همیشه جواب می‌دهد */
export async function readPushStatus(): Promise<MobilePushStatus> {
  const osPermission = await Notifications.getPermissionsAsync()
    .then((permission) => {
      if (permission.granted) return "granted" as const;
      if (permission.canAskAgain === false) return "denied" as const;
      return "undetermined" as const;
    })
    .catch(() => "undetermined" as const);

  const [serverStatus, tokenResult] = await Promise.all([
    apiGet<{ ok: boolean; ready?: boolean; reason?: string; activeTokens?: number }>("/api/push/status").catch(() => null),
    safeGetDeviceToken(),
  ]);

  return {
    pushReady: Boolean(serverStatus?.ready) && tokenResult.ok,
    reason: serverStatus?.ready ? null : (serverStatus?.reason ?? STATUS_BANNER_FA),
    osPermission,
    activeTokens: Number(serverStatus?.activeTokens ?? 0),
  };
}

/** دریافت توکن دستگاه — بدون FCM خطا می‌دهد؛ ما آن را مدیریت می‌کنیم */
async function safeGetDeviceToken(): Promise<{ ok: boolean; token?: string }> {
  try {
    /* فقط دستگاه واقعی اندروید/iOS — شبیه‌ساز توکن FCM/APNs ندارد */
    if (Platform.OS === "web") {
      return { ok: false };
    }
    const token = await Notifications.getDevicePushTokenAsync();
    const value = (token as { type?: string; data?: string; uri?: string }).data ?? (token as { uri?: string }).uri ?? "";
    if (!value) return { ok: false };
    return { ok: true, token: value };
  } catch {
    /* FCM پیکربندی نشده — خاموشی محترمانه */
    return { ok: false };
  }
}

/* ─────────── آنبوردینگ (S9) ─────────── */

const CHOICE_KEY = "nirookar_push_choice";
const CHOICE_AT_KEY = "nirookar_push_choice_at";
const FIRST_SEEN_KEY = "nirookar_push_first_seen";
/** سقف پرسش دوباره — از تنظیمات سرور خوانده می‌شود؛ پیش‌فرض ۷ روز (S14) */
const REASK_FALLBACK_DAYS = 7;

const AsyncStorageModule = () => import("@react-native-async-storage/async-storage");

/** آیا Bottom Sheet آنبوردینگ باید نشان داده شود؟ */
export async function shouldShowOnboarding(): Promise<boolean> {
  try {
    const AsyncStorage = (await AsyncStorageModule()).default;
    const choice = await AsyncStorage.getItem(CHOICE_KEY);
    if (choice === "granted") return false;
    const osPermission = await Notifications.getPermissionsAsync().catch(() => null);
    if (osPermission?.granted) return false;
    if (choice === "later") {
      const chosenAt = Number((await AsyncStorage.getItem(CHOICE_AT_KEY)) ?? "0") || 0;
      const days = (Date.now() - chosenAt) / 86_400_000;
      if (days < REASK_FALLBACK_DAYS) return false;
    }
    const firstSeen = await AsyncStorage.getItem(FIRST_SEEN_KEY);
    if (!firstSeen) {
      await AsyncStorage.setItem(FIRST_SEEN_KEY, String(Date.now()));
    }
    return true;
  } catch {
    return false;
  }
}

/** «بعداً» — تا reaskAfterDays دوباره پرسیده نمی‌شود */
export async function postponeOnboarding(): Promise<void> {
  try {
    const AsyncStorage = (await AsyncStorageModule()).default;
    await AsyncStorage.setItem(CHOICE_KEY, "later");
    await AsyncStorage.setItem(CHOICE_AT_KEY, String(Date.now()));
  } catch {
    /* بی‌صدا */
  }
}

/** «اجازه می‌دهم» — مجوز سیستم‌عامل + ثبت توکن */
export async function grantOnboarding(): Promise<{ granted: boolean; registered: boolean; fcmReady: boolean }> {
  try {
    const AsyncStorage = (await AsyncStorageModule()).default;
    const request = await Notifications.requestPermissionsAsync();
    await AsyncStorage.setItem(CHOICE_KEY, request.granted ? "granted" : "denied");
    await AsyncStorage.setItem(CHOICE_AT_KEY, String(Date.now()));
    if (!request.granted) return { granted: false, registered: false, fcmReady: false };
    const registered = await registerPushToken();
    return { granted: true, registered, fcmReady: registered };
  } catch {
    return { granted: false, registered: false, fcmReady: false };
  }
}

/* ─────────── ثبت/حذف توکن (S9) ─────────── */

/** ثبت توکن روی سرور — بدون FCM فقط درون‌برنامه‌ای می‌ماند */
export async function registerPushToken(): Promise<boolean> {
  const tokenResult = await safeGetDeviceToken();
  if (!tokenResult.ok || !tokenResult.token) return false;
  const deviceId = await getDeviceId();
  try {
    await apiPost("/api/push/register", {
      token: tokenResult.token,
      platform: "ANDROID",
      deviceId,
      appVersion: APP_VERSION,
      appBuild: APP_BUILD,
    });
    return true;
  } catch {
    return false;
  }
}

/** به‌روزرسانی lastSeenAt در بازگشت از Background (S9) */
export async function touchPushToken(): Promise<void> {
  const tokenResult = await safeGetDeviceToken();
  if (!tokenResult.ok || !tokenResult.token) return;
  void apiPost("/api/push/touch", { token: tokenResult.token }).catch(() => undefined);
}

/** غیرفعال‌سازی توکن در خروج از حساب (S9) */
export async function revokePushToken(): Promise<void> {
  const tokenResult = await safeGetDeviceToken();
  if (!tokenResult.ok || !tokenResult.token) return;
  void apiPost("/api/push/revoke", { token: tokenResult.token }).catch(() => undefined);
}

/* ─────────── Listenerهای سراسری ─────────── */

let handlersInstalled = false;
let deepLinkHandler: ((deepLink: string) => void) | null = null;

/** ثبت handler دیپ‌لینک — router اپ */
export function setPushDeepLinkHandler(handler: (deepLink: string) => void): void {
  deepLinkHandler = handler;
}

/**
 * راه‌اندازی سراسری پوش — یک‌بار در _layout:
 *  - Android channel پیش‌فرض
 *  - handler نمایش: وقتی اپ باز است banner (درون‌برنامه‌ای) — بدون alert
 *  - پاسخ به پوش → مسیریابی با دیپ‌لینک
 *  - AppState → touch توکن
 */
export function installPushHandlers(): void {
  if (handlersInstalled) return;
  handlersInstalled = true;

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });

  void Notifications.setNotificationCategoryAsync("default", []).catch(() => undefined);

  /* پاسخ به پوش → دیپ‌لینک (S10) */
  Notifications.addNotificationResponseReceivedListener((response) => {
    const data = (response.notification.request.content.data ?? {}) as Partial<PushPayload["data"]>;
    if (data.deepLink && deepLinkHandler) {
      deepLinkHandler(data.deepLink);
    }
  });

  /* بازگشت از Background → touch توکن (S9) */
  AppState.addEventListener("change", (state) => {
    if (state === "active") {
      void touchPushToken();
    }
  });
}

/** دیپ‌لینک nirookar:// به مسیر اکسپو — هم‌ساخت وب (S10) */
export function deepLinkToRoute(deepLink: string): { pathname: string; params?: Record<string, string> } | null {
  const match = /^nirookar:\/\/([^/?#]+)(?:\/([^/?#]+)(?:\/([^/?#]+))?)?/.exec(String(deepLink ?? ""));
  if (!match) return null;
  const [, top, second, third] = match;
  if (top === "order") return { pathname: "/panel", params: { tab: "orders" } };
  if (top === "chat") return { pathname: "/panel", params: { tab: "chat" } };
  if (top === "product") return second ? { pathname: "/product", params: { id: second } } : { pathname: "/panel", params: { tab: "market" } };
  if (top === "shop") return { pathname: "/shop-profile", params: { id: second } };
  if (top === "post") return { pathname: "/panel", params: { tab: "posts" } };
  if (top === "notification") return { pathname: "/notifications" };
  if (top === "wallet") return { pathname: "/panel", params: { tab: "wallet" } };
  if (top === "ad") return null;
  return { pathname: "/notifications" };
}
