import { NextResponse } from "next/server";
import { RECOVERY_METHOD_FA } from "@shared/auth-core";
import { loadPlatformSettings } from "@/server/installer-view";
import { issueOtp } from "@/server/otp";
import { ensureSeed } from "@/server/seed";

/**
 * بیلد 026 — POST /api/auth/recovery/request
 * شروع بازیابی رمز عبور با روش انتخابی ادمین:
 * - "OTP": کد تأیید پیامکی (فقط وقتی recoveryOtpEnabled و روش شامل OTP است)
 * - "NATIONAL_ID": مسیر فعلی تأیید با موبایل+کد ملی (POST /api/auth/reset-password action=verify)
 *
 * پاسخ عمومی ضد-شمارش دارد؛ در SANDBOX کد ثابت آزمایشی است.
 */
export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  await ensureSeed();
  const settings = await loadPlatformSettings();
  const auth = settings.auth;

  const phone = typeof body.phone === "string" ? body.phone.trim() : "";
  const method = body.method === "OTP" ? "OTP" : "NATIONAL_ID";

  if (!phone) {
    return NextResponse.json({ ok: false, error: "شماره موبایل را وارد کنید." }, { status: 400 });
  }

  // مسیر کد ملی — روش فعلی حفظ می‌شود؛ روش از ادمین تغییر می‌کند
  if (method === "NATIONAL_ID") {
    if (auth.recoveryMethod !== "NATIONAL_ID" && auth.recoveryMethod !== "BOTH") {
      return NextResponse.json(
        { ok: false, error: `بازیابی با کد ملی فعال نیست — روش فعلی: ${RECOVERY_METHOD_FA[auth.recoveryMethod]}` },
        { status: 409 },
      );
    }
    return NextResponse.json({
      ok: true,
      method: "NATIONAL_ID",
      message: "کد ملی و شماره موبایل را در فرم بعدی تأیید کنید.",
    });
  }

  // مسیر OTP
  if (auth.recoveryMethod !== "OTP" && auth.recoveryMethod !== "BOTH") {
    return NextResponse.json(
      { ok: false, error: `بازیابی با کد پیامکی فعال نیست — روش فعلی: ${RECOVERY_METHOD_FA[auth.recoveryMethod]}` },
      { status: 409 },
    );
  }
  if (!auth.otpEnabled || !auth.recoveryOtpEnabled) {
    return NextResponse.json({ ok: false, error: "بازیابی پیامکی در حال حاضر فعال نیست." }, { status: 409 });
  }

  const result = await issueOtp(phone, "RECOVERY", request.headers);
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.message, resendAfterSeconds: result.resendAfterSeconds },
      { status: 429 },
    );
  }

  return NextResponse.json({
    ok: true,
    method: "OTP",
    message: result.message,
    sandbox: settings.sms.smsMode === "SANDBOX",
    sandboxCode: result.sandboxCode ?? null,
    resendAfterSeconds: result.resendAfterSeconds ?? auth.resendCooldownSeconds,
    ttlSeconds: result.ttlSeconds ?? auth.otpTtlSeconds,
    otpLength: auth.otpLength,
  });
}
