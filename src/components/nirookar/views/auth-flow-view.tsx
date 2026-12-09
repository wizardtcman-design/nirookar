"use client";

import {
  ClipboardCheck,
  KeyRound,
  Loader2,
  LogIn,
  MailCheck,
  ScrollText,
  ShieldCheck,
  Smartphone,
  Store,
  Truck,
  UserRound,
  UserPlus,
  Wrench,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { getTradeOptions, MAX_SECONDARY_TRADES, TRANSPORT_TRADE_KEY } from "@shared/trades";
import { SANDBOX_DEBUG_BANNER, sandboxPrefillForRole } from "@shared/sandbox-login";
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
import { OtpInput } from "@/components/nirookar/auth/otp-input";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/use-auth";
import { navigateToView } from "@/lib/navigation";
import { consumePresetRegisterTrade } from "@/lib/auth-preset";
import { getRole, ROLE_THEME_STYLES } from "@/lib/roles";
import { authRepository } from "@/services";
import type { AuthUser, RegistrationData } from "@/types/auth";
import { cn } from "@/lib/utils";

type UserRole = "customer" | "installer" | "shop";
/** بیلد 026 — گام‌های جریان احراز هویت */
type FlowStep = "login" | "phone" | "otp" | "otp-login" | "otp-signup" | "role-select" | "register" | "forgot";

/** پیکربندی عمومی احراز هویت — بیلد 026 از /api/platform/config */
interface PlatformAuthConfig {
  otpEnabled: boolean;
  signupOtpEnabled: boolean;
  loginOtpEnabled: boolean;
  recoveryOtpEnabled: boolean;
  recoveryMethod: "NATIONAL_ID" | "OTP" | "BOTH";
  otpLength: number;
  resendCooldownSeconds: number;
  requireTermsAcceptance: boolean;
  termsVersion: string;
}

interface PlatformConfig {
  cities: string[];
  otpEnabled: boolean;
  /** بیلد 026 — تنظیمات کامل احراز هویت OTP */
  auth: PlatformAuthConfig;
  /** بیلد 026 — حالت پیامک برای بنر صادقانه */
  smsMode: "SANDBOX" | "LIVE";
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
export function AuthFlowView({ role: initialRole }: { role: UserRole }) {
  /** بیلد 026 — نقش فرم به‌صورت داخلی نگه‌داری می‌شود تا کارت وانت بار بتواند
   *  فرم ثبت‌نام نصاب را با حرفه وانت بار از پیش انتخاب‌شده باز کند. */
  const [role, setRole] = useState<UserRole>(initialRole);
  const definition = getRole(role);
  const theme = ROLE_THEME_STYLES[definition.theme];
  const { setUser } = useAuth();

  const [step, setStep] = useState<FlowStep>("login");
  const [config, setConfig] = useState<PlatformConfig | null>(null);
  /* بیلد 03۱ (دستور مالک) — حالت دیباگ: ورودی‌های ورود با حساب Seed همان نقش از پیش
     پر می‌شوند تا بدون شمارهٔ واقعی، با یک ضربه وارد پنل‌ها شویم؛ با
     NIROOKAR_SANDBOX_LOGIN=false فرم‌ها خالی باز می‌شوند (نسخهٔ نهایی). */
  const sandboxPrefill = sandboxPrefillForRole(initialRole);
  const [phone, setPhone] = useState(sandboxPrefill?.phone ?? "");
  const [password, setPassword] = useState(sandboxPrefill?.password ?? "");
  const [revealed, setRevealed] = useState(false);
  const [otp, setOtp] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // ── بیلد 026 — وضعیت جریان OTP جدید ──
  /** اطلاعات کد فعال: بنر آزمایشی، کد آزمایشی، cooldown و ttl از سرور */
  const [otpInfo, setOtpInfo] = useState<{ sandboxBanner: string | null; sandboxCode: string | null; resendAfterSeconds: number; ttlSeconds: number; length: number } | null>(null);
  /** توکن OTP تأییدشده — ورود با انتخاب نقش */
  const [otpToken, setOtpToken] = useState<string | null>(null);
  /** حساب‌های چندنقشی برای انتخاب نقش */
  const [roleAccounts, setRoleAccounts] = useState<{ role: string; displayName: string }[]>([]);
  /** فرم ثبت‌نام آماده‌شده که پس از OTP ساخته می‌شود (gate ثبت‌نام) */
  const [pendingRegistration, setPendingRegistration] = useState<RegistrationData | null>(null);
  /** پیش‌انتخاب شغل وانت بار از کارت پنجم صفحه ورود */
  const [initialMainTrade, setInitialMainTrade] = useState<string>("");

  useEffect(() => {
    fetch("/api/platform/config")
      .then((response) => response.json())
      .then((data: { ok: boolean; cities?: string[]; otpEnabled?: boolean; demoMode?: boolean; auth?: PlatformAuthConfig; smsMode?: "SANDBOX" | "LIVE" }) => {
        if (data.ok) {
          setConfig({
            cities: Array.isArray(data.cities) ? data.cities : ["بم"],
            otpEnabled: Boolean(data.otpEnabled),
            auth: data.auth
              ? {
                  ...data.auth,
                  otpLength: data.auth.otpLength ?? 5,
                  resendCooldownSeconds: data.auth.resendCooldownSeconds ?? 60,
                }
              : {
                  otpEnabled: Boolean(data.otpEnabled),
                  signupOtpEnabled: false,
                  loginOtpEnabled: false,
                  recoveryOtpEnabled: false,
                  recoveryMethod: "NATIONAL_ID",
                  otpLength: 5,
                  resendCooldownSeconds: 60,
                  requireTermsAcceptance: false,
                  termsVersion: "1.0.0-draft",
                },
            smsMode: data.smsMode === "LIVE" ? "LIVE" : "SANDBOX",
            demoMode: Boolean(data.demoMode),
          });
        }
      })
      .catch(() => undefined);
  }, []);

  // ── بیلد 026 — کارت وانت بار خانه: فرم ثبت‌نام نصاب با حرفه وانت بار از پیش انتخاب‌شده ──
  useEffect(() => {
    // از کارت خانه (ماژول مشترک بین ناوبری) + رویداد درون‌صفحه‌ای
    const preset = consumePresetRegisterTrade();
    if (preset) {
      setRole("installer");
      setInitialMainTrade(preset);
      setError(null);
      setStep("register");
    }
    function handler(event: Event) {
      const trade = (event as CustomEvent).detail as string;
      if (typeof trade === "string" && trade) {
        setRole("installer");
        setInitialMainTrade(trade);
        setError(null);
        setStep("register");
      }
    }
    window.addEventListener("nirookar:auth-preset-trade", handler);
    return () => window.removeEventListener("nirookar:auth-preset-trade", handler);
  }, []);

  const StepIcon = role === "installer" ? Wrench : role === "shop" ? Store : UserRound;
  const authSettings = config?.auth;
  const otpEnabled = authSettings?.otpEnabled ?? false;
  const loginOtpEnabled = authSettings?.loginOtpEnabled ?? false;
  const signupOtpEnabled = authSettings?.signupOtpEnabled ?? false;
  /** ورود: با loginOtpEnabled گام شماره؛ وگرنه فرم رمز */
  const resolvedStep: FlowStep | null = config === null ? null : otpEnabled && loginOtpEnabled && step === "login" ? "phone" : step;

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

  // ── گام ۱ OTP: دریافت کد (بیلد 026 — API جدید با سقف نرخ/قفل) ──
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
      const result = await authRepository.requestOtpV2(value, "LOGIN");
      setOtpInfo({
        sandboxBanner: result.sandboxBanner,
        sandboxCode: result.sandboxCode,
        resendAfterSeconds: result.resendAfterSeconds,
        ttlSeconds: result.ttlSeconds,
        length: result.otpLength,
      });
      setOtp("");
      setStep("otp-login");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "خطای نامشخص");
    } finally {
      setSubmitting(false);
    }
  }

  // ── گام ۲ OTP: تأیید کد ورود — انتخاب نقش برای حساب چندنقشی ──
  async function handleVerifyLoginOtp(event: React.FormEvent) {
    event.preventDefault();
    const code = normalizeDigits(otp).replace(/\D/g, "");
    if (!code) {
      setError("کد تأیید را وارد کنید");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const result = await authRepository.verifyOtpV2(phone, "LOGIN", code);
      setOtpToken(result.otpToken);
      if (result.isNew || result.accounts.length === 0) {
        // شماره ثبت نشده — فرم ثبت‌نام همان نقش باز می‌شود (با تأیید ثبت‌نام جدا)
        setStep("register");
        return;
      }
      if (result.accounts.length === 1) {
        // تک‌نقشی — ورود مستقیم
        await loginWithToken(result.otpToken, result.accounts[0].role);
        return;
      }
      setRoleAccounts(result.accounts);
      setStep("role-select");
    } catch (verifyError) {
      setError(verifyError instanceof Error ? verifyError.message : "خطای نامشخص");
    } finally {
      setSubmitting(false);
    }
  }

  // ── ورود با توکن OTP + نقش انتخابی ──
  async function loginWithToken(token: string, selectedRole: string) {
    setSubmitting(true);
    setError(null);
    try {
      const result = await authRepository.loginWithOtpToken(token, selectedRole, "web");
      if (!result.ok) {
        // حساب چندنقشی بدون نقش — انتخاب نقش
        setRoleAccounts(result.accounts);
        setStep("role-select");
        return;
      }
      applyLoginResult(result.user as AuthUser);
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : "خطای نامشخص");
    } finally {
      setSubmitting(false);
    }
  }

  // ── gate ثبت‌نام با OTP (بیلد 026): پس از فرم ثبت‌نام، کد تأیید SIGNUP ──
  async function handleVerifySignupOtp(event: React.FormEvent) {
    event.preventDefault();
    const code = normalizeDigits(otp).replace(/\D/g, "");
    if (!code) {
      setError("کد تأیید را وارد کنید");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const result = await authRepository.verifyOtpV2(phone, "SIGNUP", code);
      // ساخت حساب با توکن تأیید + پذیرش قوانین
      const user = await authRepository.register({
        ...pendingRegistration,
        otpToken: result.otpToken,
        acceptedTerms: true,
      } as unknown as RegistrationData);
      setPendingRegistration(null);
      applyLoginResult(user);
    } catch (verifyError) {
      setError(verifyError instanceof Error ? verifyError.message : "خطای نامشخص");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResendOtp() {
    setOtp("");
    setError(null);
    setSubmitting(true);
    try {
      const purpose = step === "otp-signup" ? "SIGNUP" : "LOGIN";
      const result = await authRepository.resendOtpV2(phone, purpose);
      setOtpInfo((prev) => ({
        sandboxBanner: result.sandboxBanner,
        sandboxCode: result.sandboxCode,
        resendAfterSeconds: result.resendAfterSeconds,
        ttlSeconds: result.ttlSeconds,
        length: result.otpLength,
        ...(prev ?? {}),
      }));
    } catch (resendError) {
      setError(resendError instanceof Error ? resendError.message : "خطای نامشخص");
    } finally {
      setSubmitting(false);
    }
  }

  // ── ارسال کد برای ثبت‌نام (gate) — از فرم ثبت‌نام فراخوانی می‌شود ──
  async function startSignupOtp(data: RegistrationData) {
    const value = normalizeDigits(data.phone).replace(/[\s-]/g, "").trim();
    setPhone(value);
    setSubmitting(true);
    setError(null);
    try {
      const result = await authRepository.requestOtpV2(value, "SIGNUP");
      setOtpInfo({
        sandboxBanner: result.sandboxBanner,
        sandboxCode: result.sandboxCode,
        resendAfterSeconds: result.resendAfterSeconds,
        ttlSeconds: result.ttlSeconds,
        length: result.otpLength,
      });
      setPendingRegistration(data);
      setOtp("");
      setStep("otp-signup");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "خطای نامشخص");
      setStep("register");
    } finally {
      setSubmitting(false);
    }
  }

  // ── کارت وانت بار — فرم ثبت‌نام نصاب با حرفه وانت بار از پیش انتخاب‌شده ──
  function openVanetbarSignup() {
    setRole("installer");
    setInitialMainTrade(TRANSPORT_TRADE_KEY);
    setError(null);
    setStep("register");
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
    "otp-login": "تأیید کد پیامکی",
    "otp-signup": "تأیید شماره با کد پیامکی",
    "role-select": "انتخاب نقش حساب",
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
                sandboxNote={sandboxPrefill ? SANDBOX_DEBUG_BANNER : null}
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
                sandboxNote={sandboxPrefill ? SANDBOX_DEBUG_BANNER : null}
                onPhoneChange={(value) => {
                  setPhone(value);
                  setError(null);
                }}
                onSubmit={handleRequestOtp}
                submitting={submitting}
                error={error}
              />
            ) : null}

            {resolvedStep === "otp" || resolvedStep === "otp-login" || resolvedStep === "otp-signup" ? (
              <OtpGateStep
                phone={phone}
                otp={otp}
                otpLength={otpInfo?.length ?? authSettings?.otpLength ?? 5}
                sandboxBanner={otpInfo?.sandboxBanner ?? (config?.smsMode === "SANDBOX" ? "حالت آزمایشی پیامک — کد ثابت نمایشی" : null)}
                sandboxCode={otpInfo?.sandboxCode ?? null}
                resendAfterSeconds={otpInfo?.resendAfterSeconds ?? authSettings?.resendCooldownSeconds ?? 60}
                onOtpChange={(value) => {
                  setOtp(value);
                  setError(null);
                }}
                onSubmit={resolvedStep === "otp-signup" ? handleVerifySignupOtp : handleVerifyLoginOtp}
                onResend={() => void handleResendOtp()}
                submitting={submitting}
                error={error}
              />
            ) : null}

            {resolvedStep === "role-select" ? (
              <RoleSelectionStep
                phone={phone}
                accounts={roleAccounts}
                onSelect={(selectedRole) => {
                  if (otpToken) void loginWithToken(otpToken, selectedRole);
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
                requireTerms={authSettings?.requireTermsAcceptance ?? false}
                termsVersion={authSettings?.termsVersion ?? ""}
                signupOtp={signupOtpEnabled}
                initialMainTrade={initialMainTrade}
                onNeedOtp={(data) => void startSignupOtp(data)}
                submittingExternal={submitting && step === "otp-signup"}
                onDone={applyLoginResult}
              />
            ) : null}

            {resolvedStep === "forgot" ? (
              <ForgotPasswordStep
                initialPhone={phone}
                recoveryMethod={authSettings?.recoveryMethod ?? "NATIONAL_ID"}
                recoveryOtpEnabled={otpEnabled && (authSettings?.recoveryOtpEnabled ?? false)}
                otpLength={authSettings?.otpLength ?? 5}
                smsSandbox={config?.smsMode === "SANDBOX"}
                onBackToLogin={(resetPhone) => {
                  setPhone(resetPhone);
                  setPassword("");
                  setError(null);
                  setStep("login");
                }}
              />
            ) : null}
          </div>

          {/* بیلد 026 — کارت پنجم آرام وانت بار — زیر چهار گیت اصلی (چهار گیت دست‌نخورده) */}
          <button
            type="button"
            onClick={openVanetbarSignup}
            className="mt-4 flex w-full items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 text-right shadow-sm transition-colors hover:border-brand-teal/40 hover:bg-brand-teal-light/40"
            aria-label="ثبت‌نام وانت بار"
          >
            <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-slate-light text-lg">🚚</span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-black text-brand-navy">وانت بار هستم</span>
              <span className="mt-0.5 block text-[11.5px] text-slate-500">ثبت‌نام حمل بار با حرفه وانت بار — پنل مستقل حمل بار</span>
            </span>
            <Truck className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
          </button>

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
  sandboxNote,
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
  /** بیلد ۰۳۱ — بنر حالت دیباگ (فقط وقتی پیش‌پر فعال است) */
  sandboxNote: string | null;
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
      {sandboxNote ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3" role="note">
          <p className="text-[11.5px] font-bold leading-6 text-amber-800">
            🧪 {sandboxNote} یک ضربه روی «ورود به حساب» کافی است.
          </p>
        </div>
      ) : null}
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
 * گام بازیابی رمز عبور — بیلد 010 + بیلد 026 (دستور مالک).
 *
 * دو روش بر اساس تنظیمات ادمین (auth.recoveryMethod):
 * - OTP: شماره → کد تأیید پیامکی → رمز جدید → ابطال همه نشست‌ها؛
 * - NATIONAL_ID: مسیر فعلی (موبایل + کد ملی) حفظ شده است؛
 * - BOTH: هر دو روش در یک صفحه با تب قابل انتخاب.
 */
function ForgotPasswordStep({
  initialPhone,
  recoveryMethod,
  recoveryOtpEnabled,
  otpLength,
  smsSandbox,
  onBackToLogin,
}: {
  initialPhone: string;
  recoveryMethod: "NATIONAL_ID" | "OTP" | "BOTH";
  recoveryOtpEnabled: boolean;
  otpLength: number;
  smsSandbox: boolean;
  onBackToLogin: (phone: string) => void;
}) {
  const otpAvailable = recoveryOtpEnabled && (recoveryMethod === "OTP" || recoveryMethod === "BOTH");
  const nationalAvailable = recoveryMethod === "NATIONAL_ID" || recoveryMethod === "BOTH";
  const [methodTab, setMethodTab] = useState<"OTP" | "NATIONAL_ID">(otpAvailable ? "OTP" : "NATIONAL_ID");

  // ── وضعیت مشترک ──
  const [phoneField, setPhoneField] = useState(initialPhone);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // ── مسیر OTP ──
  const [otpPhase, setOtpPhase] = useState<"phone" | "code" | "set">("phone");
  const [otpValue, setOtpValue] = useState("");
  const [otpToken, setOtpToken] = useState<string | null>(null);
  const [otpResendAfter, setOtpResendAfter] = useState(0);
  const [sandboxCode, setSandboxCode] = useState<string | null>(null);

  // ── مسیر کد ملی ──
  const [nationalPhase, setNationalPhase] = useState<"verify" | "set">("verify");
  const [nationalId, setNationalId] = useState("");
  const [verifiedName, setVerifiedName] = useState<string | null>(null);

  // ── رمز جدید ──
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});

  const normalizedPhone = () => normalizeDigits(phoneField).replace(/[\s-]/g, "").trim();

  /* ── مسیر OTP: ارسال کد ── */
  async function handleOtpRequest(event?: React.FormEvent) {
    event?.preventDefault();
    const phoneNormalized = normalizedPhone();
    if (!/^09\d{9}$/.test(phoneNormalized)) {
      setFormError("شماره موبایل معتبر نیست (مثال: 09123456789)");
      return;
    }
    setPhoneField(phoneNormalized);
    setSubmitting(true);
    setFormError(null);
    try {
      const result = await authRepository.recoveryRequest(phoneNormalized, "OTP");
      setSandboxCode(result.sandboxCode);
      setOtpResendAfter(result.resendAfterSeconds);
      setOtpPhase("code");
    } catch (requestError) {
      setFormError(requestError instanceof Error ? requestError.message : "خطای نامشخص");
    } finally {
      setSubmitting(false);
    }
  }

  /* ── مسیر OTP: تأیید کد ── */
  async function handleOtpVerify(event: React.FormEvent) {
    event.preventDefault();
    const code = normalizeDigits(otpValue).replace(/\D/g, "");
    if (!code) {
      setFormError("کد تأیید را وارد کنید");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const result = await authRepository.verifyOtpV2(normalizedPhone(), "RECOVERY", code);
      setOtpToken(result.otpToken);
      setOtpPhase("set");
    } catch (verifyError) {
      setFormError(verifyError instanceof Error ? verifyError.message : "خطای نامشخص");
    } finally {
      setSubmitting(false);
    }
  }

  /* ── مسیر کد ملی: تأیید هویت (مسیر فعلی حفظ شده) ── */
  async function handleNationalVerify(event: React.FormEvent) {
    event.preventDefault();
    const phoneNormalized = normalizedPhone();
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
      setNationalPhase("set");
    } catch (verifyError) {
      setFormError(verifyError instanceof Error ? verifyError.message : "خطای نامشخص");
    } finally {
      setSubmitting(false);
    }
  }

  /* ── تعیین رمز جدید (هر دو مسیر) ── */
  async function handleSetPassword(event: React.FormEvent) {
    event.preventDefault();
    const passwordCheck = validatePassword(newPassword);
    const nextErrors: FormErrors = {
      password: check(passwordCheck),
      confirmPassword:
        confirmPassword === newPassword ? undefined : "تکرار رمز جدید با رمز جدید یکسان نیست",
    };
    setFieldErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    setSubmitting(true);
    setFormError(null);
    try {
      if (methodTab === "OTP") {
        if (!otpToken) {
          setFormError("تأیید پیامکی معتبر نیست — دوباره کد بگیرید");
          setOtpPhase("phone");
          return;
        }
        await authRepository.recoveryReset(otpToken, newPassword);
      } else {
        const phoneNormalized = normalizedPhone();
        const nidNormalized = normalizeDigits(nationalId).replace(/\D/g, "");
        await authRepository.confirmPasswordReset(phoneNormalized, nidNormalized, newPassword);
      }
      toast.success("رمز عبور تغییر کرد — همه نشست‌های قبلی باطل شدند؛ با رمز جدید وارد شوید");
      onBackToLogin(normalizedPhone());
    } catch (resetError) {
      setFormError(resetError instanceof Error ? resetError.message : "خطای نامشخص");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      {formError ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3.5">
          <p className="text-xs font-bold leading-6 text-rose-800">{formError}</p>
        </div>
      ) : null}

      {/* تب انتخاب روش — فقط وقتی هر دو روش فعال باشد */}
      {otpAvailable && nationalAvailable ? (
        <div role="tablist" aria-label="روش بازیابی رمز" className="grid grid-cols-2 gap-1 rounded-2xl bg-brand-slate-light p-1">
          <button
            type="button"
            role="tab"
            aria-selected={methodTab === "OTP"}
            onClick={() => { setMethodTab("OTP"); setFormError(null); setFieldErrors({}); }}
            className={cn(
              "flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2 text-[12.5px] font-extrabold transition-colors",
              methodTab === "OTP" ? "bg-white text-brand-navy shadow-sm" : "text-slate-500 hover:text-slate-700",
            )}
          >
            <Smartphone className="size-4" aria-hidden="true" />
            کد پیامکی
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={methodTab === "NATIONAL_ID"}
            onClick={() => { setMethodTab("NATIONAL_ID"); setFormError(null); setFieldErrors({}); }}
            className={cn(
              "flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2 text-[12.5px] font-extrabold transition-colors",
              methodTab === "NATIONAL_ID" ? "bg-white text-brand-navy shadow-sm" : "text-slate-500 hover:text-slate-700",
            )}
          >
            <ShieldCheck className="size-4" aria-hidden="true" />
            کد ملی
          </button>
        </div>
      ) : null}

      {/* ───────── مسیر OTP ───────── */}
      {methodTab === "OTP" && otpAvailable ? (
        otpPhase === "phone" ? (
          <form className="space-y-4" noValidate onSubmit={handleOtpRequest}>
            <p className="text-[13px] leading-6 text-slate-500">
              شماره موبایل حساب را وارد کنید تا کد تأیید بازیابی ارسال شود.
            </p>
            <AppTextField
              id="forgot-otp-phone"
              name="phone"
              label="شماره موبایل حساب"
              placeholder="09xxxxxxxxx"
              icon={Smartphone}
              inputMode="tel"
              autoComplete="tel"
              value={phoneField}
              onChange={(value) => { setPhoneField(value); setFormError(null); }}
            />
            <PrimaryButton type="submit" disabled={submitting}>
              <span className="flex items-center gap-2">
                <KeyRound className="size-5" aria-hidden="true" />
                {submitting ? "در حال ارسال..." : "ارسال کد بازیابی"}
              </span>
            </PrimaryButton>
          </form>
        ) : otpPhase === "code" ? (
          <div className="space-y-4">
            <OtpInput
              length={otpLength}
              value={otpValue}
              onChange={(value) => { setOtpValue(value); setFormError(null); }}
              disabled={submitting}
              resendAfterSeconds={otpResendAfter}
              onResend={() => void handleOtpRequest()}
              error={formError}
              sandboxCode={sandboxCode}
              sandboxBanner={smsSandbox ? "حالت آزمایشی پیامک — کد ثابت نمایشی" : null}
            />
            <PrimaryButton
              type="button"
              disabled={submitting || otpValue.replace(/\D/g, "").length < otpLength}
              onClick={(event) => void handleOtpVerify(event as unknown as React.FormEvent)}
            >
              <span className="flex items-center gap-2">
                <ShieldCheck className="size-5" aria-hidden="true" />
                {submitting ? "در حال بررسی..." : "تأیید کد و ادامه"}
              </span>
            </PrimaryButton>
          </div>
        ) : null
      ) : null}

      {/* ───────── مسیر کد ملی ───────── */}
      {methodTab === "NATIONAL_ID" && nationalAvailable ? (
        nationalPhase === "verify" ? (
          <form className="space-y-4" noValidate onSubmit={handleNationalVerify}>
            <p className="text-[13px] leading-6 text-slate-500">
              برای بازیابی رمز، شماره موبایل و کد ملی همان حساب را وارد کنید.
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
              onChange={(value) => { setPhoneField(value); setFieldErrors((prev) => ({ ...prev, phone: undefined })); setFormError(null); }}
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
              onChange={(value) => { setNationalId(value); setFieldErrors((prev) => ({ ...prev, nationalId: undefined })); setFormError(null); }}
              error={fieldErrors.nationalId}
            />
            <PrimaryButton type="submit" disabled={submitting}>
              <span className="flex items-center gap-2">
                <KeyRound className="size-5" aria-hidden="true" />
                {submitting ? "در حال بررسی..." : "بررسی هویت و ادامه"}
              </span>
            </PrimaryButton>
          </form>
        ) : (
          <form className="space-y-4" noValidate onSubmit={handleSetPassword}>
            <div role="status" className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <p className="text-xs leading-6 text-emerald-900">
                هویت تأیید شد: حساب <span className="font-extrabold">{verifiedName}</span> پیدا شد. رمز جدید را تعیین کنید.
              </p>
            </div>
            <PasswordField
              id="forgot-new-password"
              value={newPassword}
              onChange={(value) => { setNewPassword(value); setFieldErrors((prev) => ({ ...prev, password: undefined, confirmPassword: undefined })); setFormError(null); }}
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
              onChange={(value) => { setConfirmPassword(value); setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined })); setFormError(null); }}
              error={fieldErrors.confirmPassword}
            />
            <PrimaryButton type="submit" disabled={submitting}>
              <span className="flex items-center gap-2">
                <KeyRound className="size-5" aria-hidden="true" />
                {submitting ? "در حال ذخیره..." : "تعیین رمز جدید"}
              </span>
            </PrimaryButton>
          </form>
        )
      ) : null}

      {/* ───────── رمز جدید پس از OTP ───────── */}
      {methodTab === "OTP" && otpAvailable && otpPhase === "set" ? (
        <form className="space-y-4" noValidate onSubmit={handleSetPassword}>
          <div role="status" className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" />
            <p className="text-xs leading-6 text-emerald-900">
              هویت با کد پیامکی تأیید شد. رمز جدید را تعیین کنید؛ همه نشست‌های قبلی این شماره باطل می‌شوند.
            </p>
          </div>
          <PasswordField
            id="forgot-otp-new-password"
            value={newPassword}
            onChange={(value) => { setNewPassword(value); setFieldErrors((prev) => ({ ...prev, password: undefined, confirmPassword: undefined })); setFormError(null); }}
            error={fieldErrors.password}
          />
          <AppTextField
            id="forgot-otp-confirm"
            name="confirmPassword"
            label="تکرار رمز عبور جدید"
            type="password"
            placeholder="••••••••"
            icon={KeyRound}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(value) => { setConfirmPassword(value); setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined })); setFormError(null); }}
            error={fieldErrors.confirmPassword}
          />
          <PrimaryButton type="submit" disabled={submitting}>
            <span className="flex items-center gap-2">
              <KeyRound className="size-5" aria-hidden="true" />
              {submitting ? "در حال ذخیره..." : "تعیین رمز جدید"}
            </span>
          </PrimaryButton>
        </form>
      ) : null}

      <button
        type="button"
        onClick={() => onBackToLogin(normalizedPhone())}
        className="w-full text-center text-[12px] font-semibold text-slate-500 transition-opacity hover:opacity-75"
      >
        بازگشت به فرم ورود
      </button>
    </div>
  );
}

/** گام دریافت کد — فقط وقتی otpEnabled در پنل مدیریت روشن است */
function PhoneStep({
  phone,
  sandboxNote,
  onPhoneChange,
  onSubmit,
  submitting,
  error,
}: {
  phone: string;
  /** بیلد ۰۳۱ — بنر حالت دیباگ */
  sandboxNote: string | null;
  onPhoneChange: (value: string) => void;
  onSubmit: (event?: React.FormEvent) => void;
  submitting: boolean;
  error: string | null;
}) {
  return (
    <form className="space-y-4" noValidate onSubmit={onSubmit}>
      {sandboxNote ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3" role="note">
          <p className="text-[11.5px] font-bold leading-6 text-amber-800">
            🧪 {sandboxNote} کد آزمایشی بالای فرم نمایش داده می‌شود.
          </p>
        </div>
      ) : null}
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

/** گام کد تأیید — بیلد 026: ورودی خانه‌ای با شمارش معکوس و بنر آزمایشی */
function OtpGateStep({
  phone,
  otp,
  otpLength,
  sandboxBanner,
  sandboxCode,
  resendAfterSeconds,
  onOtpChange,
  onSubmit,
  onResend,
  submitting,
  error,
}: {
  phone: string;
  otp: string;
  otpLength: number;
  sandboxBanner: string | null;
  sandboxCode: string | null;
  resendAfterSeconds: number;
  onOtpChange: (value: string) => void;
  onSubmit: (event: React.FormEvent) => void;
  onResend: () => void;
  submitting: boolean;
  error: string | null;
}) {
  return (
    <form className="space-y-4" noValidate onSubmit={onSubmit}>
      <p className="text-[13px] leading-6 text-slate-500">
        کد تأیید ارسال‌شده به <span dir="ltr" className="font-bold text-brand-navy">{phone}</span> را وارد کنید.
      </p>
      <OtpInput
        length={otpLength}
        value={otp}
        onChange={onOtpChange}
        disabled={submitting}
        resendAfterSeconds={resendAfterSeconds}
        onResend={onResend}
        error={error}
        sandboxCode={sandboxCode}
        sandboxBanner={sandboxBanner}
      />
      <PrimaryButton type="submit" disabled={submitting}>
        <span className="flex items-center gap-2">
          <LogIn className="size-5" aria-hidden="true" />
          {submitting ? "در حال بررسی..." : "تأیید و ادامه"}
        </span>
      </PrimaryButton>
    </form>
  );
}

/**
 * بیلد 026 — گام انتخاب نقش حساب چندنقشی:
 * یک شماره موبایل می‌تواند چند حساب با نقش‌های مختلف داشته باشد؛
 * پس از تأیید OTP، کاربر نقش نشست را انتخاب می‌کند.
 */
function RoleSelectionStep({
  phone,
  accounts,
  onSelect,
  submitting,
  error,
}: {
  phone: string;
  accounts: { role: string; displayName: string }[];
  onSelect: (role: string) => void;
  submitting: boolean;
  error: string | null;
}) {
  const roleFa: Record<string, string> = {
    customer: "مشتری",
    installer: "نصاب",
    shop: "فروشگاه",
    super_admin: "مدیر ارشد",
    ops_manager: "مدیر عملیات",
    finance_manager: "مدیر مالی",
    support_specialist: "کارشناس پشتیبانی",
    auditor: "حسابرس",
  };
  return (
    <div className="space-y-4">
      {error ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3.5">
          <p className="text-xs font-bold leading-6 text-rose-800">{error}</p>
        </div>
      ) : null}
      <p className="text-[13px] leading-6 text-slate-500">
        شماره <span dir="ltr" className="font-bold text-brand-navy">{phone}</span> چند حساب دارد — با کدام حساب وارد شوید؟
      </p>
      <div className="space-y-2">
        {accounts.map((account) => (
          <button
            key={account.role}
            type="button"
            disabled={submitting}
            onClick={() => onSelect(account.role)}
            className="flex w-full items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 text-right transition-colors hover:border-brand-teal hover:bg-brand-teal-light/40 disabled:opacity-60"
          >
            <span className="min-w-0">
              <span className="block text-[13.5px] font-black text-brand-navy">{account.displayName}</span>
              <span className="mt-0.5 block text-[11.5px] text-slate-500">حساب {roleFa[account.role] ?? account.role}</span>
            </span>
            <LogIn className="size-4 shrink-0 text-brand-teal" aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * بیلد 026 — تیک پذیرش قوانین ثبت‌نام:
 * الزامی بودن از تنظیمات auth.requireTermsAcceptance؛ نسخه قوانین ثبت می‌شود؛
 * لینک صفحه قانونی (قوانین و شرایط) با ناوبری hash.
 */
function TermsAcceptanceField({
  id,
  checked,
  onChange,
  error,
  termsVersion,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string;
  termsVersion: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
      <div className="flex items-start gap-2.5">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          aria-invalid={Boolean(error)}
          className="mt-0.5 size-4 shrink-0 rounded border-slate-300 text-brand-teal focus:ring-brand-teal/30"
        />
        <label htmlFor={id} className="text-[12px] leading-6 text-slate-600">
          <ScrollText className="ml-1 inline size-3.5 text-brand-teal" aria-hidden="true" />
          {" "}
          <a href="#/legal/terms" className="font-extrabold text-brand-teal underline underline-offset-2" target="_blank" rel="noreferrer">
            قوانین و شرایط استفاده
          </a>
          {" "}
          نیروکار را می‌خوانم و می‌پذیرم.
          {termsVersion ? <span className="text-[10px] text-slate-400"> (نسخه {termsVersion})</span> : null}
        </label>
      </div>
      {error ? (
        <p role="alert" className="mt-1.5 text-xs font-medium text-rose-600">{error}</p>
      ) : null}
    </div>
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
  requireTerms,
  termsVersion,
  signupOtp,
  initialMainTrade,
  onNeedOtp,
  submittingExternal,
  onDone,
}: {
  role: UserRole;
  phone: string;
  cities: string[];
  passwordMode: boolean;
  demoMode: boolean;
  /** بیلد 026 — تیک پذیرش قوانین اجباری طبق تنظیمات */
  requireTerms: boolean;
  termsVersion: string;
  /** بیلد 026 — تأیید پیامکی ثبت‌نام روشن؟ در این حالت submit به OTP gate می‌رود */
  signupOtp: boolean;
  /** بیلد 026 — پیش‌انتخاب شغل وانت بار (کارت پنجم صفحه ورود) */
  initialMainTrade?: string;
  /** فراخوانی با داده فرم وقتی OTP لازم است — والد گام کد را باز می‌کند */
  onNeedOtp: (data: RegistrationData) => void;
  submittingExternal: boolean;
  onDone: (user: AuthUser) => void;
}) {
  if (role === "customer") {
    return <CustomerRegisterForm phone={phone} cities={cities} passwordMode={passwordMode} demoMode={demoMode} requireTerms={requireTerms} termsVersion={termsVersion} signupOtp={signupOtp} onNeedOtp={onNeedOtp} submittingExternal={submittingExternal} onDone={onDone} />;
  }
  if (role === "installer") {
    return <InstallerRegisterForm phone={phone} cities={cities} passwordMode={passwordMode} demoMode={demoMode} requireTerms={requireTerms} termsVersion={termsVersion} signupOtp={signupOtp} initialMainTrade={initialMainTrade} onNeedOtp={onNeedOtp} submittingExternal={submittingExternal} onDone={onDone} />;
  }
  return <ShopRegisterForm phone={phone} cities={cities} passwordMode={passwordMode} demoMode={demoMode} requireTerms={requireTerms} termsVersion={termsVersion} signupOtp={signupOtp} onNeedOtp={onNeedOtp} submittingExternal={submittingExternal} onDone={onDone} />;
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
  requireTerms,
  termsVersion,
  signupOtp,
  onNeedOtp,
  submittingExternal,
  onDone,
}: {
  phone: string;
  cities: string[];
  passwordMode: boolean;
  demoMode: boolean;
  requireTerms: boolean;
  termsVersion: string;
  signupOtp: boolean;
  onNeedOtp: (data: RegistrationData) => void;
  submittingExternal: boolean;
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
  // بیلد 026 — تیک پذیرش قوانین
  const [termsAccepted, setTermsAccepted] = useState(false);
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
      terms:
        requireTerms && !termsAccepted
          ? "برای ثبت‌نام باید قوانین و شرایط استفاده را بپذیرید"
          : undefined,
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    const payload = {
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
      acceptedTerms: termsAccepted,
    } as RegistrationData;

    // بیلد 026 — gate OTP: کد تأیید ثبت‌نام قبل از ساخت حساب
    if (signupOtp) {
      onNeedOtp(payload);
      return;
    }

    setSubmitting(true);
    try {
      const user = await authRepository.register(payload);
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
      {requireTerms ? (
        <TermsAcceptanceField id="c-terms" checked={termsAccepted} onChange={(checked) => { setTermsAccepted(checked); setErrors((p) => ({ ...p, terms: undefined })); }} error={errors.terms} termsVersion={termsVersion} />
      ) : null}
      {demoMode ? <TestModeToggle id="c-test-mode" value={testMode} onChange={setTestMode} /> : null}
      <PrimaryButton type="submit" disabled={submitting || submittingExternal}>
        {submitting || submittingExternal ? "در حال ثبت..." : signupOtp ? "ادامه — تأیید پیامکی" : "ثبت‌نام و ورود به پنل"}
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
  requireTerms,
  termsVersion,
  signupOtp,
  initialMainTrade,
  onNeedOtp,
  submittingExternal,
  onDone,
}: {
  phone: string;
  cities: string[];
  passwordMode: boolean;
  demoMode: boolean;
  requireTerms: boolean;
  termsVersion: string;
  signupOtp: boolean;
  /** بیلد 026 — پیش‌انتخاب شغل وانت بار از کارت پنجم صفحه ورود */
  initialMainTrade?: string;
  onNeedOtp: (data: RegistrationData) => void;
  submittingExternal: boolean;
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
  // بیلد 026 — پیش‌انتخاب شغل وانت بار وقتی از کارت پنجم صفحه ورود آمده است
  const [mainTrade, setMainTrade] = useState(initialMainTrade ?? "");
  const [secondary1, setSecondary1] = useState("");
  const [secondary2, setSecondary2] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  // بیلد 026 — تیک پذیرش قوانین
  const [termsAccepted, setTermsAccepted] = useState(false);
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
      terms:
        requireTerms && !termsAccepted
          ? "برای ثبت‌نام باید قوانین و شرایط استفاده را بپذیرید"
          : undefined,
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    const payload = {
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
      acceptedTerms: termsAccepted,
    } as RegistrationData;

    // بیلد 026 — gate OTP: کد تأیید ثبت‌نام قبل از ساخت حساب
    if (signupOtp) {
      onNeedOtp(payload);
      return;
    }

    setSubmitting(true);
    try {
      const user = await authRepository.register(payload);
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

      {requireTerms ? (
        <TermsAcceptanceField id="i-terms" checked={termsAccepted} onChange={(checked) => { setTermsAccepted(checked); setErrors((p) => ({ ...p, terms: undefined })); }} error={errors.terms} termsVersion={termsVersion} />
      ) : null}
      {demoMode ? <TestModeToggle id="i-test-mode" value={testMode} onChange={setTestMode} /> : null}

      <PrimaryButton type="submit" disabled={submitting || submittingExternal}>
        {submitting || submittingExternal ? "در حال ثبت..." : signupOtp ? "ادامه — تأیید پیامکی" : "ثبت‌نام و ورود به پنل نصاب"}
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
  requireTerms,
  termsVersion,
  signupOtp,
  onNeedOtp,
  submittingExternal,
  onDone,
}: {
  phone: string;
  cities: string[];
  passwordMode: boolean;
  demoMode: boolean;
  requireTerms: boolean;
  termsVersion: string;
  signupOtp: boolean;
  onNeedOtp: (data: RegistrationData) => void;
  submittingExternal: boolean;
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
  // بیلد 026 — تیک پذیرش قوانین
  const [termsAccepted, setTermsAccepted] = useState(false);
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
      terms:
        requireTerms && !termsAccepted
          ? "برای ثبت‌نام باید قوانین و شرایط استفاده را بپذیرید"
          : undefined,
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    const payload = {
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
      acceptedTerms: termsAccepted,
    } as RegistrationData;

    // بیلد 026 — gate OTP: کد تأیید ثبت‌نام قبل از ساخت حساب
    if (signupOtp) {
      onNeedOtp(payload);
      return;
    }

    setSubmitting(true);
    try {
      const user = await authRepository.register(payload);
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

      {requireTerms ? (
        <TermsAcceptanceField id="s-terms" checked={termsAccepted} onChange={(checked) => { setTermsAccepted(checked); setErrors((p) => ({ ...p, terms: undefined })); }} error={errors.terms} termsVersion={termsVersion} />
      ) : null}
      {demoMode ? <TestModeToggle id="s-test-mode" value={testMode} onChange={setTestMode} /> : null}

      <PrimaryButton type="submit" disabled={submitting || submittingExternal}>
        {submitting || submittingExternal ? "در حال ثبت..." : signupOtp ? "ادامه — تأیید پیامکی" : "ثبت‌نام و ورود به پنل فروشگاه"}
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
