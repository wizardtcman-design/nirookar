import { Ionicons } from "@expo/vector-icons";
import { useScreenTelemetry } from "../src/hooks/use-screen-telemetry";
import { useRouter, useLocalSearchParams } from "expo-router";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { useCallback, useEffect, useState } from "react";

import { AppSecureTextField, AppShell, AppTextField, PrimaryButton, ROLE_APPEARANCE, SegmentedTabs } from "../src/ui";
import { COLORS, RADII, SPACING } from "../src/theme";
import {
  isAdminRole,
  useSession,
  type SessionUser,
} from "../src/session";
import { useAuthForm, type AuthTab } from "../src/use-auth-form";
import { AVAILABLE_TRADES, TRADES_REGISTRY, TRADE_LOCKED_SUFFIX } from "@shared/trades";
import { normalizeDigits, validateNationalId, validatePassword } from "@shared/validation";

/**
 * صفحه احراز هویت — بیلد 010 (دستور مالک).
 *
 * ⚠️ بیلد 010:
 *   ۱) حذف کامل تب‌های انتخاب نقش (حالت سریع سه‌تایی) از بالای صفحه ورود —
 *      هر ورودی از خانه فقط فرم همان نقش را باز می‌کند و هیچ سوییچر نقش
 *      دیگری روی این صفحه وجود ندارد.
 *   ۲) نام‌گذاری کارت‌های ورود از زبان کاربر: «مشتری هستم» / «نصاب هستم» /
 *      «فروشگاه دارم» (برچسب مشترک وب و موبایل از هسته مشترک).
 *   ۳) فراموشی رمز عبور: لینک «رمز عبور را فراموش کرده‌اید؟» در فرم ورود →
 *      تأیید هویت با «موبایل + کد ملی» → تعیین رمز جدید (همگام با جریان وب).
 *
 * بیلد 008:
 *   استقلال کامل ورودی‌ها به‌ازای هر نقش و حذف کامل بخش «ورود سریع Sandbox».
 *
 * دو تب «ورود» و «ثبت‌نام مستقیم (بدون پیامک)» — دقیقاً مثل وب:
 *   ثبت‌نام = موبایل + کد ملی ۱۰ رقمی (ریاضی + یکتا به‌ازای هر نقش) +
 *   نام و نام خانوادگی + رمز عبور + فیلد اختصاصی نقش.
 * پس از ورود، کاربر بلافاصله به پنل اختصاصی نقش هدایت می‌شود.
 */

const FLOW_TABS = [
  { id: "login" as const, label: "ورود" },
  { id: "register" as const, label: "ثبت‌نام مستقیم (بدون پیامک)" },
];

function isMainRole(value: string | undefined): value is "customer" | "installer" | "shop" {
  return value === "customer" || value === "installer" || value === "shop";
}

export default function LoginScreen() {
  /* بیلد 021 — Telemetry خودکار صفحه */
  useScreenTelemetry("/login");

  const router = useRouter();
  const params = useLocalSearchParams<{ role?: string }>();
  const { user, logout, resetPassword, verifyResetIdentity } = useSession();

  const [selectedRole, setSelectedRole] = useState<"customer" | "installer" | "shop">(
    isMainRole(params.role) ? params.role : "customer",
  );
  const [flowTab, setFlowTab] = useState<AuthTab>("login");

  // نقش انتخابی از کارت خانه — هر بار که پارامتر عوض شود همگام می‌شود
  useEffect(() => {
    if (isMainRole(params.role) && params.role !== selectedRole) {
      setSelectedRole(params.role);
    }
  }, [params.role, selectedRole]);

  const appearance = ROLE_APPEARANCE[selectedRole];

  const handleSuccess = useCallback(
    (sessionUser: SessionUser) => {
      router.replace("/panel");
    },
    [router],
  );

  const form = useAuthForm(selectedRole, handleSuccess);

  /* ── بیلد 010: بازیابی رمز عبور — دومرحله‌ای همگام با وب ── */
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
      <SegmentedTabs options={FLOW_TABS} value={flowTab} onChange={setFlowTab} />

      {flowTab === "login" ? (
        forgotOpen ? (
          <View style={styles.card}>
            <View style={styles.forgotHeader}>
              <Ionicons name="key-outline" size={20} color={appearance.color} />
              <Text style={styles.forgotTitle}>
                {forgotPhase === "verify" ? "بازیابی رمز عبور" : "تعیین رمز جدید"}
              </Text>
            </View>

            {forgotError ? <Text style={styles.formError}>{forgotError}</Text> : null}

            {forgotPhase === "verify" ? (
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
            )}

            <Pressable
              accessibilityRole="button"
              onPress={() => closeForgot(normalizeDigits(forgotPhone).replace(/[\s-]/g, "").trim())}
              style={({ pressed }) => [styles.backToLogin, pressed && { opacity: 0.7 }]}
            >
              <Ionicons name="arrow-forward" size={14} color={COLORS.textSecondary} />
              <Text style={styles.backToLoginText}>بازگشت به فرم ورود</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.card}>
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
            label={form.submittingRegister ? "در حال ثبت‌نام..." : registerSubmitLabel(selectedRole)}
            color={appearance.color}
            onPress={form.handleRegister}
            disabled={form.submittingRegister}
          />

          <Text style={styles.registerNote}>
            ثبت‌نام بدون پیامک است و بلافاصله وارد پنل نقش خود می‌شوید؛ مدارک احراز هویت نصاب/فروشگاه بعداً از کارت
            «تکمیل احراز هویت و مدارک» پنل ارسال می‌شود.
          </Text>
        </View>
      )}
    </AppShell>
  );
}

function formTitle(role: "customer" | "installer" | "shop"): string {
  if (role === "installer") return "ورود / ثبت‌نام نصاب";
  if (role === "shop") return "ورود / ثبت‌نام فروشگاه";
  return "ورود مشتری";
}

function formSubtitle(role: "customer" | "installer" | "shop"): string {
  if (role === "installer") return "متخصصان نصب و خدمات فنی";
  if (role === "shop") return "غرفه‌داران و فروشگاه‌های مرتبط";
  return "دریافت خدمات و پیگیری سفارش‌ها";
}

function submitLabel(role: "customer" | "installer" | "shop"): string {
  if (role === "installer") return "ورود به پنل نصاب";
  if (role === "shop") return "ورود به پنل فروشگاه";
  return "ورود به حساب مشتری";
}

function registerSubmitLabel(role: "customer" | "installer" | "shop"): string {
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
});
