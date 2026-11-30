import { NextResponse } from "next/server";
import {
  isValidIranianNationalId,
  isValidMobile,
  normalizeDigits,
  validatePassword,
} from "@shared/validation";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { hashPassword } from "@/server/password";
import { ensureSeed } from "@/server/seed";

/**
 * POST /api/auth/reset-password — بازیابی رمز عبور — بیلد 010 (دستور مالک).
 *
 * جریان دومرحله‌ای:
 *  - action=verify  : تأیید هویت با «شماره موبایل + کد ملی» (جفت ثبت‌شده در ثبت‌نام).
 *    در صورت همخوانی، نام ماسک‌شده صاحب حساب برمی‌گردد (نام + حرف اول نام خانوادگی).
 *  - action=confirm : تعیین رمز جدید برای «همه حساب‌های» همخوان با همان جفت هویت —
 *    طبق قانون چندنقشی 0.1.3 یک شخص می‌تواند تا ۳ حساب (مشتری/نصاب/فروشگاه) با
 *    یک هویت داشته باشد؛ همه با یک رمز جدید وارد می‌شوند.
 *
 * امنیت:
 *  - بدون پیامک (otpEnabled فعلاً خاموش است) احراز هویت «مبتنی بر دانش» انجام
 *    می‌شود: فقط کسی که هر دو مقدار «موبایل + کد ملی» را بداند می‌تواند رمز را
 *    عوض کند — همان زوجی که در ثبت‌نام الزامی و یکتا به‌ازای هر نقش است.
 *  - محافظ نرخ: حداکثر ۵ تلاش در ۱۵ دقیقه برای هر شماره (بدون افشای وجود حساب).
 *  - پیام خطای یکسان برای «حساب ندارد» و «کد ملی ناهمخوان» (ضد شمردن حساب).
 *  - هر تغییر موفق رمز در Audit Log ثبت می‌شود.
 *  - اتصال آینده سرویس پیامک واقعی (otpEnabled) مسیر ارتقای این جریان است.
 */

/** حداکثر تلاش در هر پنجره زمانی برای هر شماره */
const MAX_ATTEMPTS = 5;
/** پنجره محافظ نرخ به میلی‌ثانیه (۱۵ دقیقه) */
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

/** شمارنده در-حافظه (پیش‌نمایش زنده — با ری‌استارت سرور پاک می‌شود) */
const attemptCounts = new Map<string, { count: number; resetAt: number }>();

function normalizePhone(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = normalizeDigits(raw).replace(/[\s-]/g, "").trim();
  return isValidMobile(value) ? value : null;
}

function normalizeNationalId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = normalizeDigits(raw).replace(/\D/g, "");
  return isValidIranianNationalId(value) ? value : null;
}

function maskPhone(phone: string): string {
  return phone.length === 11 ? `${phone.slice(0, 4)}***${phone.slice(7)}` : phone;
}

/** نام ماسک‌شده: «سارا محمدی» → «سارا م.» — هویت کامل افشا نمی‌شود */
function maskDisplayName(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] ?? "کاربر";
  return `${parts[0]} ${parts[parts.length - 1].slice(0, 1)}.`;
}

/**
 * محافظ نرخ تلاش — true یعنی مجاز؛ false یعنی سقف پر شده.
 * هر فراخوان یک تلاش ثبت می‌کند؛ موفقیت verify شمارنده را صفر می‌کند.
 */
function consumeAttempt(phone: string): boolean {
  const now = Date.now();
  const entry = attemptCounts.get(phone);
  if (!entry || entry.resetAt <= now) {
    attemptCounts.set(phone, { count: 1, resetAt: now + ATTEMPT_WINDOW_MS });
    return true;
  }
  entry.count += 1;
  return entry.count <= MAX_ATTEMPTS;
}

function clearAttempts(phone: string): void {
  attemptCounts.delete(phone);
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const action = body.action;

  // ── گام ۱: تأیید هویت (موبایل + کد ملی) ──
  if (action === "verify") {
    const phone = normalizePhone(body.phone);
    const nationalId = normalizeNationalId(body.nationalId);
    if (!phone || !nationalId) {
      return NextResponse.json(
        { ok: false, error: "شماره موبایل یا کد ملی معتبر نیست (کد ملی ۱۰ رقمی)." },
        { status: 400 },
      );
    }
    await ensureSeed();

    if (!consumeAttempt(`verify:${phone}`)) {
      return NextResponse.json(
        { ok: false, error: "تلاش‌های زیاد. لطفاً ۱۵ دقیقه دیگر دوباره امتحان کنید." },
        { status: 429 },
      );
    }

    // جفت هویت باید دقیقاً با یک حساب ثبت‌شده همخوان باشد (کد ملی ثبت‌نشده = بدون بازیابی)
    const match = await db.user.findFirst({
      where: { phone, nationalId },
      orderBy: { createdAt: "asc" },
    });

    if (!match) {
      // پیام یکسان برای «حساب ندارد» و «کد ملی ناهمخوان» — بدون افشای وجود حساب
      return NextResponse.json(
        { ok: false, error: "این ترکیب شماره موبایل و کد ملی با هیچ حسابی همخوانی ندارد. با ثبت‌نام، حساب خود را بسازید." },
        { status: 404 },
      );
    }

    clearAttempts(`verify:${phone}`);
    return NextResponse.json({
      ok: true,
      displayName: maskDisplayName(match.displayName),
    });
  }

  // ── گام ۲: تعیین رمز جدید ──
  if (action === "confirm") {
    const phone = normalizePhone(body.phone);
    const nationalId = normalizeNationalId(body.nationalId);
    const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
    if (!phone || !nationalId) {
      return NextResponse.json(
        { ok: false, error: "شماره موبایل یا کد ملی معتبر نیست (کد ملی ۱۰ رقمی)." },
        { status: 400 },
      );
    }
    const passwordCheck = validatePassword(newPassword);
    if (!passwordCheck.ok) {
      return NextResponse.json({ ok: false, error: passwordCheck.message }, { status: 400 });
    }
    await ensureSeed();

    if (!consumeAttempt(`confirm:${phone}`)) {
      return NextResponse.json(
        { ok: false, error: "تلاش‌های زیاد. لطفاً ۱۵ دقیقه دیگر دوباره امتحان کنید." },
        { status: 429 },
      );
    }

    // دوباره جفت هویت بررسی می‌شود — کلاینت قابل جعل است؛ مرجع حقیقت سرور است
    const matches = await db.user.findMany({ where: { phone, nationalId } });
    if (matches.length === 0) {
      return NextResponse.json(
        { ok: false, error: "این ترکیب شماره موبایل و کد ملی با هیچ حسابی همخوانی ندارد. با ثبت‌نام، حساب خود را بسازید." },
        { status: 404 },
      );
    }

    const passwordHash = hashPassword(newPassword);
    await db.user.updateMany({
      where: { phone, nationalId },
      data: { passwordHash },
    });

    await writeAudit({
      actorId: matches[0].id,
      actorName: matches[0].displayName,
      actorRole: matches[0].role,
      action: "PASSWORD_RESET",
      entityType: "User",
      entityId: matches[0].id,
      details: {
        phone: maskPhone(phone),
        affectedAccounts: matches.length,
        roles: matches.map((entry) => entry.role),
      },
    });

    clearAttempts(`confirm:${phone}`);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ ok: false, error: "عملیات ناشناخته است." }, { status: 400 });
}
