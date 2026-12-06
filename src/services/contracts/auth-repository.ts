import type {
  ApiError,
  AuthUser,
  InstallerDocuments,
  OtpPurposeV2,
  OtpRequestResult,
  OtpV2RequestResult,
  OtpV2VerifyResult,
  OtpLoginResult,
  OtpVerifyResult,
  OwnProfileResult,
  PasswordResetVerifyResult,
  RecoveryRequestResult,
  RegistrationData,
  ShopDocuments,
} from "@/types/auth";

/**
 * قرارداد لایه دسترسی به سرویس احراز هویت — فاز ۲ گام ۲.
 *
 * رابط کاربری فقط به این قرارداد وابسته است، نه به پیاده‌سازی مشخص.
 * پیاده‌سازی فعلی: HttpAuthRepository (API Routes + SQLite/Prisma).
 * تعویض آینده به PostgreSQL یا سرویس خارجی فقط با جایگزینی همین
 * پیاده‌سازی انجام می‌شود و هیچ تغییر UI لازم ندارد (اصل وابستگی معکوس).
 */
export interface AuthRepository {
  /* ── بیلد 026 — جریان OTP کامل (سقف نرخ، قفل موقت، انتخاب نقش، بازیابی) ── */
  /** درخواست کد تأیید با هدف مشخص */
  requestOtpV2(phone: string, purpose: OtpPurposeV2, deviceId?: string): Promise<OtpV2RequestResult>;
  /** ارسال مجدد کد — با cooldown */
  resendOtpV2(phone: string, purpose: OtpPurposeV2, deviceId?: string): Promise<OtpV2RequestResult>;
  /** تأیید کد — برای LOGIN فهرست نقش‌ها */
  verifyOtpV2(phone: string, purpose: OtpPurposeV2, code: string, deviceId?: string): Promise<OtpV2VerifyResult>;
  /** ورود با توکن OTP + انتخاب نقش */
  loginWithOtpToken(otpToken: string, role?: string | null, channel?: "web" | "mobile"): Promise<OtpLoginResult>;
  /** شروع بازیابی رمز */
  recoveryRequest(phone: string, method: "OTP" | "NATIONAL_ID"): Promise<RecoveryRequestResult>;
  /** تعیین رمز جدید با توکن OTP بازیابی */
  recoveryReset(otpToken: string, newPassword: string): Promise<void>;
  /** درخواست کد تأیید (فقط در حالت otpEnabled فعال) */
  requestOtp(phone: string): Promise<OtpRequestResult>;
  /**
   * تأیید کد — کاربر موجود ورود می‌کند؛ کاربر جدید باید ثبت‌نام کند.
   * role اختیاری: با حساب‌های چندنقشی روی یک موبایل، نقش درخواستی اولویت دارد.
   */
  verifyOtp(phone: string, code: string, role?: string): Promise<OtpVerifyResult>;
  /**
   * ورود با شماره موبایل + رمز عبور (حالت پیش‌فرض otpEnabled خاموش).
   * role اختیاری: با حساب‌های چندنقشی روی یک موبایل، نقش درخواستی اولویت دارد.
   */
  loginWithPassword(phone: string, password: string, role?: string): Promise<AuthUser>;
  /** ثبت‌نام اولیه متناسب با نقش + ایجاد نشست (ورود بلافاصله به پنل شخصی) */
  register(data: RegistrationData): Promise<AuthUser>;
  /**
   * بیلد 010 — گام اول فراموشی رمز: تأیید هویت با «موبایل + کد ملی».
   * در صورت همخوانی، نام ماسک‌شده صاحب حساب برمی‌گردد.
   */
  verifyPasswordReset(phone: string, nationalId: string): Promise<PasswordResetVerifyResult>;
  /**
   * بیلد 010 — گام دوم فراموشی رمز: تعیین رمز جدید برای همه حساب‌های
   * همخوان با جفت «موبایل + کد ملی» (تا ۳ نقش با یک هویت).
   */
  confirmPasswordReset(phone: string, nationalId: string, newPassword: string): Promise<void>;
  /** پروفایل کامل کاربر لاگین‌شده (فقط خودش) */
  getMyProfile(): Promise<OwnProfileResult>;
  /** ارسال/ویرایش مدارک احراز هویت نصاب از پنل شخصی */
  submitInstallerDocuments(documents: InstallerDocuments): Promise<{ status: string }>;
  /** ارسال/ویرایش مدارک احراز هویت فروشگاه از پنل شخصی */
  submitShopDocuments(documents: ShopDocuments): Promise<{ status: string }>;
  /** به‌روزرسانی عکس پروفایل مشتری (اختیاری) — گام ۴ بخش اول */
  updateCustomerPhoto(photoUrl: string | null): Promise<{ photoUrl: string | null }>;
  /** کاربر لاگین‌شده فعلی (یا null) */
  me(): Promise<AuthUser | null>;
  /** خروج از حساب */
  logout(): Promise<void>;
  /**
   * بیلد 011 — حذف کامل حساب خودم (پروفایل + منتخب‌ها + کیف پول + نشست‌ها)
   * برای ثبت‌نام مجدد بلافاصله با همان شماره و کد ملی (دستور مالک).
   */
  deleteOwnAccount(): Promise<void>;
  /**
   * بیلد 011 — پاک‌سازی همه داده‌های آزمایشی (فقط حساب‌های isTest).
   * فقط در حالت نمایشی سرور کار می‌کند؛ تعداد حذف‌شده برمی‌گردد.
   */
  purgeTestAccounts(): Promise<{ deleted: number }>;
}

export type { ApiError };
