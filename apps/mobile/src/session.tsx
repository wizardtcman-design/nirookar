import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import type { AdminRole } from "@shared/admin-rbac";
import type { CoreRole } from "@shared/roles-core";
import type { OtpPurpose } from "@shared/auth-core";

import {
  apiGet,
  apiPost,
  apiDelete,
  clearSessionToken,
  connectionErrorMessage,
  connectionErrorCode,
  getSessionToken,
  saveSessionToken,
  type ApiError,
} from "./lib/api-client";
import { revokePushToken } from "./push-client";

/**
 * نشست اپ موبایل — بیلد 014 (دستور مالک): اتصال واقعی به API.
 *
 * تا بیلد 013 ورود/ثبت‌نام موبایل سمت کلاینت شبیه‌سازی می‌شد؛ از این بیلد همه
 * عملیات احراز هویت به سرور واقعی (endpointهای /api/auth/mobile/* و
 * /api/auth/register و /api/auth/reset-password) متصل است:
 *
 *  - توکن نشست در expo-secure-store با کلیدهای nirookar_token / nirookar_role
 *    ذخیره و در همه درخواست‌ها به‌صورت Authorization: Bearer فرستاده می‌شود؛
 *  - هنگام اجرای اپ، نشست از سرور بازیابی می‌شود (GET /api/auth/mobile/me)؛
 *  - خروج، نشست سمت سرور را هم حذف می‌کند (خروج کامل و واقعی)؛
 *  - خطای شبکه هرگز با داده جعلی پوشانده نمی‌شود — وضعیت
 *    «connection: error» برای بنر قرمز صادقانه در صفحه‌ها استفاده می‌شود.
 */

/** نقش‌های دارای پنل — سه نقش اصلی + نقش‌های مدیریتی */
export type AppRole = CoreRole | AdminRole;

export const MAIN_ROLES: readonly ("customer" | "installer" | "shop")[] = ["customer", "installer", "shop"];

/** نقش مدیریتی است؟ (پنل مدیریت موبایل با API واقعی) */
export function isAdminRole(role: AppRole): role is AdminRole {
  return ["super_admin", "ops_manager", "finance_manager", "support_specialist", "auditor"].includes(role);
}

export const MAIN_ROLE_LABELS: Record<"customer" | "installer" | "shop", string> = {
  customer: "مشتری",
  installer: "نصاب",
  shop: "فروشگاه",
};

/** عنوان فارسی نقش‌های مدیریتی (هماهنگ با admin-rbac) */
const ADMIN_ROLE_TITLES: Record<AdminRole, string> = {
  super_admin: "مدیر کل",
  ops_manager: "مدیر عملیات",
  finance_manager: "مدیر مالی",
  support_specialist: "کارشناس پشتیبانی",
  auditor: "بازرس / حسابرس",
};

export function getRoleTitle(role: AppRole): string {
  if (isAdminRole(role)) return ADMIN_ROLE_TITLES[role];
  return MAIN_ROLE_LABELS[role];
}

/** کاربر نشست — داده واقعی از سرور */
export interface SessionUser {
  id: string;
  phone: string;
  role: AppRole;
  displayName: string;
  nationalId?: string | null;
  createdAt?: string;
}

/** نام قدیمی کاربر نشست — برای سازگاری صفحه‌های بیلدهای قبلی */
export type RegisteredUser = SessionUser;

/** وضعیت اتصال سرور برای بنرهای صادقانه صفحه‌ها */
export type ConnectionStatus = "unknown" | "ok" | "error";

interface SessionContextValue {
  user: SessionUser | null;
  /** بازیابی نشست هنگام اجرای اپ هنوز تمام نشده */
  bootstrapping: boolean;
  connection: ConnectionStatus;
  /** آخرین پیام خطای اتصال برای بنر قرمز — بدون داده جعلی */
  connectionMessage: string | null;
  connectionErrorCodeValue: string | null;
  /** ورود واقعی با توکن (POST /api/auth/mobile/login) */
  login: (phone: string, password: string, role: AppRole) => Promise<SessionUser>;
  /** ثبت‌نام واقعی (POST /api/auth/register) + ورود خودکار با توکن */
  register: (payload: RegisterPayload) => Promise<SessionUser>;
  /** خروج کامل — حذف نشست سمت سرور + پاک کردن توکن از SecureStore */
  logout: () => Promise<void>;
  /** تلاش مجدد برای بازیابی نشست/اتصال */
  retryConnection: () => Promise<void>;
  /* ── بیلد 026 — جریان OTP کامل (همگام با وب) ── */
  /** درخواست کد تأیید با هدف مشخص */
  requestOtp: (phone: string, purpose: OtpPurpose) => Promise<OtpV2RequestData>;
  /** ارسال مجدد کد — با cooldown */
  resendOtp: (phone: string, purpose: OtpPurpose) => Promise<OtpV2RequestData>;
  /** تأیید کد — برای LOGIN فهرست نقش‌ها */
  verifyOtp: (phone: string, purpose: OtpPurpose, code: string) => Promise<OtpV2VerifyData>;
  /** ورود با توکن OTP + نقش — نشست Bearer موبایل */
  loginWithOtpToken: (otpToken: string, role?: string | null) => Promise<OtpMobileLoginResult>;
  /** شروع بازیابی رمز */
  recoveryRequestOtp: (phone: string) => Promise<OtpV2RequestData>;
  /** تعیین رمز جدید با توکن OTP بازیابی */
  recoveryResetWithOtp: (otpToken: string, newPassword: string) => Promise<void>;
  /** بیلد 010 — گام اول بازیابی رمز: تأیید جفت «موبایل + کد ملی» */
  verifyResetIdentity: (phone: string, nationalId: string) => Promise<{ ok: boolean; displayName?: string; error?: string }>;
  /** بیلد 010 — تعیین رمز جدید پس از تأیید هویت (POST /api/auth/reset-password) */
  resetPassword: (phone: string, nationalId: string, newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  /** بیلد 011 — حذف حساب خودم از سرور («حذف حساب من و ثبت‌نام مجدد») + خروج */
  deleteMyAccount: () => Promise<void>;
  /** وضعیت پرونده نقش نصاب/فروشگاه از /me — INCOMPLETE → PENDING_VERIFICATION → ACTIVE */
  profileStatus: string | null;
  refreshProfileStatus: () => Promise<void>;
}

/* ── بیلد 026 — داده‌های جریان OTP (همگام با وب) ── */
export interface OtpV2RequestData {
  message: string;
  sandbox: boolean;
  sandboxBanner: string | null;
  sandboxCode: string | null;
  resendAfterSeconds: number;
  ttlSeconds: number;
  otpLength: number;
}

export type OtpV2VerifyData =
  | { ok: true; otpToken: string; isNew: false; accounts: { role: string; displayName: string }[] }
  | { ok: true; otpToken: string; isNew: true; accounts: [] };

export type OtpMobileLoginResult =
  | { ok: true; user: SessionUser }
  | { ok: false; needRoleSelection: true; accounts: { role: string; displayName: string }[]; error: string };

export interface RegisterPayload {
  role: "customer" | "installer" | "shop";
  phone: string;
  password: string;
  firstName: string;
  lastName: string;
  nationalId: string;
  city?: string;
  isTest?: boolean;
  /** نصاب */
  specialtyKeys?: string[];
  mainTrade?: string;
  secondaryTrades?: string[];
  experience?: string;
  /** فروشگاه */
  shopName?: string;
  /** بیلد 026 — تیک پذیرش قوانین + توکن تأیید پیامکی ثبت‌نام */
  acceptedTerms?: boolean;
  otpToken?: string;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [connection, setConnection] = useState<ConnectionStatus>("unknown");
  const [connectionMessage, setConnectionMessage] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [profileStatus, setProfileStatus] = useState<string | null>(null);

  const setConnectionOk = useCallback(() => {
    setConnection("ok");
    setConnectionMessage(null);
    setErrorCode(null);
  }, []);

  const setConnectionError = useCallback((error: unknown) => {
    setConnection("error");
    setConnectionMessage(connectionErrorMessage(error));
    setErrorCode(connectionErrorCode(error));
  }, []);

  /**
   * بازیابی نشست هنگام اجرای اپ: اگر توکن در SecureStore باشد، /me فراخوانی
   * می‌شود. توکن نامعتبر (401) یعنی خروج واقعی — پاک می‌شود. خطای شبکه یعنی
   * حالت «اتصال برقرار نیست» — هیچ حساب جعلی نمایش داده نمی‌شود.
   */
  const bootstrap = useCallback(async () => {
    setBootstrapping(true);
    try {
      const token = await getSessionToken();
      if (!token) {
        setUser(null);
        setProfileStatus(null);
        setConnectionOk();
        return;
      }
      const data = await apiGet<{
        ok: boolean;
        user: { id: string; phone: string; displayName: string; role: string; nationalId: string | null; createdAt: string };
        profileStatus: string | null;
      }>("/api/auth/mobile/me");
      setUser({ ...data.user, role: data.user.role as AppRole, nationalId: data.user.nationalId });
      setProfileStatus(data.profileStatus);
      setConnectionOk();
    } catch (error) {
      const err = error as ApiError;
      if (err?.name === "ApiError" && err.code === "HTTP" && err.status === 401) {
        // توکن منقضی/نامعتبر — خروج واقعی
        await clearSessionToken();
        setUser(null);
        setProfileStatus(null);
        setConnectionOk();
      } else {
        setUser(null);
        setConnectionError(error);
      }
    } finally {
      setBootstrapping(false);
    }
  }, [setConnectionError, setConnectionOk]);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const refreshProfileStatus = useCallback(async () => {
    if (!user) {
      setProfileStatus(null);
      return;
    }
    try {
      const data = await apiGet<{ ok: boolean; profileStatus: string | null }>("/api/auth/mobile/me");
      setProfileStatus(data.profileStatus);
      setConnectionOk();
    } catch (error) {
      setConnectionError(error);
    }
  }, [user, setConnectionError, setConnectionOk]);

  /** ورود با توکن: POST /api/auth/mobile/login → ذخیره در SecureStore */
  const login = useCallback(
    async (phone: string, password: string, role: AppRole): Promise<SessionUser> => {
      const data = await apiPost<{
        ok: boolean;
        token: string;
        role: string;
        user: { id: string; phone: string; displayName: string; role: string; createdAt: string };
      }>("/api/auth/mobile/login", { phone, password, role });
      await saveSessionToken(data.token, data.role);
      const sessionUser: SessionUser = {
        id: data.user.id,
        phone: data.user.phone,
        displayName: data.user.displayName,
        role: data.user.role as AppRole,
        createdAt: data.user.createdAt,
      };
      setUser(sessionUser);
      setProfileStatus(null);
      setConnectionOk();
      void refreshProfileStatus();
      return sessionUser;
    },
    [setConnectionOk, refreshProfileStatus],
  );

  /** ثبت‌نام واقعی + ورود خودکار با توکن (POST /api/auth/register → mobile/login) */
  const register = useCallback(
    async (payload: RegisterPayload): Promise<SessionUser> => {
      await apiPost<{ ok: true }>("/api/auth/register", payload);
      // ثبت‌نام وب کوکی می‌سازد؛ موبایل با همان شماره/رمز توکن Bearer می‌گیرد
      return login(payload.phone, payload.password, payload.role);
    },
    [login],
  );

  /* ── بیلد 026 — جریان OTP کامل (همگام با وب) ── */

  const requestOtp = useCallback(
    async (phone: string, purpose: OtpPurpose): Promise<OtpV2RequestData> => {
      const data = await apiPost<OtpV2RequestData & { ok: boolean }>("/api/auth/otp/request", {
        phone,
        purpose,
      });
      setConnectionOk();
      return data;
    },
    [setConnectionOk],
  );

  const resendOtp = useCallback(
    async (phone: string, purpose: OtpPurpose): Promise<OtpV2RequestData> => {
      const data = await apiPost<OtpV2RequestData & { ok: boolean }>("/api/auth/otp/resend", {
        phone,
        purpose,
      });
      setConnectionOk();
      return data;
    },
    [setConnectionOk],
  );

  const verifyOtp = useCallback(
    async (phone: string, purpose: OtpPurpose, code: string): Promise<OtpV2VerifyData> => {
      const data = await apiPost<OtpV2VerifyData>("/api/auth/otp/verify", { phone, purpose, code });
      setConnectionOk();
      return data;
    },
    [setConnectionOk],
  );

  /** ورود با توکن OTP — توکن Bearer مستقیماً ذخیره می‌شود */
  const loginWithOtpToken = useCallback(
    async (otpToken: string, role?: string | null): Promise<OtpMobileLoginResult> => {
      try {
        const data = await apiPost<
          | { ok: true; token: string; user: { id: string; phone: string; displayName: string; role: string; createdAt?: string } }
          | { ok: false; needRoleSelection: true; accounts: { role: string; displayName: string }[]; error: string }
        >("/api/auth/login/otp", { otpToken, role, channel: "mobile" });
        if (!data.ok) {
          setConnectionOk();
          return data;
        }
        await saveSessionToken(data.token, data.user.role);
        const sessionUser: SessionUser = {
          id: data.user.id,
          phone: data.user.phone,
          displayName: data.user.displayName,
          role: data.user.role as AppRole,
          createdAt: data.user.createdAt,
        };
        setUser(sessionUser);
        setProfileStatus(null);
        setConnectionOk();
        void refreshProfileStatus();
        return { ok: true, user: sessionUser };
      } catch (error) {
        setConnectionError(error);
        throw error;
      }
    },
    [setConnectionOk, setConnectionError, refreshProfileStatus],
  );

  const recoveryRequestOtp = useCallback(
    async (phone: string): Promise<OtpV2RequestData> => {
      const data = await apiPost<OtpV2RequestData & { ok: boolean }>("/api/auth/recovery/request", {
        phone,
        method: "OTP",
      });
      setConnectionOk();
      return data;
    },
    [setConnectionOk],
  );

  const recoveryResetWithOtp = useCallback(
    async (otpToken: string, newPassword: string): Promise<void> => {
      await apiPost<{ ok: true }>("/api/auth/recovery/reset", { otpToken, password: newPassword });
      setConnectionOk();
    },
    [setConnectionOk],
  );

  /** خروج کامل: حذف نشست سمت سرور + پاک کردن توکن از SecureStore */
  const logout = useCallback(async () => {
    /* بیلد 028 (S9) — غیرفعال‌سازی توکن پوش در خروج؛ توکن هرگز حذف نمی‌شود */
    await revokePushToken().catch(() => undefined);
    try {
      await apiPost("/api/auth/mobile/logout");
    } catch {
      /* حتی اگر سرور در دسترس نباشد، توکن محلی پاک می‌شود (خروج کامل محلی) */
    }
    await clearSessionToken();
    setUser(null);
    setProfileStatus(null);
  }, []);

  const retryConnection = useCallback(async () => {
    await bootstrap();
  }, [bootstrap]);

  /** بازیابی رمز — گام ۱: تأیید جفت هویت (POST /api/auth/reset-password action=verify) */
  const verifyResetIdentity = useCallback(
    async (phone: string, nationalId: string) => {
      try {
        const data = await apiPost<{
          ok: boolean;
          maskedName?: string;
          displayName?: string;
        }>("/api/auth/reset-password", { action: "verify", phone, nationalId });
        setConnectionOk();
        return { ok: true, displayName: data.displayName ?? data.maskedName ?? "کاربر" };
      } catch (error) {
        setConnectionError(error);
        return { ok: false, error: connectionErrorMessage(error) };
      }
    },
    [setConnectionError, setConnectionOk],
  );

  /** بازیابی رمز — گام ۲: تعیین رمز جدید (action=confirm) — همه نقش‌های هم‌هویت */
  const resetPassword = useCallback(
    async (phone: string, nationalId: string, newPassword: string) => {
      try {
        await apiPost<{ ok: boolean }>("/api/auth/reset-password", {
          action: "confirm",
          phone,
          nationalId,
          newPassword,
        });
        setConnectionOk();
        return { ok: true };
      } catch (error) {
        setConnectionError(error);
        return { ok: false, error: connectionErrorMessage(error) };
      }
    },
    [setConnectionError, setConnectionOk],
  );

  /** حذف حساب خودم از سرور + خروج (DELETE /api/auth/account) */
  const deleteMyAccount = useCallback(async () => {
    await apiDelete("/api/auth/account");
    await clearSessionToken();
    setUser(null);
    setProfileStatus(null);
  }, []);

  const value = useMemo<SessionContextValue>(
    () => ({
      user,
      bootstrapping,
      connection,
      connectionMessage,
      connectionErrorCodeValue: errorCode,
      login,
      register,
      logout,
      retryConnection,
      requestOtp,
      resendOtp,
      verifyOtp,
      loginWithOtpToken,
      recoveryRequestOtp,
      recoveryResetWithOtp,
      verifyResetIdentity,
      resetPassword,
      deleteMyAccount,
      profileStatus,
      refreshProfileStatus,
    }),
    [
      user,
      bootstrapping,
      connection,
      connectionMessage,
      errorCode,
      login,
      register,
      logout,
      retryConnection,
      requestOtp,
      resendOtp,
      verifyOtp,
      loginWithOtpToken,
      recoveryRequestOtp,
      recoveryResetWithOtp,
      verifyResetIdentity,
      resetPassword,
      deleteMyAccount,
      profileStatus,
      refreshProfileStatus,
    ],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error("useSession باید داخل SessionProvider استفاده شود");
  }
  return context;
}
