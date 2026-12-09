import { useScreenTelemetry } from "../src/hooks/use-screen-telemetry";
import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

import { AppShell, ROLE_APPEARANCE, RoleCard } from "../src/ui";
import { COLORS, SPACING } from "../src/theme";
import { useSession } from "../src/session";
import { ROLE_CORE_REGISTRY } from "@shared/roles-core";
import { TRANSPORT_TRADE_KEY } from "@shared/trades";
import { APP_BUILD, APP_BUILD_NOTE, APP_VERSION } from "@shared/version-core";

/**
 * صفحه خانه — بیلد 029 (دستور مالک): همهٔ پنج دروازه با سبک یکسان RoleCard.
 *
 * دروازه‌ها به ترتیب: مشتری، نصاب، فروشگاه (رجیستری مشترک) + وانت بار + پنل
 * مدیریت — هر پنج کارت با کامپوننت RoleCard رندر می‌شوند (دستور مالک «ست با
 * سه کارت بالایی»).
 *
 * رفتار گیت‌ها:
 *   - وانت بار → فرم ثبت‌نام نصاب با حرفهٔ حمل بار از پیش انتخاب‌شده
 *   - پنل مدیریت → ورود مدیر (super_admin) — پنل ادمین موبایل از بیلد 027 در
 *     panel.tsx فعال است؛ دیگر هشدار «فقط وب» نیست (رفع شکایت مالک)
 */

export default function HomeScreen() {
  /* بیلد 021 — Telemetry خودکار صفحه */
  useScreenTelemetry("/");

  const router = useRouter();
  const { user } = useSession();

  return (
    <AppShell active="home">
      <Text style={styles.welcomeTitle}>
        {user ? `سلام ${user.displayName}!` : "خوش آمدید"}
      </Text>
      <Text style={styles.welcomeSubtitle}>
        {user
          ? "از نوار پایین به پنل کاربری خود بروید یا نقش دیگری را بیازمایید."
          : "لطفاً نقش خود را برای ورود یا ثبت‌نام مستقیم انتخاب کنید"}
      </Text>
      <Text style={styles.welcomeNote}>
        نیروکار بازارگاه چندخدمتی خدمات فنی، نصب و فروشگاه‌های مرتبط است. با ورود، پنل اختصاصی نقش شما باز می‌شود.
      </Text>

      {/* کارت‌های نقش + گیت وانت بار + گیت ادمین — همه با سبک یکسان RoleCard (بیلد 029) */}
      <View style={styles.cards}>
        {ROLE_CORE_REGISTRY.map((role) => {
          const appearance = ROLE_APPEARANCE[role.id];
          return (
            <RoleCard
              key={role.id}
              icon={appearance.icon}
              color={appearance.color}
              softColor={appearance.soft}
              title={role.entryLabel}
              subtitle={role.subtitle}
              onPress={() => router.push({ pathname: "/login", params: { role: role.id } })}
            />
          );
        })}
        {/* گیت وانت بار — همان سبک کارت‌های اصلی */}
        <RoleCard
          icon="car-sport-outline"
          emoji="🚚"
          color={COLORS.teal}
          softColor={COLORS.tealLight}
          title="وانت بار هستم"
          subtitle="ثبت‌نام حمل بار با حرفه وانت بار — پنل مستقل حمل بار"
          onPress={() => router.push({ pathname: "/login", params: { role: "installer", trade: TRANSPORT_TRADE_KEY } })}
        />
        {/* گیت پنل مدیریت — ورود ادمین در اپ (پنل ادمین موبایل بیلد 027) */}
        <RoleCard
          icon="shield-checkmark"
          color="#b45309"
          softColor="#fef3c7"
          title="پنل مدیریت (اتاق فرمان)"
          subtitle="داشبورد، کاربران، تنظیمات پویا و ماتریس امکانات"
          onPress={() => router.push({ pathname: "/login", params: { role: "super_admin" } })}
        />
      </View>

      <Text style={styles.versionNote}>
        نسخه پیش‌انتشار {APP_VERSION} — بیلد {APP_BUILD} ({APP_BUILD_NOTE})
      </Text>
    </AppShell>
  );
}

const styles = StyleSheet.create({
  welcomeTitle: { marginTop: SPACING.md, textAlign: "center", fontSize: 26, fontWeight: "900", color: COLORS.navy },
  welcomeSubtitle: { marginTop: 6, textAlign: "center", fontSize: 14, color: COLORS.textSecondary, lineHeight: 22 },
  welcomeNote: {
    marginTop: 10,
    textAlign: "center",
    fontSize: 12,
    lineHeight: 20,
    color: COLORS.textMuted,
    paddingHorizontal: SPACING.xs,
  },
  cards: { marginTop: SPACING.lg, gap: SPACING.md },

  versionNote: { marginTop: SPACING.lg, textAlign: "center", fontSize: 10, color: COLORS.textMuted, lineHeight: 16 },
});
