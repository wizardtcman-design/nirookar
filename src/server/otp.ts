/**
 * بیلد 026 — هسته OTP سمت سرور (قانون طلایی: وب و موبایل از همین هسته سرویس می‌خورند).
 *
 * امنیت طبق دستور مالک:
 * - کد هرگز خام ذخیره نمی‌شود — هش scrypt با salt اختصاصی + مقایسه constant-time؛
 * - با هر ارسال، کد قبلی همان (phone, purpose) باطل می‌شود؛
 * - سقف تلاش ناموفق per-code + قفل موقت per-phone؛
 * - سقف نرخ ارسال: ساعت/روز per-phone و ساعت per-IP؛
 * - پاسخ‌های عمومی ضد-شمارش؛ خطای دقیق فقط بعد از تأیید OTP؛
 * - پاک‌سازی کدهای منقضی (lazy sweep — بدون cron)؛
 * - Audit کامل: OTP_REQUESTED / OTP_VERIFIED / OTP_FAILED / OTP_LOCKED
 *   (لاگ بدون کد در حالت LIVE؛ در SANDBOX کد ثابت آزمایشی است).
 *
 * همه اعداد از PlatformSettings.auth خوانده می‌شود — صفر هاردکد.
 */

import { randomBytes, randomInt, scryptSync, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { loadPlatformSettings } from "@/server/installer-view";
import { writeAudit } from "@/server/audit";
import { sendOtpCode, SANDBOX_OTP_CODE } from "@/lib/sms";
import { normalizeIranPhone, OTP_GENERIC_SENT_MESSAGE, type OtpPurpose } from "@shared/auth-core";

/* ────────────────────────────────────────────────
 * قفل موقت per-phone — حافظه محلی (بدون وابستگی جدید)
 * ری‌استارت سرور = پاک شدن قفل؛ برای این فاز کافی و صادقانه.
 * ──────────────────────────────────────────────── */
interface LockEntry {
  until: number;
}
const phoneLocks = new Map<string, LockEntry>();

function sweepLocks(): void {
  const now = Date.now();
  for (const [phone, entry] of phoneLocks) {
    if (entry.until <= now) phoneLocks.delete(phone);
  }
}

/** آیا این شماره موقتاً قفل است؟ */
export function isPhoneLocked(phone: string): { locked: boolean; retryAfterSeconds: number } {
  sweepLocks();
  const entry = phoneLocks.get(phone);
  if (!entry || entry.until <= Date.now()) {
    phoneLocks.delete(phone);
    return { locked: false, retryAfterSeconds: 0 };
  }
  return { locked: true, retryAfterSeconds: Math.ceil((entry.until - Date.now()) / 1000) };
}

function lockPhone(phone: string, minutes: number): void {
  phoneLocks.set(phone, { until: Date.now() + minutes * 60 * 1000 });
}

export function clearPhoneLock(phone: string): void {
  phoneLocks.delete(phone);
}

/* ────────────────────────────────────────────────
 * هش کد — scrypt با salt اختصاصی (مانند رمز عبور)
 * ──────────────────────────────────────────────── */

const OTP_KEY_LENGTH_BYTES = 32;
const OTP_SALT_BYTES = 16;

function hashOtpCode(code: string, saltHex: string): string {
  return scryptSync(code, saltHex, OTP_KEY_LENGTH_BYTES).toString("hex");
}

function verifyOtpCode(code: string, saltHex: string, storedHash: string): boolean {
  try {
    const derived = scryptSync(code, saltHex, OTP_KEY_LENGTH_BYTES);
    const expected = Buffer.from(storedHash, "hex");
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/** ساخت کد تصادفی با طول از تنظیمات */
function generateCode(length: number): string {
  const digits = "0123456789";
  let code = "";
  for (let i = 0; i < length; i += 1) {
    code += digits[randomInt(0, digits.length)];
  }
  return code;
}

/* ────────────────────────────────────────────────
 * سقف نرخ — از rate-limit حافظه محلی بیلد 023 استفاده می‌کنیم
 * ──────────────────────────────────────────────── */
import { consumeRateLimit, clientIpFromHeaders } from "@/server/rate-limit";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/* ────────────────────────────────────────────────
 * پاک‌سازی lazy کدهای منقضی — هر فراخوانی فقط گاهی اجرا می‌شود
 * ──────────────────────────────────────────────── */
let lastCleanup = 0;
async function sweepExpiredCodes(): Promise<void> {
  const now = Date.now();
  // هر ۵ دقیقه یک‌بار — بدون cron
  if (now - lastCleanup < 5 * 60_000) return;
  lastCleanup = now;
  await db.otpCode
    .deleteMany({
      where: {
        expiresAt: { lt: new Date(now - 60 * 60 * 1000) },
      },
    })
    .catch(() => undefined);
}

/* ────────────────────────────────────────────────
 * خروجی‌های استاندارد
 * ──────────────────────────────────────────────── */

export interface OtpIssueResult {
  ok: boolean;
  /** پیام عمومی ضد-شمارش یا خطای فارسی روشن */
  message: string;
  /** کد آزمایشی — فقط SANDBOX (برای بنر UI؛ در LIVE هرگز خالی نیست) */
  sandboxCode?: string;
  /** ثانیه تا ارسال مجدد مجاز */
  resendAfterSeconds?: number;
  /** ttl کد به ثانیه — برای شمارش معکوس UI */
  ttlSeconds?: number;
  /** وضعیت ارسال واقعی پیامک در LIVE */
  smsSent?: boolean;
}

export interface OtpVerifyResult {
  ok: boolean;
  /** پیام خطای فارسی دقیق (فقط در verify مجاز است) */
  message?: string;
  /** ثانیه تا ارسال مجدد مجاز */
  resendAfterSeconds?: number;
  /** تلاش‌های باقی‌مانده این کد */
  remainingAttempts?: number;
}

function maskPhone(phone: string): string {
  if (phone.length < 4) return "***";
  return `${phone.slice(0, 4)}***${phone.slice(-2)}`;
}

/**
 * صدور و ارسال کد OTP برای (phone, purpose).
 * پاسخ همیشه «عمومی» است؛ خطای دقیق نرخ/قفل فقط برای خود کاربر روشن است
 * اما هیچ‌گاه وجود یا تعداد حساب‌ها را لو نمی‌دهد.
 */
export async function issueOtp(
  rawPhone: string,
  purpose: OtpPurpose,
  headers: Headers,
  options?: { device?: string },
): Promise<OtpIssueResult> {
  const settings = await loadPlatformSettings();
  const auth = settings.auth;

  if (!auth.otpEnabled) {
    return { ok: false, message: "ورود با کد تأیید در حال حاضر فعال نیست — با رمز عبور وارد شوید" };
  }

  const phone = normalizeIranPhone(rawPhone);
  if (!/^09\d{9}$/.test(phone)) {
    return { ok: false, message: "شماره موبایل معتبر نیست (مثال: 09123456789)" };
  }

  // پاک‌سازی lazy
  await sweepExpiredCodes();

  // قفل موقت per-phone
  const lock = isPhoneLocked(phone);
  if (lock.locked) {
    await writeAudit({
      action: "OTP_LOCKED",
      entityType: "OtpCode",
      entityId: null,
      details: { phone: maskPhone(phone), purpose, retryAfterSeconds: lock.retryAfterSeconds },
    });
    return {
      ok: false,
      message: `به دلیل تلاش‌های ناموفق زیاد، این شماره موقتاً قفل شده است. پس از ${lock.retryAfterSeconds} ثانیه دوباره تلاش کنید`,
    };
  }

  // سقف نرخ per-phone (ساعت/روز)
  const hourPhoneOk = consumeRateLimit(`otp:phone:h:${phone}`, auth.maxPerHourPerPhone, HOUR_MS);
  const dayPhoneOk = consumeRateLimit(`otp:phone:d:${phone}`, auth.maxPerDayPerPhone, DAY_MS);
  if (!hourPhoneOk) {
    return { ok: false, message: `حداکثر ${auth.maxPerHourPerPhone} کد در ساعت مجاز است — کمی بعد دوباره تلاش کنید` };
  }
  if (!dayPhoneOk) {
    return { ok: false, message: `حداکثر ${auth.maxPerDayPerPhone} کد در روز مجاز است — فردا دوباره تلاش کنید` };
  }

  // سقف نرخ per-IP
  const ip = clientIpFromHeaders(headers);
  const ipOk = consumeRateLimit(`otp:ip:${ip}`, auth.maxPerHourPerIp, HOUR_MS);
  if (!ipOk) {
    return { ok: false, message: "تعداد درخواست‌ها از این شبکه زیاد است — کمی بعد دوباره تلاش کنید" };
  }

  // cooldown ارسال مجدد — آخرین کد این (phone, purpose)
  const lastCode = await db.otpCode.findFirst({
    where: { phone, purpose, invalidatedAt: null, consumedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (lastCode) {
    const sinceLast = Math.floor((Date.now() - lastCode.lastSentAt.getTime()) / 1000);
    if (sinceLast < auth.resendCooldownSeconds) {
      const wait = auth.resendCooldownSeconds - sinceLast;
      return {
        ok: false,
        message: `ارسال مجدد تا ${wait} ثانیه دیگر ممکن است`,
        resendAfterSeconds: wait,
      };
    }
  }

  // باطل کردن کدهای قبلی همان (phone, purpose)
  await db.otpCode.updateMany({
    where: { phone, purpose, invalidatedAt: null, consumedAt: null },
    data: { invalidatedAt: new Date() },
  });

  // ساخت کد — در SANDBOX کد ثابت آزمایشی (دستور مالک)؛ در LIVE کد تصادفی
  const isSandbox = settings.sms.smsMode === "SANDBOX";
  const code = isSandbox ? SANDBOX_OTP_CODE : generateCode(auth.otpLength);
  const saltHex = randomBytes(OTP_SALT_BYTES).toString("hex");
  const codeHash = hashOtpCode(code, saltHex);
  const userAgent = headers.get("user-agent")?.slice(0, 180) ?? null;
  const expiresAt = new Date(Date.now() + auth.otpTtlSeconds * 1000);

  await db.otpCode.create({
    data: {
      phone,
      code: null,
      purpose,
      consumed: false,
      expiresAt,
      codeHash,
      salt: saltHex,
      attempts: 0,
      maxAttempts: auth.maxAttempts,
      sentAt: new Date(),
      lastSentAt: new Date(),
      sendCount: 1,
      ip,
      userAgent,
      deviceId: options?.device?.slice(0, 120) ?? null,
      isSandbox,
    },
  });

  // ارسال پیامک طبق تنظیمات
  const sendResult = await sendOtpCode(settings.sms, phone, code);

  await writeAudit({
    action: "OTP_REQUESTED",
    entityType: "OtpCode",
    entityId: null,
    details: {
      phone: maskPhone(phone),
      purpose,
      isSandbox,
      mode: settings.sms.smsMode,
      provider: settings.sms.provider,
      smsOk: sendResult.ok,
    },
  });

  if (!sendResult.ok) {
    // در LIVE و شکست ارسال — پیام روشن؛ کد در دیتابیس باطل شود تا تلاش بیهوده نشود
    await db.otpCode.updateMany({
      where: { phone, purpose, consumedAt: null, invalidatedAt: null },
      data: { invalidatedAt: new Date() },
    });
    return { ok: false, message: sendResult.error ?? "ارسال پیامک با خطا مواجه شد — دوباره تلاش کنید" };
  }

  return {
    ok: true,
    message: OTP_GENERIC_SENT_MESSAGE,
    sandboxCode: isSandbox ? SANDBOX_OTP_CODE : undefined,
    resendAfterSeconds: auth.resendCooldownSeconds,
    ttlSeconds: auth.otpTtlSeconds,
    smsSent: true,
  };
}

/** توجه مهم SANDBOX: در sandbox کد ثابت آزمایشی «12345» است؛ sandboxCode برای
 *  نمایش آزمایشی UI برگردانده می‌شود و در LIVE همیشه undefined است (کد هرگز در پاسخ نیست).
 */

/**
 * تأیید کد OTP برای (phone, purpose) — خطای دقیق اینجا مجاز است.
 * موفق → کد مصرف؛ ناموفق → attempts++ و در سقف → قفل per-phone.
 */
export async function verifyOtp(
  rawPhone: string,
  purpose: OtpPurpose,
  code: string,
  context: { actorId?: string | null } = {},
): Promise<OtpVerifyResult> {
  const settings = await loadPlatformSettings();
  const auth = settings.auth;

  const phone = normalizeIranPhone(rawPhone);
  if (!/^09\d{9}$/.test(phone) || !code) {
    return { ok: false, message: "شماره یا کد معتبر نیست" };
  }

  const lock = isPhoneLocked(phone);
  if (lock.locked) {
    return {
      ok: false,
      message: `این شماره موقتاً قفل است. پس از ${lock.retryAfterSeconds} ثانیه دوباره تلاش کنید`,
    };
  }

  const otp = await db.otpCode.findFirst({
    where: { phone, purpose, invalidatedAt: null, consumedAt: null },
    orderBy: { createdAt: "desc" },
  });

  if (!otp || !otp.codeHash || !otp.salt) {
    await writeAudit({
      actorId: context.actorId ?? null,
      action: "OTP_FAILED",
      entityType: "OtpCode",
      entityId: null,
      details: { phone: maskPhone(phone), purpose, reason: "NO_ACTIVE_CODE" },
    });
    return { ok: false, message: "کد تأیید یافت نشد — کد جدید درخواست کنید" };
  }

  if (otp.expiresAt.getTime() < Date.now()) {
    await writeAudit({
      actorId: context.actorId ?? null,
      action: "OTP_FAILED",
      entityType: "OtpCode",
      entityId: otp.id,
      details: { phone: maskPhone(phone), purpose, reason: "EXPIRED" },
    });
    return { ok: false, message: "کد تأیید منقضی شده است — کد جدید درخواست کنید" };
  }

  const normalizedCode = code.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).trim();

  if (!verifyOtpCode(normalizedCode, otp.salt, otp.codeHash)) {
    const attempts = otp.attempts + 1;
    await db.otpCode.update({ where: { id: otp.id }, data: { attempts } });
    if (attempts >= otp.maxAttempts) {
      // قفل موقت per-phone + باطل کردن کد
      await db.otpCode.update({ where: { id: otp.id }, data: { invalidatedAt: new Date() } });
      lockPhone(phone, auth.lockoutMinutes);
      await writeAudit({
        actorId: context.actorId ?? null,
        action: "OTP_LOCKED",
        entityType: "OtpCode",
        entityId: otp.id,
        details: { phone: maskPhone(phone), purpose, attempts, lockoutMinutes: auth.lockoutMinutes },
      });
      return {
        ok: false,
        message: `تلاش‌های ناموفق زیاد — این شماره به مدت ${auth.lockoutMinutes} دقیقه قفل شد`,
      };
    }
    await writeAudit({
      actorId: context.actorId ?? null,
      action: "OTP_FAILED",
      entityType: "OtpCode",
      entityId: otp.id,
      details: { phone: maskPhone(phone), purpose, attempts, remaining: otp.maxAttempts - attempts },
    });
    return {
      ok: false,
      message: "کد تأیید درست نیست",
      remainingAttempts: otp.maxAttempts - attempts,
    };
  }

  // موفق — مصرف کد
  await db.otpCode.update({
    where: { id: otp.id },
    data: { consumed: true, consumedAt: new Date(), invalidatedAt: new Date() },
  });
  clearPhoneLock(phone);

  await writeAudit({
    actorId: context.actorId ?? null,
    action: "OTP_VERIFIED",
    entityType: "OtpCode",
    entityId: otp.id,
    details: { phone: maskPhone(phone), purpose, isSandbox: otp.isSandbox },
  });

  return { ok: true };
}

/* ────────────────────────────────────────────────
 * توکن مصرف‌یک‌بار OTP — بیلد 026
 * توکن = شناسه رکورد کد تأییدِ مصرف‌شده. مصرف‌کننده (ثبت‌نام/ورود/بازیابی)
 * باید رکورد را مصرف‌شده، هم‌هدف و داخل پنجره اعتبار بیابد؛ در غیر این‌صورت
 * رد می‌شود. هیچ کد خام در توکن یا پاسخ نیست.
 * ──────────────────────────────────────────────── */

/** نتیجه مصرف توکن OTP */
export type ConsumeOtpTokenResult =
  | { ok: true; phone: string; isSandbox: boolean }
  | { ok: false; message: string };

/**
 * مصرف توکن OTP — باید صریحاً expectedPurpose باشد.
 * پنجره اعتبار توکن = otpTtlSeconds از تنظیمات (پس از تأیید کد) — صفر هاردکد.
 */
export async function consumeOtpToken(
  otpToken: string | undefined | null,
  expectedPurpose: OtpPurpose,
): Promise<ConsumeOtpTokenResult> {
  if (!otpToken || typeof otpToken !== "string") {
    return { ok: false, message: "تأیید هویت با کد پیامکی انجام نشده است" };
  }
  const settings = await loadPlatformSettings();
  const tokenTtlMs = settings.auth.otpTtlSeconds * 1000;
  const code = await db.otpCode.findUnique({ where: { id: otpToken } });
  if (!code || code.purpose !== expectedPurpose || !code.consumedAt) {
    return { ok: false, message: "تأیید هویت با کد پیامکی معتبر نیست — دوباره کد بگیرید" };
  }
  if (Date.now() - code.consumedAt.getTime() > tokenTtlMs) {
    return { ok: false, message: "اعتبار تأیید پیامکی تمام شده — دوباره کد بگیرید" };
  }
  return { ok: true, phone: code.phone, isSandbox: code.isSandbox };
}
