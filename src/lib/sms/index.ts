/**
 * بیلد 026 — مرکز آداپتور پیامک.
 * انتخاب سرویس از تنظیمات ادمین؛ کلید فقط از env؛ کد هرگز در پاسخ API نیست.
 */

import type { SmsProviderId, SmsSettings } from "@shared/auth-core";

import { sandboxAdapter, SANDBOX_OTP_CODE } from "./sandbox";
import { customAdapter, farazSmsAdapter, kavenegarAdapter, smsIrAdapter } from "./providers";
import {
  isProviderConfigured,
  SMS_ENV_KEYS_BY_PROVIDER,
  SMS_UNCONFIGURED_MESSAGE,
  type SmsOtpInput,
  type SmsProviderAdapter,
  type SmsSendResult,
} from "./types";

/** کد ثابت آزمایشی sandbox — مصرف‌کننده‌ها از همین مسیر وارد می‌کنند */
export { SANDBOX_OTP_CODE, sandboxAdapter } from "./sandbox";

/** رجیستری آداپتورها — سرویس جدید فقط اینجا ثبت می‌شود */
const ADAPTERS: Record<SmsProviderId, SmsProviderAdapter> = {
  NONE: sandboxAdapter,
  SANDBOX: sandboxAdapter,
  KAVENEGAR: kavenegarAdapter,
  SMSIR: smsIrAdapter,
  FARAZSMS: farazSmsAdapter,
  CUSTOM: customAdapter,
};

/** وضعیت فقط-خواندنی پیکربندی سرویس — از env محاسبه می‌شود */
export function computeProviderStatus(settings: Pick<SmsSettings, "smsMode" | "provider">): string {
  if (settings.smsMode === "SANDBOX") return "SANDBOX";
  const adapter = ADAPTERS[settings.provider];
  if (settings.provider === "NONE") return "UNCONFIGURED";
  return adapter.isConfigured() ? "READY" : "UNCONFIGURED";
}

export interface SendOtpOutcome extends SmsSendResult {
  /** کد آزمایشی — فقط در SANDBOX پر می‌شود و برای بنر UI است */
  sandboxCode?: string;
  /** true = سرویس واقعی ارسال کرد */
  sentReal?: boolean;
}

/**
 * ارسال کد تأیید مطابق تنظیمات ادمین:
 * - smsMode=SANDBOX → کد ثابت آزمایشی + لاگ کنسول (بدون ارسال واقعی)؛
 * - smsMode=LIVE → سرویس انتخابی؛ بدون کلید env → خطای روشن فارسی.
 */
export async function sendOtpCode(settings: Pick<SmsSettings, "smsMode" | "provider" | "senderNumber" | "otpTemplateId">, phone: string, code: string): Promise<SendOtpOutcome> {
  if (settings.smsMode === "SANDBOX") {
    const result = await sandboxAdapter.sendOtp({ phone, code: SANDBOX_OTP_CODE, senderNumber: settings.senderNumber, templateId: settings.otpTemplateId });
    return { ...result, sandboxCode: SANDBOX_OTP_CODE };
  }
  const adapter = ADAPTERS[settings.provider];
  if (!adapter || settings.provider === "NONE") {
    return { ok: false, error: "سرویس پیامک انتخاب نشده است — از پنل مدیریت سرویس را پیکربندی کنید" };
  }
  if (!isProviderConfigured(settings.provider)) {
    return {
      ok: false,
      error: `${SMS_UNCONFIGURED_MESSAGE} (متغیرهای مورد نیاز: ${(SMS_ENV_KEYS_BY_PROVIDER[settings.provider] ?? []).join(", ")})`,
    };
  }
  const result = await adapter.sendOtp({
    phone,
    code,
    senderNumber: settings.senderNumber || undefined,
    templateId: settings.otpTemplateId || undefined,
  });
  return { ...result, sentReal: result.ok };
}

/** تست ارسال به شماره خودِ ادمین — از پنل تنظیمات پیامک */
export async function sendTestSms(settings: Pick<SmsSettings, "smsMode" | "provider" | "senderNumber" | "otpTemplateId">, adminPhone: string, adminName: string): Promise<SmsSendResult> {
  if (settings.smsMode === "SANDBOX") {
    console.log(`[SMS:SANDBOX] تست ارسال به شماره ادمین ${adminPhone} (${adminName}) — کد ثابت: ${SANDBOX_OTP_CODE}`);
    return { ok: true, sandbox: true };
  }
  const adapter = ADAPTERS[settings.provider];
  if (!adapter || settings.provider === "NONE") {
    return { ok: false, error: "سرویس پیامک انتخاب نشده است — از پنل مدیریت سرویس را پیکربندی کنید" };
  }
  if (!isProviderConfigured(settings.provider)) {
    return { ok: false, error: SMS_UNCONFIGURED_MESSAGE };
  }
  return adapter.sendOtp({ phone: adminPhone, code: SANDBOX_OTP_CODE, senderNumber: settings.senderNumber || undefined });
}
