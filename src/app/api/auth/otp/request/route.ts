import { NextResponse } from "next/server";
import { OTP_GENERIC_SENT_MESSAGE, OTP_SANDBOX_BANNER, type OtpPurpose } from "@shared/auth-core";
import { loadPlatformSettings } from "@/server/installer-view";
import { issueOtp } from "@/server/otp";
import { ensureSeed } from "@/server/seed";

/**
 * بیلد 026 — POST /api/auth/otp/request
 * درخواست کد تأیید برای (phone, purpose).
 * پاسخ عمومی ضد-شمارش: «اگر شماره معتبر باشد، کد ارسال شد».
 * در SANDBOX کد ثابت آزمایشی است و بنر «حالت آزمایشی پیامک» UI می‌دهد.
 */

const VALID_PURPOSES: readonly OtpPurpose[] = ["SIGNUP", "LOGIN", "RECOVERY", "PHONE_CHANGE"];

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const purpose = typeof body.purpose === "string" && VALID_PURPOSES.includes(body.purpose as OtpPurpose)
    ? (body.purpose as OtpPurpose)
    : "LOGIN";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  if (!phone) {
    return NextResponse.json({ ok: false, error: "شماره موبایل را وارد کنید." }, { status: 400 });
  }

  await ensureSeed();
  const settings = await loadPlatformSettings();
  const auth = settings.auth;

  // گیت سوییچ‌ها — هر هدف فقط با سوییچ خودش
  const purposeEnabled =
    (purpose === "SIGNUP" && auth.signupOtpEnabled) ||
    (purpose === "LOGIN" && auth.loginOtpEnabled) ||
    (purpose === "RECOVERY" && auth.recoveryOtpEnabled && (auth.recoveryMethod === "OTP" || auth.recoveryMethod === "BOTH")) ||
    (purpose === "PHONE_CHANGE" && auth.otpEnabled);
  if (!purposeEnabled) {
    return NextResponse.json(
      { ok: false, error: "ورود با کد تأیید برای این مرحله فعال نیست — از روش دیگر استفاده کنید." },
      { status: 409 },
    );
  }

  const result = await issueOtp(phone, purpose, request.headers, {
    device: typeof body.deviceId === "string" ? body.deviceId : undefined,
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.message, resendAfterSeconds: result.resendAfterSeconds },
      { status: 429 },
    );
  }

  return NextResponse.json({
    ok: true,
    message: result.message || OTP_GENERIC_SENT_MESSAGE,
    sandbox: settings.sms.smsMode === "SANDBOX",
    /** بنر حالت آزمایشی پیامک — UI صادقانه نمایش می‌دهد */
    sandboxBanner: settings.sms.smsMode === "SANDBOX" ? OTP_SANDBOX_BANNER : null,
    /** کد آزمایشی فقط در SANDBOX (بدون سرویس واقعی) */
    sandboxCode: result.sandboxCode ?? null,
    resendAfterSeconds: result.resendAfterSeconds ?? auth.resendCooldownSeconds,
    ttlSeconds: result.ttlSeconds ?? auth.otpTtlSeconds,
    otpLength: auth.otpLength,
  });
}
