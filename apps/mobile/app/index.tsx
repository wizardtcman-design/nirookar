import { Ionicons } from "@expo/vector-icons";
import { useScreenTelemetry } from "../src/hooks/use-screen-telemetry";
import { useRouter } from "expo-router";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";

import { AppShell, ROLE_APPEARANCE, RoleCard } from "../src/ui";
import { COLORS, RADII, SPACING } from "../src/theme";
import { useSession } from "../src/session";
import { ROLE_CORE_REGISTRY } from "@shared/roles-core";
import { TRANSPORT_TRADE_KEY } from "@shared/trades";
import { APP_BUILD, APP_BUILD_NOTE, APP_VERSION } from "@shared/version-core";

/**
 * صفحه خانه — بیلد 009 (دستور مالک): خانه فقط دروازه انتخاب نقش‌ها.
 *
 * طبق دستور صریح مالک، صفحه خانه «فقط و فقط» شامل کارت‌ها/دکمه‌های انتخاب
 * نقش است:
 *   ۱) مشتری هستم   ۲) نصاب هستم   ۳) فروشگاه دارم   ۴) پنل مدیریت (اتاق فرمان)
 *
 * ⚠️ بیلد 009: جدول رقابت ستاره‌ای، نوار فیلتر تخصص‌ها، بنر اقساط/گارانتی و
 *    لیست نصاب‌ها که در بیلد 011 به خانه اضافه شده بودند، به‌طور کامل حذف و به
 *    «پنل مشتری» منتقل شدند تا صفحه اول کاملاً خلوت بماند.
 *
 * بیلد 010: نام‌گذاری کارت‌های ورود از زبان کاربر — «مشتری هستم»،
 * «نصاب هستم» و «فروشگاه دارم» (برچسب مشترک وب و موبایل از هسته مشترک
 * roles-core). هر کارت فقط فرم همان نقش را باز می‌کند.
 */

export default function HomeScreen() {
  /* بیلد 021 — Telemetry خودکار صفحه */
  useScreenTelemetry("/");

  const router = useRouter();
  const { user } = useSession();

  function openAdminNotice() {
    // معماری تأییدشده: پنل مدیریت مستقل و فقط روی نسخه وب است؛ در اپ عمومی جایی ندارد.
    Alert.alert(
      "پنل مدیریت (اتاق فرمان)",
      "اتاق فرمان نیروکار فقط در نسخه وب در دسترس است. برای مدیریت پلتفرم (کاربران، تنظیمات پویا و ماتریس امکانات) از نسخه وب استفاده کنید.",
      [{ text: "متوجه شدم" }],
    );
  }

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

      {/* کارت‌های نقش — تنها محتوای صفحه خانه (دستور مالک بیلد 009) */}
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
      </View>

            {/* بیلد 026 — کارت پنجم آرام وانت بار — زیر چهار گیت اصلی (چهار گیت دست‌نخورده) */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="ثبت‌نام وانت بار"
        onPress={() => router.push({ pathname: "/login", params: { role: "installer", trade: TRANSPORT_TRADE_KEY } })}
        android_ripple={{ color: "rgba(0,0,0,0.06)" }}
        style={({ pressed }) => [styles.vanetCard, pressed && { opacity: 0.93 }]}
      >
        <View style={styles.vanetIconWrap}>
          <Text style={{ fontSize: 22 }}>🚚</Text>
        </View>
        <View style={styles.adminTextWrap}>
          <Text style={styles.adminTitle}>وانت بار هستم</Text>
          <Text style={styles.adminSubtitle}>
            ثبت‌نام حمل بار با حرفه وانت بار — پنل مستقل حمل بار
          </Text>
        </View>
        <Ionicons name="chevron-back" size={18} color={COLORS.textMuted} />
      </Pressable>

{/* دروازه اتاق فرمان — با اعلام صادقانه «مدیریت فقط در نسخه وب» */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="پنل مدیریت (اتاق فرمان)"
        onPress={openAdminNotice}
        android_ripple={{ color: "rgba(0,0,0,0.06)" }}
        style={({ pressed }) => [styles.adminCard, pressed && { opacity: 0.93 }]}
      >
        <View style={styles.adminIconWrap}>
          <Ionicons name="shield-checkmark-outline" size={24} color={COLORS.navy} />
        </View>
        <View style={styles.adminTextWrap}>
          <Text style={styles.adminTitle}>پنل مدیریت (اتاق فرمان)</Text>
          <Text style={styles.adminSubtitle}>
            داشبورد، کاربران، تنظیمات پویا و ماتریس امکانات — فقط در نسخه وب
          </Text>
        </View>
        <Ionicons name="chevron-back" size={18} color={COLORS.textMuted} />
      </Pressable>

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

  /* بیلد 026 — کارت وانت بار (آرام و کوچک — کارت پنجم) */
  vanetCard: {
    marginTop: SPACING.md,
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.md,
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    shadowColor: "#0f172a",
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  vanetIconWrap: {
    width: 42,
    height: 42,
    borderRadius: RADII.md,
    backgroundColor: COLORS.slateLight,
    alignItems: "center",
    justifyContent: "center",
  },
  /* دروازه اتاق فرمان */
  adminCard: {
    marginTop: SPACING.md,
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.md,
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    shadowColor: "#0f172a",
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  adminIconWrap: {
    width: 48,
    height: 48,
    borderRadius: RADII.lg,
    backgroundColor: "#fffbeb",
    alignItems: "center",
    justifyContent: "center",
  },
  adminTextWrap: { flex: 1, minWidth: 0, gap: 3 },
  adminTitle: { fontSize: 14, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  adminSubtitle: { fontSize: 11, lineHeight: 18, color: COLORS.textMuted, textAlign: "right" },

  versionNote: { marginTop: SPACING.lg, textAlign: "center", fontSize: 10, color: COLORS.textMuted, lineHeight: 16 },
});
