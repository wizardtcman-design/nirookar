import { useCallback, useState } from "react";

import { SPECIALTIES } from "@shared/specialties";
import {
  normalizeDigits,
  validateNationalId,
  validatePassword,
  validateRequiredText,
  type FieldValidation,
} from "@shared/validation";

import { findSandboxAccount, useSession, type AppRole, type SessionUser } from "./session";

/**
 * منطق فرم‌های احراز هویت موبایل — بیلد 008.
 *
 * ⚠️ بیلد 008 (دستور مالک): استقلال کامل ورودی‌ها به‌ازای هر نقش.
 *   هر تب (مشتری / نصاب / فروشگاه) وضعیت فرم «مخصوص خودش» را دارد؛ تایپ در
 *   فرم مشتری هرگز در فرم نصاب یا فروشگاه ظاهر نمی‌شود و خطاها هم نقش‌به‌نقش
 *   جدا هستند. هیچ حالت مشترکی بین نقش‌ها وجود ندارد.
 *
 * دو حالته (طبق دستور مالک):
 *  - «ورود»: شماره موبایل + رمز عبور (حساب‌های Sandbox با رمز پیش‌فرض 123456)
 *  - «ثبت‌نام مستقیم (بدون پیامک)»: موبایل + کد ملی ۱۰ رقمی (اعتبارسنجی ریاضی
 *    و یکتا به‌ازای هر نقش) + نام و نام خانوادگی + رمز عبور + فیلد اختصاصی نقش
 *    (نصاب: تخصص و سابقه / فروشگاه: نام فروشگاه)
 *
 * پس از موفقیت، کاربر بلافاصله به پنل اختصاصی نقش هدایت می‌شود.
 */

export type AuthTab = "login" | "register";

export interface AuthFormErrors {
  phone?: string;
  password?: string;
  nationalId?: string;
  firstName?: string;
  lastName?: string;
  shopName?: string;
  experience?: string;
  specialty?: string;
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
  specialtyKeys: string[];
  errors: AuthFormErrors;
  notice: { title: string; body: string } | null;
}

function createEmptyRoleState(): RoleFormState {
  return {
    phone: "",
    password: "",
    registerStep: "form",
    firstName: "",
    lastName: "",
    nationalId: "",
    shopName: "",
    experience: "",
    regPassword: "",
    specialtyKeys: [],
    errors: {},
    notice: null,
  };
}

/** وضعیت خواندنی پیش‌فرض قبل از اولین تایپ در هر نقش */
const EMPTY_ROLE_STATE: RoleFormState = createEmptyRoleState();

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
    if (fields.specialtyKeys.length === 0) {
      errors.specialty = "حداقل یک تخصص را انتخاب کنید";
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
  handleLogin: () => void;

  /* ثبت‌نام مستقیم */
  registerStep: "form" | "password";
  firstName: string;
  lastName: string;
  nationalId: string;
  shopName: string;
  experience: string;
  regPassword: string;
  specialtyKeys: string[];
  setFirstName: (value: string) => void;
  setLastName: (value: string) => void;
  setNationalId: (value: string) => void;
  setShopName: (value: string) => void;
  setExperience: (value: string) => void;
  setRegPassword: (value: string) => void;
  toggleSpecialty: (key: string) => void;
  handleRegister: () => void;

  /* مشترک */
  errors: AuthFormErrors;
  notice: { title: string; body: string } | null;
  clearErrors: () => void;
}

export function useAuthForm(
  role: AppRole,
  onSuccess: (user: SessionUser) => void,
): AuthFormApi {
  const { login, register, registeredUsers, isNationalIdTaken, sandboxPasswordOverrides } = useSession();

  /* ── وضعیت مستقل هر نقش (بیلد 008) ──
   * به‌جای یک حالت مشترک، هر نقش نمونهٔ کامل فرم خودش را دارد.
   * کلید record نقش است؛ بنابراین ورودی‌ها، خطاها و تخصص‌های انتخابی
   * هر تب فقط در همان تب باقی می‌مانند. */
  const [roleStates, setRoleStates] = useState<Record<string, RoleFormState>>({});
  const state = roleStates[role] ?? EMPTY_ROLE_STATE;

  /** به‌روزرسانی وضعیت «فقط نقش داده‌شده» — بدون دست‌زدن بقیه نقش‌ها */
  const updateRole = useCallback(
    (roleId: string, updater: (current: RoleFormState) => RoleFormState) => {
      setRoleStates((prev) => {
        const current = prev[roleId] ?? createEmptyRoleState();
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

  const handleLogin = useCallback(() => {
    const s = roleStates[role] ?? createEmptyRoleState();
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

    // ۱) حساب Sandbox آماده؟ — رمزِ بازنویسی‌شده با بازیابی رمز اولویت دارد (بیلد 010)
    const sandbox = findSandboxAccount(normalized);
    if (sandbox && sandbox.role === role) {
      const effectivePassword = sandboxPasswordOverrides[sandbox.phone] ?? sandbox.password;
      if (effectivePassword !== s.password) {
        fail({ password: "رمز عبور نادرست است" });
        return;
      }
      login({
        phone: sandbox.phone,
        role: sandbox.role,
        displayName: sandbox.displayName,
        nationalId: sandbox.nationalId,
      });
      updateRole(role, (cur) => ({ ...cur, errors: {}, notice: null }));
      onSuccess({
        phone: sandbox.phone,
        role: sandbox.role,
        displayName: sandbox.displayName,
        nationalId: sandbox.nationalId,
      });
      return;
    }

    // ۲) حساب ثبت‌نام‌شده در همین نشست؟
    const registered = registeredUsers.find((entry) => entry.phone === normalized && entry.role === role);
    if (registered) {
      if (registered.password !== s.password) {
        fail({ password: "رمز عبور نادرست است" });
        return;
      }
      login({ ...registered, role: registered.role }, "registered");
      updateRole(role, (cur) => ({ ...cur, errors: {}, notice: null }));
      onSuccess({ ...registered, role: registered.role });
      return;
    }

    // ۳) حساب Sandbox با نقش دیگر؟ — پیام صادقانه
    if (sandbox && sandbox.role !== role) {
      fail({
        form: "این شماره متعلق به حسابی با نقش دیگری است. برای ورود با این شماره، از صفحه خانه کارت نقش درست را انتخاب کنید.",
      });
      return;
    }

    fail({
      form: "حسابی با این شماره در نقش انتخابی یافت نشد. با تب «ثبت‌نام مستقیم» حساب خود را بسازید.",
    });
  }, [role, roleStates, registeredUsers, sandboxPasswordOverrides, login, onSuccess, updateRole]);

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
        errors: { ...cur.errors, password: undefined },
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

  const isInstaller = role === "installer";
  const isShop = role === "shop";

  const handleRegister = useCallback(() => {
    const s = roleStates[role] ?? createEmptyRoleState();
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

    const fieldErrors = validateRegisterFields(isInstaller ? "installer" : isShop ? "shop" : "customer", {
      firstName: s.firstName,
      lastName: s.lastName,
      nationalId: s.nationalId,
      shopName: s.shopName,
      experience: s.experience,
      specialtyKeys: s.specialtyKeys,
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

    const normalizedNationalId = s.nationalId.replace(/\D/g, "");

    // قانون یکتایی کد ملی به‌ازای هر نقش (دستور مالک)
    if (isNationalIdTaken(role, normalizedNationalId)) {
      fail({ nationalId: "این کد ملی قبلاً در سیستم ثبت شده است" });
      return;
    }

    const displayName = isShop
      ? s.shopName.trim()
      : `${s.firstName.trim()} ${s.lastName.trim()}`;

    const created: SessionUser = {
      phone: normalized,
      role,
      displayName,
      nationalId: normalizedNationalId,
      ...(isInstaller ? { specialtyKeys: [...s.specialtyKeys], experience: s.experience.trim() } : {}),
      ...(isShop ? { shopName: s.shopName.trim() } : {}),
    };

    register(created);
    updateRole(role, (cur) => ({ ...cur, errors: {}, notice: null }));
    onSuccess(created);
  }, [role, roleStates, isInstaller, isShop, isNationalIdTaken, register, onSuccess, updateRole]);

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
    registerStep: state.registerStep,
    firstName: state.firstName,
    lastName: state.lastName,
    nationalId: state.nationalId,
    shopName: state.shopName,
    experience: state.experience,
    regPassword: state.regPassword,
    specialtyKeys: state.specialtyKeys,
    setFirstName,
    setLastName,
    setNationalId,
    setShopName,
    setExperience,
    setRegPassword,
    toggleSpecialty,
    handleRegister,
    errors: state.errors,
    notice: state.notice,
    clearErrors,
  };
}

/** برچسب تخصص‌ها برای نمایش در پنل */
export function specialtyLabels(keys: readonly string[]): string {
  return keys.map((key) => SPECIALTIES.find((entry) => entry.key === key)?.label ?? key).join("، ");
}
