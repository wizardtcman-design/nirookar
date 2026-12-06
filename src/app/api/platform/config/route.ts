import { NextResponse } from "next/server";
import { sanitizePlatformSettings, type PlatformSettings } from "@shared/platform-settings";
import { CURRENT_TERMS_VERSION } from "@shared/auth-core";
import { db } from "@/lib/db";
import { ensureSeed, isDemoModeEnabled } from "@/server/seed";

/**
 * GET /api/platform/config — پیکربندی عمومی پلتفرم (بدون نیاز به ورود).
 * شامل شهرهای فعال (تعریف‌شده در پنل ادمین) و تنظیمات نمایشی عمومی.
 * هیچ داده محرمانه‌ای (کمیسیون‌ها و ...) از این مسیر خارج نمی‌شود.
 */
export async function GET() {
  await ensureSeed();

  const row = await db.platformSettings.findUnique({ where: { id: "singleton" } });
  const settings: PlatformSettings = row
    ? sanitizePlatformSettings(JSON.parse(row.dataJson) as Partial<PlatformSettings>)
    : (await import("@shared/platform-settings")).DEFAULT_PLATFORM_SETTINGS;

  return NextResponse.json({
    ok: true,
    cities: settings.cities,
    // بیلد 011: حالت نمایشی سرور — فقط در محیط تست فعال است؛ فرم ثبت‌نام با
    // فعال بودن این پرچم، سوئیچ «حالت آزمایشی» را نمایش می‌دهد.
    demoMode: isDemoModeEnabled(),
    bnplEnabled: settings.bnplEnabled,
    bnplInstallments: settings.bnplInstallments,
    bnplLabel: settings.bnplLabel,
    pricingMethodsEnabled: settings.pricingMethodsEnabled,
    videoMaxSeconds: settings.videoMaxSeconds,
    // گارانتی نصب — پویا برای بنر شرایط ویژه مشتری و پروفایل عمومی نصاب
    warrantyEnabled: settings.warrantyEnabled,
    warrantyMaxMonths: settings.warrantyCategories.length
      ? Math.max(...settings.warrantyCategories.map((category) => category.months))
      : null,
    // سوئیچ جریان احراز هویت: false → ورود/ثبت‌نام با رمز عبور، true → کد تأیید
    otpEnabled: settings.otpEnabled,
    // بیلد 026 — تنظیمات احراز هویت OTP برای فرم‌های وب/موبایل
    // (کلید سرویس پیامک و providerStatus هرگز اینجا نیست)
    auth: {
      otpEnabled: settings.auth.otpEnabled,
      signupOtpEnabled: settings.auth.signupOtpEnabled,
      loginOtpEnabled: settings.auth.loginOtpEnabled,
      recoveryOtpEnabled: settings.auth.recoveryOtpEnabled,
      recoveryMethod: settings.auth.recoveryMethod,
      otpLength: settings.auth.otpLength,
      otpTtlSeconds: settings.auth.otpTtlSeconds,
      resendCooldownSeconds: settings.auth.resendCooldownSeconds,
      requireTermsAcceptance: settings.auth.requireTermsAcceptance,
      termsVersion: CURRENT_TERMS_VERSION,
    },
    // بیلد 026 — حالت پیامک برای بنر صادقانه «حالت آزمایشی پیامک»
    smsMode: settings.sms.smsMode,
    // بیلد 026 — کلید عمومی شکایات برای نمایش/مخفی‌سازی منوی «شکایات و پشتیبانی»
    complaintsEnabled: settings.complaints.enabled,
    // بیلد 013 — حداکثر نمونه‌کار نصاب (پویا از تنظیمات ادمین؛ هیچ عدد هاردکد نیست)
    maxPortfolioItems: settings.maxPortfolioItems,
    // بیلد 019 — جستجو و کشف: پیکربندی عمومی صفحه کشف مشتری (صفر هاردکد)
    search: {
      maxPageSize: settings.search.maxPageSize,
      featuredCount: settings.search.featuredCount,
      showVanetbarCard: settings.search.showVanetbarCard,
      emptyQuerySuggestion: settings.search.emptyQuerySuggestion,
    },
    // بیلد 027 — وانت بار: پیکربندی عمومی سفارش حمل برای فرم مشتری
    // (کمیسیون و مبالغ داخلی منتشر نمی‌شود؛ فقط رجیستری‌های عمومی)
    vanetbar: {
      enabled: settings.vanetbar.enabled,
      defaultPricingMethod: settings.vanetbar.defaultPricingMethod,
      allowCalculator: settings.vanetbar.allowCalculator,
      maxPhotos: settings.vanetbar.maxPhotos,
      photoMaxKb: settings.vanetbar.photoMaxKb,
      serviceAreas: settings.vanetbar.serviceAreas,
      loadTypes: settings.vanetbar.loadTypes.filter((t) => t.isActive),
      calculator: settings.vanetbar.allowCalculator
        ? {
            baseFare: settings.vanetbar.calculator.baseFare,
            distanceBands: settings.vanetbar.calculator.distanceBands,
            freeFloors: settings.vanetbar.calculator.freeFloors,
            floorSurchargePerFloor: settings.vanetbar.calculator.floorSurchargePerFloor,
            helperFee: settings.vanetbar.calculator.helperFee,
            nightSurchargePercent: settings.vanetbar.calculator.nightSurchargePercent,
            nightStartHour: settings.vanetbar.calculator.nightStartHour,
            nightEndHour: settings.vanetbar.calculator.nightEndHour,
            bulkySurchargePercent: settings.vanetbar.calculator.bulkySurchargePercent,
          }
        : null,
      bulkyLoadTypes: settings.vanetbar.bulkyLoadTypes,
    },
    // بیلد 015 — موتور سفارش: پیکربندی عمومی سه روش قیمت‌گذاری و BNPL برای
    // فرم‌های ثبت سفارش (مبالغ و سقف‌ها پویا از پنل ادمین؛ کمیسیون منتشر نمی‌شود)
    orders: {
      pricingMethodsEnabled: settings.pricingMethodsEnabled,
      pricing: {
        ...settings.pricing,
        inPersonVisit: {
          ...settings.pricing.inPersonVisit,
          // بیعانه مؤثر سفارش‌های جدید = مقدار پیش‌فرض clamp به بازه مجاز
          depositDefault: Math.min(
            Math.max(settings.visitDepositDefault, settings.pricing.inPersonVisit.depositMin),
            settings.pricing.inPersonVisit.depositMax,
          ),
        },
      },
      bnpl: settings.bnpl,
      // بیلد 016 — قانون ۲ ساعته + پیشنهاد قیمت + تقویم ظرفیت (پویا از پنل ادمین)
      orderPriority: settings.orderPriority,
      proposal: settings.proposal,
      availability: settings.availability,
    },
  });
}
