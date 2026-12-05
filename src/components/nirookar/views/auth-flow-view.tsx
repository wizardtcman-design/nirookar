"use client";

import {
  ClipboardCheck,
  KeyRound,
  Loader2,
  LogIn,
  MailCheck,
  ShieldCheck,
  Smartphone,
  Store,
  UserRound,
  UserPlus,
  Wrench,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { getTradeOptions, MAX_SECONDARY_TRADES } from "@shared/trades";
import { getShopCategoryOptions } from "@shared/shop-categories";
import { toPersianDigits } from "@shared/installer-catalog";
import {
  normalizeDigits,
  validateNationalId,
  validatePassword,
  validateRequiredText,
  type FieldValidation,
} from "@shared/validation";

import { AppTextField } from "@/components/nirookar/app-text-field";
import { ImageUploadField } from "@/components/nirookar/image-upload-field";
import { HonestNotice } from "@/components/nirookar/honest-notice";
import { PrimaryButton } from "@/components/nirookar/primary-button";
import { SubPageHeader } from "@/components/nirookar/sub-page-header";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/use-auth";
import { navigateToView } from "@/lib/navigation";
import { getRole, ROLE_THEME_STYLES } from "@/lib/roles";
import { authRepository } from "@/services";
import type { AuthUser } from "@/types/auth";
import { cn } from "@/lib/utils";

type UserRole = "customer" | "installer" | "shop";
type FlowStep = "login" | "phone" | "otp" | "register" | "forgot";

interface PlatformConfig {
  cities: string[];
  otpEnabled: boolean;
  /** بیلد 011: حالت نمایشی سرور — فعال بودن آن سوئیچ «حالت آزمایشی» فرم ثبت‌نام را نشان می‌دهد */
  demoMode: boolean;
}

/**
 * جریان واقعی ورود و ثبت‌نام — فاز ۲ گام ۲ (نسخه 0.1.2) — دو حالته.
 *
 * حالت پیش‌فرض (otpEnabled خاموش در پنل مدیریت):
 *   ورود = شماره موبایل + رمز عبور / ثبت‌نام = موبایل + کد ملی (یکتا به‌ازای هر نقش) + نام + رمز
 *   عبور + فیلد اختصاصی نقش (نصاب: تخصص و سابقه / فروشگاه: نام فروشگاه).
 *   کاربر بلافاصله وارد پنل شخصی خود می‌شود؛ مدارک نصاب/فروشگاه بعداً از کارت
 *   «تکمیل احراز هویت و مدارک» همان پنل ارسال می‌شود.
 *
 * حالت otpEnabled روشن: جریان کد تأیید (Sandbox فعلی تا اتصال سرویس پیامک واقعی).
 */
export function AuthFlowView({ role }: { role: UserRole }) {
  const definition = getRole(role);
  const theme = ROLE_THEME_STYLES[definition.theme];
  const { setUser } = useAuth();

  const [step, setStep] = useState<FlowStep>("login");
  const [config, setConfig] = useState<PlatformConfig | null>(null);
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [otp, setOtp] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/platform/config")
      .then((response) => response.json())
      .then((data: { ok: boolean; cities?: string[]; otpEnabled?: boolean; demoMode?: boolean }) => {
        if (data.ok) {
          setConfig({
            cities: Array.isArray(data.cities) ? data.cities : ["بم"],
            otpEnabled: Boolean(data.otpEnabled),
            demoMode: Boolean(data.demoMode),
          });
        }
      })
      .catch(() => undefined);
  }, []);

  const StepIcon = role === "installer" ? Wrench : role === "shop" ? Store : UserRound;
  const otpEnabled = config?.otpEnabled ?? false;
  const resolvedStep: FlowStep | null = config === null ? null : otpEnabled && step === "login" ? "phone" : step;

  // ── ورود با رمز عبور (حالت پیش‌فرض) ──
  async function handlePasswordLogin(event: React.FormEvent) {
    event.preventDefault();
    const value = normalizeDigits(phone).replace(/[\s-]/g, "").trim();
    if (!/^09\d{9}$/.test(value)) {
      setError("شماره موبایل معتبر نیست (مثال: 09123456789)");
      return;
    }
    if (!password) {
      setError("رمز عبور را وارد کنید");
      return;
    }
    setPhone(value);
    setSubmitting(true);
    setError(null);
    try {
      // چندنقشی (0.1.3): نقش این فرم برای اولویت انتخاب حساب ارسال می‌شود
      const user = await authRepository.loginWithPassword(value, password, role);
      applyLoginResult(user);
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : "خطای نامشخص");
    } finally {
      setSubmitting(false);
    }
  }

  // ── گام ۱ OTP: دریافت کد ──
  async function handleRequestOtp(event?: React.FormEvent) {
    event?.preventDefault();
    const value = normalizeDigits(phone).replace(/[\s-]/g, "").trim();
    if (!/^09\d{9}$/.test(value)) {
      setError("شماره موبایل معتبر نیست (مثال: 09123456789)");
      return;
    }
    setPhone(value);
    setSubmitting(true);
    setError(null);
    try {
      const result = await authRepository.requestOtp(value);
      setDevCode(result.devCode);
      setStep("otp");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "خطای نامشخص");
    } finally {
      setSubmitting(false);
    }
  }

  // ── گام ۲ OTP: تأیید کد ──
  async function handleVerifyOtp(event: React.FormEvent) {
    event.preventDefault();
    const code = normalizeDigits(otp).replace(/\D/g, "");
    if (!code) {
      setError("کد تأیید را وارد کنید");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      // چندنقشی (0.1.3): نقش این فرم برای اولویت انتخاب حساب ارسال می‌شود
      const result = await authRepository.verifyOtp(phone, code, role);
      if (result.isNew) {
        setStep("register");
        return;
      }
      applyLoginResult(result.user);
    } catch (verifyError) {
      setError(verifyError instanceof Error ? verifyError.message : "خطای نامشخص");
    } finally {
      setSubmitting(false);
    }
  }

  // ── پس از ورود یا ثبت‌نام موفق → ورود بلافاصله به پنل شخصی ──
  function applyLoginResult(user: AuthUser) {
    setUser(user);
    if (user.role === "installer") {
      toast.success(`${user.displayName} عزیز، خوش آمدید!`);
      navigateToView("panel-installer");
      return;
    }
    if (user.role === "shop") {
      toast.success(`${user.displayName} عزیز، خوش آمدید!`);
      navigateToView("panel-shop");
      return;
    }
    if (user.role === "customer") {
      toast.success(`${user.displayName} عزیز، خوش آمدید!`);
      navigateToView("panel-customer");
      return;
    }
    // نقش مدیریتی — دکمه طلایی اتاق فرمان در هدر فعال شده است
    toast.success("به اتاق فرمان نیروکار خوش آمدید");
    navigateToView("admin");
  }

  const headingByStep: Record<FlowStep, string> = {
    login: definition.title,
    phone: definition.title,
    otp: definition.title,
    register: `ثبت‌نام ${definition.title.replace("ورود ", "")}`,
    forgot: "بازیابی رمز عبور",
  };

  const headerTitle =
    resolvedStep === "register"
      ? headingByStep.register
      : resolvedStep === "forgot"
        ? headingByStep.forgot
        : definition.title;

  return (
    <section className="mx-auto w-full max-w-sm sm:max-w-md">
      <SubPageHeader title={headerTitle} />
          {/* نشان نقش */}
          <div className="flex flex-col items-center text-center">
            <span className={cn("flex size-16 items-center justify-center rounded-full", theme.iconWrap)}>
              <StepIcon className="size-8" strokeWidth={1.8} aria-hidden="true" />
            </span>
            <h2 className="mt-3 text-xl font-black text-brand-navy">
              {resolvedStep === null ? definition.title : headingByStep[resolvedStep]}
            </h2>
            <p className="mt-1 text-[13px] text-slate-500">{definition.subtitle}</p>
          </div>

          <div className="mt-6 rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm">
            {resolvedStep === null ? (
              <div aria-busy="true" aria-label="در حال بارگذاری فرم ورود" className="flex h-24 items-center justify-center">
                <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
              </div>
            ) : null}

            {resolvedStep === "login" ? (
              <LoginPasswordStep
                phone={phone}
                password={password}
                revealed={revealed}
                onPhoneChange={(value) => {
                  setPhone(value);
                  setError(null);
                }}
                onPasswordChange={(value) => {
                  setPassword(value);
                  setError(null);
                }}
                onToggleReveal={() => setRevealed((v) => !v)}
                onSubmit={handlePasswordLogin}
                onGoRegister={() => {
                  setError(null);
                  setStep("register");
                }}
                onGoForgot={() => {
                  setError(null);
                  setStep("forgot");
                }}
                submitting={submitting}
                error={error}
              />
            ) : null}

            {resolvedStep === "phone" ? (
              <PhoneStep
                phone={phone}
                onPhoneChange={(value) => {
                  setPhone(value);
                  setError(null);
                }}
                onSubmit={handleRequestOtp}
                submitting={submitting}
                error={error}
              />
            ) : null}

            {resolvedStep === "otp" ? (
              <OtpStep
                phone={phone}
                devCode={devCode}
                otp={otp}
                onOtpChange={(value) => {
                  setOtp(value);
                  setError(null);
                }}
                onSubmit={handleVerifyOtp}
                onResend={() => {
                  setOtp("");
                  void handleRequestOtp();
                }}
                submitting={submitting}
                error={error}
              />
            ) : null}

            {resolvedStep === "register" ? (
              <RegisterStep
                role={role}
                phone={phone}
                cities={config?.cities ?? ["بم"]}
                passwordMode={!otpEnabled}
                demoMode={config?.demoMode ?? false}
                onDone={applyLoginResult}
              />
            ) : null}

            {resolvedStep === "forgot" ? (
              <ForgotPasswordStep
                initialPhone={phone}
                onBackToLogin={(resetPhone) => {
                  setPhone(resetPhone);
                  setPassword("");
                  setError(null);
                  setStep("login");
                }}
              />
            ) : null}
          </div>

          <p className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
            <ShieldCheck className="size-4 text-brand-teal" aria-hidden="true" />
            امن و مطمئن | نشست شما با کوکی امن سمت سرور نگهداری می‌شود
          </p>
    </section>
  );
}

/* ──────────────────────────────────────────────── */

/** گام ورود با رمز عبور — حالت پیش‌فرض (otpEnabled خاموش) */
function LoginPasswordStep({
  phone,
  password,
  revealed,
  onPhoneChange,
  onPasswordChange,
  onToggleReveal,
  onSubmit,
  onGoRegister,
  onGoForgot,
  submitting,
  error,
}: {
  phone: string;
  password: string;
  revealed: boolean;
  onPhoneChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onToggleReveal: () => void;
  onSubmit: (event: React.FormEvent) => void;
  onGoRegister: () => void;
  onGoForgot: () => void;
  submitting: boolean;
  error: string | null;
}) {
  return (
    <form className="space-y-4" noValidate onSubmit={onSubmit}>
      {error ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3.5">
          <p className="text-xs font-bold leading-6 text-rose-800">{error}</p>
        </div>
      ) : null}
      <p className="text-[13px] leading-6 text-slate-500">
        با شماره موبایل و رمز عبور خود وارد شوید. اگر حساب ندارید، همین پایین ثبت‌نام کنید.
      </p>
      <AppTextField
        id="auth-phone"
        name="phone"
        label="شماره موبایل"
        placeholder="09xxxxxxxxx"
        icon={Smartphone}
        inputMode="tel"
        autoComplete="tel"
        value={phone}
        onChange={onPhoneChange}
      />
      <AppTextField
        id="auth-password"
        name="password"
        label="رمز عبور"
        type="password"
        placeholder="••••••••"
        icon={KeyRound}
        autoComplete="current-password"
        value={password}
        onChange={onPasswordChange}
        onToggleReveal={onToggleReveal}
        revealed={revealed}
      />
      <div className="-mt-1 flex justify-end">
        <button
          type="button"
          onClick={onGoForgot}
          className="flex items-center gap-1 rounded-lg py-1 text-[12px] font-bold text-brand-teal transition-opacity hover:opacity-75"
        >
          <KeyRound className="size-3.5" aria-hidden="true" />
          رمز عبور را فراموش کرده‌اید؟
        </button>
      </div>
      <PrimaryButton type="submit" disabled={submitting}>
        <span className="flex items-center gap-2">
          <LogIn className="size-5" aria-hidden="true" />
          {submitting ? "در حال ورود..." : "ورود به حساب"}
        </span>
      </PrimaryButton>

      <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 text-center">
        <p className="text-[12px] text-slate-500">حساب ندارید؟</p>
        <button
          type="button"
          onClick={onGoRegister}
          className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-lg py-1 text-[13px] font-extrabold text-brand-teal transition-opacity hover:opacity-75"
        >
          <UserPlus className="size-4" aria-hidden="true" />
          ثبت‌نام کنید (موبایل + کد ملی + رمز عبور)
        </button>
      </div>
    </form>
  );
}

/* ──────────────────────────────────────────────── */

/**
 * گام بازیابی رمز عبور — بیلد 010 (دستور مالک).
 * دومرحله‌ای: ۱) تأیید هویت با «موبایل + کد ملی» ۲) تعیین رمز جدید.
 * پس از موفقیت، کاربر با رمز جدید به فرم ورود برمی‌گردد (شماره از قبل پر می‌شود).
 */
function ForgotPasswordStep({
  initialPhone,
  onBackToLogin,
}: {
  initialPhone: string;
  onBackToLogin: (phone: string) => void;
}) {
  const [phase, setPhase] = useState<"verify" | "set">("verify");
  const [phoneField, setPhoneField] = useState(initialPhone);
  const [nationalId, setNationalId] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [verifiedName, setVerifiedName] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleVerify(event: React.FormEvent) {
    event.preventDefault();
    const phoneNormalized = normalizeDigits(phoneField).replace(/[\s-]/g, "").trim();
    const nidNormalized = normalizeDigits(nationalId).replace(/\D/g, "");
    const nextErrors: FormErrors = {
      phone: /^09\d{9}$/.test(phoneNormalized) ? undefined : "شماره موبایل معتبر نیست (مثال: 09123456789)",
      nationalId: check(validateNationalId(nidNormalized)),
    };
    setFieldErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    setSubmitting(true);
    setFormError(null);
    try {
      const result = await authRepository.verifyPasswordReset(phoneNormalized, nidNormalized);
      setVerifiedName(result.displayName);
      setPhase("set");
    } catch (verifyError) {
      setFormError(verifyError instanceof Error ? verifyError.message : "خطای نامشخص");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirm(event: React.FormEvent) {
    event.preventDefault();
    const passwordCheck = validatePassword(newPassword);
    const nextErrors: FormErrors = {
      password: check(passwordCheck),
      confirmPassword:
        confirmPassword === newPassword ? undefined : "تکرار رمز جدید با رمز جدید یکسان نیست",
    };
    setFieldErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    const phoneNormalized = normalizeDigits(phoneField).replace(/[\s-]/g, "").trim();
    const nidNormalized = normalizeDigits(nationalId).replace(/\D/g, "");
    setSubmitting(true);
    setFormError(null);
    try {
      await authRepository.confirmPasswordReset(phoneNormalized, nidNormalized, newPassword);
      toast.success("رمز عبور شما با موفقیت تغییر کرد — حالا با رمز جدید وارد شوید");
      onBackToLogin(phoneNormalized);
    } catch (confirmError) {
      setFormError(confirmError instanceof Error ? confirmError.message : "خطای نامشخص");
    } finally {
      setSubmitting(false);
    }
  }

  return phase === "verify" ? (
    <form className="space-y-4" noValidate onSubmit={handleVerify}>
      {formError ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3.5">
          <p className="text-xs font-bold leading-6 text-rose-800">{formError}</p>
        </div>
      ) : null}
      <p className="text-[13px] leading-6 text-slate-500">
        برای بازیابی رمز، شماره موبایل و کد ملی همان حساب را وارد کنید. پس از تأیید هویت، رمز جدید تعیین می‌کنید.
      </p>
      <AppTextField
        id="forgot-phone"
        name="phone"
        label="شماره موبایل حساب"
        placeholder="09xxxxxxxxx"
        icon={Smartphone}
        inputMode="tel"
        autoComplete="tel"
        value={phoneField}
        onChange={(value) => {
          setPhoneField(value);
          setFieldErrors((prev) => ({ ...prev, phone: undefined }));
          setFormError(null);
        }}
        error={fieldErrors.phone}
      />
      <AppTextField
        id="forgot-nid"
        name="nationalId"
        label="کد ملی (همان که در ثبت‌نام وارد کردید)"
        placeholder="کد ملی ۱۰ رقمی"
        icon={ShieldCheck}
        inputMode="numeric"
        value={nationalId}
        onChange={(value) => {
          setNationalId(value);
          setFieldErrors((prev) => ({ ...prev, nationalId: undefined }));
          setFormError(null);
        }}
        error={fieldErrors.nationalId}
      />
      <PrimaryButton type="submit" disabled={submitting}>
        <span className="flex items-center gap-2">
          <KeyRound className="size-5" aria-hidden="true" />
          {submitting ? "در حال بررسی..." : "بررسی هویت و ادامه"}
        </span>
      </PrimaryButton>
      <button
        type="button"
        onClick={() => onBackToLogin(normalizeDigits(phoneField).replace(/[\s-]/g, "").trim())}
        className="w-full text-center text-[12px] font-semibold text-slate-500 transition-opacity hover:opacity-75"
      >
        بازگشت به فرم ورود
      </button>
    </form>
  ) : (
    <form className="space-y-4" noValidate onSubmit={handleConfirm}>
      {formError ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3.5">
          <p className="text-xs font-bold leading-6 text-rose-800">{formError}</p>
        </div>
      ) : null}
      <div role="status" className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" />
        <p className="text-xs leading-6 text-emerald-900">
          هویت تأیید شد: حساب <span className="font-extrabold">{verifiedName}</span> پیدا شد.
          رمز جدید را تعیین کنید؛ همه حساب‌های شما با همین هویت با رمز جدید وارد می‌شوند.
        </p>
      </div>
      <PasswordField
        id="forgot-new-password"
        value={newPassword}
        onChange={(value) => {
          setNewPassword(value);
          setFieldErrors((prev) => ({ ...prev, password: undefined, confirmPassword: undefined }));
          setFormError(null);
        }}
        error={fieldErrors.password}
      />
      <AppTextField
        id="forgot-confirm-password"
        name="confirmPassword"
        label="تکرار رمز عبور جدید"
        type="password"
        placeholder="••••••••"
        icon={KeyRound}
        autoComplete="new-password"
        value={confirmPassword}
        onChange={(value) => {
          setConfirmPassword(value);
          setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
          setFormError(null);
        }}
        error={fieldErrors.confirmPassword}
      />
      <PrimaryButton type="submit" disabled={submitting}>
        <span className="flex items-center gap-2">
          <KeyRound className="size-5" aria-hidden="true" />
          {submitting ? "در حال ذخیره..." : "تعیین رمز جدید"}
        </span>
      </PrimaryButton>
    </form>
  );
}

/** گام دریافت کد — فقط وقتی otpEnabled در پنل مدیریت روشن است */
function PhoneStep({
  phone,
  onPhoneChange,
  onSubmit,
  submitting,
  error,
}: {
  phone: string;
  onPhoneChange: (value: string) => void;
  onSubmit: (event?: React.FormEvent) => void;
  submitting: boolean;
  error: string | null;
}) {
  return (
    <form className="space-y-4" noValidate onSubmit={onSubmit}>
      <p className="text-[13px] leading-6 text-slate-500">
        شماره موبایل خود را وارد کنید. اگر حساب نداشته باشید، فرم ثبت‌نام به‌صورت خودکار باز می‌شود.
      </p>
      <AppTextField
        id="auth-phone"
        name="phone"
        label="شماره موبایل"
        placeholder="09xxxxxxxxx"
        icon={Smartphone}
        inputMode="tel"
        autoComplete="tel"
        value={phone}
        onChange={onPhoneChange}
        error={error ?? undefined}
      />
      <PrimaryButton type="submit" disabled={submitting}>
        <span className="flex items-center gap-2">
          <MailCheck className="size-5" aria-hidden="true" />
          {submitting ? "در حال ارسال..." : "دریافت کد تأیید"}
        </span>
      </PrimaryButton>
    </form>
  );
}

/** گام کد تأیید — فقط وقتی otpEnabled روشن است */
function OtpStep({
  phone,
  devCode,
  otp,
  onOtpChange,
  onSubmit,
  onResend,
  submitting,
  error,
}: {
  phone: string;
  devCode: string | null;
  otp: string;
  onOtpChange: (value: string) => void;
  onSubmit: (event: React.FormEvent) => void;
  onResend: () => void;
  submitting: boolean;
  error: string | null;
}) {
  return (
    <form className="space-y-4" noValidate onSubmit={onSubmit}>
      <div role="status" className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 p-3.5">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-sky-600" aria-hidden="true" />
        <p className="text-xs leading-6 text-sky-900">
          <span className="font-extrabold">حالت آزمایشی (Sandbox): </span>
          پیامک واقعی ارسال نمی‌شود. کد تأیید آزمایشی:{" "}
          <span dir="ltr" className="rounded-md bg-white px-2 py-0.5 font-mono text-[13px] font-black tracking-widest text-sky-700">
            {devCode ?? "12345"}
          </span>
        </p>
      </div>

      <p className="text-[13px] text-slate-500">
        کد تأیید ارسال‌شده به <span dir="ltr" className="font-bold text-brand-navy">{phone}</span> را وارد کنید.
      </p>

      <AppTextField
        id="auth-otp"
        name="otp"
        label="کد تأیید"
        placeholder="-----"
        icon={ClipboardCheck}
        inputMode="numeric"
        autoComplete="one-time-code"
        value={otp}
        onChange={onOtpChange}
        error={error ?? undefined}
      />

      <PrimaryButton type="submit" disabled={submitting}>
        <span className="flex items-center gap-2">
          <LogIn className="size-5" aria-hidden="true" />
          {submitting ? "در حال بررسی..." : "تأیید و ادامه"}
        </span>
      </PrimaryButton>

      <button
        type="button"
        onClick={onResend}
        className="w-full text-center text-[12px] font-semibold text-brand-teal transition-opacity hover:opacity-75"
      >
        ارسال دوباره کد یا تغییر شماره
      </button>
    </form>
  );
}

/* ──────────────────────────────────────────────── */

interface FormErrors {
  [key: string]: string | undefined;
}

function RegisterStep({
  role,
  phone,
  cities,
  passwordMode,
  demoMode,
  onDone,
}: {
  role: UserRole;
  phone: string;
  cities: string[];
  passwordMode: boolean;
  demoMode: boolean;
  onDone: (user: AuthUser) => void;
}) {
  if (role === "customer") {
    return <CustomerRegisterForm phone={phone} cities={cities} passwordMode={passwordMode} demoMode={demoMode} onDone={onDone} />;
  }
  if (role === "installer") {
    return <InstallerRegisterForm phone={phone} cities={cities} passwordMode={passwordMode} demoMode={demoMode} onDone={onDone} />;
  }
  return <ShopRegisterForm phone={phone} cities={cities} passwordMode={passwordMode} demoMode={demoMode} onDone={onDone} />;
}

/** فیلد select سبک مشترک (شهر) */
function CitySelect({
  id,
  cities,
  value,
  onChange,
  error,
}: {
  id: string;
  cities: string[];
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  return (
    <div className="w-full">
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-bold text-brand-navy">
        شهر
      </label>
      <select
        id={id}
        name={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={Boolean(error)}
        className={cn(
          "h-12 w-full rounded-xl border bg-white px-4 text-[15px] text-slate-900 outline-none transition-shadow",
          error
            ? "border-red-400 focus:ring-2 focus:ring-red-100"
            : "border-slate-200 focus:border-brand-teal focus:ring-2 focus:ring-brand-teal/15",
        )}
      >
        <option value="">انتخاب شهر</option>
        {cities.map((city) => (
          <option key={city} value={city}>
            {city}
          </option>
        ))}
      </select>
      <p className="mt-1 text-[10px] text-slate-400">شهرهای فعال از پنل مدیریت تعیین می‌شود</p>
      {error ? <p role="alert" className="mt-1 text-xs font-medium text-red-600">{error}</p> : null}
    </div>
  );
}

/* ── فیلد موبایل مشترک فرم ثبت‌نام ── */
function PhoneField({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  return (
    <AppTextField
      id="reg-phone"
      name="phone"
      label="شماره موبایل"
      placeholder="09xxxxxxxxx"
      icon={Smartphone}
      inputMode="tel"
      autoComplete="tel"
      value={value}
      onChange={onChange}
      error={error}
    />
  );
}

/**
 * سوئیچ «حالت آزمایشی (محیط تست)» — بیلد 011 (دستور مالک).
 * فقط وقتی حالت نمایشی سرور فعال باشد نمایش داده می‌شود؛ حساب ساخته‌شده با این
 * سوئیچ در ثبت‌نام دوباره با همان کد ملی/موبایل خودکار حذف و جایگزین می‌شود و در
 * «پاک‌سازی داده‌های آزمایشی» (نوار ابزار نمایشی) یک‌جا حذف می‌شود.
 */
function TestModeToggle({
  id,
  value,
  onChange,
}: {
  id: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="text-[12.5px] font-extrabold text-amber-800">
          حالت آزمایشی (محیط تست)
        </label>
        <Switch id={id} checked={value} onCheckedChange={onChange} aria-label="حالت آزمایشی" />
      </div>
      <p className="mt-1.5 text-[11px] leading-5 text-amber-700">
        با فعال بودن این سوئیچ، اگر همین شماره یا کد ملی قبلاً ثبت شده باشد — حتی بدون این سوئیچ — با وارد کردن «همان
        شماره و همان کد ملی» همان حساب، حساب قبلی خودکار پاک و جایگزین می‌شود تا بتوانید بارها ثبت‌نام و تست کنید.
        حساب دیگران هرگز حذف نمی‌شود.
      </p>
    </div>
  );
}

/* ── فیلد رمز عبور مشترک فرم ثبت‌نام ── */
function PasswordField({
  id,
  value,
  onChange,
  error,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  const [revealed, setRevealed] = useState(false);
  return (
    <AppTextField
      id={id}
      name={id}
      label="رمز عبور"
      type="password"
      placeholder="حداقل ۶ کاراکتر"
      icon={KeyRound}
      autoComplete="new-password"
      value={value}
      onChange={onChange}
      onToggleReveal={() => setRevealed((v) => !v)}
      revealed={revealed}
      error={error}
      hint="این رمز برای ورودهای بعدی استفاده می‌شود"
    />
  );
}

/**
 * فیلد «تکرار رمز عبور» فرم ثبت‌نام — بیلد 012 (دستور مالک):
 * دو کادر رمز تا رمز اشتباه زده نشود؛ با دکمه نمایش/مخفی مستقل.
 */
function ConfirmPasswordField({
  id,
  value,
  onChange,
  error,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  const [revealed, setRevealed] = useState(false);
  return (
    <AppTextField
      id={`${id}-confirm`}
      name={`${id}-confirm`}
      label="تکرار رمز عبور"
      type="password"
      placeholder="همان رمز عبور را دوباره وارد کنید"
      icon={KeyRound}
      autoComplete="new-password"
      value={value}
      onChange={onChange}
      onToggleReveal={() => setRevealed((v) => !v)}
      revealed={revealed}
      error={error}
    />
  );
}

/* ── فرم مشتری ── */
function CustomerRegisterForm({
  phone,
  cities,
  passwordMode,
  demoMode,
  onDone,
}: {
  phone: string;
  cities: string[];
  passwordMode: boolean;
  demoMode: boolean;
  onDone: (user: AuthUser) => void;
}) {
  const [phoneField, setPhoneField] = useState(phone);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [nationalId, setNationalId] = useState("");
  const [password, setPassword] = useState("");
  // بیلد 012 — تکرار رمز عبور تا رمز اشتباه زده نشود
  const [confirmPassword, setConfirmPassword] = useState("");
  const [city, setCity] = useState(cities[0] ?? "");
  const [neighborhood, setNeighborhood] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  // بیلد 011 — حالت آزمایشی: پیش‌فرض روشن در محیط تست تا ثبت‌نام مکرر ممکن باشد
  const [testMode, setTestMode] = useState(true);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const phoneNormalized = normalizeDigits(phoneField).replace(/[\s-]/g, "").trim();
    const nextErrors: FormErrors = {
      phone: /^09\d{9}$/.test(phoneNormalized) ? undefined : "شماره موبایل معتبر نیست (مثال: 09123456789)",
      firstName: check(validateRequiredText(firstName, 2)),
      lastName: check(validateRequiredText(lastName, 2)),
      nationalId: check(validateNationalId(nationalId)),
      password: passwordMode ? check(validatePassword(password)) : undefined,
      confirmPassword:
        passwordMode && confirmPassword !== password ? "تکرار رمز عبور با رمز عبور یکسان نیست" : undefined,
      city: city ? undefined : "شهر را انتخاب کنید",
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    setSubmitting(true);
    try {
      const user = await authRepository.register({
        role: "customer",
        phone: phoneNormalized,
        password,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        nationalId: normalizeDigits(nationalId).replace(/\D/g, ""),
        city,
        neighborhood: neighborhood.trim() || undefined,
        photoUrl: photo,
        isTest: testMode,
      });
      onDone(user);
    } catch (error) {
      setErrors({ form: error instanceof Error ? error.message : "خطای نامشخص" });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="space-y-4" noValidate onSubmit={handleSubmit}>
      <RegisterError errors={errors} />
      <PhoneField value={phoneField} onChange={(v) => { setPhoneField(v); setErrors((p) => ({ ...p, phone: undefined })); }} error={errors.phone} />
      <div className="grid gap-4 sm:grid-cols-2">
        <AppTextField id="c-first" name="firstName" label="نام" placeholder="مثلاً سارا" value={firstName} onChange={(v) => setFirstName(v)} error={errors.firstName} autoComplete="given-name" />
        <AppTextField id="c-last" name="lastName" label="نام خانوادگی" placeholder="مثلاً محمدی" value={lastName} onChange={(v) => setLastName(v)} error={errors.lastName} autoComplete="family-name" />
      </div>
      <AppTextField
        id="c-nid"
        name="nationalId"
        label="کد ملی (الزامی — یکتا در هر نقش)"
        placeholder="کد ملی ۱۰ رقمی"
        value={nationalId}
        onChange={(v) => {
          setNationalId(v);
          setErrors((p) => ({ ...p, nationalId: undefined }));
        }}
        error={errors.nationalId}
        inputMode="numeric"
        hint="در هر نقش فقط یک حساب؛ با همان کد ملی می‌توانید در نقش‌های دیگر هم حساب داشته باشید"
      />
      {passwordMode ? (
        <>
          <PasswordField id="c-password" value={password} onChange={(v) => { setPassword(v); setErrors((p) => ({ ...p, password: undefined, confirmPassword: undefined })); }} error={errors.password} />
          <ConfirmPasswordField id="c-password" value={confirmPassword} onChange={(v) => { setConfirmPassword(v); setErrors((p) => ({ ...p, confirmPassword: undefined })); }} error={errors.confirmPassword} />
        </>
      ) : null}
      <CitySelect id="c-city" cities={cities} value={city} onChange={setCity} error={errors.city} />
      <AppTextField id="c-neighborhood" name="neighborhood" label="محله (اختیاری)" placeholder="مثلاً سعادت‌آباد" value={neighborhood} onChange={(v) => setNeighborhood(v)} />
      <ImageUploadField id="c-photo" label="عکس پروفایل" value={photo} onChange={setPhoto} error={errors.photo} />
      {demoMode ? <TestModeToggle id="c-test-mode" value={testMode} onChange={setTestMode} /> : null}
      <PrimaryButton type="submit" disabled={submitting}>
        {submitting ? "در حال ثبت..." : "ثبت‌نام و ورود به پنل"}
      </PrimaryButton>
    </form>
  );
}

/* ── فرم نصاب — ثبت‌نام اولیه؛ مدارک از پنل شخصی ارسال می‌شود ── */
function InstallerRegisterForm({
  phone,
  cities,
  passwordMode,
  demoMode,
  onDone,
}: {
  phone: string;
  cities: string[];
  passwordMode: boolean;
  demoMode: boolean;
  onDone: (user: AuthUser) => void;
}) {
  const [phoneField, setPhoneField] = useState(phone);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [nationalId, setNationalId] = useState("");
  const [password, setPassword] = useState("");
  // بیلد 012 — تکرار رمز عبور تا رمز اشتباه زده نشود
  const [confirmPassword, setConfirmPassword] = useState("");
  const [city, setCity] = useState(cities[0] ?? "");
  const [workHistory, setWorkHistory] = useState("");
  // بیلد 013 — شغل اصلی الزامی + تا ۲ شغل فرعی از رجیستری مشاغل ساختمانی
  const [mainTrade, setMainTrade] = useState("");
  const [secondary1, setSecondary1] = useState("");
  const [secondary2, setSecondary2] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  // بیلد 011 — حالت آزمایشی: پیش‌فرض روشن در محیط تست
  const [testMode, setTestMode] = useState(true);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const phoneNormalized = normalizeDigits(phoneField).replace(/[\s-]/g, "").trim();
    const nextErrors: FormErrors = {
      phone: /^09\d{9}$/.test(phoneNormalized) ? undefined : "شماره موبایل معتبر نیست (مثال: 09123456789)",
      firstName: check(validateRequiredText(firstName, 2)),
      lastName: check(validateRequiredText(lastName, 2)),
      nationalId: check(validateNationalId(nationalId)),
      password: passwordMode ? check(validatePassword(password)) : undefined,
      confirmPassword:
        passwordMode && confirmPassword !== password ? "تکرار رمز عبور با رمز عبور یکسان نیست" : undefined,
      city: city ? undefined : "شهر را انتخاب کنید",
      workHistory: workHistory.trim().length >= 10 ? undefined : "سابقه کار و فروشگاه‌های قبلی را کامل بنویسید",
      mainTrade: mainTrade ? undefined : "شغل اصلی را از رجیستری مشاغل انتخاب کنید",
      secondary:
        (secondary1 && secondary1 === mainTrade) || (secondary2 && secondary2 === mainTrade)
          ? "شغل فرعی نمی‌تواند با شغل اصلی یکسان باشد"
          : secondary1 && secondary2 && secondary1 === secondary2
            ? "دو شغل فرعی نمی‌توانند یکسان باشند"
            : undefined,
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    setSubmitting(true);
    try {
      const user = await authRepository.register({
        role: "installer",
        phone: phoneNormalized,
        password,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        nationalId: normalizeDigits(nationalId).replace(/\D/g, ""),
        city,
        workHistory: workHistory.trim(),
        mainTrade,
        secondaryTrades: [secondary1, secondary2].filter(Boolean),
        isTest: testMode,
      });
      onDone(user);
    } catch (error) {
      setErrors({ form: error instanceof Error ? error.message : "خطای نامشخص" });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="space-y-4" noValidate onSubmit={handleSubmit}>
      <RegisterError errors={errors} />

      <HonestNotice
        title="ثبت‌نام دومرحله‌ای"
        body="اول با هویت ثبت‌نام کنید و وارد پنل نصاب شوید؛ مدارک (کد پستی، آدرس، شبا و عکس‌ها) را از کارت «تکمیل احراز هویت و مدارک» در همان پنل ارسال می‌کنید. فعال شدن نهایی با مراجعه حضوری، امضای قرارداد و سفته ضمانت است."
      />

      <PhoneField value={phoneField} onChange={(v) => { setPhoneField(v); setErrors((p) => ({ ...p, phone: undefined })); }} error={errors.phone} />

      <div className="grid gap-4 sm:grid-cols-2">
        <AppTextField id="i-first" name="firstName" label="نام" placeholder="مثلاً رضا" value={firstName} onChange={(v) => setFirstName(v)} error={errors.firstName} autoComplete="given-name" />
        <AppTextField id="i-last" name="lastName" label="نام خانوادگی" placeholder="مثلاً کریمی" value={lastName} onChange={(v) => setLastName(v)} error={errors.lastName} autoComplete="family-name" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <AppTextField id="i-nid" name="nationalId" label="کد ملی (الزامی — یکتا در هر نقش)" placeholder="کد ملی ۱۰ رقمی" value={nationalId} onChange={(v) => { setNationalId(v); setErrors((p) => ({ ...p, nationalId: undefined })); }} error={errors.nationalId} inputMode="numeric" />
        <CitySelect id="i-city" cities={cities} value={city} onChange={setCity} error={errors.city} />
      </div>
      {passwordMode ? (
        <>
          <PasswordField id="i-password" value={password} onChange={(v) => { setPassword(v); setErrors((p) => ({ ...p, password: undefined, confirmPassword: undefined })); }} error={errors.password} />
          <ConfirmPasswordField id="i-password" value={confirmPassword} onChange={(v) => { setConfirmPassword(v); setErrors((p) => ({ ...p, confirmPassword: undefined })); }} error={errors.confirmPassword} />
        </>
      ) : null}

      <div className="w-full">
        <label htmlFor="i-history" className="mb-1.5 block text-[13px] font-bold text-brand-navy">
          سابقه کار و فروشگاه‌های محل فعالیت قبلی
        </label>
        <textarea
          id="i-history"
          name="workHistory"
          value={workHistory}
          onChange={(event) => setWorkHistory(event.target.value)}
          rows={3}
          placeholder="مثلاً ۵ سال نصب پرده در فروشگاه‌های مرکز شهر؛ همکاری با گالری ..."
          className={cn(
            "w-full rounded-xl border bg-white p-3.5 text-[14px] text-slate-900 outline-none transition-shadow placeholder:text-slate-400",
            errors.workHistory ? "border-red-400 focus:ring-2 focus:ring-red-100" : "border-slate-200 focus:border-brand-teal focus:ring-2 focus:ring-brand-teal/15",
          )}
        />
        {errors.workHistory ? <p role="alert" className="mt-1 text-xs font-medium text-red-600">{errors.workHistory}</p> : null}
      </div>

      <fieldset>
        <legend className="mb-2 text-[13px] font-bold text-brand-navy">
          شغل‌های من (رجیستری مشاغل ساختمانی) <span className="text-rose-500">*</span>
        </legend>
        {/* بیلد 013 — Dropdown از رجیستری مشاغل؛ فعال‌شدن شغل جدید بدون تغییر کد کار می‌کند */}
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="i-main-trade" className="mb-1.5 block text-[12.5px] font-bold text-brand-navy">
              شغل اصلی <span className="text-rose-500">*</span>
            </label>
            <select
              id="i-main-trade"
              value={mainTrade}
              onChange={(event) => {
                setMainTrade(event.target.value);
                setErrors((p) => ({ ...p, mainTrade: undefined }));
              }}
              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] outline-none focus:border-brand-teal"
            >
              <option value="">— انتخاب کنید —</option>
              {getTradeOptions().map((option) => (
                <option key={option.key} value={option.available ? option.key : ""} disabled={!option.available}>
                  {option.label}
                </option>
              ))}
            </select>
            {errors.mainTrade ? <p role="alert" className="mt-1.5 text-xs font-medium text-red-600">{errors.mainTrade}</p> : null}
          </div>
          {[0, 1].map((index) => {
            const id = index === 0 ? "i-sec-trade-1" : "i-sec-trade-2";
            const value = index === 0 ? secondary1 : secondary2;
            const setValue = index === 0 ? setSecondary1 : setSecondary2;
            const label = index === 0 ? `شغل فرعی ۱ (اختیاری)` : `شغل فرعی ۲ (اختیاری)`;
            return (
              <div key={id}>
                <label htmlFor={id} className="mb-1.5 block text-[12.5px] font-bold text-brand-navy">
                  {label}
                </label>
                <select
                  id={id}
                  value={value}
                  onChange={(event) => {
                    setValue(event.target.value);
                    setErrors((p) => ({ ...p, secondary: undefined }));
                  }}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] outline-none focus:border-brand-teal"
                >
                  <option value="">— بدون شغل فرعی —</option>
                  {getTradeOptions()
                    .filter((option) => option.available)
                    .map((option) => (
                      <option key={option.key} value={option.key} disabled={option.key === mainTrade}>
                        {option.label}
                      </option>
                    ))}
                </select>
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-[11px] leading-5 text-slate-400">
          حداکثر {toPersianDigits(MAX_SECONDARY_TRADES)} شغل فرعی؛ شغل‌های با برچسب «🔒 به‌زودی» هنوز فعال نیستند.
        </p>
        {errors.secondary ? <p role="alert" className="mt-1.5 text-xs font-medium text-red-600">{errors.secondary}</p> : null}
      </fieldset>

      {demoMode ? <TestModeToggle id="i-test-mode" value={testMode} onChange={setTestMode} /> : null}

      <PrimaryButton type="submit" disabled={submitting}>
        {submitting ? "در حال ثبت..." : "ثبت‌نام و ورود به پنل نصاب"}
      </PrimaryButton>
    </form>
  );
}

/* ── فرم فروشگاه — ثبت‌نام اولیه؛ مدارک از پنل شخصی ارسال می‌شود ── */
function ShopRegisterForm({
  phone,
  cities,
  passwordMode,
  demoMode,
  onDone,
}: {
  phone: string;
  cities: string[];
  passwordMode: boolean;
  demoMode: boolean;
  onDone: (user: AuthUser) => void;
}) {
  const [phoneField, setPhoneField] = useState(phone);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [nationalId, setNationalId] = useState("");
  const [password, setPassword] = useState("");
  // بیلد 012 — تکرار رمز عبور تا رمز اشتباه زده نشود
  const [confirmPassword, setConfirmPassword] = useState("");
  const [city, setCity] = useState(cities[0] ?? "");
  const [shopName, setShopName] = useState("");
  // بیلد ۰۱۸ — دسته فروشگاه (فروشگاه مکمل هر شغل) — الزامی در ثبت‌نام
  const [categoryCode, setCategoryCode] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  // بیلد 011 — حالت آزمایشی: پیش‌فرض روشن در محیط تست
  const [testMode, setTestMode] = useState(true);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const phoneNormalized = normalizeDigits(phoneField).replace(/[\s-]/g, "").trim();
    const nextErrors: FormErrors = {
      phone: /^09\d{9}$/.test(phoneNormalized) ? undefined : "شماره موبایل معتبر نیست (مثال: 09123456789)",
      firstName: check(validateRequiredText(firstName, 2)),
      lastName: check(validateRequiredText(lastName, 2)),
      nationalId: check(validateNationalId(nationalId)),
      password: passwordMode ? check(validatePassword(password)) : undefined,
      confirmPassword:
        passwordMode && confirmPassword !== password ? "تکرار رمز عبور با رمز عبور یکسان نیست" : undefined,
      city: city ? undefined : "شهر را انتخاب کنید",
      shopName: check(validateRequiredText(shopName, 3)),
      categoryCode: categoryCode ? undefined : "انتخاب دسته‌بندی فروشگاه الزامی است",
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    setSubmitting(true);
    try {
      const user = await authRepository.register({
        role: "shop",
        phone: phoneNormalized,
        password,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        nationalId: normalizeDigits(nationalId).replace(/\D/g, ""),
        city,
        shopName: shopName.trim(),
        categoryCode,
        isTest: testMode,
      });
      onDone(user);
    } catch (error) {
      setErrors({ form: error instanceof Error ? error.message : "خطای نامشخص" });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="space-y-4" noValidate onSubmit={handleSubmit}>
      <RegisterError errors={errors} />

      <HonestNotice
        title="ثبت‌نام دومرحله‌ای"
        body="اول فروشگاه را ثبت کنید و وارد پنل فروشگاه شوید؛ مدارک (کد پستی، آدرس، شبا، لوگو و کارت ملی مالک) را از کارت «تکمیل احراز هویت و مدارک» در همان پنل ارسال می‌کنید."
      />

      <PhoneField value={phoneField} onChange={(v) => { setPhoneField(v); setErrors((p) => ({ ...p, phone: undefined })); }} error={errors.phone} />

      <AppTextField id="s-name" name="shopName" label="نام فروشگاه" placeholder="مثلاً گالری دکوراسیون مهر" value={shopName} onChange={(v) => setShopName(v)} error={errors.shopName} />
      {/* بیلد ۰۱۸ — دسته‌بندی فروشگاه از رجیستری «فروشگاه مکمل هر شغل» — Dropdown پویا */}
      <div>
        <label htmlFor="s-category" className="mb-1.5 block text-[12.5px] font-black text-brand-navy">
          دسته‌بندی فروشگاه (الزامی)
        </label>
        <select
          id="s-category"
          value={categoryCode}
          onChange={(event) => {
            setCategoryCode(event.target.value);
            setErrors((p) => ({ ...p, categoryCode: undefined }));
          }}
          aria-invalid={Boolean(errors.categoryCode)}
          className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-[14px] outline-none focus:border-brand-teal"
        >
          <option value="">انتخاب کنید…</option>
          {getShopCategoryOptions().map((category) => (
            <option key={category.code} value={category.code}>
              {category.label}
            </option>
          ))}
        </select>
        {errors.categoryCode ? <p className="mt-1 text-[11px] font-bold text-rose-600">{errors.categoryCode}</p> : null}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <AppTextField id="s-first" name="firstName" label="نام مالک" placeholder="مثلاً حاج قربان" value={firstName} onChange={(v) => setFirstName(v)} error={errors.firstName} autoComplete="given-name" />
        <AppTextField id="s-last" name="lastName" label="نام خانوادگی مالک" placeholder="مثلاً رضایی" value={lastName} onChange={(v) => setLastName(v)} error={errors.lastName} autoComplete="family-name" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <AppTextField id="s-nid" name="nationalId" label="کد ملی مالک (الزامی — یکتا در نقش فروشگاه)" placeholder="کد ملی ۱۰ رقمی" value={nationalId} onChange={(v) => { setNationalId(v); setErrors((p) => ({ ...p, nationalId: undefined })); }} error={errors.nationalId} inputMode="numeric" />
        <CitySelect id="s-city" cities={cities} value={city} onChange={setCity} error={errors.city} />
      </div>
      {passwordMode ? (
        <>
          <PasswordField id="s-password" value={password} onChange={(v) => { setPassword(v); setErrors((p) => ({ ...p, password: undefined, confirmPassword: undefined })); }} error={errors.password} />
          <ConfirmPasswordField id="s-password" value={confirmPassword} onChange={(v) => { setConfirmPassword(v); setErrors((p) => ({ ...p, confirmPassword: undefined })); }} error={errors.confirmPassword} />
        </>
      ) : null}

      {demoMode ? <TestModeToggle id="s-test-mode" value={testMode} onChange={setTestMode} /> : null}

      <PrimaryButton type="submit" disabled={submitting}>
        {submitting ? "در حال ثبت..." : "ثبت‌نام و ورود به پنل فروشگاه"}
      </PrimaryButton>
    </form>
  );
}

/* ── ابزارهای مشترک فرم ── */
function check(validation: FieldValidation): string | undefined {
  return validation.ok ? undefined : validation.message;
}

function RegisterError({ errors }: { errors: FormErrors }) {
  if (!errors.form) return null;
  return (
    <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3.5">
      <p className="text-xs font-bold leading-6 text-rose-800">{errors.form}</p>
    </div>
  );
}
