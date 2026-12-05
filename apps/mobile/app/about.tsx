import { Ionicons } from "@expo/vector-icons";
import { useScreenTelemetry } from "../src/hooks/use-screen-telemetry";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRef, useState } from "react";

import { AppShell } from "../src/ui";
import { COLORS, RADII, SPACING } from "../src/theme";
import { APP_BUILD, APP_BUILD_NOTE, APP_PHASE_LABEL, APP_PLATFORMS, APP_VERSION, OFFICIAL_FIRST_VERSION } from "@shared/version-core";

const ABOUT_ROWS = [
  { label: "نسخه محصول (پیش‌انتشار)", value: APP_VERSION },
  { label: "شماره Build", value: `${APP_BUILD} — ${APP_BUILD_NOTE}` },
  { label: "نسخه رسمی (رزروشده)", value: OFFICIAL_FIRST_VERSION },
  { label: "فاز جاری", value: APP_PHASE_LABEL },
  { label: "پلتفرم‌ها", value: APP_PLATFORMS },
] as const;

/** مدت نگه‌داشتن نسخه برای باز شدن صفحه پنهان توسعه‌دهنده — ۳ ثانیه (دستور مالک) */
const DEV_LONG_PRESS_MS = 3000;

/** صفحه درباره ما — شفاف درباره وضعیت نسخه و مسیر توسعه (بیلد 006) */
export default function AboutScreen() {
  /* بیلد 021 — Telemetry خودکار صفحه */
  useScreenTelemetry("/about");

  const router = useRouter();
  const [progress, setProgress] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  /** بخش ۴ بیلد 014 — نگه‌داشتن ۳ ثانیه‌ای روی نسخه → صفحه پنهان تنظیمات توسعه‌دهنده */
  function startLongPress() {
    if (timerRef.current) return;
    const started = Date.now();
    timerRef.current = setInterval(() => {
      const elapsed = Date.now() - started;
      if (elapsed >= DEV_LONG_PRESS_MS) {
        stopLongPress();
        router.push("/dev-settings");
        return;
      }
      setProgress(elapsed / DEV_LONG_PRESS_MS);
    }, 50);
  }

  function stopLongPress() {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setProgress(0);
  }

  return (
    <AppShell active="home" title="درباره ما">
      <View style={styles.brandCard}>
        <View style={styles.logoMark}>
          <Text style={styles.logoLetter}>N</Text>
          <View style={styles.logoDot} />
        </View>
        <Text style={styles.brandName}>نیروکار</Text>
        <Text style={styles.brandTagline}>بازار خدمات فنی و نصب</Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionBody}>
          نیروکار با رویکرد ماژولار و توسعه‌پذیر ساخته می‌شود تا در آینده نقش‌ها و دسته‌بندی‌های خدمات جدید، بدون
          بازنویسی ساختار اصلی به آن اضافه شوند. این نسخه، نسخه پیش‌انتشار محصول است و اپ موبایل در این فاز داده‌های
          خود را به‌صورت نمایشی (Sandbox) سمت کلاینت اجرا می‌کند؛ اتصال به بک‌اند مشترک وب در فاز Backend اضافه می‌شود.
        </Text>
      </View>

      <View style={styles.rowsCard}>
        {/* بخش ۴ بیلد 014 — نگه‌داشتن ۳ ثانیه روی شماره نسخه → تنظیمات توسعه‌دهنده */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="نسخه محصول — نگه‌داشتن برای تنظیمات توسعه‌دهنده"
          onPressIn={startLongPress}
          onPressOut={stopLongPress}
          onLongPress={() => router.push("/dev-settings")}
          delayLongPress={DEV_LONG_PRESS_MS}
        >
          <View style={styles.row}>
            <Text style={styles.rowLabel}>نسخه محصول (پیش‌انتشار)</Text>
            <Text style={styles.rowValue}>{APP_VERSION}</Text>
          </View>
          {progress > 0 ? (
            <View style={styles.devProgressTrack}>
              <View style={[styles.devProgressFill, { width: `${Math.round(progress * 100)}%` }]} />
            </View>
          ) : null}
        </Pressable>
        {ABOUT_ROWS.filter((row) => row.label !== "نسخه محصول (پیش‌انتشار)").map((row) => (
          <View key={row.label} style={styles.row}>
            <Text style={styles.rowLabel}>{row.label}</Text>
            <Text style={styles.rowValue}>{row.value}</Text>
          </View>
        ))}
      </View>

      <View style={styles.footerNote}>
        <Ionicons name="information-circle-outline" size={14} color={COLORS.textMuted} />
        <Text style={styles.footerNoteText}>این صفحه بخشی از نسخه پیش‌انتشار جاری است.</Text>
      </View>
    </AppShell>
  );
}

const styles = StyleSheet.create({
  brandCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xl,
    alignItems: "center",
    marginTop: SPACING.md,
  },
  logoMark: {
    width: 64,
    height: 64,
    borderRadius: RADII.xl,
    backgroundColor: COLORS.navy,
    alignItems: "center",
    justifyContent: "center",
  },
  logoLetter: { color: COLORS.white, fontSize: 26, fontWeight: "900" },
  logoDot: {
    position: "absolute",
    bottom: -3,
    left: -3,
    width: 16,
    height: 16,
    borderRadius: 999,
    backgroundColor: COLORS.teal,
    borderWidth: 2,
    borderColor: COLORS.white,
  },
  brandName: { marginTop: 12, fontSize: 20, fontWeight: "900", color: COLORS.navy },
  brandTagline: { marginTop: 2, fontSize: 12, color: COLORS.textSecondary },
  section: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    marginTop: SPACING.md,
  },
  sectionBody: { fontSize: 13, lineHeight: 26, color: COLORS.textSecondary, textAlign: "right" },
  rowsCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: "hidden",
    marginTop: SPACING.md,
  },
  row: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: SPACING.lg,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
    gap: SPACING.md,
  },
  rowLabel: { fontSize: 13, fontWeight: "800", color: COLORS.navy },
  rowValue: { fontSize: 12, color: COLORS.textSecondary, flexShrink: 1, textAlign: "left" },
  /* بیلد 014 — نوار پیشرفت نگه‌داشتن نسخه برای ورود به تنظیمات توسعه‌دهنده */
  devProgressTrack: {
    height: 3,
    backgroundColor: COLORS.slateLight,
    borderRadius: 999,
    marginHorizontal: SPACING.lg,
    marginBottom: 8,
    overflow: "hidden",
  },
  devProgressFill: { height: "100%", backgroundColor: COLORS.tealDark },
  footerNote: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.sm,
  },
  footerNoteText: { fontSize: 11, color: COLORS.textMuted },
});
