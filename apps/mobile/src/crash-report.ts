/**
 * بیلد 030 — گزارش‌دهندهٔ خطاهای مرگبار JavaScript در نسخهٔ release.
 *
 * زمینه: در APKهای release، هر استثنای JS گرفته‌نشده مستقیم اپ را می‌بندد و
 * هیچ اثری باقی نمی‌ماند — کاربر فقط «پریدن بیرون» می‌بیند و تیم توسعه
 * پیام خطا را ندارد. این ماژول قبل از هر رندری در ریشهٔ اپ نصب می‌شود و
 * پیام دقیق خطا را با «Alert» بومی روی صفحه نشان می‌دهد تا مالک بتواند
 * یک عکس بگیرد و ریشهٔ دقیق کرش بدون حدس مشخص شود.
 *
 * نکات:
 *  - هندلر قبلی عمداً فراخوانی نمی‌شود؛ هندلر پیش‌فرض release اپ را می‌بندد
 *    و پیام پیش از بسته‌شدن دیده نمی‌شود. اپ باقی می‌ماند و کاربر می‌تواند
 *    صفحه را عکس بگیرد و ادامه دهد.
 *  - نصب idempotent است؛ چندبار صدا زدن بی‌خطر است.
 *  - این ماژول هیچ وابستگی‌ای جز react-native ندارد و در اولین فایل
 *    نقطهٔ ورود (_layout) نصب می‌شود.
 */

import { Alert } from "react-native";

interface ErrorUtilsLike {
  setGlobalHandler(handler: (error: unknown, isFatal: boolean) => void): void;
}

let installed = false;

/** آخرین پیام خطا — برای نمایش در صفحهٔ «درباره ما» در صورت نیاز */
export const LAST_JS_ERROR_MESSAGE: { value: string | null } = { value: null };

export function installCrashReport(): void {
  if (installed) return;
  const globalWithErrorUtils = globalThis as unknown as {
    ErrorUtils?: ErrorUtilsLike;
  };
  const errorUtils = globalWithErrorUtils.ErrorUtils;
  if (!errorUtils || typeof errorUtils.setGlobalHandler !== "function") return;
  installed = true;

  errorUtils.setGlobalHandler((error, isFatal) => {
    let message: string;
    if (error instanceof Error) {
      message = `${error.name}: ${error.message}`;
      const stack = error.stack;
      if (typeof stack === "string" && stack.length > 0) {
        const firstStackLine = stack.split("\n").find((line) => line.trim().length > 0 && !line.startsWith(`${error.name}:`));
        if (firstStackLine) message += `\n${firstStackLine.trim().slice(0, 160)}`;
      }
    } else {
      message = String(error);
    }
    LAST_JS_ERROR_MESSAGE.value = message.slice(0, 600);

    const title = isFatal ? "خطای غیرمنتظره در برنامه" : "خطای غیرمنتظره";
    const body =
      (isFatal
        ? "یک خطای جدی رخ داد. برنامه ممکن است بسته شود."
        : "یک خطا رخ داد اما برنامه به کار ادامه می‌دهد.") +
      "\n\nلطفاً از همین صفحه عکس بگیرید و برای تیم نیروکار بفرستید تا دقیقاً رفع شود:\n\n" +
      message.slice(0, 420);

    try {
      Alert.alert(title, body);
    } catch {
      /* نمایش پیام ناموفق بود — خطا بی‌صدا نادیده گرفته می‌شود */
    }
  });
}
