import { NextResponse } from "next/server";
import { SPECIALTY_KEYS } from "@shared/specialties";
import { validateInstallerTrades, deriveProviderKind, TRANSPORT_TRADE_KEY } from "@shared/trades";
import { isValidShopCategoryCode } from "@shared/shop-categories";
import { CURRENT_TERMS_VERSION } from "@shared/auth-core";
import {
  isValidIranianNationalId,
  isValidMobile,
  normalizeDigits,
  validateRequiredText,
} from "@shared/validation";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { hashPassword } from "@/server/password";
import { consumeOtpToken } from "@/server/otp";
import { ensureSeed, isDemoModeEnabled } from "@/server/seed";
import { createSession } from "@/server/session";
import { refreshSearchRowSafely } from "@/server/search-indexer";

/**
 * POST /api/auth/register — ثبت‌نام اولیه سه نقش (فاز ۲ گام ۳ — نسخه 0.1.3).
 *
 * جریان طبق دستور مالک:
 *  - ثبت‌نام اولیه = «شماره موبایل + کد ملی (الزامی؛ یکتا به‌ازای هر نقش) +
 *    نام و نام خانوادگی + رمز عبور» + فیلد اختصاصی نقش:
 *      نصاب: تخصص‌ها + سابقه کار قبلی / فروشگاه: نام فروشگاه / مشتری: حداقل داده.
 *  - قانون یکتایی چندنقشی (0.1.3): یک کد ملی/موبایل در هر نقش فقط یک حساب؛
 *    همان شخص در نقش‌های دیگر هم می‌تواند حساب جداگانه داشته باشد.
 *    هشدار ادمین (Audit Log) فقط برای تکرار در «همان نقش» ثبت می‌شود.
 *  - رمز عبور الزامی است مگر وقتی سوئیچ otpEnabled در تنظیمات پنل فعال باشد
 *    (جریان قدیمی OTP — آنجا رمز اختیاری است).
 *  - مدارک (کد پستی، آدرس، شبا، عکس‌ها) دیگر در ثبت‌نام جمع نمی‌شوند؛ از کارت
 *    «تکمیل احراز هویت و مدارک» در پنل شخصی نصاب/فروشگاه ارسال می‌شوند.
 *  - وضعیت اولیه نصاب/فروشگاه: INCOMPLETE → پس از ارسال مدارک: PENDING_VERIFICATION
 *    → پس از تأیید حضوری قرارداد و سفته توسط ادمین: ACTIVE.
 *  - کاربر بلافاصله پس از ثبت‌نام وارد پنل شخصی خود می‌شود (نشست واقعی ایجاد می‌شود).
 */

const MAX_IMAGE_CHARS = 800_000; // حدود ۶۰۰ کیلوبایت dataURL — تصاویر سمت کلاینت فشرده می‌شوند
const MIN_PASSWORD_LENGTH = 6;

type RegisterRole = "customer" | "installer" | "shop";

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

function isImageDataUrl(raw: unknown): raw is string {
  return (
    typeof raw === "string" &&
    raw.startsWith("data:image/") &&
    raw.length <= MAX_IMAGE_CHARS
  );
}

function bad(message: string, status = 400) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

async function getPlatformSettings() {
  const { sanitizePlatformSettings } = await import("@shared/platform-settings");
  const settings = await db.platformSettings.findUnique({ where: { id: "singleton" } });
  if (!settings) {
    const { DEFAULT_PLATFORM_SETTINGS } = await import("@shared/platform-settings");
    return DEFAULT_PLATFORM_SETTINGS;
  }
  return sanitizePlatformSettings(JSON.parse(settings.dataJson) as Record<string, unknown>);
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "P2002"
  );
}

/**
 * بیلد 011/012 (دستور مالک): حذف امن حساب قبلی هنگام ثبت‌نام دوباره در محیط آزمایشی.
 * دو مسیر مجاز:
 *  ۱) حساب موجود خودش «آزمایشی» (isTest=true) باشد؛
 *  ۲) اثبات هویت (بیلد 012): حساب موجود دقیقاً همان شماره موبایل + همان کد ملی +
 *     همان نقش باشد — حتی اگر قبل از وجود سوئیچ آزمایشی ثبت شده باشد (isTest=false).
 *     دانستن «هم شماره و هم کد ملی» همان شخص را ثابت می‌کند؛ حساب دیگران هرگز
 *     به‌صورت خودکار حذف نمی‌شود.
 */
async function deleteReplacedAccount(
  existing: { id: string; isTest: boolean; phone: string; nationalId: string | null; displayName: string },
  phone: string,
  nationalId: string,
  role: string,
): Promise<boolean> {
  const ownershipProof = existing.phone === phone && existing.nationalId === nationalId;
  if (!existing.isTest && !ownershipProof) return false;
  await db.user.delete({ where: { id: existing.id } });
  await writeAudit({
    action: "TEST_ACCOUNT_REPLACED",
    entityType: "User",
    entityId: existing.id,
    details: {
      displayName: existing.displayName,
      role,
      reason: existing.isTest ? "TEST_ACCOUNT" : "OWNERSHIP_PROOF_SAME_PHONE_AND_NID",
      note: existing.isTest
        ? "ثبت‌نام آزمایشی دوباره — حساب آزمایشی قبلی پاک شد"
        : "ثبت‌نام آزمایشی دوباره با همان شماره و کد ملی — حساب قبلی (بدون نشان آزمایشی) با اثبات هویت پاک شد",
    },
  });
  return true;
}

export async function POST(request: Request) {
  await ensureSeed();

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return bad("درخواست نامعتبر است.");
  }

  const phone = normalizePhone(body.phone);
  if (!phone) return bad("شماره موبایل معتبر نیست.");

  // ── بیلد 026 — تأیید پیامکی ثبت‌نام ──
  // وقتی signupOtpEnabled روشن است، ثبت‌نام فقط با توکن OTP تأییدشده (purpose=SIGNUP)
  // پذیرفته می‌شود؛ شماره از توکن (منبع حقیقت) خوانده می‌شود.
  const settingsForOtp = await getPlatformSettings();
  let verifiedPhone = phone;
  const otpToken = typeof body.otpToken === "string" && body.otpToken.trim() ? body.otpToken.trim() : null;
  if (settingsForOtp.auth.otpEnabled && settingsForOtp.auth.signupOtpEnabled) {
    const tokenResult = await consumeOtpToken(otpToken, "SIGNUP");
    if (!tokenResult.ok) return bad(tokenResult.message, 401);
    verifiedPhone = tokenResult.phone;
  }

  // ── بیلد 026 — پذیرش قوانین ──
  const acceptedTerms = body.acceptedTerms === true;
  if (settingsForOtp.auth.requireTermsAcceptance && !acceptedTerms) {
    return bad("برای ثبت‌نام باید قوانین و شرایط استفاده را بپذیرید.");
  }

  const role = body.role;
  if (role !== "customer" && role !== "installer" && role !== "shop") {
    return bad("نقش ثبت‌نام نامعتبر است.");
  }
  const registerRole = role as RegisterRole;

  // ── بیلد 011: سوئیچ «حالت آزمایشی» — فقط وقتی حالت نمایشی سرور فعال باشد معتبر است ──
  const isTest = isDemoModeEnabled() && body.isTest === true;

  // ── کد ملی: الزامی و یکتا به‌ازای هر نقش (ترکیب nationalId + role) ──
  //    بیلد 012: اعتبارسنجی کد ملی قبل از بررسی تکراری‌ها منتقل شد تا بتوان
  //    «اثبات هویت» (همان شماره + همان کد ملی) را در جایگزینی آزمایشی بررسی کرد.
  const nationalId = normalizeNationalId(body.nationalId);
  if (typeof body.nationalId === "string" && normalizeDigits(body.nationalId).replace(/\D/g, "") && !nationalId) {
    return bad("کد ملی معتبر نیست (الگوریتم صحت‌سنجی ایران رد شد).");
  }
  if (!nationalId) return bad("کد ملی الزامی است و باید معتبر باشد.");

  // ── قفل موبایل/کد ملی به‌ازای هر نقش + محیط آزمایشی (بیلد 012) ──
  //    جایگزینی فقط برای حساب آزمایشی یا حساب با «اثبات هویت» (همان شماره +
  //    همان کد ملی در همان نقش) مجاز است؛ بقیه با پیام راهنما رد می‌شوند.
  const existingPhoneSameRole = await db.user.findFirst({ where: { phone: verifiedPhone, role: registerRole } });
  const duplicateUser = await db.user.findFirst({ where: { nationalId, role: registerRole } });

  const replaceable = (existing: { id: string; isTest: boolean; phone: string; nationalId: string | null }) =>
    existing.isTest || (existing.phone === verifiedPhone && existing.nationalId === nationalId);

  const victims = new Map<string, { isTest: boolean; phone: string; nationalId: string | null; displayName: string }>();
  if (existingPhoneSameRole) {
    if (replaceable(existingPhoneSameRole)) {
      victims.set(existingPhoneSameRole.id, existingPhoneSameRole);
    } else {
      return bad(
        "این شماره قبلاً برای همین نقش ثبت شده است. اگر حساب خودتان است: سوئیچ «حالت آزمایشی» را روشن کنید و همان شماره و کد ملیِ همان حساب را وارد کنید تا حساب قبلی جایگزین شود؛ یا با «فراموشی رمز عبور» وارد شوید.",
        409,
      );
    }
  }
  if (duplicateUser) {
    if (replaceable(duplicateUser)) {
      victims.set(duplicateUser.id, duplicateUser);
    } else {
      // حساب واقعی دیگری — هشدار ادمین فقط برای تکرار در «همان نقش» (دستور مالک — نسخه 0.1.3)
      await writeAudit({
        action: "DUPLICATE_NATIONAL_ID_ATTEMPT",
        entityType: "User",
        entityId: duplicateUser.id,
        details: {
          attemptedRole: registerRole,
          existingRole: duplicateUser.role,
          existingName: duplicateUser.displayName,
          scope: "SAME_ROLE",
        },
      });
      return bad(
        "این کد ملی قبلاً در همین نقش ثبت شده است. اگر حساب خودتان است: سوئیچ «حالت آزمایشی» را روشن کنید و همان شماره موبایل و کد ملیِ همان حساب را وارد کنید تا حساب قبلی جایگزین شود؛ یا با «فراموشی رمز عبور» وارد شوید.",
        409,
      );
    }
  }
  // بیلد 012 — حذف حساب‌های جایگزین‌شونده (حساب آزمایشی یا با اثبات هویت)؛ فقط یک‌بار
  for (const [victimId, victim] of victims) {
    await deleteReplacedAccount({ id: victimId, ...victim }, verifiedPhone, nationalId, registerRole);
  }

  // پرونده‌های قدیمی همان نقش که کد ملی‌شان فقط در جدول پروفایل است
  if (registerRole === "installer") {
    const legacyInstaller = await db.installerProfile.findUnique({ where: { nationalId } });
    if (legacyInstaller) {
      await writeAudit({
        action: "DUPLICATE_NATIONAL_ID_ATTEMPT",
        entityType: "InstallerProfile",
        entityId: legacyInstaller.id,
        details: { attemptedRole: registerRole, note: "مغایرت با پرونده قدیمی فاز قبل", scope: "SAME_ROLE" },
      });
      return bad("این کد ملی قبلاً برای یک پرونده نصاب ثبت شده است.", 409);
    }
  }
  if (registerRole === "shop") {
    const legacyShop = await db.shopProfile.findUnique({ where: { nationalId } });
    if (legacyShop) {
      await writeAudit({
        action: "DUPLICATE_NATIONAL_ID_ATTEMPT",
        entityType: "ShopProfile",
        entityId: legacyShop.id,
        details: { attemptedRole: registerRole, note: "مغایرت با پرونده قدیمی فاز قبل", scope: "SAME_ROLE" },
      });
      return bad("این کد ملی قبلاً برای یک پرونده فروشگاه ثبت شده است.", 409);
    }
  }

  // ── رمز عبور: الزامی در حالت پیش‌فرض (otpEnabled خاموش) ──
  const settings = await getPlatformSettings();
  const password = typeof body.password === "string" ? body.password : "";
  if (password && password.length < MIN_PASSWORD_LENGTH) {
    return bad(`رمز عبور باید حداقل ${MIN_PASSWORD_LENGTH} کاراکتر باشد.`);
  }
  if (!password && !settings.otpEnabled) {
    return bad("رمز عبور الزامی است (حداقل ۶ کاراکتر).");
  }

  // ── نام و نام خانوادگی (همه نقش‌ها) ──
  const firstName = typeof body.firstName === "string" ? body.firstName.trim() : "";
  const lastName = typeof body.lastName === "string" ? body.lastName.trim() : "";
  const firstNameCheck = validateRequiredText(firstName, 2);
  const lastNameCheck = validateRequiredText(lastName, 2);
  if (!firstNameCheck.ok) return bad(`نام: ${firstNameCheck.message}`);
  if (!lastNameCheck.ok) return bad(`نام خانوادگی: ${lastNameCheck.message}`);

  // شهر باید جزو شهرهای فعالِ تعریف‌شده در پنل ادمین باشد (بدون هاردکد شهر)
  const activeCities = settings.cities;
  const city = typeof body.city === "string" ? body.city.trim() : "";
  if (!activeCities.includes(city)) {
    return bad("شهر انتخاب‌شده در حال حاضر فعال نیست. شهرهای فعال از پنل مدیریت تعیین می‌شود.");
  }

  const passwordHash = password ? hashPassword(password) : null;
  const authMethod = passwordHash ? "PASSWORD" : "OTP_SANDBOX";

  // ─────────────────────────────────────────────
  // مشتری — حداقل داده؛ عکس اختیاری
  // ─────────────────────────────────────────────
  if (registerRole === "customer") {
    const neighborhood = typeof body.neighborhood === "string" ? body.neighborhood.trim() : "";
    const photoUrl = body.photoUrl === undefined || body.photoUrl === null ? null : body.photoUrl;
    if (photoUrl !== null && !isImageDataUrl(photoUrl)) {
      return bad("عکس پروفایل معتبر نیست (حجم زیاد یا قالب نامناسب).");
    }

    let user;
    try {
      user = await db.user.create({
        data: {
          phone: verifiedPhone,
          role: "customer",
          displayName: `${firstName} ${lastName}`.trim(),
          nationalId,
          passwordHash,
          isTest,
          // بیلد 026 — ثبت پذیرش قوانین (نسخه + تاریخ)
          acceptedTermsVersion: acceptedTerms ? CURRENT_TERMS_VERSION : null,
          acceptedTermsAt: acceptedTerms ? new Date() : null,
          customerProfile: {
            create: { city, neighborhood: neighborhood || null, photoUrl },
          },
        },
        include: { customerProfile: true },
      });
    } catch (createError) {
      // مسابقه همزمانی: قید یکتایی ترکیبی (phone+role / nationalId+role) سمت DB
      if (isUniqueViolation(createError)) {
        return bad("این شماره یا کد ملی قبلاً برای همین نقش ثبت شده است؛ لطفاً وارد شوید.", 409);
      }
      throw createError;
    }

    await writeAudit({
      actorId: user.id,
      actorName: user.displayName,
      actorRole: "customer",
      action: "USER_REGISTERED",
      entityType: "CustomerProfile",
      entityId: user.customerProfile?.id ?? null,
      details: { role: "customer", city, method: authMethod, isTest },
    });

    /* ── بیلد 023 — انتساب معرف فروشگاه در ثبت‌نام مشتری (بخش ۴.۲) ──
       منبع کد: body.refCode یا کوکی nr_ref (از /r/{code}) — با ترتیب body > cookie */
    try {
      const cookieRef = request.headers.get("cookie")?.match(/(?:^|;\s*)nr_ref=([A-HJ-NP-Z2-9]{8})/)?.[1] ?? null;
      const refCode = (typeof body.refCode === "string" && body.refCode.trim().toUpperCase()) || cookieRef;
      if (refCode && !isTest) {
        const { attributeCustomerOnRegister } = await import("@/server/referral");
        const attribution = await attributeCustomerOnRegister({ customerId: user.id, refCode });
        if (attribution.shopId) {
          await writeAudit({
            actorId: user.id,
            actorName: user.displayName,
            actorRole: "customer",
            action: "REFERRAL_REGISTER_ATTRIBUTED",
            entityType: "User",
            entityId: user.id,
            details: { refCode, shopId: attribution.shopId, expiresAt: attribution.expiresAt?.toISOString() ?? null },
          });
        }
      }
    } catch {
      /* خطای انتساب معرف هرگز ثبت‌نام را نمی‌شکند */
    }

    await createSession(user.id, user.role);

    return NextResponse.json({
      ok: true,
      user: { id: user.id, role: "customer", displayName: user.displayName, profileStatus: "ACTIVE" },
    });
  }

  // ─────────────────────────────────────────────
  // نصاب — ثبت‌نام اولیه (هویت + تخصص + سابقه)؛ مدارک از پنل شخصی
  // ─────────────────────────────────────────────
  if (registerRole === "installer") {
    const fullName = `${firstName} ${lastName}`.trim();
    const workHistory = typeof body.workHistory === "string" ? body.workHistory.trim() : "";
    const historyCheck = validateRequiredText(workHistory, 10);
    if (!historyCheck.ok) return bad("سابقه کار و فروشگاه‌های محل فعالیت قبلی باید کامل وارد شود.");

    // بیلد 013 — شغل اصلی الزامی از رجیستری مشاغل + حداکثر ۲ شغل فرعی
    const rawMainTrade = typeof body.mainTrade === "string" ? body.mainTrade.trim() : "";
    const rawSecondary = Array.isArray(body.secondaryTrades) ? body.secondaryTrades : [];
    const tradesCheck = validateInstallerTrades(rawMainTrade, rawSecondary.map((key) => String(key)));
    if (!tradesCheck.ok) return bad(tradesCheck.error);

    // تخصص‌های قدیمی دیگر الزامی نیستند؛ اگر آمدند برای گارانتی دسته‌ای ذخیره می‌شوند
    const rawSpecialties = Array.isArray(body.specialties) ? body.specialties : [];
    const specialties = rawSpecialties
      .map((key) => String(key))
      .filter((key) => SPECIALTY_KEYS.includes(key));

    let user;
    try {
      user = await db.user.create({
        data: {
          phone: verifiedPhone,
          role: "installer",
          displayName: fullName,
          nationalId,
          passwordHash,
          isTest,
          acceptedTermsVersion: acceptedTerms ? CURRENT_TERMS_VERSION : null,
          acceptedTermsAt: acceptedTerms ? new Date() : null,
          installerProfile: {
            create: {
              fullName,
              nationalId,
              city,
              workHistory,
              specialties: JSON.stringify(specialties),
              status: "INCOMPLETE",
              mainTrade: tradesCheck.mainTrade,
              secondaryTrades: JSON.stringify(tradesCheck.secondaryTrades),
              // بیلد 026 — نوع سرویس از حرفه اصلی مشتق می‌شود (وانت بار = TRANSPORT)
              providerKind: deriveProviderKind(tradesCheck.mainTrade),
            },
          },
        },
        include: { installerProfile: true },
      });
    } catch (createError) {
      if (isUniqueViolation(createError)) {
        return bad("این شماره یا کد ملی قبلاً برای نقش نصاب ثبت شده است؛ لطفاً وارد شوید.", 409);
      }
      throw createError;
    }

    await writeAudit({
      actorId: user.id,
      actorName: user.displayName,
      actorRole: "installer",
      action: "USER_REGISTERED",
      entityType: "InstallerProfile",
      entityId: user.installerProfile?.id ?? null,
      details: {
        role: "installer",
        city,
        mainTrade: tradesCheck.mainTrade,
        secondaryTrades: tradesCheck.secondaryTrades,
        method: authMethod,
        isTest,
        note: "ثبت‌نام اولیه — مدارک هنوز از پنل شخصی ارسال نشده (INCOMPLETE)",
      },
    });

    // بیلد ۰۱۹ — ردیف جستجوی نصاب جدید (وضعیت INCOMPLETE در ایندکس نمی‌آید؛
    // refresh فقط ساختار را تضمین می‌کند و پس از تأیید ادمین دوباره صدا زده می‌شود)
    void refreshSearchRowSafely(user.id);
    await createSession(user.id, user.role);

    return NextResponse.json({
      ok: true,
      user: {
        id: user.id,
        role: "installer",
        displayName: user.displayName,
        profileStatus: "INCOMPLETE",
      },
    });
  }

  // ─────────────────────────────────────────────
  // فروشگاه — ثبت‌نام اولیه (نام فروشگاه + هویت مالک)؛ مدارک از پنل شخصی
  // ─────────────────────────────────────────────
  const shopName = typeof body.shopName === "string" ? body.shopName.trim() : "";
  const shopNameCheck = validateRequiredText(shopName, 3);
  if (!shopNameCheck.ok) return bad(`نام فروشگاه: ${shopNameCheck.message}`);
  /**
   * بیلد ۰۱۸ — دسته فروشگاه (فروشگاه مکمل هر شغل): اجباری در ثبت‌نام؛
   * کلید از SHOP_CATEGORIES_REGISTRY — از Dropdown پویا انتخاب می‌شود.
   */
  const categoryCode = typeof body.categoryCode === "string" ? body.categoryCode.trim() : "";
  if (!isValidShopCategoryCode(categoryCode)) {
    return bad("انتخاب دسته‌بندی فروشگاه الزامی است — از فهرست دسته‌ها یکی را انتخاب کنید.");
  }
  const ownerName = `${firstName} ${lastName}`.trim();

  let user;
  try {
    user = await db.user.create({
      data: {
        phone: verifiedPhone,
        role: "shop",
        displayName: shopName,
        nationalId,
        passwordHash,
        isTest,
        acceptedTermsVersion: acceptedTerms ? CURRENT_TERMS_VERSION : null,
        acceptedTermsAt: acceptedTerms ? new Date() : null,
        shopProfile: {
          create: {
            shopName,
            ownerName,
            nationalId,
            contactPhone: verifiedPhone,
            categoryCode,
            status: "INCOMPLETE",
          },
        },
      },
      include: { shopProfile: true },
    });
  } catch (createError) {
    if (isUniqueViolation(createError)) {
      return bad("این شماره یا کد ملی قبلاً برای نقش فروشگاه ثبت شده است؛ لطفاً وارد شوید.", 409);
    }
    throw createError;
  }

  await writeAudit({
    actorId: user.id,
    actorName: user.displayName,
    actorRole: "shop",
    action: "USER_REGISTERED",
    entityType: "ShopProfile",
    entityId: user.shopProfile?.id ?? null,
    details: {
      role: "shop",
      shopName,
      ownerName,
      categoryCode,
      method: authMethod,
      isTest,
      note: "ثبت‌نام اولیه — مدارک هنوز از پنل شخصی ارسال نشده (INCOMPLETE)",
    },
  });
  // بیلد ۰۱۹ — ردیف جستجوی فروشگاه جدید (پس از تأیید ادمین وارد ایندکس می‌شود)
  void refreshSearchRowSafely(user.id);
  await createSession(user.id, user.role);

  return NextResponse.json({
    ok: true,
    user: {
      id: user.id,
      role: "shop",
      displayName: user.displayName,
      profileStatus: "INCOMPLETE",
    },
  });
}
