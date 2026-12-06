import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useEffect, useState } from "react";

import { AppShell } from "../src/ui";
import { COLORS, RADII, SPACING } from "../src/theme";
import { useScreenTelemetry } from "../src/hooks/use-screen-telemetry";
import { usePushOnboarding } from "../src/push-onboarding";
import { apiGet } from "../src/lib/api-client";
import {
  PUSH_CATEGORY_FA,
  PUSH_CATEGORY_HELP_FA,
  PUSH_LOCKED_CATEGORIES,
} from "@shared/push-core";
import { useRouter } from "expo-router";

/**
 * راهنمای اعلان موبایل — بیلد 028 (S9 سند مادر — همگام کامل با وب).
 * توضیح می‌دهد کاربر چه چیزی را می‌تواند خاموش/روشن کند + بنر وضعیت FCM.
 */

export default function NotifyGuideScreen() {
  useScreenTelemetry("/notify-guide");
  const router = useRouter();
  const { pushReady, pushReason } = usePushOnboarding();
  const [ready, setReady] = useState<boolean | null>(pushReady);
  const [reason, setReason] = useState<string | null>(pushReason);

  useEffect(() => {
    void (async () => {
      try {
        const data = await apiGet<{ ok: boolean; ready?: boolean; reason?: string }>("/api/push/status");
        setReady(Boolean(data.ready));
        setReason(data.reason ?? null);
      } catch {
        setReady(false);
      }
    })();
  }, []);

  return (
    <AppShell active="home" title="راهنمای اعلان">
      <View style={styles.card}>
        <View style={styles.cardHead}>
          <Ionicons name="notifications" size={20} color={COLORS.teal} />
          <Text style={styles.cardTitle}>اعلان‌های نیروکار چیست؟</Text>
        </View>
        <Text style={styles.cardBody}>
          نیروکار دو نوع اعلان دارد: «اعلان درون‌برنامه‌ای» که داخل خود اپ نشان داده می‌شود، و «اعلان فوری (پوش)»
          که حتی وقتی اپ باز نیست روی گوشی شما می‌رسد. هر دو را می‌توانید به‌تفکیک دسته روشن یا خاموش کنید.
        </Text>
        {ready === false ? (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>
              اعلان‌های فوری در این نصب فعال نیستند{reason ? ` — ${reason}` : ""}. اعلان‌های درون‌برنامه‌ای همچنان کار می‌کنند.
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.list}>
        {(Object.keys(PUSH_CATEGORY_FA) as Array<keyof typeof PUSH_CATEGORY_FA>).map((category) => {
          const locked = PUSH_LOCKED_CATEGORIES.includes(category);
          return (
            <View key={category} style={styles.item}>
              <View style={styles.itemHead}>
                <Text style={styles.itemTitle}>{PUSH_CATEGORY_FA[category]}</Text>
                <View style={[styles.badge, locked ? styles.badgeLock : styles.badgeOpen]}>
                  <Ionicons name={locked ? "lock-closed" : "toggle-outline"} size={10} color={locked ? COLORS.textSecondary : "#047857"} />
                  <Text style={[styles.badgeText, locked ? styles.badgeTextLock : styles.badgeTextOpen]}>
                    {locked ? "همیشه روشن" : "قابل خاموش‌کردن"}
                  </Text>
                </View>
              </View>
              <Text style={styles.itemBody}>{PUSH_CATEGORY_HELP_FA[category]}</Text>
            </View>
          );
        })}
      </View>

      <View style={styles.card}>
        <View style={styles.cardHead}>
          <Ionicons name="help-circle" size={20} color={COLORS.teal} />
          <Text style={styles.cardTitle}>کجا می‌توانم تغییر دهم؟</Text>
        </View>
        <Text style={styles.cardBody}>از منوی کشویی پنل، «تنظیمات اعلان‌ها» را انتخاب کنید.</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="رفتن به تنظیمات اعلان‌ها"
          onPress={() => router.push("/notify-settings")}
          style={({ pressed }) => [styles.cta, pressed && { opacity: 0.9 }]}
        >
          <Text style={styles.ctaText}>رفتن به تنظیمات اعلان‌ها</Text>
        </Pressable>
      </View>
    </AppShell>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: RADII.lg, borderWidth: 1, borderColor: "#e2e8f0", backgroundColor: "#fff", padding: SPACING.md },
  cardHead: { flexDirection: "row-reverse", alignItems: "center", gap: SPACING.xs },
  cardTitle: { fontSize: 14, fontWeight: "800", color: COLORS.textPrimary, flex: 1 },
  cardBody: { marginTop: SPACING.xs, fontSize: 12.5, lineHeight: 20, fontWeight: "600", color: COLORS.textSecondary, textAlign: "right" },
  banner: { marginTop: SPACING.xs, backgroundColor: "#fffbeb", borderColor: "#fde68a", borderWidth: 1, borderRadius: RADII.md, padding: SPACING.sm },
  bannerText: { fontSize: 11.5, fontWeight: "700", color: "#92400e", lineHeight: 18, textAlign: "right" },
  list: { gap: SPACING.xs, marginTop: SPACING.xs },
  item: { borderRadius: RADII.md, borderWidth: 1, borderColor: "#e2e8f0", backgroundColor: "#fff", padding: SPACING.sm },
  itemHead: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  itemTitle: { fontSize: 13.5, fontWeight: "800", color: COLORS.textPrimary },
  badge: { flexDirection: "row-reverse", alignItems: "center", gap: 3, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  badgeLock: { backgroundColor: "#f1f5f9" },
  badgeOpen: { backgroundColor: "#ecfdf5" },
  badgeText: { fontSize: 10, fontWeight: "800" },
  badgeTextLock: { color: COLORS.textSecondary },
  badgeTextOpen: { color: "#047857" },
  itemBody: { marginTop: 4, fontSize: 12, lineHeight: 18, fontWeight: "600", color: COLORS.textSecondary, textAlign: "right" },
  cta: {
    marginTop: SPACING.sm,
    minHeight: 46,
    borderRadius: RADII.md,
    backgroundColor: COLORS.teal,
    alignItems: "center",
    justifyContent: "center",
  },
  ctaText: { color: "#fff", fontSize: 13, fontWeight: "800" },
});
