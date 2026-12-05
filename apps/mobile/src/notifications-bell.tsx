import { Ionicons } from "@expo/vector-icons";
import { Alert, Image, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useCallback, useEffect, useState } from "react";

import { apiGet, apiPost, connectionErrorMessage } from "./lib/api-client";
import { formatJalaliDateTime } from "./orders-shared";
import { trackEvent } from "./lib/telemetry";
import { COLORS, RADII, SPACING } from "./theme";
import { PrimaryButton, SkeletonList } from "./ui";

/**
 * زنگ اعلان‌های درون‌برنامه‌ای — بیلد 017، بازسازی کامل بیلد 021 (بخش ۴.۵ دستور مالک).
 *
 *  - نظرسنجی هر ۳۰ ثانیه (بخش ۴.۵) — فقط شمارنده؛ خطاها بی‌صدا.
 *  - اعلان‌ها شامل کارت‌های اعلان گروهی (Broadcast): عکس، عنوان، متن، لینک.
 *  - کلیک روی اعلان → POST /read + trackEvent(NOTIFICATION_OPENED) + باز کردن لینک
 *    (EXTERNAL → Linking.openURL با تأیید Alert؛ سفارش → دکمه راهنما).
 *  - pull-to-refresh در فهرست.
 */

export interface NotificationItem {
  id: string;
  type: string;
  typeLabel: string;
  emoji: string;
  title: string;
  body: string;
  relatedOrderId: string | null;
  /** ── بیلد 021 — اعلان گروهی ── */
  broadcastId: string | null;
  imageUrl: string | null;
  linkType: string;
  linkTarget: string | null;
  isRead: boolean;
  createdAt: string;
}

interface NotificationsResponse {
  ok: boolean;
  unreadCount: number;
  notifications: NotificationItem[];
}

/** فاصله نظرسنجی — ۳۰ ثانیه طبق دستور مالک بخش ۴.۵ */
const POLL_INTERVAL_MS = 30_000;

export function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  /** نظرسنجی سبک — فقط شمارنده؛ خطاها بی‌صدا (حلقه نباید قطع شود) */
  const poll = useCallback(async () => {
    try {
      const result = await apiGet<NotificationsResponse>("/api/notifications?unread=1&limit=30");
      setUnreadCount(result.unreadCount ?? 0);
      setItems(result.notifications ?? []);
    } catch {
      /* خطای شبکه در نظرسنجی بی‌صدا — بِج آخرین مقدار معتبر می‌ماند */
    }
  }, []);

  useEffect(() => {
    void poll();
    const timer = setInterval(() => void poll(), POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [poll]);

  /** باز شدن مودال — تازه‌خوانی صریح با وضعیت بارگذاری/خطای شفاف */
  const openList = useCallback(async () => {
    setOpen(true);
    setListLoading(true);
    setListError(null);
    try {
      const result = await apiGet<NotificationsResponse>("/api/notifications?unread=1&limit=30");
      setItems(result.notifications ?? []);
      setUnreadCount(result.unreadCount ?? 0);
    } catch (err) {
      setListError(connectionErrorMessage(err));
    } finally {
      setListLoading(false);
    }
  }, []);

  async function refreshList(): Promise<void> {
    setListLoading(true);
    try {
      const result = await apiGet<NotificationsResponse>("/api/notifications?unread=1&limit=30");
      setItems(result.notifications ?? []);
      setUnreadCount(result.unreadCount ?? 0);
      setListError(null);
    } catch (err) {
      setListError(connectionErrorMessage(err));
    } finally {
      setListLoading(false);
    }
  }

  async function markAllRead() {
    setMarkingAll(true);
    try {
      await apiPost("/api/notifications/read", { all: true });
      setItems([]);
      setUnreadCount(0);
    } catch (err) {
      setListError(connectionErrorMessage(err));
    } finally {
      setMarkingAll(false);
    }
  }

  /** کلیک اعلان — بیلد 021: read + track + لینک */
  async function handleOpen(item: NotificationItem): Promise<void> {
    try {
      if (!item.isRead) {
        await apiPost("/api/notifications/read", { ids: [item.id] });
        setItems((previous) => previous.map((entry) => (entry.id === item.id ? { ...entry, isRead: true } : entry)));
        setUnreadCount((previous) => Math.max(0, previous - 1));
      }
    } catch {
      /* خطای read بی‌صدا */
    }
    void trackEvent("NOTIFICATION_OPENED", { broadcastId: item.broadcastId ?? undefined });

    if (item.linkType === "EXTERNAL" && item.linkTarget) {
      Alert.alert("باز کردن لینک خارجی", item.linkTarget, [
        { text: "انصراف", style: "cancel" },
        {
          text: "باز کن",
          onPress: () => {
            Linking.openURL(item.linkTarget as string).catch(() =>
              Alert.alert("خطا", "باز کردن لینک ممکن نشد."),
            );
          },
        },
      ]);
    } else if (item.linkType !== "NONE" && item.linkTarget) {
      Alert.alert("اطلاع", "این مقصد در صفحه‌های مرتبط اپ باز می‌شود — از خانه به بخش مربوطه بروید.");
    } else if (item.relatedOrderId) {
      Alert.alert("اطلاع", "این اعلان مربوط به یک سفارش است — از تب «سفارش‌ها» پنل دنبال کنید.");
    }
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`اعلان‌ها${unreadCount > 0 ? ` — ${unreadCount} خوانده‌نشده` : ""}`}
        onPress={() => void openList()}
        hitSlop={6}
        style={({ pressed }) => [bellStyles.bellButton, pressed && { opacity: 0.85 }]}
      >
        <Ionicons name="notifications-outline" size={20} color={COLORS.navy} />
        {unreadCount > 0 ? (
          <View style={bellStyles.badge}>
            <Text style={bellStyles.badgeText}>{toPersianBadgeDigits(unreadCount)}</Text>
          </View>
        ) : null}
      </Pressable>

      <Modal visible={open} animationType="slide" transparent onRequestClose={() => setOpen(false)}>
        <View style={bellStyles.backdrop}>
          <View style={bellStyles.modalCard}>
            <View style={bellStyles.headerRow}>
              <Ionicons name="notifications" size={18} color={COLORS.navy} />
              <Text style={bellStyles.modalTitle}>اعلان‌ها</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="بستن اعلان‌ها"
                onPress={() => setOpen(false)}
                hitSlop={8}
                style={bellStyles.closeButton}
              >
                <Ionicons name="close" size={20} color={COLORS.textSecondary} />
              </Pressable>
            </View>

            {items.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="علامت‌گذاری همه اعلان‌ها به‌عنوان خوانده‌شده"
                onPress={() => void markAllRead()}
                disabled={markingAll}
                style={({ pressed }) => [bellStyles.markAllButton, pressed && { opacity: 0.85 }, markingAll && { opacity: 0.6 }]}
              >
                <Ionicons name="checkmark-done-outline" size={14} color={COLORS.tealDark} />
                <Text style={bellStyles.markAllText}>
                  {markingAll ? "در حال ثبت..." : "علامت‌گذاری همه به‌عنوان خوانده‌شده"}
                </Text>
              </Pressable>
            ) : null}

            {listLoading ? (
              <SkeletonList rows={2} />
            ) : listError ? (
              <View style={bellStyles.errorBox}>
                <Text style={bellStyles.errorText}>⚠️ {listError}</Text>
                <PrimaryButton label="تلاش مجدد" color={COLORS.teal} onPress={() => void refreshList()} />
              </View>
            ) : items.length === 0 ? (
              <View style={bellStyles.emptyBox}>
                <Ionicons name="notifications-off-outline" size={24} color={COLORS.textMuted} />
                <Text style={bellStyles.emptyText}>اعلان خوانده‌نشده‌ای ندارید</Text>
                <PrimaryButton label="بررسی دوباره" color={COLORS.teal} onPress={() => void refreshList()} />
              </View>
            ) : (
              <ScrollView style={bellStyles.listScroll} showsVerticalScrollIndicator={false}>
                {items.map((item) => (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    onPress={() => void handleOpen(item)}
                    style={({ pressed }) => [bellStyles.itemRow, pressed && { opacity: 0.85 }]}
                  >
                    <View style={bellStyles.itemIconWrap}>
                      <Text style={bellStyles.itemEmoji}>{item.emoji || "🔔"}</Text>
                      {!item.isRead ? <View style={bellStyles.unreadDot} /> : null}
                    </View>
                    <View style={bellStyles.itemBody}>
                      <Text style={bellStyles.itemTitle}>{item.title || item.typeLabel}</Text>
                      <Text style={bellStyles.itemText}>{item.body}</Text>
                      {/* بیلد 021 — عکس اعلان گروهی */}
                      {item.imageUrl ? (
                        <Image
                          source={{ uri: item.imageUrl }}
                          style={bellStyles.itemImage}
                          resizeMode="cover"
                          accessibilityLabel="عکس اعلان"
                        />
                      ) : null}
                      <View style={bellStyles.itemMetaRow}>
                        <Text style={bellStyles.itemDate}>{formatJalaliDateTime(item.createdAt)}</Text>
                        {item.linkType !== "NONE" && item.linkTarget ? (
                          <Text style={bellStyles.itemOrderLink}>باز کردن لینک ↗</Text>
                        ) : item.relatedOrderId ? (
                          <Text style={bellStyles.itemOrderLink}>مشاهده در سفارش‌های من</Text>
                        ) : null}
                      </View>
                    </View>
                  </Pressable>
                ))}
                <Text style={bellStyles.listFooterNote}>
                  💡 برای دریافت اعلان‌های جدید، صفحه را با کشیدن پایین تازه‌سازی کنید — نظرسنجی خودکار هر ۳۰ ثانیه انجام می‌شود.
                </Text>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </>
  );
}

/** ارقام فارسی برای بِج — بدون وابستگی به locale سیستم */
function toPersianBadgeDigits(value: number): string {
  return String(value).replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
}

const bellStyles = StyleSheet.create({
  bellButton: {
    width: 44,
    height: 44,
    borderRadius: 999,
    backgroundColor: COLORS.slateLight,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: -2,
    left: -2,
    minWidth: 18,
    height: 18,
    borderRadius: 999,
    backgroundColor: COLORS.danger,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
    borderWidth: 2,
    borderColor: COLORS.white,
  },
  badgeText: { fontSize: 9, fontWeight: "900", color: "#ffffff" },

  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.5)", justifyContent: "flex-end" },
  modalCard: {
    backgroundColor: COLORS.white,
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    padding: SPACING.lg,
    gap: SPACING.sm + 2,
    maxHeight: "80%",
  },
  headerRow: { flexDirection: "row-reverse", alignItems: "center", gap: SPACING.sm },
  modalTitle: { flex: 1, fontSize: 14, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: 999,
    backgroundColor: COLORS.slateLight,
    alignItems: "center",
    justifyContent: "center",
  },
  markAllButton: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: "#a7f3d0",
    backgroundColor: "#ecfdf5",
    paddingVertical: 8,
  },
  markAllText: { fontSize: 11.5, fontWeight: "900", color: COLORS.tealDark },
  listScroll: { maxHeight: 440 },
  itemRow: {
    flexDirection: "row-reverse",
    gap: SPACING.sm + 2,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingVertical: SPACING.sm + 2,
  },
  itemIconWrap: { width: 40, height: 40, borderRadius: 999, backgroundColor: COLORS.slateLight, alignItems: "center", justifyContent: "center" },
  itemEmoji: { fontSize: 17 },
  unreadDot: {
    position: "absolute",
    top: 0,
    left: 0,
    width: 10,
    height: 10,
    borderRadius: 999,
    backgroundColor: COLORS.danger,
    borderWidth: 2,
    borderColor: COLORS.white,
  },
  itemBody: { flex: 1, minWidth: 0, gap: 3 },
  itemTitle: { fontSize: 12.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  itemText: { fontSize: 11.5, lineHeight: 19, color: COLORS.textSecondary, textAlign: "right" },
  itemImage: {
    width: "100%",
    height: 130,
    borderRadius: RADII.md,
    marginTop: 4,
  },
  itemMetaRow: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: SPACING.sm },
  itemDate: { fontSize: 10, color: COLORS.textMuted },
  itemOrderLink: { fontSize: 10, fontWeight: "800", color: COLORS.tealDark },
  listFooterNote: { fontSize: 10.5, lineHeight: 18, color: COLORS.textMuted, textAlign: "right", paddingVertical: SPACING.sm },
  emptyBox: { alignItems: "center", gap: 8, paddingVertical: SPACING.xl },
  emptyText: { fontSize: 12, fontWeight: "800", color: COLORS.textMuted },
  errorBox: { gap: SPACING.sm },
  errorText: { fontSize: 12, lineHeight: 20, fontWeight: "800", color: COLORS.danger, textAlign: "right" },
});
