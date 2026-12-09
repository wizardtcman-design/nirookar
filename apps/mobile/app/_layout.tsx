import { Stack } from "expo-router";
import { I18nManager } from "react-native";
import { useEffect } from "react";
import { AppState } from "react-native";

import { SafeAreaProvider } from "react-native-safe-area-context";

import { SessionProvider } from "../src/session";
import { ShowcaseProvider } from "../src/showcase";
import { flush, getDeviceId, shouldSendLaunch, startTelemetryTimer, trackEvent } from "../src/lib/telemetry";
import { installPushHandlers, setPushDeepLinkHandler } from "../src/push-client";
import { emitDeepLink } from "../src/deep-link-events";
import { PushOnboardingProvider } from "../src/push-onboarding";
import { installCrashReport } from "../src/crash-report";

/* بیلد 030 — گزارش‌دهندهٔ خطاهای مرگبار JS؛ قبل از هر رندری نصب می‌شود تا
   اگر اپ در release کرش کرد، پیام دقیق خطا روی صفحه دیده و قابل گزارش باشد */
installCrashReport();

/**
 * چیدمان ریشه اپ — فارسی و راست‌به‌چپ.
 *
 * بیلد 011 — گام ۴ بخش اول: ShowcaseProvider سراسری منتخب‌های مشتری اضافه شد
 * (State درون‌نشست نمایشی؛ بدون AsyncStorage) تا صفحه خانه، پروفایل عمومی نصاب
 * و پنل مشتری یک فهرست منتخب یکپارچه داشته باشند.
 *
 * بیلد 006 — SessionProvider سراسری اضافه شد تا ورود/ثبت‌نام و پنل‌های نقش‌محور
 * (هماهنگ با گام ۳ وب) در کل اپ یک نشست یکپارچه داشته باشند.
 *
 * بیلد 021 — زیرساخت Telemetry:
 *  - APP_LAUNCH در اولین mount (یک‌بار برای هر نصب — DeviceInstall سرور ساخته می‌شود)
 *  - APP_FOREGROUND / APP_BACKGROUND با AppState listener
 *  - flush دوره‌ای صف هر ۳۰ ثانیه (startTelemetryTimer)
 *
 * توجه: در اندروید/iOS فعال‌سازی RTL پس از اولین اجرا نیازمند بازراه‌اندازی
 * اپ است (رفتار استاندارد I18nManager در React Native).
 */
export default function RootLayout() {
  useEffect(() => {
    I18nManager.allowRTL(true);
    I18nManager.forceRTL(true);
  }, []);

  /* بیلد 028 — زیرساخت پوش: handler سراسری + مسیریابی دیپ‌لینک (S8/S10) */
  useEffect(() => {
    installPushHandlers();
    setPushDeepLinkHandler((deepLink) => {
      /* مسیریابی با رویداد سراسری — router در provider عمق درختی ندارد */
      emitDeepLink(deepLink);
    });
  }, []);

  /* بیلد 021 — Telemetry: launch یک‌باره + listener وضعیت اپ + تایمر flush */
  useEffect(() => {
    const timerCleanup = startTelemetryTimer();

    void (async () => {
      const deviceId = await getDeviceId();
      if (await shouldSendLaunch()) {
        await trackEvent("APP_LAUNCH", { deviceIdHint: deviceId.slice(0, 8) });
      } else {
        await trackEvent("APP_FOREGROUND");
      }
      void flush();
    })();

    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void trackEvent("APP_FOREGROUND");
        void flush();
      } else if (state === "background") {
        void trackEvent("APP_BACKGROUND");
        void flush();
      }
    });

    return () => {
      timerCleanup();
      appStateSubscription.remove();
    };
  }, []);

  return (
    <SafeAreaProvider>
      <SessionProvider>
        <ShowcaseProvider>
          <PushOnboardingProvider>
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="index" />
            <Stack.Screen name="login" />
            <Stack.Screen name="sandbox" />
            <Stack.Screen name="panel" />
            <Stack.Screen name="status" />
            <Stack.Screen name="guide" />
            <Stack.Screen name="about" />
            <Stack.Screen name="installer" />
            <Stack.Screen name="shop-profile" />
            {/* بیلد ۰۲۲ — بازار باسلامی: جزئیات محصول + سبد خرید */}
            <Stack.Screen name="product" />
            <Stack.Screen name="cart" />
            <Stack.Screen name="notifications" />
            {/* ── بیلد 028 — تبلیغات + پوش ── */}
            <Stack.Screen name="ads-center" />
            <Stack.Screen name="merchant-push" />
            <Stack.Screen name="advertise" />
            <Stack.Screen name="notify-settings" />
            <Stack.Screen name="notify-guide" />
            {/* بیلد 014 — صفحه پنهان تنظیمات توسعه‌دهنده (ورود با نگه‌داشتن نسخه در «درباره ما») */}
            <Stack.Screen name="dev-settings" />
          </Stack>
          </PushOnboardingProvider>
        </ShowcaseProvider>
      </SessionProvider>
    </SafeAreaProvider>
  );
}
