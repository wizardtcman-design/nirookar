import { NextResponse } from "next/server";
import type { OtpPurpose } from "@shared/auth-core";
import { db } from "@/lib/db";
import { verifyOtp } from "@/server/otp";
import { ensureSeed } from "@/server/seed";

/**
 * بیلد 026 — POST /api/auth/otp/verify
 * تأیید کد برای (phone, purpose). خطای دقیق فقط اینجا مجاز است (بعد از تأیید).
 *
 * خروجی:
 * - SIGNUP: { ok, otpToken } — توکن ساخت حساب در /api/auth/register
 * - LOGIN:  { ok, otpToken, accounts: [{role, displayName}] } — انتخاب نقش در
 *           /api/auth/login/otp (اگر چند نقش) یا مستقیم (اگر یک نقش)
 * - RECOVERY: { ok, otpToken } — توکن تعیین رمز جدید در /api/auth/recovery/reset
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
  const code = typeof body.code === "string" ? body.code.trim() : "";
  const deviceId = typeof body.deviceId === "string" ? body.deviceId.slice(0, 120) : undefined;

  if (!phone || !code) {
    return NextResponse.json({ ok: false, error: "شماره و کد تأیید را وارد کنید." }, { status: 400 });
  }

  await ensureSeed();
  const result = await verifyOtp(phone, purpose, code, {});

  if (!result.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: result.message ?? "کد تأیید درست نیست.",
        remainingAttempts: result.remainingAttempts,
        resendAfterSeconds: result.resendAfterSeconds,
      },
      { status: 401 },
    );
  }

  // توکن مصرف‌یک‌بار = شناسه رکورد کد تأیید مصرف‌شده؛ اعتبار محدود (در route مصرف‌کننده سنجیده می‌شود)
  const consumedCode = await db.otpCode.findFirst({
    where: { phone, purpose, consumedAt: { not: null } },
    orderBy: { consumedAt: "desc" },
    select: { id: true },
  });
  const otpToken = consumedCode?.id ?? null;

  // LOGIN — فهرست حساب‌های این شماره (فقط بعد از تأیید OTP — ضد-شمارش حفظ است)
  if (purpose === "LOGIN") {
    const accounts = await db.user.findMany({
      where: { phone, deletedAt: null },
      select: { role: true, displayName: true },
      orderBy: { createdAt: "asc" },
    });
    if (accounts.length === 0) {
      // شماره ثبت نشده — UI به جریان ثبت‌نام با همین توکن هدایت می‌شود
      return NextResponse.json({ ok: true, isNew: true, otpToken, accounts: [] });
    }
    return NextResponse.json({
      ok: true,
      isNew: false,
      otpToken,
      accounts: accounts.map((account) => ({ role: account.role, displayName: account.displayName })),
    });
  }

  return NextResponse.json({ ok: true, otpToken });
}
