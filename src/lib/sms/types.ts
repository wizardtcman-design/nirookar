/**
 * بیلد 026 — آداپتور پیامک: قرارداد مشترک همه سرویس‌ها.
 *
 * امنیت: کلید API فقط از متغیرهای محیطی خوانده می‌شود
 * (SMS_API_KEY، SMS_PROVIDER) و هرگز در دیتابیس، تنظیمات پنل یا
 * خروجی API ظاهر نمی‌شود. ادمین فقط سرویس، شماره فرستنده و قالب را
 * انتخاب می‌کند و «تست ارسال به شماره خودم» دارد.
 *
 * هر سرویس بعداً با اعلام نام فقط در فایل خودش تکمیل می‌شود؛
 * استاب‌ها پیام روشن «سرویس پیامک پیکربندی نشده» می‌دهند.
 */

import type { SmsProviderId } from "@shared/auth-core";

/** نتیجه ارسال پیامک — متن خطا همیشه فارسی و بدون جزئیات حساس */
export interface SmsSendResult {
  ok: boolean;
  /** شناسه پیام از سرویس (اختیاری) */
  messageId?: string;
  /** پیام خطای فارسی برای لاگ سرور و نمایش ادمین */
  error?: string;
  /** true = کد در لاگ سرور چاپ شد (فقط SANDBOX) */
  sandbox?: boolean;
}

/** قرارداد هر آداپتور پیامک */
export interface SmsProviderAdapter {
  /** شناسه سرویس */
  readonly id: SmsProviderId;
  /** برچسب فارسی */
  readonly labelFa: string;
  /** آیا کلید env پیکربندی شده؟ */
  isConfigured(): boolean;
  /** ارسال کد تأیید — متن پیامک از قالب ادمین ساخته می‌شود */
  sendOtp(input: SmsOtpInput): Promise<SmsSendResult>;
  /** پیام عمومی (اعلان) — در بیلدهای بعدی */
  sendText?(input: SmsTextInput): Promise<SmsSendResult>;
}

export interface SmsOtpInput {
  phone: string;
  code: string;
  /** شناسه قالب از تنظیمات ادمین */
  templateId?: string;
  /** شماره فرستنده از تنظیمات ادمین */
  senderNumber?: string;
}

export interface SmsTextInput {
  phone: string;
  text: string;
  senderNumber?: string;
}

/** نام متغیرهای محیطی مورد انتظار هر سرویس — برای پیام روشن به ادمین */
export const SMS_ENV_KEYS_BY_PROVIDER: Record<SmsProviderId, readonly string[]> = {
  NONE: [],
  SANDBOX: [],
  KAVENEGAR: ["SMS_API_KEY"],
  SMSIR: ["SMS_API_KEY"],
  FARAZSMS: ["SMS_API_KEY", "SMS_USERNAME", "SMS_PASSWORD"],
  CUSTOM: ["SMS_API_KEY", "SMS_PROVIDER"],
};

/** پیام خطای استاندارد وقتی سرویس انتخاب شده ولی کلید env نیست */
export const SMS_UNCONFIGURED_MESSAGE = "سرویس پیامک پیکربندی نشده — کلید API در متغیرهای محیطی تنظیم نشده است";

/**
 * بررسی پیکربندی env برای هر سرویس.
 * در حالت LIVE و بدون کلید، آداپتور هرگز کد را لو نمی‌دهد و فقط خطای روشن می‌دهد.
 */
export function isProviderConfigured(provider: SmsProviderId): boolean {
  const keys = SMS_ENV_KEYS_BY_PROVIDER[provider] ?? [];
  if (keys.length === 0) return true;
  return keys.every((key) => Boolean(process.env[key] && String(process.env[key]).trim().length > 0));
}
