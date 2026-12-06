/**
 * بیلد 026 — منوی کشویی (Drawer) پنل‌های موبایل — همگام کامل با وب.
 * یک رجیستری (NAV_REGISTRY از هسته مشترک)، دو رندر؛ عرض حداکثر ۳۶۰px،
 * بستن با backdrop و دکمه بازگشت، بج‌های گفتگو/اعلان/شکایت باز،
 * نوار پایین دست‌نخورده می‌ماند — منو افزودنی است نه جایگزین.
 */

import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";

import { COLORS, RADII, SPACING } from "./theme";
import { useSession } from "./session";
import { emitPanelTab } from "./panel-events";
import { NAV_REGISTRY, type DashboardType, type NavItem } from "@shared/auth-core";
import { toPersianDigits } from "@shared/installer-catalog";
import { apiGet } from "./lib/api-client";

interface PanelDrawerMobileProps {
  dashboardType: DashboardType;
  displayName: string;
  roleLabel: string;
  /** فراخوانی هنگام بستن */
  onClose: () => void;
  visible: boolean;
}

interface DrawerBadges {
  unreadMessages: number;
  unreadNotifications: number;
  openComplaints: number;
}

/** برچسب فارسی دسته‌ها — یکسان با وب */
const CATEGORY_LABELS: Record<string, string> = {
  account: "حساب من",
  orders: "سفارش‌ها و درخواست‌ها",
  finance: "مالی و کیف پول",
  communications: "ارتباطات و اعلان‌ها",
  ads: "تبلیغات من",
  inventory: "انبار",
  ratings: "امتیازها",
  complaints: "شکایات و پشتیبانی",
  legal: "قوانین و حریم خصوصی",
  about: "درباره و نسخه",
  logout: "خروج",
};

/** بج هر آیتم — منطق یکسان با وب */
function badgeValueFor(item: NavItem, badges: DrawerBadges): number {
  switch (item.badgeKey) {
    case "unreadMessages":
      return badges.unreadMessages;
    case "unreadNotifications":
      return badges.unreadNotifications;
    case "openComplaints":
      return badges.openComplaints;
    default:
      return 0;
  }
}

export function PanelDrawerMobile({ dashboardType, displayName, roleLabel, onClose, visible }: PanelDrawerMobileProps) {
  const router = useRouter();
  const { logout } = useSession();
  const [complaintsEnabled, setComplaintsEnabled] = useState(true);
  const [badges, setBadges] = useState<DrawerBadges>({ unreadMessages: 0, unreadNotifications: 0, openComplaints: 0 });

  // پرچم شکایات + بج‌ها — یک‌بار در هر باز شدن
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    void (async () => {
      const [config, notifications, threads, complaints] = await Promise.allSettled([
        apiGet<{ ok: boolean; complaintsEnabled?: boolean }>("/api/platform/config"),
        apiGet<{ ok: boolean; unreadCount?: number }>("/api/notifications?limit=1"),
        apiGet<{ ok: boolean; totalUnread?: number }>("/api/chat/threads"),
        apiGet<{ ok: boolean; complaints?: { status: string }[] }>("/api/complaints/me"),
      ]);
      if (cancelled) return;
      if (config.status === "fulfilled" && config.value?.ok) {
        setComplaintsEnabled(config.value.complaintsEnabled !== false);
      }
      const next: DrawerBadges = { unreadMessages: 0, unreadNotifications: 0, openComplaints: 0 };
      if (notifications.status === "fulfilled" && notifications.value?.ok) {
        next.unreadNotifications = Number(notifications.value.unreadCount ?? 0);
      }
      if (threads.status === "fulfilled" && threads.value?.ok) {
        next.unreadMessages = Number(threads.value.totalUnread ?? 0);
      }
      if (complaints.status === "fulfilled" && complaints.value?.ok) {
        const items = Array.isArray(complaints.value.complaints) ? complaints.value.complaints : [];
        next.openComplaints = items.filter(
          (item) =>
            !["RESOLVED_REJECTED", "RESOLVED_REFUND", "RESOLVED_PARTIAL", "RESOLVED_PENALTY", "CLOSED"].includes(
              item.status ?? "",
            ),
        ).length;
      }
      setBadges(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [visible]);

  function handleItem(route: string) {
    onClose();
    const [path, query] = route.split("?");
    const tab = new URLSearchParams(query ?? "").get("tab");

    if (path === "logout") {
      void logout().finally(() => router.replace("/login"));
      return;
    }

    // صفحات قانونی
    if (path.startsWith("legal/")) {
      router.push({ pathname: "/legal", params: { slug: path.slice("legal/".length) } });
      return;
    }

    // درباره و وضعیت
    if (path === "about") {
      router.push("/about");
      return;
    }
    if (path === "status") {
      router.push("/status");
      return;
    }

    // ── بیلد 028 — تبلیغات، مرکز اعلان، تنظیمات/راهنمای اعلان، پیام مستقیم، تبلیغ در نیروکار ──
    if (path === "ads-center") {
      router.push({ pathname: "/ads-center", params: { tab: tab ?? "buy" } });
      return;
    }
    if (path === "notifications") {
      router.push("/notifications");
      return;
    }
    if (path === "notify-settings") {
      router.push("/notify-settings");
      return;
    }
    if (path === "notify-guide") {
      router.push("/notify-guide");
      return;
    }
    if (path === "merchant-push") {
      router.push("/merchant-push");
      return;
    }
    if (path === "advertise") {
      router.push("/advertise");
      return;
    }

    // بخش‌های پنل — رویداد سراسری به داشبورد فعال (همگام با وب)
    if (tab) {
      emitPanelTab(tab);
    }
  }

  const categories = NAV_REGISTRY[dashboardType] ?? [];

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable accessibilityRole="button" style={styles.backdropTouch} onPress={onClose} />
        <View style={styles.panel}>
          {/* سربرگ منو */}
          <View style={styles.header}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{(displayName || "ن").slice(0, 1)}</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.name} numberOfLines={1}>{displayName}</Text>
              <Text style={styles.role}>{roleLabel}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="بستن منو" onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={22} color={COLORS.textSecondary} />
            </Pressable>
          </View>

          <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.list}>
            {categories.map((category) => {
              const items = category.items.filter(
                (item) =>
                  (category.id !== "complaints" || complaintsEnabled) &&
                  (!item.capability || item.capability === "inventory"),
              );
              if (category.id !== "logout" && items.length === 0) return null;
              const isLogout = category.id === "logout";
              return (
                <View key={category.id} style={styles.category}>
                  <Text style={[styles.categoryLabel, isLogout && styles.categoryLabelLogout]}>
                    {isLogout ? "خروج" : CATEGORY_LABELS[category.id] ?? category.id}
                  </Text>
                  {items.map((item) => {
                    const badge = badgeValueFor(item, badges);
                    return (
                      <Pressable
                        key={item.id}
                        accessibilityRole="button"
                        onPress={() => handleItem(item.route)}
                        style={({ pressed }) => [styles.item, pressed && { opacity: 0.7 }, isLogout && styles.itemLogout]}
                      >
                        <Text style={styles.itemIcon}>{item.icon}</Text>
                        <Text style={[styles.itemLabel, isLogout && styles.itemLabelLogout]} numberOfLines={1}>
                          {item.labelFa}
                        </Text>
                        {badge > 0 ? (
                          <View style={styles.badge}>
                            <Text style={styles.badgeText}>{toPersianDigits(badge)}</Text>
                          </View>
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const DRAWER_WIDTH = 360;

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.4)",
    flexDirection: "row-reverse",
  },
  backdropTouch: { flex: 1 },
  panel: {
    width: DRAWER_WIDTH,
    maxWidth: "100%",
    backgroundColor: COLORS.white,
    paddingTop: SPACING.lg,
    borderTopLeftRadius: RADII.lg,
    borderBottomLeftRadius: RADII.lg,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.md,
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 999,
    backgroundColor: COLORS.slateLight,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontSize: 15, fontWeight: "900", color: COLORS.navy },
  name: { fontSize: 13.5, fontWeight: "900", color: COLORS.navy },
  role: { marginTop: 2, fontSize: 11, color: COLORS.textSecondary },
  list: { paddingVertical: SPACING.md, gap: 2 },
  category: { marginBottom: 6 },
  categoryLabel: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: 6,
    fontSize: 10.5,
    fontWeight: "800",
    color: COLORS.textMuted,
    textAlign: "right",
  },
  categoryLabelLogout: { color: COLORS.danger },
  item: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.md,
    paddingHorizontal: SPACING.lg,
    paddingVertical: 10,
  },
  itemLogout: { backgroundColor: "#fff5f5" },
  itemIcon: { fontSize: 15, width: 24, textAlign: "center" },
  itemLabel: { flex: 1, fontSize: 13, fontWeight: "700", color: COLORS.text, textAlign: "right" },
  itemLabelLogout: { color: COLORS.danger },
  badge: {
    backgroundColor: "#ef4444",
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
    minWidth: 20,
    alignItems: "center",
  },
  badgeText: { fontSize: 10, fontWeight: "900", color: "#ffffff" },
});
