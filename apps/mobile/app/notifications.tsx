import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useCallback, useEffect, useState } from "react";

import { AppShell, PrimaryButton, SkeletonList } from "../src/ui";
import { COLORS, RADII, SPACING } from "../src/theme";
import { apiGet, apiPost, connectionErrorMessage } from "../src/lib/api-client";
import { useScreenTelemetry } from "../src/hooks/use-screen-telemetry";
import { formatJalaliDateTime } from "../src/orders-shared";
import { PUSH_CATEGORY_FA, type PushCategory } from "@shared/push-core";
import { toPersianDigits } from "@shared/installer-catalog";

/**
 * مرکز اعلان‌ها موبایل — بیلد 028 (S10 سند مادر — همگام کامل با وب).
 *
 * - فیلتر دسته (همه | سفارش | چت | تبلیغات | سیستم | حمل | امنیت)
 * - دکمهٔ «همه خوانده شد»، حذف تکی و گروهی
 * - هر اعلان: عنوان، بدنه، تاریخ شمسی، آیکون دسته، وضعیت خوانده‌شده
 * - کلیک → علامت خوانده‌شده + مسیریابی دیپ‌لینک nirookar://
 */

interface NotificationRow {
  id: string;
  type: string;
  typeLabel: string;
  emoji: string;
  title: string;
  body: string;
  relatedOrderId: string | null;
  broadcastId: string | null;
  imageUrl: string | null;
  linkType: string;
  linkTarget: string | null;
  category: string;
  deepLink: string | null;
  pushStatus: string;
  isRead: boolean;
  createdAt: string;
}

const CATEGORY_FILTERS: Array<{ id: string; label: string }> = [
  { id: "ALL", label: "همه" },
  { id: "ORDER", label: "سفارش" },
  { id: "CHAT", label: "چت" },
  { id: "PROMO", label: "تبلیغات" },
  { id: "SYSTEM", label: "سیستم" },
  { id: "TRANSPORT", label: "حمل" },
  { id: "SECURITY", label: "امنیت" },
];

const PAGE_SIZE = 30;

/** دیپ‌لینک nirookar:// به مسیر اکسپو — هم‌ساخت push-client (S10) */
function deepLinkToRoute(deepLink: string): { pathname: string; params?: Record<string, string> } | null {
  const match = /^nirookar:\/\/([^/?#]+)(?:\/([^/?#]+)(?:\/([^/?#]+))?)?/.exec(String(deepLink ?? ""));
  if (!match) return null;
  const [, top, second] = match;
  if (top === "order") return { pathname: "/panel", params: { tab: "orders" } };
  if (top === "chat") return { pathname: "/panel", params: { tab: "chat" } };
  if (top === "product") return second ? { pathname: "/product", params: { id: second } } : { pathname: "/panel", params: { tab: "market" } };
  if (top === "shop") return { pathname: "/shop-profile", params: { id: second } };
  if (top === "post") return { pathname: "/panel", params: { tab: "posts" } };
  if (top === "notification") return null;
  if (top === "wallet") return { pathname: "/panel", params: { tab: "wallet" } };
  return { pathname: "/notifications" };
}

export default function NotificationCenterScreen() {
  useScreenTelemetry("/notifications");
  const router = useRouter();
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [category, setCategory] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [selectMode, setSelectMode] = useState(false);

  const load = useCallback(async (filter: string) => {
    setLoading(true);
    setError(null);
    try {
      const query = filter === "ALL" ? "" : `&category=${filter}`;
      const data = await apiGet<{ ok: boolean; notifications?: NotificationRow[]; unreadCount?: number; error?: string }>(
        `/api/notifications?limit=${PAGE_SIZE}${query}`,
      );
      if (!data.ok) throw new Error(data.error ?? "خطا در دریافت اعلان‌ها");
      setItems(data.notifications ?? []);
      setUnreadCount(data.unreadCount ?? 0);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(category);
  }, [category, load]);

  async function markAllRead() {
    try {
      await apiPost("/api/notifications/read", { all: true });
      setItems((current) => current.map((item) => ({ ...item, isRead: true })));
      setUnreadCount(0);
    } catch {
      /* بی‌صدا */
    }
  }

  async function deleteSelected() {
    const ids = [...selected];
    if (ids.length === 0) return;
    try {
      const data = await apiPost<{ ok: boolean; unreadCount?: number }>("/api/notifications/delete", { ids });
      setItems((current) => current.filter((item) => !selected.has(item.id)));
      setUnreadCount(data.unreadCount ?? 0);
      setSelected(new Set());
      setSelectMode(false);
    } catch {
      /* بی‌صدا */
    }
  }

  function openNotification(item: NotificationRow) {
    if (!item.isRead) {
      void apiPost("/api/notifications/read", { ids: [item.id] }).catch(() => undefined);
      setItems((current) => current.map((row) => (row.id === item.id ? { ...row, isRead: true } : row)));
      setUnreadCount((count) => Math.max(0, count - 1));
    }
    if (item.deepLink && item.deepLink.startsWith("nirookar://")) {
      const route = deepLinkToRoute(item.deepLink);
      if (route) {
        router.push({ pathname: route.pathname, params: route.params as never });
        return;
      }
    }
    if (item.linkType === "EXTERNAL" && item.linkTarget) {
      void import("react-native").then(({ Alert, Linking }) => {
        Alert.alert("خروج از برنامه", "این پیوند به سایت بیرونی اشاره دارد. ادامه می‌دهید؟", [
          { text: "انصراف", style: "cancel" },
          { text: "ادامه", onPress: () => void Linking.openURL(item.linkTarget ?? "").catch(() => undefined) },
        ]);
      }).catch(() => undefined);
    }
  }

  function toggleSelect(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <AppShell active="home" title="اعلان‌ها">
      {/* فیلتر دسته */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
        {CATEGORY_FILTERS.map((filter) => (
          <Pressable
            key={filter.id}
            accessibilityRole="button"
            accessibilityLabel={`فیلتر ${filter.label}`}
            onPress={() => setCategory(filter.id)}
            style={({ pressed }) => [
              styles.filterChip,
              category === filter.id ? styles.filterChipActive : null,
              pressed && { opacity: 0.9 },
            ]}
          >
            <Text style={[styles.filterText, category === filter.id ? styles.filterTextActive : null]}>{filter.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* نوار عملیات */}
      <View style={styles.actionRow}>
        <Pressable accessibilityRole="button" accessibilityLabel="همه خوانده شد" onPress={() => void markAllRead()} style={({ pressed }) => [styles.actionButton, pressed && { opacity: 0.9 }]}>
          <Ionicons name="checkmark-done" size={15} color={COLORS.tealDark} />
          <Text style={styles.actionText}>همه خوانده شد</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={selectMode ? "لغو انتخاب" : "انتخاب برای حذف"}
          onPress={() => {
            setSelectMode((mode) => !mode);
            setSelected(new Set());
          }}
          style={({ pressed }) => [styles.actionButton, selectMode ? styles.actionButtonActive : null, pressed && { opacity: 0.9 }]}
        >
          <Text style={[styles.actionText, selectMode ? styles.actionTextActive : null]}>
            {selectMode ? "لغو انتخاب" : "انتخاب برای حذف"}
          </Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="تازه‌سازی" onPress={() => void load(category)} style={({ pressed }) => [styles.actionButton, pressed && { opacity: 0.9 }]}>
          <Ionicons name="refresh" size={15} color={COLORS.textSecondary} />
        </Pressable>
      </View>

      {selectMode && selected.size > 0 ? (
        <PrimaryButton label={`حذف ${toPersianDigits(selected.size)} اعلان انتخاب‌شده`} color={COLORS.coral} onPress={() => void deleteSelected()} />
      ) : null}

      {loading ? (
        <SkeletonList rows={5} />
      ) : error ? (
        <View style={styles.errorCard}>
          <Text style={styles.errorText}>{error}</Text>
          <PrimaryButton label="تلاش دوباره" onPress={() => void load(category)} />
        </View>
      ) : items.length === 0 ? (
        <View style={styles.emptyCard}>
          <Ionicons name="notifications-off-outline" size={34} color="#cbd5e1" />
          <Text style={styles.emptyTitle}>اعلانی در این دسته نیست</Text>
          <Text style={styles.emptyHint}>اعلان‌های سفارش‌ها و گفتگوها اینجا ظاهر می‌شوند.</Text>
        </View>
      ) : (
        <View style={styles.list}>
          {items.map((item) => (
            <View
              key={item.id}
              style={[styles.row, item.isRead ? styles.rowRead : styles.rowUnread]}
            >
              {selectMode ? (
                <Pressable accessibilityRole="checkbox" accessibilityLabel={`انتخاب ${item.title}`} onPress={() => toggleSelect(item.id)} style={styles.checkbox}>
                  {selected.has(item.id) ? <Ionicons name="checkmark" size={14} color="#fff" /> : null}
                </Pressable>
              ) : (
                <Text style={styles.rowEmoji}>{item.emoji}</Text>
              )}
              <Pressable accessibilityRole="button" style={styles.rowBody} onPress={() => openNotification(item)}>
                <Text style={[styles.rowTitle, item.isRead ? null : styles.rowTitleUnread]} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.rowBodyText} numberOfLines={2}>
                  {item.body}
                </Text>
                <Text style={styles.rowMeta}>
                  {PUSH_CATEGORY_FA[item.category as PushCategory] ?? "سیستم"} • {formatJalaliDateTime(item.createdAt)}
                  {item.pushStatus === "SENT" ? " • پوش ارسال شد" : item.pushStatus === "FAILED" ? " • پوش ناموفق" : ""}
                </Text>
              </Pressable>
              {!item.isRead ? <View style={styles.unreadDot} /> : null}
            </View>
          ))}
        </View>
      )}

      <Text style={styles.unreadHint}>تعداد خوانده‌نشده: {toPersianDigits(unreadCount)}</Text>
    </AppShell>
  );
}

const styles = StyleSheet.create({
  filterRow: { gap: SPACING.xs, paddingVertical: SPACING.xs },
  filterChip: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  filterChipActive: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  filterText: { fontSize: 12, fontWeight: "700", color: COLORS.textSecondary },
  filterTextActive: { color: "#fff" },
  actionRow: { flexDirection: "row-reverse", gap: SPACING.xs, marginTop: SPACING.xs },
  actionButton: {
    flex: 1,
    minHeight: 40,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    backgroundColor: "#fff",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  actionButtonActive: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  actionText: { fontSize: 11.5, fontWeight: "800", color: COLORS.textSecondary },
  actionTextActive: { color: "#fff" },
  list: { gap: SPACING.xs, marginTop: SPACING.xs },
  row: { borderRadius: RADII.md, borderWidth: 1, padding: SPACING.sm, flexDirection: "row", gap: SPACING.xs, alignItems: "flex-start" },
  rowRead: { borderColor: "#e2e8f0", backgroundColor: "#fff" },
  rowUnread: { borderColor: "rgba(20, 184, 166, 0.4)", backgroundColor: "rgba(20, 184, 166, 0.05)" },
  rowEmoji: { fontSize: 17, marginTop: 2 },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: COLORS.teal,
    backgroundColor: "rgba(20,184,166,0.12)",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  rowBody: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 13, fontWeight: "700", color: COLORS.textSecondary },
  rowTitleUnread: { fontWeight: "800", color: COLORS.textPrimary },
  rowBodyText: { marginTop: 2, fontSize: 12, lineHeight: 18, fontWeight: "600", color: COLORS.textSecondary },
  rowMeta: { marginTop: 4, fontSize: 10, fontWeight: "700", color: "#94a3b8" },
  unreadDot: { width: 8, height: 8, borderRadius: 999, backgroundColor: COLORS.coral, marginTop: 6 },
  emptyCard: { borderRadius: RADII.lg, borderWidth: 1, borderStyle: "dashed", borderColor: "#cbd5e1", backgroundColor: "#fff", padding: SPACING.xl, alignItems: "center" },
  emptyTitle: { marginTop: SPACING.xs, fontSize: 13.5, fontWeight: "800", color: COLORS.textSecondary },
  emptyHint: { marginTop: 4, fontSize: 12, fontWeight: "600", color: "#94a3b8", textAlign: "center" },
  errorCard: { borderRadius: RADII.lg, backgroundColor: "#fef2f2", padding: SPACING.lg, gap: SPACING.sm },
  errorText: { color: "#b91c1c", fontSize: 12.5, fontWeight: "700", textAlign: "center" },
  unreadHint: { marginTop: SPACING.sm, textAlign: "center", fontSize: 11, fontWeight: "700", color: "#94a3b8" },
});
