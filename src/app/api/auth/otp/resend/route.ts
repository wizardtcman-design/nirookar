import { NextResponse } from "next/server";
import { OTP_GENERIC_SENT_MESSAGE, type OtpPurpose } from "@shared/auth-core";
import { loadPlatformSettings } from "@/server/installer-view";
import { issueOtp } from "@/server/otp";
import { ensureSeed } from "@/server/seed";

/**
 * بیلد 026 — POST /api/auth/otp/resend
 * ارسال مجدد کد همان (phone, purpose) — با cooldown از تنظیمات.
 * ارسال قبل از cooldown → رد با پیام فارسی روشن.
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
    sandboxCode: result.sandboxCode ?? null,
    resendAfterSeconds: result.resendAfterSeconds ?? auth.resendCooldownSeconds,
    ttlSeconds: result.ttlSeconds ?? auth.otpTtlSeconds,
    otpLength: auth.otpLength,
  });
}
