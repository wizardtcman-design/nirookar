import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { hashPassword } from "@/server/password";
import { validatePassword } from "@shared/validation";
import { consumeOtpToken } from "@/server/otp";
import { loadPlatformSettings } from "@/server/installer-view";
import { ensureSeed } from "@/server/seed";

/**
 * بیلد 026 — POST /api/auth/recovery/reset
 * تعیین رمز جدید با توکن OTP بازیابی (purpose=RECOVERY).
 *
 * طبق دستور مالک:
 * - رمز جدید برای «همه حساب‌های» این شماره تنظیم می‌شود (موبایل = هویت تأییدشده)؛
 * - با forceLogoutAllSessionsOnReset=true همهٔ نشست‌های قبلی باطل می‌شوند؛
 * - Audit کامل PASSWORD_RESET (بدون هیچ رمز یا کد در لاگ).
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

  const tokenResult = await consumeOtpToken(typeof body.otpToken === "string" ? body.otpToken : null, "RECOVERY");
  if (!tokenResult.ok) {
    return NextResponse.json({ ok: false, error: tokenResult.message }, { status: 401 });
  }

  const password = typeof body.password === "string" ? body.password : "";
  const passwordCheck = validatePassword(password);
  if (!passwordCheck.ok) {
    return NextResponse.json({ ok: false, error: passwordCheck.message ?? "رمز عبور معتبر نیست" }, { status: 400 });
  }

  const passwordHash = hashPassword(password);
  const accounts = await db.user.findMany({ where: { phone: tokenResult.phone, deletedAt: null } });

  if (accounts.length === 0) {
    return NextResponse.json(
      { ok: false, error: "حسابی با این شماره یافت نشد." },
      { status: 409 },
    );
  }

  // همه حساب‌های همین شماره — رمز مشترک تأییدشده با OTP
  for (const account of accounts) {
    await db.user.update({
      where: { id: account.id },
      data: { passwordHash },
    });
    // ابطال همه نشست‌های قبلی طبق تنظیمات
    if (settings.auth.forceLogoutAllSessionsOnReset) {
      await db.session.deleteMany({ where: { userId: account.id } });
    }
    await writeAudit({
      actorId: account.id,
      actorName: account.displayName,
      actorRole: account.role,
      action: "PASSWORD_RESET",
      entityType: "User",
      entityId: account.id,
      details: {
        phone: `${tokenResult.phone.slice(0, 4)}***${tokenResult.phone.slice(-2)}`,
        method: "OTP_RECOVERY",
        sessionsInvalidated: settings.auth.forceLogoutAllSessionsOnReset,
        accountsAffected: accounts.length,
      },
    });
  }

  return NextResponse.json({
    ok: true,
    message: "رمز عبور با موفقیت تغییر کرد — با رمز جدید وارد شوید.",
    sessionsInvalidated: settings.auth.forceLogoutAllSessionsOnReset,
  });
}
