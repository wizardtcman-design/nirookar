import { Ionicons } from "@expo/vector-icons";
import { useScreenTelemetry } from "../src/hooks/use-screen-telemetry";
import { useRouter } from "expo-router";
import { Alert, StyleSheet, Text, View } from "react-native";
import { useState } from "react";

import { AppShell, ConnectionBanner, HonestNotice, ROLE_APPEARANCE, SandboxButton, SkeletonList, StatusChip } from "../src/ui";
import { COLORS, RADII, SPACING } from "../src/theme";
import { apiPost, connectionErrorMessage } from "../src/lib/api-client";
import { useSession, type AppRole } from "../src/session";

/**
 * صفحه «آزمایش نقش‌ها» — بیلد 014 (دستور مالک): ورود واقعی با API.
 *
 * دکمه‌های ورود سریع به همه حساب‌های آماده تست (مشتری، نصاب، فروشگاه و پنج
 * مدیر) با رمز پیش‌فرض 123456 — دقیقاً همان حساب‌های Seed وب. با لمس هر دکمه،
 * POST /api/auth/mobile/login واقعی اجرا می‌شود، توکن Bearer در
 * expo-secure-store ذخیره و کاربر به پنل اختصاصی همان نقش هدایت می‌شود.
 *
 * ⚠️ شفافیت: اگر سرور در دسترس نباشد، بنر قرمز صادقانه نشان داده می‌شود و
 *    هیچ ورود جعلی انجام نمی‌شود.
 */

const SANDBOX_PASSWORD = "123456";

interface SandboxAccount {
  phone: string;
  role: AppRole;
  displayName: string;
  hint: string;
}

const SANDBOX_ACCOUNTS: readonly SandboxAccount[] = [
  { phone: "09120000010", role: "customer", displayName: "سارا محمدی", hint: "مشتری — دریافت خدمات" },
  { phone: "09120000101", role: "installer", displayName: "رضا کریمی", hint: "نصاب — نصاب دیوار تی‌وی (ویترین)" },
  { phone: "09120000201", role: "shop", displayName: "انبار مرکزی دکوراسیون", hint: "فروشگاه — ۳ نصاب وابسته" },
  { phone: "09120000203", role: "shop", displayName: "فروشگاه آریا دکور", hint: "فروشگاه — پرونده فعال" },
  { phone: "09120000001", role: "super_admin", displayName: "مدیر کل", hint: "مدیر کل — دسترسی کامل" },
  { phone: "09120000002", role: "ops_manager", displayName: "مدیر عملیات", hint: "مدیر عملیات — کاربران و سفارش‌ها" },
  { phone: "09120000003", role: "finance_manager", displayName: "مدیر مالی", hint: "مدیر مالی — درآمد و تسویه" },
  { phone: "09120000004", role: "support_specialist", displayName: "کارشناس پشتیبانی", hint: "پشتیبانی — پیگیری شکایات" },
  { phone: "09120000005", role: "auditor", displayName: "بازرس / حسابرس", hint: "بازرس — دسترسی فقط-خواندن" },
];

const SECTION_ORDER = ["customer", "installer", "shop"] as const;
const ADMIN_ORDER = ["super_admin", "ops_manager", "finance_manager", "support_specialist", "auditor"] as const;

export default function SandboxScreen() {
  /* بیلد 021 — Telemetry خودکار صفحه */
  useScreenTelemetry("/sandbox");

  const router = useRouter();
  const { login, refreshProfileStatus } = useSession();
  const [busyPhone, setBusyPhone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** ورود واقعی با سرور — POST /api/auth/mobile/login (بیلد 014) */
  function quickLogin(account: SandboxAccount) {
    setBusyPhone(account.phone);
    setError(null);
    apiPost<{ ok: boolean; token: string; role: string; user: { id: string; phone: string; displayName: string; role: string; createdAt: string } }>(
      "/api/auth/mobile/login",
      { phone: account.phone, password: SANDBOX_PASSWORD, role: account.role },
    )
      .then(async (data) => {
        // توکن را در SecureStore ذخیره و نشست را کامل کن — با API خود login
        await login(account.phone, SANDBOX_PASSWORD, account.role);
        void refreshProfileStatus();
        router.replace("/panel");
      })
      .catch((err) => {
        setError(connectionErrorMessage(err));
      })
      .finally(() => setBusyPhone(null));
  }

  const mainAccounts = SECTION_ORDER.map((role) => SANDBOX_ACCOUNTS.filter((account) => account.role === role)).flat();
  const adminAccounts = ADMIN_ORDER.map((role) => SANDBOX_ACCOUNTS.find((account) => account.role === role)!);

  return (
    <AppShell active="sandbox" title="آزمایش نقش‌ها">
      <Text style={styles.intro}>
        با یک لمس وارد هر نقش شوید — ورود واقعی با سرور انجام می‌شود (همان حساب‌های Seed وب با رمز پیش‌فرض 123456).
      </Text>

      {error ? <ConnectionBanner message={error} onRetry={() => setError(null)} busy={busyPhone !== null} /> : null}

      <View style={styles.passwordBanner}>
        <Ionicons name="key-outline" size={16} color={COLORS.amberText} />
        <Text style={styles.passwordText}>
          رمز همه حساب‌ها: <Text style={styles.passwordStrong}>{SANDBOX_PASSWORD}</Text>
        </Text>
      </View>

      <Text style={styles.sectionTitle}>نقش‌های اصلی</Text>
      <View style={styles.list}>
        {mainAccounts.map((account) => {
          const appearance = ROLE_APPEARANCE[account.role];
          return (
            <SandboxButton
              key={account.phone}
              title={account.displayName}
              hint={`${account.hint}`}
              phone={account.phone}
              color={appearance.color}
              softColor={appearance.soft}
              icon={appearance.icon}
              onPress={() => quickLogin(account)}
            />
          );
        })}
      </View>

      <Text style={styles.sectionTitle}>مدیران پلتفرم (آمار واقعی سرور)</Text>
      <Text style={styles.sectionHint}>
        ورود با هر نقش مدیریتی، داشبورد با آمار واقعی سرور (GET /api/admin/overview) را باز می‌کند — ماتریس
        دسترسی همان RBAC وب است.
      </Text>
      <View style={styles.list}>
        {adminAccounts.map((account) => {
          const appearance = ROLE_APPEARANCE[account.role];
          return (
            <SandboxButton
              key={account.phone}
              title={account.displayName}
              hint={`${account.hint}`}
              phone={account.phone}
              color={appearance.color}
              softColor={appearance.soft}
              icon={appearance.icon}
              onPress={() => quickLogin(account)}
            />
          );
        })}
      </View>

      <HonestNotice
        title="ورود واقعی"
        body="همه ورودها با POST /api/auth/mobile/login واقعی انجام می‌شود؛ توکن در expo-secure-store ذخیره می‌گردد. اگر سرور در دسترس نباشد، هیچ ورود جعلی انجام نمی‌شود."
      />

      <View style={styles.tipCard}>
        <View style={styles.tipRow}>
          <StatusChip status="INCOMPLETE" />
          <StatusChip status="PENDING_VERIFICATION" />
          <StatusChip status="ACTIVE" />
        </View>
        <Text style={styles.tipText}>
          نصاب و فروشگاه پس از ورود، کارت «تکمیل احراز هویت و مدارک» را می‌بینند: کد پستی ۱۰ رقمی، آدرس محرمانه، شبا
          (الگوریتم Mod-97) و پیوست مدارک — ارسال واقعی با PUT /api/profile/documents.
        </Text>
      </View>
    </AppShell>
  );
}

const styles = StyleSheet.create({
  intro: { marginTop: SPACING.sm, fontSize: 13, lineHeight: 22, color: COLORS.textSecondary, textAlign: "right" },
  passwordBanner: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
    backgroundColor: COLORS.amberBg,
    borderColor: COLORS.amberBorder,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    marginTop: SPACING.md,
  },
  passwordText: { fontSize: 12, color: COLORS.amberText, flex: 1 },
  passwordStrong: { fontSize: 14, fontWeight: "900", letterSpacing: 2 },
  sectionTitle: { marginTop: SPACING.lg, fontSize: 15, fontWeight: "900", color: COLORS.navy },
  sectionHint: { marginTop: 4, fontSize: 11, lineHeight: 18, color: COLORS.textMuted },
  list: { marginTop: SPACING.md, gap: SPACING.sm + 2 },
  tipCard: {
    marginTop: SPACING.lg,
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: SPACING.md,
  },
  tipRow: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 },
  tipText: { fontSize: 11, lineHeight: 19, color: COLORS.textSecondary, textAlign: "right" },
});
