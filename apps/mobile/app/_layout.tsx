import { Stack } from "expo-router";
import { I18nManager } from "react-native";
import { useEffect } from "react";

import { SafeAreaProvider } from "react-native-safe-area-context";

import { SessionProvider } from "../src/session";
import { ShowcaseProvider } from "../src/showcase";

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
 * توجه: در اندروید/iOS فعال‌سازی RTL پس از اولین اجرا نیازمند بازراه‌اندازی
 * اپ است (رفتار استاندارد I18nManager در React Native).
 */
export default function RootLayout() {
  useEffect(() => {
    I18nManager.allowRTL(true);
    I18nManager.forceRTL(true);
  }, []);

  return (
    <SafeAreaProvider>
      <SessionProvider>
        <ShowcaseProvider>
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="index" />
            <Stack.Screen name="login" />
            <Stack.Screen name="sandbox" />
            <Stack.Screen name="panel" />
            <Stack.Screen name="status" />
            <Stack.Screen name="guide" />
            <Stack.Screen name="about" />
            <Stack.Screen name="installer" />
            {/* بیلد 014 — صفحه پنهان تنظیمات توسعه‌دهنده (ورود با نگه‌داشتن نسخه در «درباره ما») */}
            <Stack.Screen name="dev-settings" />
          </Stack>
        </ShowcaseProvider>
      </SessionProvider>
    </SafeAreaProvider>
  );
}
