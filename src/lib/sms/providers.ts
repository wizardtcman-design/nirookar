/**
 * بیلد 026 — استاب‌های سرویس‌های پیامک ایرانی.
 *
 * هر سرویس با اعلام نام مالک، فقط در همین فایل تکمیل می‌شود و کد
 * دیگری تغییر نمی‌کند (آداپتور). تا آن زمان استاب‌ها خطای روشن فارسی
 * «سرویس پیامک پیکربندی نشده» می‌دهند و هرگز کد را لو نمی‌دهند.
 */

import { SMS_UNCONFIGURED_MESSAGE, SmsProviderAdapter, type SmsOtpInput, type SmsSendResult } from "./types";

/** استاب عمومی — بدون ارسال واقعی؛ پیام روشن پیکربندی‌نشدن */
function makeStub(id: string, labelFa: string, envKeys: readonly string[]): SmsProviderAdapter {
  return {
    id: id as never,
    labelFa,
    isConfigured: () => envKeys.every((key) => Boolean(process.env[key])),
    async sendOtp(_input: SmsOtpInput): Promise<SmsSendResult> {
      const configured = envKeys.every((key) => Boolean(process.env[key]));
      console.error(
        configured
          ? `[SMS:${id}] آداپتور هنوز پیاده‌سازی نشده است — بعد از اعلام نام سرویس، فقط همین فایل تکمیل می‌شود.`
          : `[SMS:${id}] ${SMS_UNCONFIGURED_MESSAGE} (متغیرهای مورد نیاز: ${envKeys.join(", ")})`,
      );
      return { ok: false, error: SMS_UNCONFIGURED_MESSAGE };
    },
  };
}

export const kavenegarAdapter: SmsProviderAdapter = makeStub("KAVENEGAR", "کاوه‌نگار", ["SMS_API_KEY"]);
export const smsIrAdapter: SmsProviderAdapter = makeStub("SMSIR", "اسمس‌آی‌آر", ["SMS_API_KEY"]);
export const farazSmsAdapter: SmsProviderAdapter = makeStub("FARAZSMS", "فراز اس‌ام‌اس", [
  "SMS_API_KEY",
  "SMS_USERNAME",
  "SMS_PASSWORD",
]);
export const customAdapter: SmsProviderAdapter = makeStub("CUSTOM", "سرویس سفارشی", ["SMS_API_KEY", "SMS_PROVIDER"]);
