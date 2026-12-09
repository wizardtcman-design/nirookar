import { useCallback, useState } from "react";

import { SPECIALTIES } from "@shared/specialties";
import { MAX_SECONDARY_TRADES, getTradeLabel, isAvailableTradeKey } from "@shared/trades";
import { sandboxPrefillForRole } from "@shared/sandbox-login";
import {
  normalizeDigits,
  validateNationalId,
  validatePassword,
  validateRequiredText,
  type FieldValidation,
} from "@shared/validation";

import { useSession, type AppRole, type RegisterPayload, type SessionUser } from "./session";

/**
 * منطق فرم‌های احراز هویت موبایل — بیلد 014 (دستور مالک): اتصال واقعی به API.
 *
 * تا بیلد 013 ورود/ثبت‌نام سمت کلاینت شبیه‌سازی می‌شد؛ از این بیلد:
 *  - «ورود» → POST /api/auth/mobile/login (توکن Bearer در expo-secure-store)
 *  - «ثبت‌نام مستقیم» → POST /api/auth/register + ورود خودکار با توکن
 *  - همه پیام‌های خطای سرور (کد ملی تکراری، شماره تکراری و ...) مستقیم و
 *    صادقانه از پاسخ سرور نمایش داده می‌شود — هیچ پیام جعلی وجود ندارد.
 *
 * بیلد 008 (حفظ‌شده): استقلال کامل ورودی‌ها به‌ازای هر نقش — هر تب (مشتری /
 * نصاب / فروشگاه) وضعیت فرم «مخصوص خودش» را دارد.
 */

export type AuthTab = "login" | "register";

export interface AuthFormErrors {
  phone?: string;
  password?: string;
  /** بیلد 012 — خطای فیلد تکرار رمز عبور ثبت‌نام */
  confirmPassword?: string;
  nationalId?: string;
  firstName?: string;
  lastName?: string;
  shopName?: string;
  experience?: string;
  specialty?: string;
  /** بیلد 013 — خطای انتخاب شغل اصلی/فرعی */
  mainTrade?: string;
  /** بیلد 026 — خطای تیک پذیرش قوانین */
  terms?: string;
  form?: string;
}

/** وضعیت کامل فرم یک نقش — هر نقش نمونه مستقل خودش را دارد (بیلد 008) */
interface RoleFormState {
  phone: string;
  password: string;
  registerStep: "form" | "password";
  firstName: string;
  lastName: string;
  nationalId: string;
  shopName: string;
  experience: string;
  regPassword: string;
  /** بیلد 012 — تکرار رمز عبور (دستور مالک: دو کادر رمز تا رمز اشتباه زده نشود) */
  regConfirmPassword: string;
  specialtyKeys: string[];
  /** بیلد 013 — شغل اصلی (الزامی) و تا ۲ شغل فرعی از رجیستری مشاغل */
  mainTrade: string;
  secondaryTrades: string[];
  /**
   * بیلد 011 — حالت آزمایشی: حساب قبلی همان نقش با همان کدملی/شماره در سرور
   * پاک و جایگزین می‌شود (isTest) تا مالک بتواند بارها ثبت‌نام و تست کند.
   */
  testMode: boolean;
  /** بیلد 026 — تیک پذیرش قوانین */
  termsAccepted: boolean;
  errors: AuthFormErrors;
  notice: { title: string; body: string } | null;
}

/**
 * بیلد ۰۳۱ (دستور مالک) — حالت دیباگ: فرم هر نقش با حساب Seed همان نقش
 * از پیش پر می‌شود (شماره + رمز ۱۲۳۴۵۶) تا ورود یک‌ضربه باشد؛ با
 * EXPO_PUBLIC_SANDBOX_LOGIN=false فرم‌ها خالی باز می‌شوند (نسخهٔ نهایی).
 */
function createRoleState(role: string): RoleFormState {
  const prefill = sandboxPrefillForRole(role);
  return {
    phone: prefill?.phone ?? "",
    password: prefill?.password ?? "",
    registerStep: "form",
    firstName: "",
    lastName: "",
    nationalId: "",
    shopName: "",
    experience: "",
    regPassword: "",
    regConfirmPassword: "",
    specialtyKeys: [],
    mainTrade: "",
    secondaryTrades: [],
    testMode: true,
    termsAccepted: false,
    errors: {},
    notice: null,
  };
}

/** وضعیت خواندنی پیش‌فرض نقش‌های ناشناخته (بدون پیش‌پر) */
const EMPTY_ROLE_STATE: RoleFormState = createRoleState("");

function normalizePhone(raw: string): string {
  return normalizeDigits(raw).replace(/[\s-]/g, "").trim();
}

function isValidPhone(raw: string): boolean {
  return /^09\d{9}$/.test(normalizePhone(raw));
}

/** اعتبارسنجی ثبت‌نام مشترک + فیلد اختصاصی نقش */
export function validateRegisterFields(
  role: "customer" | "installer" | "shop",
  fields: {
    firstName: string;
    lastName: string;
    nationalId: string;
    shopName: string;
    experience: string;
    specialtyKeys: string[];
    /** بیلد 013 — شغل اصلی برای نقش نصاب */
    mainTrade?: string;
  },
): AuthFormErrors {
  const errors: AuthFormErrors = {};

  const firstNameCheck: FieldValidation = validateRequiredText(fields.firstName, 2);
  if (!firstNameCheck.ok) errors.firstName = firstNameCheck.message;

  const lastNameCheck: FieldValidation = validateRequiredText(fields.lastName, 2);
  if (!lastNameCheck.ok) errors.lastName = lastNameCheck.message;

  if (role === "shop") {
    const shopNameCheck: FieldValidation = validateRequiredText(fields.shopName, 3);
    if (!shopNameCheck.ok) errors.shopName = shopNameCheck.message;
  }

  if (role === "installer") {
    const experienceCheck: FieldValidation = validateRequiredText(fields.experience, 1);
    if (!experienceCheck.ok) errors.experience = experienceCheck.message;
    // بیلد 013 — شغل اصلی الزامی از رجیستری مشاغل
    if (!fields.mainTrade) {
      errors.mainTrade = "شغل اصلی را از رجیستری مشاغل انتخاب کنید";
    } else if (!isAvailableTradeKey(fields.mainTrade)) {
      errors.mainTrade = "شغل اصلی انتخاب‌شده هنوز فعال نیست";
    }
  }

  return errors;
}

export interface AuthFormApi {
  /* ورود */
  phone: string;
  password: string;
  setPhone: (value: string) => void;
  setPassword: (value: string) => void;
  /** بیلد 014 — ورود واقعی (async)؛ خطا در errors.form نمایش داده می‌شود */
  handleLogin: () => Promise<void>;
  submittingLogin: boolean;

  /* ثبت‌نام مستقیم */
  registerStep: "form" | "password";
  firstName: string;
  lastName: string;
  nationalId: string;
  shopName: string;
  experience: string;
  regPassword: string;
  /** بیلد 012 — تکرار رمز عبور */
  regConfirmPassword: string;
  specialtyKeys: string[];
  /** بیلد 013 — شغل اصلی + شغل‌های فرعی */
  mainTrade: string;
  secondaryTrades: string[];
  setFirstName: (value: string) => void;
  setLastName: (value: string) => void;
  setNationalId: (value: string) => void;
  setShopName: (value: string) => void;
  setExperience: (value: string) => void;
  setRegPassword: (value: string) => void;
  setRegConfirmPassword: (value: string) => void;
  toggleSpecialty: (key: string) => void;
  /** بیلد 013 — انتخاب شغل اصلی و شغل‌های فرعی از رجیستری */
  setMainTrade: (key: string) => void;
  toggleSecondaryTrade: (key: string) => void;
  /** بیلد 014 — ثبت‌نام واقعی (async)؛ خطا در errors.form نمایش داده می‌شود */
  handleRegister: () => Promise<void>;
  submittingRegister: boolean;

  /* بیلد 011 — سوئیچ حالت آزمایشی فرم ثبت‌نام */
  testMode: boolean;
  setTestMode: (value: boolean) => void;

  /* بیلد 026 — تیک پذیرش قوانین */
  termsAccepted: boolean;
  setTermsAccepted: (value: boolean) => void;

  /* مشترک */
  errors: AuthFormErrors;
  notice: { title: string; body: string } | null;
  clearErrors: () => void;
}

export function useAuthForm(
  role: AppRole,
  onSuccess: (user: SessionUser) => void,
  options?: {
    /** بیلد 026 — تیک پذیرش قوانین اجباری طبق تنظیمات */
    requireTerms?: boolean;
    /** بیلد 026 — تأیید پیامکی ثبت‌نام روشن؟ در این حالت submit به OTP gate می‌رود */
    signupOtp?: boolean;
    /** فراخوانی با payload وقتی OTP لازم است — والد گام کد را باز می‌کند */
    onNeedOtp?: (payload: RegisterPayload) => void;
  },
): AuthFormApi {
  const { login, register } = useSession();

  /* ── وضعیت مستقل هر نقش (بیلد 008) ──
   * به‌جای یک حالت مشترک، هر نقش نمونهٔ کامل فرم خودش را دارد.
   * کلید record نقش است؛ بنابراین ورودی‌ها، خطاها و تخصص‌های انتخابی
   * هر تب فقط در همان تب باقی می‌مانند. */
  const [roleStates, setRoleStates] = useState<Record<string, RoleFormState>>({});
  const [submittingLogin, setSubmittingLogin] = useState(false);
  const [submittingRegister, setSubmittingRegister] = useState(false);
  const state = roleStates[role] ?? createRoleState(role);

  /** به‌روزرسانی وضعیت «فقط نقش داده‌شده» — بدون دست‌زدن بقیه نقش‌ها */
  const updateRole = useCallback(
    (roleId: string, updater: (current: RoleFormState) => RoleFormState) => {
      setRoleStates((prev) => {
        const current = prev[roleId] ?? createRoleState(roleId);
        return { ...prev, [roleId]: updater(current) };
      });
    },
    [],
  );

  /* ── ورود ── */
  const setPhone = useCallback(
    (value: string) =>
      updateRole(role, (cur) => ({
        ...cur,
        phone: value,
        errors: { ...cur.errors, phone: undefined, form: undefined },
        notice: null,
      })),
    [role, updateRole],
  );

  const setPassword = useCallback(
    (value: string) =>
      updateRole(role, (cur) => ({
        ...cur,
        password: value,
        errors: { ...cur.errors, password: undefined, form: undefined },
        notice: null,
      })),
    [role, updateRole],
  );

  const handleLogin = useCallback(async () => {
    const s = roleStates[role] ?? createRoleState(role);
    const fail = (errors: AuthFormErrors) =>
      updateRole(role, (cur) => ({ ...cur, errors, notice: null }));

    if (!isValidPhone(s.phone)) {
      fail({ phone: "شماره موبایل معتبر نیست (مثال: 09123456789)" });
      return;
    }
    const normalized = normalizePhone(s.phone);
    const passwordCheck: FieldValidation = validatePassword(s.password);
    if (!passwordCheck.ok) {
      fail({ password: passwordCheck.message });
      return;
    }

    setSubmittingLogin(true);
    try {
      const user = await login(normalized, s.password, role);
      updateRole(role, (cur) => ({ ...cur, errors: {}, notice: null }));
      onSuccess(user);
    } catch (error) {
      fail({ form: error instanceof Error ? error.message : "اتصال به سرور برقرار نیست" });
    } finally {
      setSubmittingLogin(false);
    }
  }, [role, roleStates, login, onSuccess, updateRole]);

  /* ── ثبت‌نام مستقیم ── */
  const setNationalId = useCallback(
    (value: string) =>
      updateRole(role, (cur) => ({
        ...cur,
        nationalId: value,
        errors: { ...cur.errors, nationalId: undefined, form: undefined },
        notice: null,
      })),
    [role, updateRole],
  );

  const setFirstName = useCallback(
    (value: string) =>
      updateRole(role, (cur) => ({
        ...cur,
        firstName: value,
        errors: { ...cur.errors, firstName: undefined },
      })),
    [role, updateRole],
  );

  const setLastName = useCallback(
    (value: string) =>
      updateRole(role, (cur) => ({
        ...cur,
        lastName: value,
        errors: { ...cur.errors, lastName: undefined },
      })),
    [role, updateRole],
  );

  const setShopName = useCallback(
    (value: string) =>
      updateRole(role, (cur) => ({
        ...cur,
        shopName: value,
        errors: { ...cur.errors, shopName: undefined },
      })),
    [role, updateRole],
  );

  const setExperience = useCallback(
    (value: string) =>
      updateRole(role, (cur) => ({
        ...cur,
        experience: value,
        errors: { ...cur.errors, experience: undefined },
      })),
    [role, updateRole],
  );

  const setRegPassword = useCallback(
    (value: string) =>
      updateRole(role, (cur) => ({
        ...cur,
        regPassword: value,
        errors: { ...cur.errors, password: undefined, confirmPassword: undefined },
      })),
    [role, updateRole],
  );

  /** بیلد 012 — تکرار رمز عبور */
  const setRegConfirmPassword = useCallback(
    (value: string) =>
      updateRole(role, (cur) => ({
        ...cur,
        regConfirmPassword: value,
        errors: { ...cur.errors, confirmPassword: undefined },
      })),
    [role, updateRole],
  );

  const toggleSpecialty = useCallback(
    (key: string) =>
      updateRole(role, (cur) => ({
        ...cur,
        specialtyKeys: cur.specialtyKeys.includes(key)
          ? cur.specialtyKeys.filter((entry) => entry !== key)
          : [...cur.specialtyKeys, key],
        errors: { ...cur.errors, specialty: undefined },
      })),
    [role, updateRole],
  );

  /* ── بیلد 013 — انتخاب شغل اصلی + تا ۲ شغل فرعی از رجیستری مشاغل ── */
  const setMainTrade = useCallback(
    (key: string) =>
      updateRole(role, (cur) => ({
        ...cur,
        // شغل اصلی از شغل‌های فرعی حذف می‌شود تا همخوان بماند
        mainTrade: key,
        secondaryTrades: cur.secondaryTrades.filter((entry) => entry !== key),
        errors: { ...cur.errors, mainTrade: undefined },
      })),
    [role, updateRole],
  );

  const toggleSecondaryTrade = useCallback(
    (key: string) =>
      updateRole(role, (cur) => {
        if (key === cur.mainTrade) return cur;
        const exists = cur.secondaryTrades.includes(key);
        const nextSecondary = exists
          ? cur.secondaryTrades.filter((entry) => entry !== key)
          : cur.secondaryTrades.length >= MAX_SECONDARY_TRADES
            ? cur.secondaryTrades
            : [...cur.secondaryTrades, key];
        return {
          ...cur,
          secondaryTrades: nextSecondary,
          errors: { ...cur.errors, mainTrade: undefined },
        };
      }),
    [role, updateRole],
  );

  /** بیلد 011 — سوئیچ حالت آزمایشی فقط برای همین نقش تغییر می‌کند */
  const setTestMode = useCallback(
    (value: boolean) =>
      updateRole(role, (cur) => ({ ...cur, testMode: value })),
    [role, updateRole],
  );

  /* بیلد 026 — تیک پذیرش قوانین */
  const setTermsAccepted = useCallback(
    (value: boolean) =>
      updateRole(role, (cur) => ({
        ...cur,
        termsAccepted: value,
        errors: { ...cur.errors, terms: undefined },
      })),
    [role, updateRole],
  );

  const isInstaller = role === "installer";
  const isShop = role === "shop";

  const handleRegister = useCallback(async () => {
    const s = roleStates[role] ?? createRoleState(role);
    const fail = (errors: AuthFormErrors) =>
      updateRole(role, (cur) => ({ ...cur, errors, notice: null }));

    if (!isValidPhone(s.phone)) {
      fail({ phone: "شماره موبایل معتبر نیست (مثال: 09123456789)" });
      return;
    }
    const normalized = normalizePhone(s.phone);

    // فیلد رمز — گام دوم فرم ثبت‌نام
    const passwordCheck: FieldValidation = validatePassword(s.regPassword);
    if (!passwordCheck.ok) {
      fail({ password: passwordCheck.message });
      return;
    }

    // بیلد 012 — تکرار رمز عبور باید با رمز عبور یکسان باشد تا رمز اشتباه ثبت نشود
    if (s.regConfirmPassword !== s.regPassword) {
      fail({ confirmPassword: "تکرار رمز عبور با رمز عبور یکسان نیست" });
      return;
    }

    const fieldErrors = validateRegisterFields(isInstaller ? "installer" : isShop ? "shop" : "customer", {
      firstName: s.firstName,
      lastName: s.lastName,
      nationalId: s.nationalId,
      shopName: s.shopName,
      experience: s.experience,
      specialtyKeys: s.specialtyKeys,
      mainTrade: s.mainTrade,
    });
    if (Object.keys(fieldErrors).length > 0) {
      fail(fieldErrors);
      return;
    }

    // اعتبارسنجی ریاضی کد ملی — پیام صادقانه مطابق هسته مشترک
    const nationalIdCheck: FieldValidation = validateNationalId(s.nationalId);
    if (!nationalIdCheck.ok) {
      fail({ nationalId: nationalIdCheck.message });
      return;
    }

    // بیلد 026 — تیک پذیرش قوانین (اجباری طبق تنظیمات ادمین)
    if (options?.requireTerms && !s.termsAccepted) {
      fail({ terms: "برای ثبت‌نام باید قوانین و شرایط استفاده را بپذیرید" });
      return;
    }

    const normalizedNationalId = s.nationalId.replace(/\D/g, "");

    const payload: RegisterPayload = {
      role: isInstaller ? "installer" : isShop ? "shop" : "customer",
      phone: normalized,
      password: s.regPassword,
      firstName: s.firstName.trim(),
      lastName: s.lastName.trim(),
      nationalId: normalizedNationalId,
      isTest: s.testMode,
      acceptedTerms: s.termsAccepted,
      ...(isInstaller
        ? {
            specialtyKeys: [...s.specialtyKeys],
            mainTrade: s.mainTrade,
            secondaryTrades: [...s.secondaryTrades],
            experience: s.experience.trim(),
          }
        : {}),
      ...(isShop ? { shopName: s.shopName.trim() } : {}),
    };

    // بیلد 026 — gate OTP: کد تأیید ثبت‌نام قبل از ساخت حساب
    if (options?.signupOtp) {
      options.onNeedOtp?.(payload);
      return;
    }

    setSubmittingRegister(true);
    try {
      const user = await register(payload);
      updateRole(role, (cur) => ({ ...cur, errors: {}, notice: null }));
      onSuccess(user);
    } catch (error) {
      fail({ form: error instanceof Error ? error.message : "اتصال به سرور برقرار نیست" });
    } finally {
      setSubmittingRegister(false);
    }
  }, [role, roleStates, isInstaller, isShop, register, onSuccess, updateRole, options]);

  const clearErrors = useCallback(
    () => updateRole(role, (cur) => ({ ...cur, errors: {} })),
    [role, updateRole],
  );

  return {
    phone: state.phone,
    password: state.password,
    setPhone,
    setPassword,
    handleLogin,
    submittingLogin,
    registerStep: state.registerStep,
    firstName: state.firstName,
    lastName: state.lastName,
    nationalId: state.nationalId,
    shopName: state.shopName,
    experience: state.experience,
    regPassword: state.regPassword,
    regConfirmPassword: state.regConfirmPassword,
    specialtyKeys: state.specialtyKeys,
    mainTrade: state.mainTrade,
    secondaryTrades: state.secondaryTrades,
    setFirstName,
    setLastName,
    setNationalId,
    setShopName,
    setExperience,
    setRegPassword,
    setRegConfirmPassword,
    toggleSpecialty,
    setMainTrade,
    toggleSecondaryTrade,
    handleRegister,
    submittingRegister,
    testMode: state.testMode,
    setTestMode,
    termsAccepted: state.termsAccepted,
    setTermsAccepted,
    errors: state.errors,
    notice: state.notice,
    clearErrors,
  };
}

/** برچسب تخصص‌ها برای نمایش در پنل */
export function specialtyLabels(keys: readonly string[]): string {
  return keys.map((key) => SPECIALTIES.find((entry) => entry.key === key)?.label ?? key).join("، ");
}

/** برچسب شغل‌ها برای نمایش در پنل نصاب — از رجیستری مشاغل (بیلد 013) */
export function tradeLabels(main: string | undefined, secondary: readonly string[] | undefined): string {
  const parts: string[] = [];
  if (main) parts.push(getTradeLabel(main));
  for (const key of (secondary ?? []).slice(0, MAX_SECONDARY_TRADES)) parts.push(getTradeLabel(key));
  return parts.length > 0 ? parts.join("، ") : "—";
}
