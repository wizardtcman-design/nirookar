import { Ionicons } from "@expo/vector-icons";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useCallback, useEffect, useState, type ComponentProps } from "react";

import { HonestNotice, PrimaryButton, SkeletonList, StatusChip, type ProfileStatus } from "./ui";
import { COLORS, RADII, SPACING } from "./theme";
import { ChatThreadsSection, useChatUnreadCount } from "./chat";
import { ShopCategoryCardMobile } from "./shop-category-card";
import { apiGet, apiPost, connectionErrorMessage } from "./lib/api-client";
import { toPersianDigits } from "@shared/installer-catalog";
import { getTradeLabel } from "@shared/trades";
import type { RegisteredUser } from "./session";

/**
 * پنل فروشگاه موبایل — بیلد 014 (دستور مالک): ۶ تب هم‌تراز با نسخه وب،
 * همه با API واقعی (endpointهای /api/shop/* با RBAC سمت سرور):
 *
 *  ۱) پروفایل فروشگاه — نام، روزشمار عضویت، وضعیت احراز هویت، کارت تکمیل مدارک
 *     (کد پستی ۱۰ رقمی، شبا Mod-97، آدرس محرمانه، لوگو)
 *  ۲) نصاب‌های وابسته من — GET /api/shop/installers
 *  ۳) درخواست‌های اتصال — GET /api/shop/affiliation-requests + تأیید/رد
 *  ۴) ویترین فروشگاه — پیش‌نمایش عمومی
 *  ۵) محصولات فروشگاه — صادقانه: 🚧 در گام ۹ فعال می‌شود
 *  ۶) کیف پول و تسویه — صادقانه: 🚧 در گام ۹ (کیف پول دفتری) فعال می‌شود
 */

type IoniconName = ComponentProps<typeof Ionicons>["name"];

type ShopPanelTab = "profile" | "installers" | "requests" | "showcase" | "products" | "chat" | "wallet";

const SHOP_TABS: readonly { key: ShopPanelTab; label: string; icon: IoniconName }[] = [
  { key: "profile", label: "پروفایل فروشگاه", icon: "storefront-outline" },
  { key: "installers", label: "نصاب‌های وابسته", icon: "people-outline" },
  { key: "requests", label: "درخواست‌های اتصال", icon: "clipboard-outline" },
  { key: "showcase", label: "ویترین فروشگاه", icon: "eye-outline" },
  { key: "products", label: "محصولات", icon: "cube-outline" },
  { key: "chat", label: "گفتگوهای من", icon: "chatbubbles-outline" },
  { key: "wallet", label: "کیف پول", icon: "wallet-outline" },
] as const;

interface ShopProfileData {
  id: string;
  shopName: string;
  ownerName: string;
  nationalId: string;
  phone: string;
  contactPhone: string;
  postalCode: string | null;
  address: string | null;
  sheba: string | null;
  logoUrl: string | null;
  nationalCardUrl: string | null;
  status: string;
  /** بیلد ۰۱۸ — دسته فروشگاه (فروشگاه مکمل هر شغل) */
  categoryCode?: string;
  contractSignedAt: string | null;
  verifiedByName: string | null;
}

interface ShopOverviewData {
  profile: ShopProfileData;
  membership: { memberSinceText: string; memberSinceJalali: string; days: number };
  counters: { affiliatedInstallers: number; pendingAffiliationRequests: number };
}

interface AffiliatedInstallerData {
  id: string;
  fullName: string;
  mainTrade: string | null;
  mainTradeLabel: string | null;
  trustScore: number;
  trustLabel: string;
  rating: number;
  completedJobs: number;
  collateralVerified: boolean;
  status: string;
  memberSinceText: string;
}

interface AffiliationRequestData {
  id: string;
  installerName: string;
  installerMainTrade: string | null;
  installerStatus: string;
  installerCollateralVerified: boolean;
  status: "PENDING" | "APPROVED" | "REJECTED";
  createdAt: string;
  decidedByName: string | null;
}

export function ShopDashboard({ user, initialTab, onTabChange }: { user: RegisteredUser; initialTab?: ShopPanelTab; onTabChange?: (tab: ShopPanelTab) => void }) {
  // بیلد ۰۱۹ — از نوار پایین نقش‌محور با پارامتر باز می‌شود
  const [activeTab, setActiveTab] = useState<ShopPanelTab>(initialTab ?? "profile");
  useEffect(() => {
    onTabChange?.(activeTab);
  }, [activeTab, onTabChange]);
  const chatUnread = useChatUnreadCount(20);

  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabBar}>
        {SHOP_TABS.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => setActiveTab(tab.key)}
              style={({ pressed }) => [
                styles.tabPill,
                active && styles.tabPillActive,
                pressed && { opacity: 0.9 },
              ]}
            >
              <Ionicons name={tab.icon} size={13} color={active ? "#ffffff" : COLORS.textSecondary} />
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{tab.label}</Text>
              {tab.key === "chat" && chatUnread > 0 ? (
                <View style={styles.tabBadge}>
                  <Text style={styles.tabBadgeText}>{chatUnread}</Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>

      {activeTab === "profile" ? <ProfileTab user={user} /> : null}
      {activeTab === "installers" ? <AffiliatedTab /> : null}
      {activeTab === "requests" ? <RequestsTab onDecided={() => undefined} /> : null}
      {activeTab === "showcase" ? <ShowcasePreviewTab /> : null}
      {activeTab === "products" ? (
        <HonestNotice
          title="محصولات فروشگاه"
          body="🏪 در بیلد ۰۲۲: ویترین محصولات با سبد خرید، تخفیف، و مدیریت موجودی — مدیریت کامل کسب‌وکار فروشگاه مشابه باسلام — طبق نقشه راه، هیچ دکمه جعلی‌ای در این بخش قرار نمی‌گیرد."
        />
      ) : null}
      {/* بیلد ۰۱۸ — تب گفتگوهای من (چت امن) */}
      {activeTab === "chat" ? (
        <View style={styles.sectionCard}>
          <ChatThreadsSection roleLabel="فروشگاه" />
        </View>
      ) : null}
      {activeTab === "wallet" ? (
        <HonestNotice
          title="کیف پول و تسویه فروشگاه"
          body="💰 در بیلد ۰۲۱: کیف پول یکپارچه هر ۳ نقش (مشتری، نصاب، فروشگاه) + تسویه شبا + لینک معرف ۳۰ روزه — تسویه فروش‌ها با شماره شبای ثبت‌شده در پرونده شما انجام خواهد شد."
        />
      ) : null}
    </>
  );
}

/* ─────────── تب ۱: پروفایل فروشگاه ─────────── */

function ProfileTab({ user }: { user: RegisteredUser }) {
  const [overview, setOverview] = useState<ShopOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiGet<{ ok: boolean } & ShopOverviewData>("/api/shop/me");
      setOverview(data);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <SkeletonList rows={2} />;
  if (error) {
    return <ErrorBox message={error} onRetry={() => void load()} busy={loading} />;
  }
  if (!overview) return null;

  const profile = overview.profile;
  const status = profile.status as ProfileStatus;

  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionHeaderRow}>
        <Ionicons name="storefront" size={16} color={COLORS.navy} />
        <Text style={styles.sectionCardTitle}>پروفایل فروشگاه</Text>
        <StatusChip status={status} />
      </View>

      <Text style={styles.shopName}>{profile.shopName ?? user.displayName}</Text>
      <Text style={styles.shopOwner}>مالک: {profile.ownerName}</Text>
      <Text style={[styles.shopPhone, { writingDirection: "ltr" }]}>{profile.phone}</Text>

      {/* روزشمار عضویت — از سرور (تابع مشترک membership) */}
      <View style={styles.membershipRow}>
        <Text style={styles.membershipText}>{overview.membership.memberSinceText}</Text>
        <Text style={styles.membershipDate}>تاریخ عضویت: {overview.membership.memberSinceJalali}</Text>
      </View>

      <View style={styles.infoGrid}>
        <InfoRow label="کد ملی مالک" value={profile.nationalId} />
        <InfoRow label="کد پستی" value={profile.postalCode ?? "هنوز ثبت نشده"} />
        <InfoRow label="شبا" value={profile.sheba ?? "هنوز ثبت نشده"} />
        <InfoRow label="وضعیت مدارک" value={status === "ACTIVE" ? "تأیید شده" : status === "PENDING_VERIFICATION" ? "در انتظار تأیید حضوری" : "ارسال نشده"} />
      </View>

      {status === "ACTIVE" ? (
        <View style={styles.activeBox}>
          <Ionicons name="checkmark-circle" size={18} color="#047857" />
          <Text style={styles.activeText}>
            پرونده فعال است — نصاب‌ها می‌توانند به فروشگاه شما متصل شوند. غرفه محصولات در گام ۹ فعال می‌شود.
          </Text>
        </View>
      ) : (
        <View style={styles.pendingBox}>
          <Ionicons name="clipboard-outline" size={18} color={COLORS.amberText} />
          <Text style={styles.pendingText}>
            تکمیل مدارک (کد پستی، شبا، آدرس، لوگو) از وب انجام می‌شود و پس از تأیید حضوری ادمین، پرونده فعال
            می‌شود. وضعیت فعلی: {status === "PENDING_VERIFICATION" ? "در انتظار تأیید" : "ناقص"}
          </Text>
        </View>
      )}

      {/* بیلد ۰۱۸ — دسته‌بندی فروشگاه + پیشنهاد «فروشگاه‌های مکمل کسب‌وکار شما» */}
      <ShopCategoryCardMobile initialCategoryCode={null} />
    </View>
  );
}

/* ─────────── تب ۲: نصاب‌های وابسته من ─────────── */

function AffiliatedTab() {
  const [installers, setInstallers] = useState<AffiliatedInstallerData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiGet<{ ok: boolean; installers: AffiliatedInstallerData[] }>("/api/shop/installers");
      setInstallers(data.installers);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <SkeletonList rows={2} />;
  if (error) return <ErrorBox message={error} onRetry={() => void load()} busy={loading} />;

  if (installers.length === 0) {
    return (
      <View style={styles.emptyCard}>
        <Ionicons name="people-outline" size={26} color={COLORS.textMuted} />
        <Text style={styles.emptyText}>هنوز نصابی به فروشگاه شما متصل نشده است</Text>
        <Text style={styles.emptyNote}>
          پس از تأیید درخواست‌های اتصال (تب بعد)، نصاب‌ها با برچسب «🏪 نصاب منتخب این فروشگاه» در ویترین نمایش داده می‌شوند.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionHeaderRow}>
        <Ionicons name="people" size={16} color={COLORS.navy} />
        <Text style={styles.sectionCardTitle}>نصاب‌های وابسته ({toPersianDigits(installers.length)})</Text>
      </View>
      {installers.map((installer) => (
        <View key={installer.id} style={styles.installerRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.installerName}>{installer.fullName}</Text>
            <Text style={styles.installerTrade}>
              🔧 {installer.mainTradeLabel ?? (installer.mainTrade ? getTradeLabel(installer.mainTrade) : "—")}
            </Text>
            <Text style={styles.installerMeta}>
              ⭐ {toPersianDigits(installer.rating.toFixed(1).replace(".", "٫"))} — اعتبار: {installer.trustLabel} —{" "}
              {toPersianDigits(installer.completedJobs)} نصب موفق — {installer.memberSinceText}
            </Text>
          </View>
          <Ionicons
            name={installer.collateralVerified ? "shield-checkmark" : "shield-outline"}
            size={18}
            color={installer.collateralVerified ? "#f59e0b" : COLORS.textMuted}
          />
        </View>
      ))}
    </View>
  );
}

/* ─────────── تب ۳: درخواست‌های اتصال (تأیید/رد فروشگاه) ─────────── */

function RequestsTab({ onDecided }: { onDecided: () => void }) {
  const [requests, setRequests] = useState<AffiliationRequestData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiGet<{ ok: boolean; requests: AffiliationRequestData[] }>("/api/shop/affiliation-requests");
      setRequests(data.requests);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function decide(requestId: string, decision: "approve" | "reject") {
    setBusyId(requestId);
    setActionMessage(null);
    try {
      const data = await apiPost<{ ok: boolean; message: string }>(
        `/api/shop/affiliation-requests/${encodeURIComponent(requestId)}/${decision}`,
      );
      setActionMessage(data.message);
      onDecided();
      await load();
    } catch (err) {
      setActionMessage(connectionErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return <SkeletonList rows={2} />;
  if (error) return <ErrorBox message={error} onRetry={() => void load()} busy={loading} />;

  const pending = requests.filter((request) => request.status === "PENDING");
  const decided = requests.filter((request) => request.status !== "PENDING");

  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionHeaderRow}>
        <Ionicons name="clipboard-outline" size={16} color={COLORS.navy} />
        <Text style={styles.sectionCardTitle}>درخواست‌های اتصال نصاب‌ها</Text>
      </View>
      <Text style={styles.hintText}>
        فروشگاه هم می‌تواند درخواست‌های اتصال را تأیید یا رد کند (هم‌زمان ادمین نیز این اختیار را دارد). هر تصمیم
        در گزارش عملیات سرور ثبت می‌شود.
      </Text>

      {actionMessage ? <Text style={styles.actionMessage}>{actionMessage}</Text> : null}

      {pending.length === 0 ? (
        <Text style={styles.emptyInline}>درخواست بازی برای رسیدگی نیست</Text>
      ) : (
        pending.map((request) => (
          <View key={request.id} style={styles.pendingCard}>
            <Text style={styles.installerName}>{request.installerName}</Text>
            <Text style={styles.installerMeta}>
              {request.installerMainTrade ? `🔧 ${getTradeLabel(request.installerMainTrade)} — ` : ""}
              پرونده: {request.installerStatus === "ACTIVE" ? "فعال" : request.installerStatus === "PENDING_VERIFICATION" ? "در انتظار تأیید" : "ناقص"}
              {request.installerCollateralVerified ? " — 🛡️ دارای سفته" : ""}
            </Text>
            <View style={styles.decisionRow}>
              <Pressable
                accessibilityRole="button"
                onPress={() => void decide(request.id, "approve")}
                disabled={busyId === request.id}
                style={({ pressed }) => [
                  styles.approveButton,
                  pressed && { opacity: 0.9 },
                  busyId === request.id && { opacity: 0.6 },
                ]}
              >
                <Ionicons name="checkmark-circle" size={14} color="#ffffff" />
                <Text style={styles.approveText}>تأیید اتصال</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => void decide(request.id, "reject")}
                disabled={busyId === request.id}
                style={({ pressed }) => [
                  styles.rejectButton,
                  pressed && { opacity: 0.9 },
                  busyId === request.id && { opacity: 0.6 },
                ]}
              >
                <Text style={styles.rejectText}>رد درخواست</Text>
              </Pressable>
            </View>
          </View>
        ))
      )}

      {decided.length > 0 ? (
        <View style={{ gap: 6 }}>
          <Text style={styles.historyTitle}>تاریخچه رسیدگی‌شده‌ها</Text>
          {decided.map((request) => (
            <View key={request.id} style={styles.historyRow}>
              <Text style={styles.historyName}>{request.installerName}</Text>
              <Text
                style={[
                  styles.historyBadge,
                  { color: request.status === "APPROVED" ? "#047857" : "#b91c1c" },
                ]}
              >
                {request.status === "APPROVED" ? "تأیید شده" : "رد شده"}
                {request.decidedByName ? ` — ${request.decidedByName}` : ""}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/* ─────────── تب ۴: ویترین فروشگاه (پیش‌نمایش عمومی) ─────────── */

function ShowcasePreviewTab() {
  const [overview, setOverview] = useState<ShopOverviewData | null>(null);
  const [installers, setInstallers] = useState<AffiliatedInstallerData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [me, list] = await Promise.all([
        apiGet<{ ok: boolean } & ShopOverviewData>("/api/shop/me"),
        apiGet<{ ok: boolean; installers: AffiliatedInstallerData[] }>("/api/shop/installers"),
      ]);
      setOverview(me);
      setInstallers(list.installers.filter((entry) => entry.status === "ACTIVE"));
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <SkeletonList rows={2} />;
  if (error) return <ErrorBox message={error} onRetry={() => void load()} busy={loading} />;
  if (!overview) return null;

  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionHeaderRow}>
        <Ionicons name="eye-outline" size={16} color={COLORS.navy} />
        <Text style={styles.sectionCardTitle}>پیش‌نمایش ویترین عمومی</Text>
      </View>
      <Text style={styles.hintText}>این همان چیزی است که مشتری از فروشگاه شما می‌بیند.</Text>

      <View style={styles.previewShopCard}>
        <Ionicons name="storefront" size={26} color={COLORS.navy} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.previewShopName}>{overview.profile.shopName}</Text>
          <Text style={styles.previewShopMeta}>{overview.membership.memberSinceText}</Text>
          <Text style={styles.previewShopMeta}>
            {overview.profile.status === "ACTIVE"
              ? "ویترین فعال است"
              : "ویترین پس از تأیید مدارک و قرارداد حضوری فعال می‌شود"}
          </Text>
        </View>
      </View>

      <Text style={styles.previewSubtitle}>
        نصاب‌های منتخب این فروشگاه ({toPersianDigits(installers.length)})
      </Text>
      {installers.length === 0 ? (
        <Text style={styles.emptyInline}>
          هنوز نصاب منتخبی در ویترین نیست — پس از تأیید اتصال نصاب‌های دارای پرونده فعال، اینجا با برچسب
          «🏪 نصاب منتخب این فروشگاه» نمایش داده می‌شوند.
        </Text>
      ) : (
        installers.map((installer) => (
          <View key={installer.id} style={styles.previewInstallerRow}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.installerName}>{installer.fullName}</Text>
              <Text style={styles.installerTrade}>
                🔧 {installer.mainTradeLabel ?? (installer.mainTrade ? getTradeLabel(installer.mainTrade) : "—")}
              </Text>
            </View>
            <Text style={styles.affiliatedBadge}>🏪 نصاب منتخب این فروشگاه</Text>
          </View>
        ))
      )}
    </View>
  );
}

/* ─────────── اجزای کمکی ─────────── */

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue} numberOfLines={1}>{value}</Text>
    </View>
  );
}

function ErrorBox({ message, onRetry, busy }: { message: string; onRetry: () => void; busy: boolean }) {
  return (
    <View style={styles.errorBox}>
      <Ionicons name="cloud-offline-outline" size={16} color="#b91c1c" />
      <Text style={styles.errorText}>⚠️ {message}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={onRetry}
        disabled={busy}
        style={({ pressed }) => [styles.errorRetry, pressed && { opacity: 0.85 }, busy && { opacity: 0.6 }]}
      >
        <Text style={styles.errorRetryText}>{busy ? "..." : "تلاش مجدد"}</Text>
      </Pressable>
    </View>
  );
}

/* ─────────── استایل‌ها ─────────── */

const styles = StyleSheet.create({
  tabBar: { gap: 8, paddingBottom: 4 },
  tabPill: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 6,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  tabPillActive: { backgroundColor: "#b45309", borderColor: "#b45309" },
  tabText: { fontSize: 11.5, fontWeight: "800", color: COLORS.textSecondary },
  tabBadge: { backgroundColor: "#f97316", borderRadius: 999, minWidth: 16, paddingHorizontal: 5, paddingVertical: 1, alignItems: "center" },
  tabBadgeText: { color: "#ffffff", fontSize: 10, fontWeight: "800" },
  tabTextActive: { color: "#ffffff" },

  sectionCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm + 2,
  },
  sectionHeaderRow: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  sectionCardTitle: { fontSize: 13.5, fontWeight: "900", color: COLORS.navy, flex: 1 },

  shopName: { fontSize: 16, fontWeight: "900", color: COLORS.navy },
  shopOwner: { fontSize: 11.5, color: COLORS.textSecondary },
  shopPhone: { fontSize: 11.5, color: COLORS.textSecondary, alignSelf: "flex-start" },
  membershipRow: {
    backgroundColor: "#fff7ed",
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 2,
  },
  membershipText: { fontSize: 12, fontWeight: "900", color: "#9a3412" },
  membershipDate: { fontSize: 10.5, color: "#b45309" },

  infoGrid: { gap: 6 },
  infoRow: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
  },
  infoLabel: { fontSize: 11, fontWeight: "700", color: COLORS.textMuted },
  infoValue: { fontSize: 12, fontWeight: "900", color: COLORS.navy, maxWidth: "60%" },

  activeBox: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.md,
    backgroundColor: "#ecfdf5",
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  activeText: { flex: 1, fontSize: 11.5, lineHeight: 19, color: "#047857", fontWeight: "700" },
  pendingBox: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.md,
    backgroundColor: COLORS.amberBg,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  pendingText: { flex: 1, fontSize: 11.5, lineHeight: 19, color: COLORS.amberText, fontWeight: "700" },

  hintText: { fontSize: 11, lineHeight: 18, color: COLORS.textSecondary },
  emptyCard: {
    alignItems: "center",
    gap: 8,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.xl,
    paddingVertical: 28,
    paddingHorizontal: SPACING.lg,
  },
  emptyText: { fontSize: 12.5, fontWeight: "900", color: COLORS.textSecondary, textAlign: "center" },
  emptyNote: { fontSize: 10.5, lineHeight: 17, color: COLORS.textMuted, textAlign: "center" },
  emptyInline: { fontSize: 11.5, color: COLORS.textSecondary, lineHeight: 18 },

  installerRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.md,
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  installerName: { fontSize: 13.5, fontWeight: "900", color: COLORS.navy },
  installerTrade: { fontSize: 11, fontWeight: "800", color: COLORS.tealDark, marginTop: 2 },
  installerMeta: { fontSize: 10.5, color: COLORS.textSecondary, marginTop: 3, lineHeight: 16 },

  actionMessage: {
    fontSize: 11.5,
    fontWeight: "800",
    color: COLORS.tealDark,
    backgroundColor: COLORS.tealLight,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },

  pendingCard: {
    backgroundColor: COLORS.amberBg,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 6,
  },
  decisionRow: { flexDirection: "row-reverse", gap: 8 },
  approveButton: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#059669",
    borderRadius: RADII.md,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  approveText: { fontSize: 11.5, fontWeight: "900", color: "#ffffff" },
  rejectButton: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: RADII.md,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  rejectText: { fontSize: 11.5, fontWeight: "900", color: "#b91c1c" },

  historyTitle: { fontSize: 11.5, fontWeight: "900", color: COLORS.textMuted, marginTop: 4 },
  historyRow: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 9,
  },
  historyName: { fontSize: 11.5, fontWeight: "800", color: COLORS.textSecondary },
  historyBadge: { fontSize: 10.5, fontWeight: "900" },

  previewShopCard: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.lg,
    padding: SPACING.md,
  },
  previewShopName: { fontSize: 14, fontWeight: "900", color: COLORS.navy },
  previewShopMeta: { fontSize: 10.5, color: COLORS.textSecondary, lineHeight: 16 },
  previewSubtitle: { fontSize: 11.5, fontWeight: "900", color: COLORS.textSecondary, marginTop: 4 },
  previewInstallerRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
  },
  affiliatedBadge: {
    fontSize: 10,
    fontWeight: "900",
    color: COLORS.tealDark,
    backgroundColor: COLORS.tealLight,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    overflow: "hidden",
  },

  errorBox: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.sm + 2,
    backgroundColor: "#fef2f2",
    borderColor: "#fecaca",
    borderWidth: 1,
    borderRadius: RADII.lg,
    padding: SPACING.md,
  },
  errorText: { flex: 1, fontSize: 12, fontWeight: "800", color: "#b91c1c", lineHeight: 18 },
  errorRetry: { backgroundColor: "#dc2626", borderRadius: RADII.md, paddingHorizontal: 10, paddingVertical: 6 },
  errorRetryText: { fontSize: 11, fontWeight: "900", color: "#ffffff" },
});
