import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

import type { AdminRole } from "@shared/admin-rbac";

/**
 * نشست و حساب‌های آزمایشی (Sandbox) اپ موبایل — بیلد 006 همگام با گام ۳ وب.
 *
 * اپ موبایل در این فاز سرور مستقل ندارد؛ ورود/ثبت‌نام به‌صورت کامل سمت کلاینت
 * شبیه‌سازی می‌شود تا تجربه واقعی (انتخاب نقش، اعتبارسنجی، پنل اختصاصی) روی
 * APK قابل تست باشد. شماره‌ها و رمز پیش‌فرض «123456» دقیقاً با seed وب یکی است.
 *
 * ⚠️ اصل شفافیت: هیچ موفقیتی جعلی نمایش داده نمی‌شود؛ هرجا اتصال سرور لازم
 * است، برچسب «نمایشی» صادقانه درج شده است.
 */

/** نقش‌های دارای پنل — سه نقش اصلی + نقش‌های مدیریتی */
export type AppRole = "customer" | "installer" | "shop" | AdminRole;

export const MAIN_ROLES: readonly ("customer" | "installer" | "shop")[] = ["customer", "installer", "shop"];

/** نقش مدیریتی است؟ (فقط نمایش پنل مدیریت نمایشی) */
export function isAdminRole(role: AppRole): role is AdminRole {
  return ["super_admin", "ops_manager", "finance_manager", "support_specialist", "auditor"].includes(role);
}

export const MAIN_ROLE_LABELS: Record<"customer" | "installer" | "shop", string> = {
  customer: "مشتری",
  installer: "نصاب",
  shop: "فروشگاه",
};

export interface SessionUser {
  phone: string;
  role: AppRole;
  displayName: string;
  nationalId?: string;
  /** رمز — فقط برای حساب‌های ثبت‌نام‌شده در نشست نگه‌داری می‌شود */
  password?: string;
  /** فیلدهای اختصاصی نقش */
  specialtyKeys?: string[];
  experience?: string;
  shopName?: string;
  /** بیلد 013 — شغل اصلی و تا ۲ شغل فرعی از رجیستری مشاغل */
  mainTrade?: string;
  secondaryTrades?: string[];
  /** بیلد 013 — تاریخ عضویت (ISO) برای روزشمار عضویت */
  createdAt?: string;
}

export interface SandboxAccount {
  phone: string;
  password: string;
  role: AppRole;
  displayName: string;
  nationalId: string;
  /** شرح کوتاه برای دکمه ورود سریع */
  hint: string;
}

/**
 * رجیستری حساب‌های آماده تست — هماهنگ با seed وب (src/server/seed.ts).
 * همه با رمز پیش‌فرض 123456 (دستور مالک — نسخه 0.1.3).
 */
export const SANDBOX_PASSWORD = "123456";

export const SANDBOX_ACCOUNTS: readonly SandboxAccount[] = [
  {
    phone: "09120000010",
    password: SANDBOX_PASSWORD,
    role: "customer",
    displayName: "سارا محمدی",
    nationalId: "0012345679",
    hint: "مشتری — دریافت خدمات",
  },
  {
    phone: "09120000020",
    password: SANDBOX_PASSWORD,
    role: "installer",
    displayName: "رضا کریمی",
    nationalId: "3456789122",
    hint: "نصاب — کابینت و کمد دیواری",
  },
  {
    phone: "09120000030",
    password: SANDBOX_PASSWORD,
    role: "shop",
    displayName: "فروشگاه آریا دکور",
    nationalId: "4567891236",
    hint: "فروشگاه — مدیریت غرفه",
  },
  {
    phone: "09120000001",
    password: SANDBOX_PASSWORD,
    role: "super_admin",
    displayName: "مدیر کل",
    nationalId: "5678912348",
    hint: "مدیر کل — دسترسی کامل",
  },
  {
    phone: "09120000002",
    password: SANDBOX_PASSWORD,
    role: "ops_manager",
    displayName: "مدیر عملیات",
    nationalId: "6789123458",
    hint: "مدیر عملیات — کاربران و سفارش‌ها",
  },
  {
    phone: "09120000003",
    password: SANDBOX_PASSWORD,
    role: "finance_manager",
    displayName: "مدیر مالی",
    nationalId: "7891234566",
    hint: "مدیر مالی — درآمد و تسویه",
  },
  {
    phone: "09120000004",
    password: SANDBOX_PASSWORD,
    role: "support_specialist",
    displayName: "کارشناس پشتیبانی",
    nationalId: "8912345672",
    hint: "پشتیبانی — پیگیری شکایات",
  },
  {
    phone: "09120000005",
    password: SANDBOX_PASSWORD,
    role: "auditor",
    displayName: "بازرس / حسابرس",
    nationalId: "9123456787",
    hint: "بازرس — دسترسی فقط-خواندن",
  },
] as const;

/**
 * بیلد 011 — کدملی‌های ثابت حساب‌های Sandbox — محافظت‌شده؛ هرگز در ثبت‌نام
 * آزمایشی جایگزین نمی‌شوند (همگام با حساب‌های واقعی وب که isTest=false دارند).
 */
export const SANDBOX_NATIONAL_IDS: Record<string, string[]> = {
  customer: ["0012345679"],
  installer: ["3456789122"],
  shop: ["4567891236"],
};

/** عنوان فارسی نقش‌های مدیریتی (هماهنگ با admin-rbac) */
const ADMIN_ROLE_TITLES: Record<AdminRole, string> = {
  super_admin: "مدیر کل",
  ops_manager: "مدیر عملیات",
  finance_manager: "مدیر مالی",
  support_specialist: "کارشناس پشتیبانی",
  auditor: "بازرس / حسابرس",
};

/** نام ماسک‌شده برای نمایش تأیید هویت در بازیابی رمز — «سارا محمدی» → «سارا م.» */
function maskNameForReset(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] ?? "کاربر";
  return `${parts[0]} ${parts[parts.length - 1].slice(0, 1)}.`;
}

export function getRoleTitle(role: AppRole): string {
  if (isAdminRole(role)) return ADMIN_ROLE_TITLES[role];
  return MAIN_ROLE_LABELS[role];
}

export interface RegisteredUser extends SessionUser {
  /** برچسب منبع حساب — نمایشی / Sandbox */
  source: "sandbox" | "registered";
}

interface SessionContextValue {
  user: RegisteredUser | null;
  /** حساب‌های ثبت‌نام‌شده در طول نشست — برای ورود مجدد و قانون یکتایی */
  registeredUsers: RegisteredUser[];
  /** کدملی‌های ثبت‌شده به‌ازای هر نقش — برای قانون یکتایی ثبت‌نام */
  usedNationalIds: Record<string, string[]>;
  login: (user: SessionUser, source?: "sandbox" | "registered") => void;
  register: (user: SessionUser) => void;
  isNationalIdTaken: (role: AppRole, nationalId: string) => boolean;
  /**
   * بیلد 011 — ثبت‌نام آزمایشی با جایگزینی: حساب ثبت‌نام‌شده قبلیِ همان نقش با
   * همان شماره یا همان کدملی حذف و حساب جدید جایگزین می‌شود (محیط تست مالک).
   * حساب‌های ثابت Sandbox هرگز دست نمی‌خورند.
   */
  replaceRegisteredUser: (user: SessionUser) => void;
  /**
   * بیلد 011 — حذف حساب ثبت‌نام‌شده خودم (مخصوص «حذف حساب و ثبت‌نام مجدد» پنل).
   * حساب‌های Sandbox قابل حذف نیستند؛ خروج همزمان انجام می‌شود.
   */
  removeRegisteredAccount: (phone: string, role: AppRole) => void;
  /**
   * بیلد 011 — پاک‌سازی همه حساب‌های آزمایشی ساخته‌شده در این نشست + خروج.
   */
  clearAllRegisteredUsers: () => void;
  /** بیلد 010 — رمز بازنویسی‌شده حساب‌های Sandbox پس از بازیابی (کلید: شماره) */
  sandboxPasswordOverrides: Record<string, string>;
  /**
   * بیلد 010 — بازیابی رمز با جفت «موبایل + کد ملی» (همگام با جریان وب).
   * همه حساب‌های همخوان (Sandbox و ثبت‌نام‌شده) رمز جدید می‌گیرند.
   */
  resetPassword: (
    phone: string,
    nationalId: string,
    newPassword: string,
  ) => { ok: boolean; displayName?: string };
  /**
   * بیلد 010 — گام اول بازیابی رمز: فقط تأیید جفت «موبایل + کد ملی»
   * (بدون تغییر رمز) — نام ماسک‌شده برای نمایش بازمی‌گردد.
   */
  verifyResetIdentity: (phone: string, nationalId: string) => { ok: boolean; displayName?: string };
  logout: () => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<RegisteredUser | null>(null);
  const [registeredUsers, setRegisteredUsers] = useState<RegisteredUser[]>([]);
  /** بیلد 010 — رمز بازنویسی‌شده حساب‌های Sandbox پس از بازیابی (کلید: شماره) */
  const [sandboxPasswordOverrides, setSandboxPasswordOverrides] = useState<Record<string, string>>({});

  /**
   * بیلد 011 — کدملی‌های اشغال به‌صورت مشتق‌شده محاسبه می‌شوند (کدملی‌های ثابت
   * Sandbox + کدملی حساب‌های ثبت‌نام‌شده فعلی) تا حذف/جایگزینی همیشه همگام بماند.
   */
  const usedNationalIds = useMemo(() => {
    const map: Record<string, string[]> = {
      customer: [...SANDBOX_NATIONAL_IDS.customer],
      installer: [...SANDBOX_NATIONAL_IDS.installer],
      shop: [...SANDBOX_NATIONAL_IDS.shop],
    };
    for (const entry of registeredUsers) {
      if (!map[entry.role]) map[entry.role] = [];
      const nid = entry.nationalId ?? "";
      if (nid && !map[entry.role].includes(nid)) map[entry.role].push(nid);
    }
    return map;
  }, [registeredUsers]);

  const login = useCallback((next: SessionUser, source: "sandbox" | "registered" = "sandbox") => {
    setUser({ ...next, source });
  }, []);

  const register = useCallback((next: SessionUser) => {
    // بیلد 013 — تاریخ عضویت برای روزشمار عضویت ثبت می‌شود
    const created: RegisteredUser = {
      ...next,
      source: "registered",
      createdAt: next.createdAt ?? new Date().toISOString(),
    };
    setUser(created);
    setRegisteredUsers((prev) => [...prev, created]);
  }, []);

  /** بیلد 011 — جایگزینی حساب آزمایشی قبلی (همان نقش + همان شماره یا همان کدملی) */
  const replaceRegisteredUser = useCallback((next: SessionUser) => {
    setRegisteredUsers((prev) => {
      const kept = prev.filter(
        (entry) =>
          !(
            entry.role === next.role &&
            (entry.phone === next.phone || (entry.nationalId ?? "") === (next.nationalId ?? ""))
          ),
      );
      // بیلد 013 — تاریخ عضویت حساب قبلی حفظ می‌شود (عضویت از همان روز اول است)
      const previous = prev.find(
        (entry) =>
          entry.role === next.role &&
          (entry.phone === next.phone || (entry.nationalId ?? "") === (next.nationalId ?? "")),
      );
      return [
        ...kept,
        {
          ...next,
          source: "registered" as const,
          createdAt: next.createdAt ?? previous?.createdAt ?? new Date().toISOString(),
        },
      ];
    });
    setUser({ ...next, source: "registered" });
  }, []);

  /** بیلد 011 — حذف حساب ثبت‌نام‌شده خودم + خروج (محیط آزمایشی مالک) */
  const removeRegisteredAccount = useCallback(
    (phone: string, role: AppRole) => {
      setRegisteredUsers((prev) =>
        prev.filter((entry) => !(entry.phone === phone && entry.role === role)),
      );
      setUser(null);
    },
    [],
  );

  /** بیلد 011 — پاک‌سازی همه حساب‌های آزمایشی این نشست + خروج */
  const clearAllRegisteredUsers = useCallback(() => {
    setRegisteredUsers([]);
    setSandboxPasswordOverrides({});
    setUser(null);
  }, []);

  const isNationalIdTaken = useCallback(
    (role: AppRole, nationalId: string) => {
      const list = usedNationalIds[role] ?? [];
      return list.includes(nationalId);
    },
    [usedNationalIds],
  );

  const logout = useCallback(() => setUser(null), []);

  /** بیلد 010 — بازیابی رمز: جفت موبایل + کد ملی → رمز جدید برای همه حساب‌های همان هویت */
  const resetPassword = useCallback(
    (phoneRaw: string, nationalIdRaw: string, newPassword: string) => {
      const phone = phoneRaw.replace(/\D/g, "");
      const nid = nationalIdRaw.replace(/\D/g, "");
      const registeredMatches = registeredUsers.filter(
        (entry) => entry.phone === phone && (entry.nationalId ?? "") === nid,
      );
      const sandboxMatches = SANDBOX_ACCOUNTS.filter(
        (account) => account.phone === phone && account.nationalId === nid,
      );
      if (registeredMatches.length === 0 && sandboxMatches.length === 0) {
        return { ok: false };
      }
      if (registeredMatches.length > 0) {
        setRegisteredUsers((prev) =>
          prev.map((entry) =>
            entry.phone === phone && (entry.nationalId ?? "") === nid
              ? { ...entry, password: newPassword }
              : entry,
          ),
        );
      }
      if (sandboxMatches.length > 0) {
        setSandboxPasswordOverrides((prev) => ({ ...prev, [phone]: newPassword }));
      }
      const displayName = registeredMatches[0]?.displayName ?? sandboxMatches[0]?.displayName ?? "کاربر";
      return { ok: true, displayName: maskNameForReset(displayName) };
    },
    [registeredUsers],
  );

  /** بیلد 010 — گام اول بازیابی: فقط تأیید جفت هویت، بدون تغییر رمز */
  const verifyResetIdentity = useCallback(
    (phoneRaw: string, nationalIdRaw: string) => {
      const phone = phoneRaw.replace(/\D/g, "");
      const nid = nationalIdRaw.replace(/\D/g, "");
      const registeredMatch = registeredUsers.find(
        (entry) => entry.phone === phone && (entry.nationalId ?? "") === nid,
      );
      const sandboxMatch = SANDBOX_ACCOUNTS.find(
        (account) => account.phone === phone && account.nationalId === nid,
      );
      const displayName = registeredMatch?.displayName ?? sandboxMatch?.displayName;
      if (!displayName) {
        return { ok: false };
      }
      return { ok: true, displayName: maskNameForReset(displayName) };
    },
    [registeredUsers],
  );

  const value = useMemo<SessionContextValue>(
    () => ({
      user,
      registeredUsers,
      usedNationalIds,
      sandboxPasswordOverrides,
      login,
      register,
      replaceRegisteredUser,
      removeRegisteredAccount,
      clearAllRegisteredUsers,
      isNationalIdTaken,
      resetPassword,
      verifyResetIdentity,
      logout,
    }),
    [
      user,
      registeredUsers,
      usedNationalIds,
      sandboxPasswordOverrides,
      login,
      register,
      replaceRegisteredUser,
      removeRegisteredAccount,
      clearAllRegisteredUsers,
      isNationalIdTaken,
      resetPassword,
      verifyResetIdentity,
      logout,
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

/** یافتن حساب Sandbox با شماره موبایل */
export function findSandboxAccount(phone: string): SandboxAccount | undefined {
  const normalized = phone.replace(/\D/g, "");
  return SANDBOX_ACCOUNTS.find((account) => account.phone === normalized);
}
