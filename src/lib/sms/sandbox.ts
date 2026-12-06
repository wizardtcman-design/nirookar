/**
 * بیلد 026 — آداپتور SANDBOX: کد ثابت آزمایشی، فقط لاگ کنسول.
 * هرگز در حالت LIVE استفاده نمی‌شود؛ سرویس واقعی بعداً در فایل خودش تکمیل می‌شود.
 */

import { SmsProviderAdapter, type SmsOtpInput, type SmsSendResult } from "./types";

/** کد ثابت آزمایشی sandbox — طبق دستور مالک در بیلد 026 */
export const SANDBOX_OTP_CODE = "12345";

export const sandboxAdapter: SmsProviderAdapter = {
  id: "SANDBOX",
  labelFa: "حالت آزمایشی (کد ثابت — بدون ارسال واقعی)",
  isConfigured: () => true,
  async sendOtp(input: SmsOtpInput): Promise<SmsSendResult> {
    // لاگ فقط در سرور — کد ثابت آزمایشی
    console.log(
      `[SMS:SANDBOX] کد تأیید آزمایشی برای ${input.phone}: ${input.code} (کد ثابت — ارسال واقعی انجام نشد)`,
    );
    return { ok: true, sandbox: true, messageId: `sandbox-${Date.now()}` };
  },
};
