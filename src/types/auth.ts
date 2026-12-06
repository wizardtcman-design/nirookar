/**
 * مدل‌های دامنه احراز هویت — فاز ۲ گام ۲ (نسخه 0.1.2).
 *
 * نقش‌های اکانت = نقش‌های عمومی (مشتری/نصاب/فروشگاه) + ۵ نقش مدیریتی.
 * جلسه واقعی با کوکی httpOnly مدیریت می‌شود؛ کلاینت فقط پروفایل سبک را می‌بیند.
 *
 * جریان ورود دو حالته بر اساس تنظیم otpEnabled پنل مدیریت:
 *  - otpEnabled=false (پیش‌فرض): ورود با شماره موبایل + رمز عبور؛ ثبت‌نام با
 *    «موبایل + کد ملی یکتا + نام + رمز عبور» و فیلد اختصاصی نقش.
 *  - otpEnabled=true: جریان کد تأیید (Sandbox فعلی تا اتصال سرویس پیامک).
 */

export type UserRole = "customer" | "installer" | "shop";

/** نوع فیلد شناسه ورود — نقش‌های آینده می‌توانند نوع جدید اضافه کنند */
export type IdentifierType = "email-or-phone" | "phone";

export type AccountRole = UserRole | "super_admin" | "ops_manager" | "finance_manager" | "support_specialist" | "auditor";

/**
 * وضعیت پرونده:
 *  - INCOMPLETE: ثبت‌نام اولیه انجام شده؛ مدارک هنوز از پنل شخصی ارسال نشده
 *  - PENDING_VERIFICATION: مدارک ارسال شده؛ در انتظار تأیید حضوری قرارداد و سفته
 *  - ACTIVE: تأیید شده توسط ادمین
 *  - REJECTED: رد شده
 */
export type ProfileStatus = "INCOMPLETE" | "PENDING_VERIFICATION" | "ACTIVE" | "REJECTED";

/** پروفایل سبک کاربر که کلاینت می‌بیند (بدون هیچ داده محرمانه) */
export interface AuthUser {
  id: string;
  role: AccountRole;
  displayName: string;
  profileStatus: ProfileStatus;
}

/** داده‌های ثبت‌نام اولیه مشتری — رمز الزامی در حالت پیش‌فرض (بدون OTP) */
export interface CustomerRegistration {
  role: "customer";
  phone: string;
  password: string;
  firstName: string;
  lastName: string;
  nationalId: string;
  city: string;
  neighborhood?: string;
  photoUrl?: string | null;
  /**
   * بیلد 011 — حالت آزمایشی (محیط تست): حساب ساخته‌شده با این پرچم در ثبت‌نام
   * دوباره با همان کد ملی/موبایل خودکار حذف و جایگزین می‌شود و در
   * «پاک‌سازی داده‌های آزمایشی» حذف می‌شود. فقط وقتی حالت نمایشی سرور فعال است معتبر است.
   */
  isTest?: boolean;
}

/** داده‌های ثبت‌نام اولیه نصاب — مدارک بعداً از پنل شخصی ارسال می‌شود */
export interface InstallerRegistration {
  role: "installer";
  phone: string;
  password: string;
  firstName: string;
  lastName: string;
  nationalId: string;
  city: string;
  workHistory: string;
  /** بیلد 013 — شغل اصلی از رجیستری مشاغل ساختمانی (الزامی) */
  mainTrade: string;
  /** بیلد 013 — تا ۲ شغل فرعی از رجیستری (اختیاری) */
  secondaryTrades?: string[];
  /** تخصص‌های قدیمی — دیگر الزامی نیستند (سازگاری با جریان OTP قدیمی) */
  specialties?: string[];
  /** بیلد 011 — حالت آزمایشی (توضیح در CustomerRegistration.isTest) */
  isTest?: boolean;
}

/** داده‌های ثبت‌نام اولیه فروشگاه/همکار — مدارک بعداً از پنل شخصی ارسال می‌شود */
export interface ShopRegistration {
  role: "shop";
  phone: string;
  password: string;
  firstName: string;
  lastName: string;
  nationalId: string;
  city: string;
  shopName: string;
  /** بیلد ۰۱۸ — دسته فروشگاه (فروشگاه مکمل هر شغل) — الزامی؛ از SHOP_CATEGORIES_REGISTRY */
  categoryCode: string;
  /** بیلد 011 — حالت آزمایشی (توضیح در CustomerRegistration.isTest) */
  isTest?: boolean;
}

/**
 * بیلد 026 — فیلدهای مشترک جدید جریان ثبت‌نام:
 * - acceptedTerms: تیک پذیرش قوانین (الزامی طبق auth.requireTermsAcceptance)؛
 * - otpToken: توکن کد تأیید ثبت‌نام وقتی signupOtpEnabled روشن است.
 */
interface RegistrationCommon {
  acceptedTerms?: boolean;
  otpToken?: string;
}

export type RegistrationData = CustomerRegistration & RegistrationCommon
  | InstallerRegistration & RegistrationCommon
  | ShopRegistration & RegistrationCommon;

export type OtpRequestResult = {
  ok: true;
  sandbox: true;
  devCode: string;
  expiresInSec: number;
};

export type OtpVerifyResult =
  | { ok: true; isNew: false; user: AuthUser }
  | { ok: true; isNew: true; phone: string };

/**
 * بازیابی رمز عبور — بیلد 010 (دستور مالک):
 * تأیید هویت با «موبایل + کد ملی» سپس تعیین رمز جدید.
 * displayName ماسک‌شده است (نام + حرف اول نام خانوادگی) تا هویت کامل افشا نشود.
 */
export type PasswordResetVerifyResult = {
  ok: true;
  displayName: string;
};


/* ── بیلد 026 — جریان OTP کامل (سقف نرخ، قفل، انتخاب نقش، بازیابی) ── */

/** هدف کد تأیید — مشترک با هسته */
export type OtpPurposeV2 = "SIGNUP" | "LOGIN" | "RECOVERY" | "PHONE_CHANGE";

/** درخواست کد (سطح جدید) — پاسخ عمومی ضد-شمارش + پارامترهای شمارش معکوس UI */
export type OtpV2RequestResult = {
  ok: true;
  message: string;
  sandbox: boolean;
  sandboxBanner: string | null;
  /** کد آزمایشی فقط در SANDBOX */
  sandboxCode: string | null;
  resendAfterSeconds: number;
  ttlSeconds: number;
  otpLength: number;
};

/** تأیید کد (سطح جدید) */
export type OtpV2VerifyResult =
  | { ok: true; otpToken: string; isNew: false; accounts: { role: string; displayName: string }[] }
  | { ok: true; otpToken: string; isNew: true; accounts: [] };

/** ورود با توکن OTP — انتخاب نقش برای حساب چندنقشی */
export type OtpLoginResult =
  | { ok: true; user: AuthUser; token?: string }
  | { ok: false; needRoleSelection: true; accounts: { role: string; displayName: string }[]; error: string };

/** شروع بازیابی رمز — روش از ادمین تعیین می‌شود */
export type RecoveryRequestResult = {
  ok: true;
  method: "OTP" | "NATIONAL_ID";
  message: string;
  sandbox: boolean;
  sandboxCode: string | null;
  resendAfterSeconds: number;
  ttlSeconds: number;
  otpLength: number;
};

export type ApiError = { ok: false; error: string };

/* ── پروفایل شخصی (پنل کاربر) ── */

/** روزشمار عضویت در پاسخ پروفایل — بیلد 013 */
export interface MemberSinceData {
  jalaliDate: string;
  durationText: string;
  totalDays: number;
}

export interface InstallerOwnProfile {
  fullName: string;
  phone: string;
  nationalId: string;
  city: string;
  workHistory: string;
  specialties: string[];
  /** بیلد 013 — شغل اصلی از رجیستری مشاغل (null یعنی پرونده قدیمی؛ با انتخاب در پنل پر می‌شود) */
  mainTrade: string | null;
  /** بیلد 013 — تا ۲ شغل فرعی */
  secondaryTrades: string[];
  /** بیلد 013 — سه شاخص اعتبار ۰ تا ۱۰۰ (null یعنی هنوز ثبت نشده) */
  punctualityScore: number | null;
  satisfactionScore: number | null;
  qualityScore: number | null;
  /** ستاره و برچسب اعتبار محاسبه‌شده موتور مشترک */
  trustScore: number;
  trustLabel: string;
  trustStars: number;
  /** روزشمار عضویت — بیلد 013 */
  memberSince: MemberSinceData;
  /** تعداد نمونه‌کار ثبت‌شده */
  portfolioCount: number;
  postalCode: string | null;
  residenceAddress: string | null;
  sheba: string | null;
  photoUrl: string | null;
  nationalCardUrl: string | null;
  /** بیلد ۰۱۸ — فیلدهای تخصصی خدمت وانت بار (فقط وقتی شغل وانت بار فعال است) */
  vanetbar: {
    vehicleType: string | null;
    loadCapacityKg: number | null;
    hasHelper: boolean | null;
  };
}

export interface ShopOwnProfile {
  shopName: string;
  ownerName: string;
  phone: string;
  nationalId: string;
  contactPhone: string;
  postalCode: string | null;
  address: string | null;
  sheba: string | null;
  logoUrl: string | null;
  nationalCardUrl: string | null;
}

export interface CustomerOwnProfile {
  displayName: string;
  phone: string;
  /** کد ملی — برای نمایش در پنل مشتری (0.1.4) */
  nationalId: string | null;
  city: string;
  neighborhood: string | null;
  photoUrl: string | null;
}

export type OwnProfileResult =
  | { ok: true; role: "installer"; status: ProfileStatus; profile: InstallerOwnProfile; verifiedByName: string | null }
  | { ok: true; role: "shop"; status: ProfileStatus; profile: ShopOwnProfile; verifiedByName: string | null }
  | { ok: true; role: "customer"; status: ProfileStatus; profile: CustomerOwnProfile }
  | { ok: true; role: Exclude<AccountRole, UserRole>; status: ProfileStatus; profile: { displayName: string; phone: string } };

/** مدارک احراز هویت نصاب — از کارت «تکمیل احراز هویت و مدارک» */
export interface InstallerDocuments {
  postalCode: string;
  residenceAddress: string;
  sheba: string;
  photoUrl: string;
  nationalCardUrl: string;
}

/** مدارک احراز هویت فروشگاه */
export interface ShopDocuments {
  postalCode: string;
  address: string;
  sheba: string;
  logoUrl: string;
  nationalCardUrl: string;
  contactPhone?: string;
}
