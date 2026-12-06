import type { AuthRepository } from "@/services/contracts/auth-repository";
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
 * پیاده‌سازی واقعی قرارداد AuthRepository روی API Routes + SQLite (Prisma).
 *
 * نشست با کوکی httpOnly سمت سرور مدیریت می‌شود؛ این کلاس فقط JSON تمیز را
 * به لایه UI برمی‌گرداند و خطاها را به شکل صادقانه propagate می‌کند.
 * تعویض دیتابیس (مثلاً PostgreSQL) هیچ تغییری در این فایل یا UI نمی‌خواهد.
 */

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    credentials: "same-origin",
  });

  const data = (await response.json().catch(() => null)) as (T & ApiError) | null;
  if (!response.ok || !data || data.ok === false) {
    const message = data && typeof data.error === "string" ? data.error : "خطای ارتباط با سرور. دوباره تلاش کنید.";
    throw new Error(message);
  }
  return data;
}

export class HttpAuthRepository implements AuthRepository {
  /* ── بیلد 026 — جریان OTP کامل ── */

  /** درخواست کد تأیید با هدف مشخص (سقف نرخ/قفل سمت سرور) */
  async requestOtpV2(phone: string, purpose: OtpPurposeV2, deviceId?: string): Promise<OtpV2RequestResult> {
    return requestJson<OtpV2RequestResult>("/api/auth/otp/request", {
      method: "POST",
      body: JSON.stringify({ phone, purpose, deviceId }),
    });
  }

  /** ارسال مجدد کد — cooldown از تنظیمات */
  async resendOtpV2(phone: string, purpose: OtpPurposeV2, deviceId?: string): Promise<OtpV2RequestResult> {
    return requestJson<OtpV2RequestResult>("/api/auth/otp/resend", {
      method: "POST",
      body: JSON.stringify({ phone, purpose, deviceId }),
    });
  }

  /** تأیید کد — برای LOGIN فهرست نقش‌ها برمی‌گردد؛ خطای دقیق اینجا مجاز است */
  async verifyOtpV2(phone: string, purpose: OtpPurposeV2, code: string, deviceId?: string): Promise<OtpV2VerifyResult> {
    return requestJson<OtpV2VerifyResult>("/api/auth/otp/verify", {
      method: "POST",
      body: JSON.stringify({ phone, purpose, code, deviceId }),
    });
  }

  /** ورود با توکن OTP + انتخاب نقش (حساب چندنقشی) */
  async loginWithOtpToken(otpToken: string, role?: string | null, channel: "web" | "mobile" = "web"): Promise<OtpLoginResult> {
    return requestJson<OtpLoginResult>("/api/auth/login/otp", {
      method: "POST",
      body: JSON.stringify({ otpToken, role, channel }),
    });
  }

  /** شروع بازیابی رمز — روش OTP یا کد ملی (از تنظیمات ادمین) */
  async recoveryRequest(phone: string, method: "OTP" | "NATIONAL_ID"): Promise<RecoveryRequestResult> {
    return requestJson<RecoveryRequestResult>("/api/auth/recovery/request", {
      method: "POST",
      body: JSON.stringify({ phone, method }),
    });
  }

  /** تعیین رمز جدید با توکن OTP بازیابی — همه نشست‌ها باطل می‌شوند */
  async recoveryReset(otpToken: string, newPassword: string): Promise<void> {
    await requestJson<{ ok: true; message: string }>("/api/auth/recovery/reset", {
      method: "POST",
      body: JSON.stringify({ otpToken, password: newPassword }),
    });
  }

  async requestOtp(phone: string): Promise<OtpRequestResult> {
    return requestJson<OtpRequestResult>("/api/auth", {
      method: "POST",
      body: JSON.stringify({ action: "request", phone }),
    });
  }

  async verifyOtp(phone: string, code: string, role?: string): Promise<OtpVerifyResult> {
    return requestJson<OtpVerifyResult>("/api/auth", {
      method: "POST",
      body: JSON.stringify({ action: "verify", phone, code, role }),
    });
  }

  async loginWithPassword(phone: string, password: string, role?: string): Promise<AuthUser> {
    const result = await requestJson<{ ok: true; user: AuthUser }>("/api/auth", {
      method: "POST",
      body: JSON.stringify({ action: "login-password", phone, password, role }),
    });
    return result.user;
  }

  async register(data: RegistrationData): Promise<AuthUser> {
    const result = await requestJson<{ ok: true; user: AuthUser }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(data),
    });
    return result.user;
  }

  /** بیلد 010 — گام اول فراموشی رمز: تأیید هویت با موبایل + کد ملی */
  async verifyPasswordReset(phone: string, nationalId: string): Promise<PasswordResetVerifyResult> {
    return requestJson<PasswordResetVerifyResult>("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ action: "verify", phone, nationalId }),
    });
  }

  /** بیلد 010 — گام دوم فراموشی رمز: تعیین رمز جدید */
  async confirmPasswordReset(phone: string, nationalId: string, newPassword: string): Promise<void> {
    await requestJson<{ ok: true }>("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ action: "confirm", phone, nationalId, newPassword }),
    });
  }

  async getMyProfile(): Promise<OwnProfileResult> {
    return requestJson<OwnProfileResult>("/api/profile");
  }

  async submitInstallerDocuments(documents: InstallerDocuments): Promise<{ status: string }> {
    return requestJson<{ ok: true; status: string }>("/api/profile/documents", {
      method: "PUT",
      body: JSON.stringify(documents),
    });
  }

  async submitShopDocuments(documents: ShopDocuments): Promise<{ status: string }> {
    return requestJson<{ ok: true; status: string }>("/api/profile/documents", {
      method: "PUT",
      body: JSON.stringify(documents),
    });
  }

  /** عکس پروفایل مشتری — PATCH /api/profile (گام ۴ بخش اول) */
  async updateCustomerPhoto(photoUrl: string | null): Promise<{ photoUrl: string | null }> {
    const result = await requestJson<{ ok: true; photoUrl: string | null }>("/api/profile", {
      method: "PATCH",
      body: JSON.stringify({ photoUrl }),
    });
    return { photoUrl: result.photoUrl };
  }

  async me(): Promise<AuthUser | null> {
    const data = await requestJson<{ ok: true; user: AuthUser | null }>("/api/auth");
    return data.user;
  }

  async logout(): Promise<void> {
    await requestJson<{ ok: true }>("/api/auth", { method: "DELETE" });
  }

  /** بیلد 011 — حذف کامل حساب خودم برای ثبت‌نام مجدد (دستور مالک) */
  async deleteOwnAccount(): Promise<void> {
    await requestJson<{ ok: true }>("/api/auth/account", { method: "DELETE" });
  }

  /** بیلد 011 — پاک‌سازی همه داده‌های آزمایشی (فقط حالت نمایشی سرور) */
  async purgeTestAccounts(): Promise<{ deleted: number }> {
    const result = await requestJson<{ ok: true; deleted: number }>("/api/admin/demo", {
      method: "POST",
      body: JSON.stringify({ action: "purge-test-users" }),
    });
    return { deleted: result.deleted };
  }
}
