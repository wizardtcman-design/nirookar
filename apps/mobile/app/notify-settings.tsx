import { Ionicons } from "@expo/vector-icons";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useCallback, useEffect, useState } from "react";

import { AppShell, SkeletonList } from "../src/ui";
import { COLORS, RADII, SPACING } from "../src/theme";
import { apiGet, apiPut, connectionErrorMessage } from "../src/lib/api-client";
import { useScreenTelemetry } from "../src/hooks/use-screen-telemetry";
import { usePushOnboarding } from "../src/push-onboarding";
import {
  PUSH_CATEGORY_FA,
  PUSH_CATEGORY_HELP_FA,
  PUSH_LOCKED_CATEGORIES,
  type PushCategory,
} from "@shared/push-core";

/**
 * تنظیمات اعلان‌ها موبایل — بیلد 028 (S9/S15 — همگام کامل با وب).
 * سوییچ پوش و اعلان درون‌برنامه‌ای برای هر دسته؛ SYSTEM و SECURITY قفل‌اند.
 * بدون google-services.json → بنر «اعلان‌های فوری در این نصب فعال نیستند».
 */

interface PreferenceRow {
  category: PushCategory;
  pushEnabled: boolean;
  inAppEnabled: boolean;
}

export default function NotifySettingsScreen() {
  useScreenTelemetry("/notify-settings");
  const { pushReady, pushReason, refreshStatus } = usePushOnboarding();
  const [rows, setRows] = useState<PreferenceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [prefData] = await Promise.all([
        apiGet<{ ok: boolean; preferences?: PreferenceRow[] }>("/api/push/preferences"),
        refreshStatus(),
      ]);
      setRows(prefData.preferences ?? []);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [refreshStatus]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggle(row: PreferenceRow, field: "pushEnabled" | "inAppEnabled") {
    const nextValue = !row[field];
    setRows((current) => current.map((item) => (item.category === row.category ? { ...item, [field]: nextValue } : item)));
    try {
      const data = await apiPut<{ ok: boolean; preferences?: PreferenceRow[]; error?: string }>("/api/push/preferences", {
        category: row.category,
        [field]: nextValue,
      });
      if (!data.ok) {
        void load();
        return;
      }
      if (data.preferences) setRows(data.preferences);
    } catch {
      void load();
    }
  }

  return (
    <AppShell active="home" title="تنظیمات اعلان‌ها">
      {!pushReady ? (
        <View style={styles.banner}>
          <Ionicons name="notifications-off-outline" size={16} color="#b45309" />
          <Text style={styles.bannerText}>
            اعلان‌های فوری در این نصب فعال نیستند{pushReason ? ` — ${pushReason}` : ""}. اعلان‌های درون‌برنامه‌ای همچنان کار می‌کنند.
          </Text>
        </View>
      ) : null}

      {loading ? (
        <SkeletonList rows={4} />
      ) : error ? (
        <View style={styles.errorCard}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : (
        <View style={styles.list}>
          {rows.map((row) => {
            const locked = PUSH_LOCKED_CATEGORIES.includes(row.category);
            return (
              <View key={row.category} style={styles.card}>
                <View style={styles.cardHead}>
                  <Text style={styles.cardTitle}>{PUSH_CATEGORY_FA[row.category]}</Text>
                  {locked ? (
                    <View style={styles.lockBadge}>
                      <Ionicons name="lock-closed" size={10} color={COLORS.textSecondary} />
                      <Text style={styles.lockText}>همیشه روشن</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.cardHint}>{PUSH_CATEGORY_HELP_FA[row.category]}</Text>
                <View style={styles.switchRow}>
                  <Text style={styles.switchLabel}>اعلان فوری (پوش)</Text>
                  <SwitchMini
                    on={row.pushEnabled}
                    disabled={locked}
                    onToggle={() => void toggle(row, "pushEnabled")}
                  />
                </View>
                <View style={styles.switchRow}>
                  <Text style={styles.switchLabel}>اعلان درون‌برنامه‌ای</Text>
                  <SwitchMini
                    on={row.inAppEnabled}
                    disabled={locked}
                    onToggle={() => void toggle(row, "inAppEnabled")}
                  />
                </View>
              </View>
            );
          })}
        </View>
      )}
    </AppShell>
  );
}

function SwitchMini({ on, disabled, onToggle }: { on: boolean; disabled?: boolean; onToggle: () => void }) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: on, disabled }}
      onPress={onToggle}
      disabled={disabled}
      style={[styles.switch, on ? styles.switchOn : styles.switchOff, disabled && { opacity: 0.6 }]}
    >
      <View style={[styles.knob, on ? styles.knobOn : styles.knobOff]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.xs,
    backgroundColor: "#fffbeb",
    borderColor: "#fde68a",
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.sm,
  },
  bannerText: { flex: 1, fontSize: 11.5, fontWeight: "700", color: "#92400e", lineHeight: 18 },
  errorCard: { borderRadius: RADII.lg, backgroundColor: "#fef2f2", padding: SPACING.lg },
  errorText: { color: "#b91c1c", fontSize: 12.5, fontWeight: "700", textAlign: "center" },
  list: { gap: SPACING.xs, marginTop: SPACING.xs },
  card: { borderRadius: RADII.md, borderWidth: 1, borderColor: "#e2e8f0", backgroundColor: "#fff", padding: SPACING.sm },
  cardHead: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  cardTitle: { fontSize: 13.5, fontWeight: "800", color: COLORS.textPrimary },
  lockBadge: { flexDirection: "row-reverse", alignItems: "center", gap: 3, backgroundColor: "#f1f5f9", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  lockText: { fontSize: 10, fontWeight: "800", color: COLORS.textSecondary },
  cardHint: { marginTop: 4, fontSize: 11.5, lineHeight: 18, fontWeight: "600", color: COLORS.textMuted },
  switchRow: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", marginTop: SPACING.xs },
  switchLabel: { fontSize: 12.5, fontWeight: "700", color: COLORS.textSecondary },
  switch: { width: 48, height: 28, borderRadius: 999, justifyContent: "center", paddingHorizontal: 3 },
  switchOn: { backgroundColor: COLORS.teal, alignItems: "flex-start" },
  switchOff: { backgroundColor: "#cbd5e1", alignItems: "flex-end" },
  knob: { width: 22, height: 22, borderRadius: 999, backgroundColor: "#fff" },
  knobOn: { marginLeft: 0 },
  knobOff: { marginRight: 0 },
});
