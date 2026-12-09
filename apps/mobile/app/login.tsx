import { Ionicons } from "@expo/vector-icons";
import { useScreenTelemetry } from "../src/hooks/use-screen-telemetry";
import { useRouter, useLocalSearchParams } from "expo-router";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { useCallback, useEffect, useRef, useState } from "react";

import { OtpInputBoxes } from "../src/auth-otp";
import { AppSecureTextField, AppShell, AppTextField, PrimaryButton, ROLE_APPEARANCE, SegmentedTabs } from "../src/ui";
import { COLORS, RADII, SPACING } from "../src/theme";
import {
  isAdminRole,
  useSession,
  type OtpV2RequestData,
  type SessionUser,
} from "../src/session";
import { useAuthForm, type AuthTab } from "../src/use-auth-form";
import { apiGet } from "../src/lib/api-client";
import { AVAILABLE_TRADES, TRADES_REGISTRY, TRADE_LOCKED_SUFFIX, TRANSPORT_TRADE_KEY } from "@shared/trades";
import { SANDBOX_DEBUG_BANNER, SANDBOX_DEBUG_PASSWORD, isSandboxLoginEnabled, sandboxPrefillForRole } from "@shared/sandbox-login";
import { normalizeDigits, validateNationalId, validatePassword } from "@shared/validation";
import type { OtpPurpose } from "@shared/auth-core";

/**
 * صفحه احراز هویت — بیلد 010 + بیلد 026 (دستور مالک).
 *
 * ⚠️ بیلد 010:
 *   ۱) حذف کامل تب‌های انتخاب نقش — هر ورودی از خانه فقط فرم همان نقش را باز می‌کند.
 *   ۲) نام‌گذاری کارت‌های ورود از زبان کاربر (برچسب مشترک هسته مشترک).
 *   ۳) فراموشی رمز عبور: تأیید هویت با «موبایل + کد ملی» → تعیین رمز جدید.
 *
 * بیلد 026 — جریان OTP کامل (همگام با وب):
 *   - ورود با کد پیامکی وقتی auth.loginOtpEnabled روشن است:
 *     شماره → کد → (انتخاب نقش برای حساب چندنقشی) → نشست؛
 *   - ثبت‌نام با تأیید پیامکی وقتی auth.signupOtpEnabled روشن است:
 *     فرم → کد تأیید SIGNUP → ساخت حساب با otpToken؛
 *   - تیک پذیرش قوانین اجباری طبق auth.requireTermsAcceptance؛
 *   - بازیابی رمز با دو روش (OTP | کد ملی) طبق auth.recoveryMethod در تب قابل انتخاب؛
 *   - بنر صادقانه «حالت آزمایشی پیامک» در SANDBOX؛
 *   - کارت پنجم «وانت بار هستم» فرم ثبت‌نام نصاب را با حرفه وانت بار از پیش
 *     انتخاب‌شده باز می‌کند (پارامتر trade از خانه).
 */

const FLOW_TABS = [
  { id: "login" as const, label: "ورود" },
  { id: "register" as const, label: "ثبت‌نام مستقیم (بدون پیامک)" },
];

function isMainRole(value: string | undefined): value is "customer" | "installer" | "shop" {
  return value === "customer" || value === "installer" || value === "shop";
}

/** بیلد ۰۳۱ — بنر حالت دیباگ بالای فرم ورود (شفافیت صادقانه؛ در نسخهٔ نهایی حذف می‌شود) */
function SandboxDebugBanner({ prefill }: { prefill: { phone: string; displayName: string; hint: string } | null }) {
  if (!prefill) return null;
  return (
    <View style={styles.sandboxDebugBanner}>
      <Ionicons name="flask-outline" size={16} color="#92400e" />
      <Text style={styles.sandboxDebugText}>
        {SANDBOX_DEBUG_BANNER} شمارهٔ{" "}
        <Text style={styles.sandboxDebugPassword}>{prefill.phone}</Text>
        {" "}({prefill.displayName} — {prefill.hint}) از پیش پر شده و رمز همهٔ حساب‌ها{" "}
        <Text style={styles.sandboxDebugPassword}>{SANDBOX_DEBUG_PASSWORD}</Text> است — یک ضربه روی دکمهٔ ورود کافی است.
      </Text>
    </View>
  );
}

/** بیلد 029 — نقش‌های فرم ورود: سه نقش اصلی + ورود مدیر (پنل ادمین موبایل بیلد 027) */
type LoginRole = "customer" | "installer" | "shop" | "super_admin";

function isLoginRole(value: string | undefined): value is LoginRole {
  return value === "customer" || value === "installer" || value === "shop" || value === "super_admin";
}

/** پیکربندی عمومی احراز هویت — بیلد 026 از /api/platform/config */
interface MobileAuthConfig {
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

export default function LoginScreen() {
  /* بیلد 021 — Telemetry خودکار صفحه */
  useScreenTelemetry("/login");

  const router = useRouter();
  const params = useLocalSearchParams<{ role?: string; trade?: string }>();
  const { user, logout, verifyResetIdentity, resetPassword, requestOtp, resendOtp, verifyOtp, loginWithOtpToken, recoveryRequestOtp, recoveryResetWithOtp, register } = useSession();

  const [selectedRole, setSelectedRole] = useState<LoginRole>(
    isLoginRole(params.role) ? params.role : "customer",
  );
  const [flowTab, setFlowTab] = useState<AuthTab>("login");

  /* بیلد ۰۳۱ (دستور مالک) — حالت دیباگ ورود: پیش‌پر حساب Seed + بنر صادقانه؛
     با EXPO_PUBLIC_SANDBOX_LOGIN=false بنر و پیش‌پر کامل حذف می‌شوند. */
  const sandboxDebugEnabled = isSandboxLoginEnabled();
  const debugPrefill = sandboxDebugEnabled ? sandboxPrefillForRole(selectedRole) : null;

  /** بیلد 026 — پیکربندی احراز هویت از سرور */
  const [authConfig, setAuthConfig] = useState<MobileAuthConfig | null>(null);

  // نقش انتخابی از کارت خانه — هر بار که پارامتر عوض شود همگام می‌شود؛
  // مدیر فقط ورود دارد (ثبت‌نام ندارد) — تب ثبت‌نام همیشه بسته می‌ماند
  useEffect(() => {
    if (isLoginRole(params.role) && params.role !== selectedRole) {
      setSelectedRole(params.role);
      if (params.role === "super_admin") setFlowTab("login");
    }
  }, [params.role, selectedRole]);

  const appearance = ROLE_APPEARANCE[selectedRole];

  const handleSuccess = useCallback(
    (sessionUser: SessionUser) => {
      router.replace("/panel");
    },
    [router],
  );

  const form = useAuthForm(selectedRole, handleSuccess, {
    requireTerms: authConfig?.requireTermsAcceptance ?? false,
    signupOtp: authConfig?.signupOtpEnabled ?? false,
    onNeedOtp: (payload) => {
      setPendingRegistration(payload);
      void startSignupOtp(payload.phone);
    },
  });

  /* ── بیلد 026 — پیش‌انتخاب شغل وانت بار از کارت پنجم خانه ── */
  const vanetTradeApplied = useRef(false);
  useEffect(() => {
    if (vanetTradeApplied.current) return;
    if (params.trade === TRANSPORT_TRADE_KEY && isMainRole(params.role) && params.role === "installer") {
      vanetTradeApplied.current = true;
      form.setMainTrade(TRANSPORT_TRADE_KEY);
      setFlowTab("register");
    }
  }, [params.trade, params.role, form]);

  /* ── بیلد 026 — پیکربندی احراز هویت ──
     بیلد 030 — رفع باگ واقعی: fetch با آدرس نسبی در React Native هرگز کار نمی‌کند
     (fetch در موبایل فقط آدرس مطلق می‌پذیرد) و در نتیجه پیکربندی احراز هویت
     (طول OTP، اجبار تیک قوانین، روش بازیابی رمز) روی اپ همیشه پیش‌فرض می‌ماند؛
     اکنون از همان کلاینت مشترک با آدرس سرور پویا استفاده می‌شود */
  useEffect(() => {
    let cancelled = false;
    apiGet<{ ok: boolean; auth?: Partial<MobileAuthConfig> }>("/api/platform/config")
      .then((data) => {
        if (cancelled || !data.ok || !data.auth) return;
        setAuthConfig({
          otpEnabled: Boolean(data.auth.otpEnabled),
          signupOtpEnabled: Boolean(data.auth.signupOtpEnabled),
          loginOtpEnabled: Boolean(data.auth.loginOtpEnabled),
          recoveryOtpEnabled: Boolean(data.auth.recoveryOtpEnabled),
          recoveryMethod: (data.auth.recoveryMethod as MobileAuthConfig["recoveryMethod"]) ?? "NATIONAL_ID",
          otpLength: data.auth.otpLength ?? 5,
          resendCooldownSeconds: data.auth.resendCooldownSeconds ?? 60,
          requireTermsAcceptance: Boolean(data.auth.requireTermsAcceptance),
          termsVersion: data.auth.termsVersion ?? "1.0.0-draft",
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  /* ── بیلد 026 — جریان ورود با OTP ── */
  const [loginOtpPhase, setLoginOtpPhase] = useState<"password" | "phone" | "code" | "role-select">("password");
  const [loginOtp, setLoginOtp] = useState("");
  const [loginOtpInfo, setLoginOtpInfo] = useState<OtpV2RequestData | null>(null);
  const [loginOtpToken, setLoginOtpToken] = useState<string | null>(null);
  const [roleAccounts, setRoleAccounts] = useState<{ role: string; displayName: string }[]>([]);
  const [otpError, setOtpError] = useState<string | null>(null);

  /* ── بیلد 026 — gate تأیید پیامکی ثبت‌نام ── */
  const [pendingRegistration, setPendingRegistration] = useState<Parameters<typeof register>[0] | null>(null);
  const [signupOtpPhase, setSignupOtpPhase] = useState<"form" | "code">("form");
  const [signupOtp, setSignupOtp] = useState("");
  const [signupOtpInfo, setSignupOtpInfo] = useState<OtpV2RequestData | null>(null);
  const [signupOtpError, setSignupOtpError] = useState<string | null>(null);
  const [signupSubmitting, setSignupSubmitting] = useState(false);

  /* ── بیلد 026 — بازیابی رمز با OTP ── */
  const [recoveryTab, setRecoveryTab] = useState<"OTP" | "NATIONAL_ID">("OTP");
  const [recoveryOtpPhase, setRecoveryOtpPhase] = useState<"phone" | "code" | "set">("phone");
  const [recoveryOtp, setRecoveryOtp] = useState("");
  const [recoveryOtpInfo, setRecoveryOtpInfo] = useState<OtpV2RequestData | null>(null);
  const [recoveryOtpToken, setRecoveryOtpToken] = useState<string | null>(null);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [recoverySubmitting, setRecoverySubmitting] = useState(false);

  /** حالت ورود: وقتی OTP ورود روشن است، گام شماره/کد جای رمز می‌آید */
  const otpLoginMode = (authConfig?.otpEnabled ?? false) && (authConfig?.loginOtpEnabled ?? false);

  // ── ورود با OTP: گام ۱ ارسال کد ──
  async function handleLoginOtpRequest() {
    const phone = normalizeDigits(form.phone).replace(/[\s-]/g, "").trim();
    if (!/^09\d{9}$/.test(phone)) {
      setOtpError("شماره موبایل معتبر نیست (مثال: 09123456789)");
      return;
    }
    form.setPhone(phone);
    setOtpError(null);
    try {
      const info = await requestOtp(phone, "LOGIN" as OtpPurpose);
      setLoginOtpInfo(info);
      setLoginOtp("");
      setLoginOtpPhase("code");
    } catch (error) {
      setOtpError(error instanceof Error ? error.message : "خطای نامشخص");
    }
  }

  // ── ورود با OTP: گام ۲ تأیید کد → نقش → نشست ──
  async function handleLoginOtpVerify() {
    const code = normalizeDigits(loginOtp).replace(/\D/g, "");
    if (!code) {
      setOtpError("کد تأیید را وارد کنید");
      return;
    }
    setOtpError(null);
    try {
      const result = await verifyOtp(normalizeDigits(form.phone).replace(/[\s-]/g, "").trim(), "LOGIN" as OtpPurpose, code);
      setLoginOtpToken(result.otpToken);
      if (result.isNew || result.accounts.length === 0) {
        // شماره ثبت نشده — فرم ثبت‌نام همان نقش باز می‌شود
        setFlowTab("register");
        setLoginOtpPhase("password");
        return;
      }
      if (result.accounts.length === 1) {
        const loginResult = await loginWithOtpToken(result.otpToken, result.accounts[0].role);
        if (loginResult.ok) {
          handleSuccess(loginResult.user);
          return;
        }
        setRoleAccounts(loginResult.accounts);
        setLoginOtpPhase("role-select");
        return;
      }
      setRoleAccounts(result.accounts);
      setLoginOtpPhase("role-select");
    } catch (error) {
      setOtpError(error instanceof Error ? error.message : "خطای نامشخص");
    }
  }

  // ── ورود با OTP: انتخاب نقش حساب چندنقشی ──
  async function handleRoleSelect(role: string) {
    if (!loginOtpToken) return;
    setOtpError(null);
    try {
      const loginResult = await loginWithOtpToken(loginOtpToken, role);
      if (loginResult.ok) {
        handleSuccess(loginResult.user);
        return;
      }
      setRoleAccounts(loginResult.accounts);
      setOtpError(loginResult.error);
    } catch (error) {
      setOtpError(error instanceof Error ? error.message : "خطای نامشخص");
    }
  }

  // ── ثبت‌نام با OTP: ارسال کد SIGNUP ──
  async function startSignupOtp(phone: string) {
    const normalized = normalizeDigits(phone).replace(/[\s-]/g, "").trim();
    setSignupOtpError(null);
    try {
      const info = await requestOtp(normalized, "SIGNUP" as OtpPurpose);
      setSignupOtpInfo(info);
      setSignupOtp("");
      setSignupOtpPhase("code");
    } catch (error) {
      setSignupOtpError(error instanceof Error ? error.message : "خطای نامشخص");
      setSignupOtpPhase("form");
    }
  }

  // ── ثبت‌نام با OTP: تأیید کد و ساخت حساب ──
  async function handleSignupOtpVerify() {
    const code = normalizeDigits(signupOtp).replace(/\D/g, "");
    if (!code) {
      setSignupOtpError("کد تأیید را وارد کنید");
      return;
    }
    if (!pendingRegistration) return;
    setSignupSubmitting(true);
    setSignupOtpError(null);
    try {
      const verifyResult = await verifyOtp(
        normalizeDigits(pendingRegistration.phone).replace(/[\s-]/g, "").trim(),
        "SIGNUP" as OtpPurpose,
        code,
      );
      // ساخت حساب با توکن + ورود خودکار
      const sessionUser = await register({ ...pendingRegistration, otpToken: verifyResult.otpToken, acceptedTerms: true });
      setPendingRegistration(null);
      setSignupOtpPhase("form");
      handleSuccess(sessionUser);
    } catch (error) {
      setSignupOtpError(error instanceof Error ? error.message : "خطای نامشخص");
    } finally {
      setSignupSubmitting(false);
    }
  }

  /* ── بیلد 010: بازیابی رمز عبور — دومرحله‌ای همگام با وب + بیلد 026 تب OTP ── */
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotPhase, setForgotPhase] = useState<"verify" | "set">("verify");
  const [forgotPhone, setForgotPhone] = useState("");
  const [forgotNid, setForgotNid] = useState("");
  const [forgotPass, setForgotPass] = useState("");
  const [forgotConfirm, setForgotConfirm] = useState("");
  const [forgotVerifiedName, setForgotVerifiedName] = useState<string | null>(null);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotSubmitting, setForgotSubmitting] = useState(false);
  const [resetSuccess, setResetSuccess] = useState<string | null>(null);

  const closeForgot = useCallback((phone?: string) => {
    setForgotOpen(false);
    setForgotPhase("verify");
    setForgotNid("");
    setForgotPass("");
    setForgotConfirm("");
    setForgotVerifiedName(null);
    setForgotError(null);
    setRecoveryOtpPhase("phone");
    setRecoveryOtp("");
    setRecoveryOtpToken(null);
    setRecoveryError(null);
    if (phone) {
      form.setPhone(phone);
    }
  }, [form]);

  const handleForgotVerify = useCallback(() => {
    const phone = normalizeDigits(forgotPhone).replace(/[\s-]/g, "").trim();
    const nid = normalizeDigits(forgotNid).replace(/\D/g, "");
    const phoneOk = /^09\d{9}$/.test(phone);
    const nidCheck = validateNationalId(nid);
    if (!phoneOk || !nidCheck.ok) {
      setForgotError(
        !phoneOk ? "شماره موبایل معتبر نیست (مثال: 09123456789)" : (nidCheck.message ?? "کد ملی معتبر نیست"),
      );
      return;
    }
    setForgotSubmitting(true);
    setForgotError(null);
    // بیلد 014 — تأیید واقعی هویت با سرور (POST /api/auth/reset-password action=verify)
    void verifyResetIdentity(phone, nid)
      .then((result) => {
        if (!result.ok) {
          setForgotError(
            result.error ??
              "این ترکیب شماره موبایل و کد ملی با هیچ حسابی همخوانی ندارد. با ثبت‌نام، حساب خود را بسازید.",
          );
          return;
        }
        setForgotVerifiedName(result.displayName ?? "کاربر");
        setForgotPhase("set");
      })
      .finally(() => setForgotSubmitting(false));
  }, [forgotPhone, forgotNid, verifyResetIdentity]);

  const handleForgotConfirm = useCallback(() => {
    const phone = normalizeDigits(forgotPhone).replace(/[\s-]/g, "").trim();
    const nid = normalizeDigits(forgotNid).replace(/\D/g, "");
    const passwordCheck = validatePassword(forgotPass);
    if (!passwordCheck.ok) {
      setForgotError(passwordCheck.message ?? "رمز عبور معتبر نیست");
      return;
    }
    if (forgotConfirm !== forgotPass) {
      setForgotError("تکرار رمز جدید با رمز جدید یکسان نیست");
      return;
    }
    setForgotSubmitting(true);
    setForgotError(null);
    // بیلد 014 — تعیین رمز جدید واقعی روی سرور (action=confirm)
    void resetPassword(phone, nid, forgotPass)
      .then((result) => {
        if (!result.ok) {
          setForgotError(
            result.error ??
              "این ترکیب شماره موبایل و کد ملی با هیچ حسابی همخوانی ندارد. با ثبت‌نام، حساب خود را بسازید.",
          );
          return;
        }
        setResetSuccess(`رمز عبور با موفقیت تغییر کرد — با رمز جدید وارد شوید`);
        closeForgot(phone);
      })
      .finally(() => setForgotSubmitting(false));
  }, [forgotPhone, forgotNid, forgotPass, forgotConfirm, resetPassword, closeForgot]);

  /* ── بیلد 026 — بازیابی با کد پیامکی ── */
  async function handleRecoveryOtpRequest() {
    const phone = normalizeDigits(forgotPhone).replace(/[\s-]/g, "").trim();
    if (!/^09\d{9}$/.test(phone)) {
      setRecoveryError("شماره موبایل معتبر نیست (مثال: 09123456789)");
      return;
    }
    setForgotPhone(phone);
    setRecoverySubmitting(true);
    setRecoveryError(null);
    try {
      const info = await recoveryRequestOtp(phone);
      setRecoveryOtpInfo(info);
      setRecoveryOtp("");
      setRecoveryOtpPhase("code");
    } catch (error) {
      setRecoveryError(error instanceof Error ? error.message : "خطای نامشخص");
    } finally {
      setRecoverySubmitting(false);
    }
  }

  async function handleRecoveryOtpVerify() {
    const code = normalizeDigits(recoveryOtp).replace(/\D/g, "");
    if (!code) {
      setRecoveryError("کد تأیید را وارد کنید");
      return;
    }
    setRecoverySubmitting(true);
    setRecoveryError(null);
    try {
      const phone = normalizeDigits(forgotPhone).replace(/[\s-]/g, "").trim();
      const result = await verifyOtp(phone, "RECOVERY" as OtpPurpose, code);
      setRecoveryOtpToken(result.otpToken);
      setRecoveryOtpPhase("set");
    } catch (error) {
      setRecoveryError(error instanceof Error ? error.message : "خطای نامشخص");
    } finally {
      setRecoverySubmitting(false);
    }
  }

  async function handleRecoveryOtpSet() {
    const passwordCheck = validatePassword(forgotPass);
    if (!passwordCheck.ok) {
      setRecoveryError(passwordCheck.message ?? "رمز عبور معتبر نیست");
      return;
    }
    if (forgotConfirm !== forgotPass) {
      setRecoveryError("تکرار رمز جدید با رمز جدید یکسان نیست");
      return;
    }
    if (!recoveryOtpToken) {
      setRecoveryError("تأیید پیامکی معتبر نیست — دوباره کد بگیرید");
      setRecoveryOtpPhase("phone");
      return;
    }
    setRecoverySubmitting(true);
    setRecoveryError(null);
    try {
      await recoveryResetWithOtp(recoveryOtpToken, forgotPass);
      setResetSuccess("رمز عبور تغییر کرد — همه نشست‌های قبلی باطل شدند؛ با رمز جدید وارد شوید");
      closeForgot(normalizeDigits(forgotPhone).replace(/[\s-]/g, "").trim());
    } catch (error) {
      setRecoveryError(error instanceof Error ? error.message : "خطای نامشخص");
    } finally {
      setRecoverySubmitting(false);
    }
  }

  // کاربر واردشده — خلاصه نشست با دکمه رفتن به پنل
  if (user) {
    const userAppearance = ROLE_APPEARANCE[user.role];
    return (
      <AppShell active="auth" title="ورود / پنل کاربری">
        <View style={styles.sessionCard}>
          <View style={[styles.sessionIconWrap, { backgroundColor: userAppearance.soft }]}>
            <Ionicons name={userAppearance.icon} size={30} color={userAppearance.color} />
          </View>
          <Text style={styles.sessionName}>{user.displayName}</Text>
          <Text style={styles.sessionMeta}>{user.phone}</Text>
          <Text style={styles.sessionRole}>
            نقش: {user.role === "installer" ? "نصاب" : user.role === "shop" ? "فروشگاه" : user.role === "customer" ? "مشتری" : "مدیر"}
            {isAdminRole(user.role) ? " — پنل مدیریت نمایشی" : ""}
          </Text>
          <PrimaryButton
            label={isAdminRole(user.role) ? "رفتن به پنل مدیریت" : "رفتن به پنل کاربری"}
            color={userAppearance.color}
            onPress={() => router.replace("/panel")}
            style={{ marginTop: SPACING.lg, width: "100%" }}
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              logout();
              router.replace("/login");
            }}
            style={({ pressed }) => [styles.logoutButton, pressed && { opacity: 0.85 }]}
          >
            <Ionicons name="log-out-outline" size={16} color={COLORS.danger} />
            <Text style={styles.logoutText}>خروج از حساب</Text>
          </Pressable>
        </View>
      </AppShell>
    );
  }

  const recoveryOtpAvailable = (authConfig?.otpEnabled ?? false) && (authConfig?.recoveryOtpEnabled ?? false) && (authConfig?.recoveryMethod === "OTP" || authConfig?.recoveryMethod === "BOTH");
  const recoveryNationalAvailable = (authConfig?.recoveryMethod ?? "NATIONAL_ID") === "NATIONAL_ID" || (authConfig?.recoveryMethod ?? "BOTH") === "BOTH";

  return (
    <AppShell active="auth" title="ورود / ثبت‌نام" keyboardAvoid>
      {/* نشان نقش انتخابی — نقش فقط از کارت‌های خانه تعیین می‌شود (بیلد 010) */}
      <View style={styles.roleBadge}>
        <View style={[styles.roleBadgeIcon, { backgroundColor: appearance.soft }]}>
          <Ionicons name={appearance.icon} size={22} color={appearance.color} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.roleBadgeTitle}>{formTitle(selectedRole)}</Text>
          <Text style={styles.roleBadgeSub}>{formSubtitle(selectedRole)}</Text>
        </View>
      </View>

      {/* تب‌های جریان: ورود / ثبت‌نام مستقیم */}
      <SegmentedTabs
        options={selectedRole === "super_admin" ? [FLOW_TABS[0]] : FLOW_TABS}
        value={flowTab}
        onChange={(tab) => { setFlowTab(tab); setSignupOtpPhase("form"); }}
      />

      {flowTab === "login" ? (
        forgotOpen ? (
          <View style={styles.card}>
            <View style={styles.forgotHeader}>
              <Ionicons name="key-outline" size={20} color={appearance.color} />
              <Text style={styles.forgotTitle}>
                {recoveryTab === "OTP" && recoveryOtpPhase !== "set" ? "بازیابی رمز با کد پیامکی" : forgotPhase === "verify" && recoveryTab === "NATIONAL_ID" ? "بازیابی رمز عبور" : "تعیین رمز جدید"}
              </Text>
            </View>

            {recoveryError ? <Text style={styles.formError}>{recoveryError}</Text> : null}
            {forgotError && recoveryTab === "NATIONAL_ID" ? <Text style={styles.formError}>{forgotError}</Text> : null}

            {/* تب روش بازیابی — فقط وقتی هر دو روش فعال باشد */}
            {recoveryOtpAvailable && recoveryNationalAvailable ? (
              <SegmentedTabs
                options={[
                  { id: "OTP" as const, label: "کد پیامکی" },
                  { id: "NATIONAL_ID" as const, label: "کد ملی" },
                ]}
                value={recoveryTab}
                onChange={setRecoveryTab}
                accentColor={appearance.color}
              />
            ) : null}

            {/* ───────── مسیر OTP ───────── */}
            {recoveryTab === "OTP" && recoveryOtpAvailable ? (
              recoveryOtpPhase === "phone" ? (
                <>
                  <Text style={styles.forgotHint}>
                    شماره موبایل حساب را وارد کنید تا کد تأیید بازیابی ارسال شود.
                  </Text>
                  <AppTextField
                    label="شماره موبایل حساب"
                    placeholder="09xxxxxxxxx"
                    keyboardType="phone-pad"
                    value={forgotPhone}
                    onChangeText={(value) => {
                      setForgotPhone(value);
                      setRecoveryError(null);
                    }}
                  />
                  <PrimaryButton
                    label={recoverySubmitting ? "در حال ارسال..." : "ارسال کد بازیابی"}
                    color={appearance.color}
                    onPress={() => void handleRecoveryOtpRequest()}
                  />
                </>
              ) : recoveryOtpPhase === "code" ? (
                <>
                  <Text style={styles.forgotHint}>
                    کد ارسال‌شده به {forgotPhone} را وارد کنید.
                  </Text>
                  <OtpInputBoxes
                    length={recoveryOtpInfo?.otpLength ?? authConfig?.otpLength ?? 5}
                    value={recoveryOtp}
                    onChange={setRecoveryOtp}
                    resendAfterSeconds={recoveryOtpInfo?.resendAfterSeconds ?? authConfig?.resendCooldownSeconds ?? 60}
                    onResend={() => void handleRecoveryOtpRequest()}
                    error={recoveryError}
                    sandboxCode={recoveryOtpInfo?.sandboxCode ?? null}
                    sandboxBanner={recoveryOtpInfo?.sandboxBanner ?? null}
                  />
                  <PrimaryButton
                    label={recoverySubmitting ? "در حال بررسی..." : "تأیید کد و ادامه"}
                    color={appearance.color}
                    onPress={() => void handleRecoveryOtpVerify()}
                  />
                </>
              ) : (
                <>
                  <View style={styles.forgotVerified}>
                    <Text style={styles.forgotVerifiedText}>
                      هویت با کد پیامکی تأیید شد — رمز جدید را تعیین کنید؛ همه نشست‌های قبلی باطل می‌شوند.
                    </Text>
                  </View>
                  <AppSecureTextField
                    label="رمز عبور جدید"
                    placeholder="حداقل ۶ کاراکتر"
                    value={forgotPass}
                    onChangeText={(value) => {
                      setForgotPass(value);
                      setRecoveryError(null);
                    }}
                  />
                  <AppSecureTextField
                    label="تکرار رمز عبور جدید"
                    placeholder="همان رمز جدید را دوباره وارد کنید"
                    value={forgotConfirm}
                    onChangeText={(value) => {
                      setForgotConfirm(value);
                      setRecoveryError(null);
                    }}
                  />
                  <PrimaryButton
                    label={recoverySubmitting ? "در حال ذخیره..." : "تعیین رمز جدید"}
                    color={appearance.color}
                    onPress={() => void handleRecoveryOtpSet()}
                  />
                </>
              )
            ) : null}

            {/* ───────── مسیر کد ملی (مسیر فعلی حفظ شده) ───────── */}
            {recoveryTab === "NATIONAL_ID" && recoveryNationalAvailable ? (
              forgotPhase === "verify" ? (
                <>
                  <Text style={styles.forgotHint}>
                    برای بازیابی رمز، شماره موبایل و کد ملی همان حساب را وارد کنید.
                  </Text>
                  <AppTextField
                    label="شماره موبایل حساب"
                    placeholder="09xxxxxxxxx"
                    keyboardType="phone-pad"
                    value={forgotPhone}
                    onChangeText={(value) => {
                      setForgotPhone(value);
                      setForgotError(null);
                    }}
                  />
                  <AppTextField
                    label="کد ملی (همان که در ثبت‌نام وارد کردید)"
                    placeholder="کد ملی ۱۰ رقمی"
                    keyboardType="number-pad"
                    value={forgotNid}
                    onChangeText={(value) => {
                      setForgotNid(value);
                      setForgotError(null);
                    }}
                  />
                  <PrimaryButton
                    label={forgotSubmitting ? "در حال بررسی..." : "بررسی هویت و ادامه"}
                    color={appearance.color}
                    onPress={handleForgotVerify}
                  />
                </>
              ) : (
                <>
                  <View style={styles.forgotVerified}>
                    <Text style={styles.forgotVerifiedText}>
                      هویت تأیید شد: حساب {forgotVerifiedName} پیدا شد — رمز جدید را تعیین کنید.
                    </Text>
                  </View>
                  <AppSecureTextField
                    label="رمز عبور جدید"
                    placeholder="حداقل ۶ کاراکتر"
                    value={forgotPass}
                    onChangeText={(value) => {
                      setForgotPass(value);
                      setForgotError(null);
                    }}
                  />
                  <AppSecureTextField
                    label="تکرار رمز عبور جدید"
                    placeholder="همان رمز جدید را دوباره وارد کنید"
                    value={forgotConfirm}
                    onChangeText={(value) => {
                      setForgotConfirm(value);
                      setForgotError(null);
                    }}
                  />
                  <PrimaryButton
                    label={forgotSubmitting ? "در حال ذخیره..." : "تعیین رمز جدید"}
                    color={appearance.color}
                    onPress={handleForgotConfirm}
                  />
                </>
              )
            ) : null}

            <Pressable
              accessibilityRole="button"
              onPress={() => closeForgot(normalizeDigits(forgotPhone).replace(/[\s-]/g, "").trim())}
              style={({ pressed }) => [styles.backToLogin, pressed && { opacity: 0.7 }]}
            >
              <Ionicons name="arrow-forward" size={14} color={COLORS.textSecondary} />
              <Text style={styles.backToLoginText}>بازگشت به فرم ورود</Text>
            </Pressable>
          </View>
        ) : otpLoginMode ? (
          /* ───────── ورود با کد پیامکی — بیلد 026 ───────── */
          <View style={styles.card}>
            {resetSuccess ? (
              <View style={styles.successBox}>
                <Ionicons name="checkmark-circle" size={16} color="#047857" />
                <Text style={styles.successText}>{resetSuccess}</Text>
              </View>
            ) : null}
            {otpError ? <Text style={styles.formError}>{otpError}</Text> : null}

            {loginOtpPhase === "phone" ? (
              <>
                {sandboxDebugEnabled ? <SandboxDebugBanner prefill={debugPrefill} /> : null}
                <Text style={styles.forgotHint}>
                  شماره موبایل خود را وارد کنید؛ اگر حساب نداشته باشید، فرم ثبت‌نام باز می‌شود.
                </Text>
                <AppTextField
                  label="شماره موبایل"
                  placeholder="09xxxxxxxxx"
                  keyboardType="phone-pad"
                  value={form.phone}
                  onChangeText={form.setPhone}
                  error={form.errors.phone}
                />
                <PrimaryButton
                  label="دریافت کد تأیید"
                  color={appearance.color}
                  onPress={() => void handleLoginOtpRequest()}
                />
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setForgotPhone(form.phone);
                    setForgotOpen(true);
                    setRecoveryTab(recoveryOtpAvailable ? "OTP" : "NATIONAL_ID");
                    setResetSuccess(null);
                  }}
                  style={({ pressed }) => [styles.forgotLink, pressed && { opacity: 0.7 }]}
                >
                  <Ionicons name="help-circle-outline" size={14} color={appearance.color} />
                  <Text style={[styles.forgotLinkText, { color: appearance.color }]}>
                    رمز عبور را فراموش کرده‌اید؟
                  </Text>
                </Pressable>
              </>
            ) : null}

            {loginOtpPhase === "code" ? (
              <>
                <Text style={styles.forgotHint}>
                  کد ارسال‌شده به {form.phone} را وارد کنید.
                </Text>
                <OtpInputBoxes
                  length={loginOtpInfo?.otpLength ?? authConfig?.otpLength ?? 5}
                  value={loginOtp}
                  onChange={setLoginOtp}
                  resendAfterSeconds={loginOtpInfo?.resendAfterSeconds ?? authConfig?.resendCooldownSeconds ?? 60}
                  onResend={() => void handleLoginOtpRequest()}
                  error={otpError}
                  sandboxCode={loginOtpInfo?.sandboxCode ?? null}
                  sandboxBanner={loginOtpInfo?.sandboxBanner ?? null}
                />
                <PrimaryButton
                  label="تأیید و ورود"
                  color={appearance.color}
                  onPress={() => void handleLoginOtpVerify()}
                />
              </>
            ) : null}

            {loginOtpPhase === "role-select" ? (
              <>
                <Text style={styles.forgotHint}>
                  این شماره چند حساب دارد — با کدام حساب وارد شوید؟
                </Text>
                {roleAccounts.map((account) => (
                  <PrimaryButton
                    key={account.role}
                    label={`${account.displayName} — ${account.role === "customer" ? "مشتری" : account.role === "installer" ? "نصاب" : account.role === "shop" ? "فروشگاه" : "مدیر"}`}
                    color={appearance.color}
                    onPress={() => void handleRoleSelect(account.role)}
                  />
                ))}
              </>
            ) : null}
          </View>
        ) : (
          /* ───────── ورود با رمز عبور (حالت پیش‌فرض) ───────── */
          <View style={styles.card}>
            {sandboxDebugEnabled ? <SandboxDebugBanner prefill={debugPrefill} /> : null}
            {resetSuccess ? (
              <View style={styles.successBox}>
                <Ionicons name="checkmark-circle" size={16} color="#047857" />
                <Text style={styles.successText}>{resetSuccess}</Text>
              </View>
            ) : null}
            <AppTextField
              label="شماره موبایل"
              placeholder="09xxxxxxxxx"
              keyboardType="phone-pad"
              value={form.phone}
              onChangeText={form.setPhone}
              error={form.errors.phone}
            />
            <AppSecureTextField
              label="رمز عبور"
              placeholder="رمز عبور خود را وارد کنید"
              value={form.password}
              onChangeText={form.setPassword}
              error={form.errors.password}
            />

            {form.errors.form ? <Text style={styles.formError}>{form.errors.form}</Text> : null}

            <PrimaryButton
              label={form.submittingLogin ? "در حال ورود..." : submitLabel(selectedRole)}
              color={appearance.color}
              onPress={form.handleLogin}
              disabled={form.submittingLogin}
            />

            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setForgotPhone(form.phone);
                setForgotOpen(true);
                setRecoveryTab(recoveryOtpAvailable ? "OTP" : "NATIONAL_ID");
                setResetSuccess(null);
                setForgotError(null);
              }}
              style={({ pressed }) => [styles.forgotLink, pressed && { opacity: 0.7 }]}
            >
              <Ionicons name="help-circle-outline" size={14} color={appearance.color} />
              <Text style={[styles.forgotLinkText, { color: appearance.color }]}>
                رمز عبور را فراموش کرده‌اید؟
              </Text>
            </Pressable>
          </View>
        )
      ) : signupOtpPhase === "code" && pendingRegistration ? (
        /* ───────── gate تأیید پیامکی ثبت‌نام — بیلد 026 ───────── */
        <View style={styles.card}>
          <Text style={styles.forgotHint}>
            کد تأیید ثبت‌نام به {pendingRegistration.phone} ارسال شد — برای ساخت حساب وارد کنید.
          </Text>
          <OtpInputBoxes
            length={signupOtpInfo?.otpLength ?? authConfig?.otpLength ?? 5}
            value={signupOtp}
            onChange={setSignupOtp}
            resendAfterSeconds={signupOtpInfo?.resendAfterSeconds ?? authConfig?.resendCooldownSeconds ?? 60}
            onResend={() => void startSignupOtp(pendingRegistration.phone)}
            error={signupOtpError}
            sandboxCode={signupOtpInfo?.sandboxCode ?? null}
            sandboxBanner={signupOtpInfo?.sandboxBanner ?? null}
          />
          <PrimaryButton
            label={signupSubmitting ? "در حال ساخت حساب..." : "تأیید و ساخت حساب"}
            color={appearance.color}
            onPress={() => void handleSignupOtpVerify()}
            disabled={signupSubmitting}
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => { setSignupOtpPhase("form"); setPendingRegistration(null); }}
            style={({ pressed }) => [styles.backToLogin, pressed && { opacity: 0.7 }]}
          >
            <Ionicons name="arrow-forward" size={14} color={COLORS.textSecondary} />
            <Text style={styles.backToLoginText}>بازگشت به فرم ثبت‌نام</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.card}>
          <AppTextField
            label="شماره موبایل"
            placeholder="09xxxxxxxxx"
            keyboardType="phone-pad"
            value={form.phone}
            onChangeText={form.setPhone}
            error={form.errors.phone}
          />
          <AppTextField
            label="کد ملی (۱۰ رقم)"
            placeholder="کد ملی ۱۰ رقمی بدون خط تیره"
            keyboardType="number-pad"
            value={form.nationalId}
            onChangeText={form.setNationalId}
            error={form.errors.nationalId}
          />
          <View style={{ flexDirection: "row-reverse", gap: SPACING.md }}>
            <View style={{ flex: 1 }}>
              <AppTextField
                label="نام"
                placeholder="نام"
                value={form.firstName}
                onChangeText={form.setFirstName}
                error={form.errors.firstName}
              />
            </View>
            <View style={{ flex: 1 }}>
              <AppTextField
                label="نام خانوادگی"
                placeholder="نام خانوادگی"
                value={form.lastName}
                onChangeText={form.setLastName}
                error={form.errors.lastName}
              />
            </View>
          </View>

          {selectedRole === "shop" ? (
            <AppTextField
              label="نام فروشگاه"
              placeholder="مثال: آریا دکور"
              value={form.shopName}
              onChangeText={form.setShopName}
              error={form.errors.shopName}
            />
          ) : null}

          {selectedRole === "installer" ? (
            <>
              {/* بیلد 013 — رجیستری مشاغل ساختمانی: شغل اصلی الزامی + تا ۲ شغل فرعی */}
              <View style={styles.specialtyBlock}>
                <Text style={styles.specialtyLabel}>شغل اصلی (الزامی)</Text>
                <View style={styles.specialtyWrap}>
                  {AVAILABLE_TRADES.map((trade) => {
                    const active = form.mainTrade === trade.key;
                    return (
                      <Pressable
                        key={trade.key}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: active }}
                        onPress={() => form.setMainTrade(trade.key)}
                        style={({ pressed }) => [
                          styles.specialtyChip,
                          active && styles.specialtyChipActive,
                          pressed && { opacity: 0.85 },
                        ]}
                      >
                        <Text style={[styles.specialtyChipText, active && styles.specialtyChipTextActive]}>
                          {trade.emoji ? `${trade.emoji} ` : ""}{trade.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                {form.errors.mainTrade ? <Text style={styles.fieldInlineError}>{form.errors.mainTrade}</Text> : null}

                <Text style={styles.specialtyLabel}>شغل فرعی (حداکثر ۲ — اختیاری)</Text>
                <View style={styles.specialtyWrap}>
                  {AVAILABLE_TRADES.map((trade) => {
                    const active = form.secondaryTrades.includes(trade.key);
                    const blocked = trade.key === form.mainTrade;
                    return (
                      <Pressable
                        key={trade.key}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: active, disabled: blocked }}
                        onPress={() => !blocked && form.toggleSecondaryTrade(trade.key)}
                        style={({ pressed }) => [
                          styles.specialtyChip,
                          active && styles.secondaryChipActive,
                          blocked && styles.specialtyChipBlocked,
                          pressed && { opacity: 0.85 },
                        ]}
                      >
                        <Text style={[styles.specialtyChipText, active && styles.secondaryChipTextActive]}>
                          {trade.emoji ? `${trade.emoji} ` : ""}{trade.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={styles.specialtyHint}>
                  {TRADES_REGISTRY.length - AVAILABLE_TRADES.length} شغل دیگر (نقاش، برق‌کار، لوله‌کش و ...) با برچسب
                  «{TRADE_LOCKED_SUFFIX}» هستند؛ وقتی ادمین فعال‌شان کند، بدون تغییر اپ در همین لیست ظاهر می‌شوند.
                </Text>
              </View>
              <AppTextField
                label="سابقه کار (مثال: ۶ سال)"
                placeholder="سابقه کار خود را وارد کنید"
                value={form.experience}
                onChangeText={form.setExperience}
                error={form.errors.experience}
              />
            </>
          ) : null}

          <AppSecureTextField
            label="رمز عبور"
            placeholder="حداقل ۶ کاراکتر"
            value={form.regPassword}
            onChangeText={form.setRegPassword}
            error={form.errors.password}
          />

          {/* بیلد 012 (دستور مالک): دو کادر رمز — تکرار رمز تا رمز اشتباه زده نشود */}
          <AppSecureTextField
            label="تکرار رمز عبور"
            placeholder="همان رمز عبور را دوباره وارد کنید"
            value={form.regConfirmPassword}
            onChangeText={form.setRegConfirmPassword}
            error={form.errors.confirmPassword}
          />

          {/* بیلد 026 — تیک پذیرش قوانین (اجباری طبق تنظیمات) */}
          {(authConfig?.requireTermsAcceptance ?? false) ? (
            <View style={styles.termsRow}>
              <Switch
                value={form.termsAccepted}
                onValueChange={form.setTermsAccepted}
                accessibilityLabel="پذیرش قوانین"
                trackColor={{ false: COLORS.border, true: COLORS.teal }}
                thumbColor={form.termsAccepted ? "#ffffff" : "#f4f4f5"}
              />
              <View style={styles.termsTextWrap}>
                <Text style={styles.termsText}>
                  <Text style={styles.termsLink} onPress={() => router.push({ pathname: "/legal", params: { slug: "terms" } })}>
                    قوانین و شرایط استفاده
                  </Text>
                  {" "}نیروکار را می‌خوانم و می‌پذیرم.
                </Text>
              </View>
            </View>
          ) : null}
          {form.errors.terms ? <Text style={styles.fieldInlineError}>{form.errors.terms}</Text> : null}

          {/* بیلد 011/012 — سوئیچ حالت آزمایشی: جایگزینی حساب قبلی همان کدملی/شماره (حتی حساب‌های ثبت‌شده بدون سوئیچ، با اثبات هویت) */}
          <View style={styles.testModeRow}>
            <View style={styles.testModeTextWrap}>
              <Text style={styles.testModeTitle}>حالت آزمایشی (محیط تست)</Text>
              <Text style={styles.testModeHint}>
                اگر همین شماره یا کد ملی قبلاً ثبت شده باشد — حتی بدون این سوئیچ — با وارد کردن «همان شماره و همان کد
                ملی» همان حساب، حساب قبلی پاک و جایگزین می‌شود تا بتوانید بارها ثبت‌نام و تست کنید. حساب دیگران هرگز حذف
                نمی‌شود.
              </Text>
            </View>
            <Switch
              value={form.testMode}
              onValueChange={form.setTestMode}
              accessibilityLabel="حالت آزمایشی"
              trackColor={{ false: COLORS.border, true: COLORS.amberBorder }}
              thumbColor={form.testMode ? COLORS.amberText : "#f4f4f5"}
            />
          </View>

          {form.errors.form ? <Text style={styles.formError}>{form.errors.form}</Text> : null}

          <PrimaryButton
            label={form.submittingRegister ? "در حال ثبت‌نام..." : (authConfig?.signupOtpEnabled ?? false) ? "ادامه — تأیید پیامکی" : registerSubmitLabel(selectedRole)}
            color={appearance.color}
            onPress={form.handleRegister}
            disabled={form.submittingRegister}
          />

          <Text style={styles.registerNote}>
            {(authConfig?.signupOtpEnabled ?? false)
              ? "پس از فرم، کد تأیید پیامکی ارسال می‌شود؛ با تأیید آن حساب ساخته می‌شود و بلافاصله وارد پنل نقش خود می‌شوید."
              : "ثبت‌نام بدون پیامک است و بلافاصله وارد پنل نقش خود می‌شوید؛ مدارک احراز هویت نصاب/فروشگاه بعداً از کارت «تکمیل احراز هویت و مدارک» پنل ارسال می‌شود."}
          </Text>
        </View>
      )}
    </AppShell>
  );
}

function formTitle(role: LoginRole): string {
  if (role === "installer") return "ورود / ثبت‌نام نصاب";
  if (role === "shop") return "ورود / ثبت‌نام فروشگاه";
  if (role === "super_admin") return "ورود پنل مدیریت (اتاق فرمان)";
  return "ورود مشتری";
}

function formSubtitle(role: LoginRole): string {
  if (role === "installer") return "متخصصان نصب و خدمات فنی";
  if (role === "shop") return "غرفه‌داران و فروشگاه‌های مرتبط";
  if (role === "super_admin") return "مدیران پلتفرم — ورود با رمز عبور";
  return "دریافت خدمات و پیگیری سفارش‌ها";
}

function submitLabel(role: LoginRole): string {
  if (role === "installer") return "ورود به پنل نصاب";
  if (role === "shop") return "ورود به پنل فروشگاه";
  if (role === "super_admin") return "ورود به اتاق فرمان";
  return "ورود به حساب مشتری";
}

function registerSubmitLabel(role: LoginRole): string {
  if (role === "installer") return "ثبت‌نام نصاب و ورود به پنل";
  if (role === "shop") return "ثبت‌نام فروشگاه و ورود به پنل";
  return "ثبت‌نام مشتری و ورود به پنل";
}

const styles = StyleSheet.create({
  roleBadge: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.md,
    backgroundColor: COLORS.white,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    marginTop: SPACING.md,
  },
  roleBadgeIcon: { width: 48, height: 48, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  roleBadgeTitle: { fontSize: 16, fontWeight: "900", color: COLORS.navy },
  roleBadgeSub: { marginTop: 2, fontSize: 12, color: COLORS.textSecondary },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    marginTop: SPACING.md,
    gap: SPACING.md,
    shadowColor: "#0f172a",
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  formError: {
    backgroundColor: "#fef2f2",
    borderColor: "#fecaca",
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
    color: "#b91c1c",
    fontSize: 12,
    lineHeight: 20,
    textAlign: "right",
  },
  /* بیلد 026 — تیک پذیرش قوانین */
  termsRow: {
    flexDirection: "row-reverse",
    alignItems: "flex-start",
    gap: SPACING.md,
    backgroundColor: COLORS.slateLight,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  termsTextWrap: { flex: 1, minWidth: 0 },
  termsText: { fontSize: 12, lineHeight: 19, color: COLORS.textSecondary, textAlign: "right" },
  termsLink: { fontSize: 12, fontWeight: "800", color: COLORS.teal, textDecorationLine: "underline" },
  /* بیلد 011 — سوئیچ حالت آزمایشی فرم ثبت‌نام */
  testModeRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.md,
    backgroundColor: COLORS.amberBg,
    borderColor: COLORS.amberBorder,
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  testModeTextWrap: { flex: 1, minWidth: 0 },
  testModeTitle: { fontSize: 12.5, fontWeight: "800", color: COLORS.amberText },
  testModeHint: { marginTop: 4, fontSize: 10.5, lineHeight: 17, color: COLORS.amberText, textAlign: "right" },
  specialtyBlock: { gap: 8 },
  specialtyLabel: { fontSize: 13, fontWeight: "700", color: COLORS.navy },
  specialtyWrap: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 },
  specialtyChip: {
    backgroundColor: COLORS.slateLight,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  specialtyChipActive: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  specialtyChipBlocked: { opacity: 0.4 },
  secondaryChipActive: { backgroundColor: COLORS.tealDark, borderColor: COLORS.tealDark },
  specialtyChipText: { fontSize: 12, fontWeight: "700", color: COLORS.textSecondary },
  specialtyChipTextActive: { color: COLORS.white, fontWeight: "800" },
  secondaryChipTextActive: { color: COLORS.white, fontWeight: "800" },
  specialtyHint: { fontSize: 10.5, lineHeight: 17, color: COLORS.textMuted, textAlign: "right" },
  fieldInlineError: { fontSize: 12, color: COLORS.danger },
  registerNote: { fontSize: 11, lineHeight: 19, color: COLORS.textMuted, textAlign: "right" },
  forgotHeader: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  forgotTitle: { fontSize: 15, fontWeight: "900", color: COLORS.navy, flex: 1, textAlign: "right" },
  forgotHint: { fontSize: 12, lineHeight: 20, color: COLORS.textSecondary, textAlign: "right" },
  forgotVerified: {
    backgroundColor: "#ecfdf5",
    borderColor: "#a7f3d0",
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  forgotVerifiedText: { fontSize: 12, lineHeight: 20, color: "#047857", textAlign: "right", fontWeight: "700" },
  forgotLink: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 8,
  },
  forgotLinkText: { fontSize: 12, fontWeight: "800" },
  backToLogin: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 8,
  },
  backToLoginText: { fontSize: 12, fontWeight: "700", color: COLORS.textSecondary },
  successBox: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#ecfdf5",
    borderColor: "#a7f3d0",
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  successText: { flex: 1, fontSize: 12, lineHeight: 19, color: "#047857", fontWeight: "700", textAlign: "right" },
  sessionCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    marginTop: SPACING.lg,
    alignItems: "center",
    gap: 6,
  },
  sessionIconWrap: { width: 72, height: 72, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  sessionName: { marginTop: 10, fontSize: 18, fontWeight: "900", color: COLORS.navy },
  sessionMeta: { fontSize: 13, color: COLORS.textSecondary, fontVariant: ["tabular-nums"] },
  sessionRole: { fontSize: 12, color: COLORS.textMuted },
  logoutButton: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 6,
    marginTop: SPACING.md,
    paddingVertical: 10,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    backgroundColor: "#fef2f2",
  },
  logoutText: { fontSize: 12, fontWeight: "800", color: COLORS.danger },
  /* بیلد ۰۳۱ — بنر حالت دیباگ ورود */
  sandboxDebugBanner: {
    flexDirection: "row-reverse",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: "#fffbeb",
    borderColor: "#fde68a",
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  sandboxDebugText: { flex: 1, fontSize: 11.5, lineHeight: 19, fontWeight: "700", color: "#92400e", textAlign: "right" },
  sandboxDebugPassword: {
    fontWeight: "900",
    color: "#78350f",
    backgroundColor: "#fef3c7",
    borderRadius: 6,
    overflow: "hidden",
    paddingHorizontal: 6,
  },
});
