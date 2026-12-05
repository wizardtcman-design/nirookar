import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { Pressable, ScrollView, StyleSheet, Text, View, Image } from "react-native";
import { useCallback, useEffect, useMemo, useState, type ComponentProps, type ReactNode } from "react";

import { AppTextField, ConnectionBanner, HonestNotice, PrimaryButton, SegmentedTabs, SkeletonList, StatusChip, type ProfileStatus } from "./ui";
import { InstallerOrdersInbox } from "./orders-inbox";
import { AvailabilityCalendarTab } from "./availability-calendar";
import { ChatThreadsSection, useChatUnreadCount } from "./chat";
import { COLORS, RADII, SPACING } from "./theme";
import { tradeLabels } from "./use-auth-form";
import { compressImageTo200KB } from "./image-compressor";
import { apiDelete, apiGet, apiPatch, apiPost, connectionErrorMessage } from "./lib/api-client";
import { formatJalaliDateTime, formatToman } from "./orders-shared";
import { WALLET_PAYOUT_LOCKED_FA } from "@shared/order-core";
import type { RegisteredUser } from "./session";
import {
  AVAILABLE_TRADES,
  getTradeLabel,
  isAvailableTradeKey,
  MAX_SECONDARY_TRADES,
} from "@shared/trades";
import { toPersianDigits } from "@shared/installer-catalog";
import { TRUST_SCORE_FA, type TrustScoreKey } from "@shared/rating";

/**
 * پنل نصاب موبایل — بیلد 014 (دستور مالک): اتصال واقعی به API، هم‌تراز با وب:
 *
 *  ۱) پروفایل من — داده واقعی از GET /api/profile + ذخیره واقعی شغل‌ها (PATCH)
 *     + شاخص‌های اعتبار واقعی از موتور رتبه‌بندی سرور
 *  ۲) نمونه‌کارهای من — GET/POST/DELETE /api/installer/portfolio واقعی
 *     (فشرده‌ساز تضمینی ۲۰۰KB سمت کلاینت پیش از ارسال)
 *  ۳) فروشگاه وابسته — GET/POST /api/installer/affiliation واقعی
 *  ۴) تقویم ظرفیت — بیلد ۰۱۶: مدیریت شیفت‌های آزاد (سریع صبح/عصر/شب + دلخواه)
 *  ۵) درخواست‌های مشتری — کارتابل (بیلد ۰۱۶): قانون ۲ ساعته + پیشنهاد قیمت +
 *     پذیرش با شیفت الزامی + پس گرفتن پیشنهاد
 *  ۶) کیف پول و تسویه — صادقانه: 🚧 در گام ۹ (کیف پول دفتری) فعال می‌شود
 */

type IoniconName = ComponentProps<typeof Ionicons>["name"];

type InstallerPanelTab = "profile" | "portfolio" | "shop" | "calendar" | "orders" | "chat" | "wallet";

const INSTALLER_TABS: readonly { key: InstallerPanelTab; label: string; icon: IoniconName }[] = [
  { key: "profile", label: "پروفایل من", icon: "person-outline" },
  { key: "portfolio", label: "نمونه‌کارهای من", icon: "images-outline" },
  { key: "shop", label: "فروشگاه وابسته", icon: "storefront-outline" },
  { key: "calendar", label: "تقویم ظرفیت", icon: "calendar-outline" },
  { key: "orders", label: "درخواست‌های مشتری", icon: "receipt-outline" },
  { key: "chat", label: "گفتگوهای من", icon: "chatbubbles-outline" },
  { key: "wallet", label: "کیف پول و تسویه", icon: "wallet-outline" },
] as const;

export interface InstallerDashboardProps {
  user: RegisteredUser;
  docStatus: ProfileStatus;
  /** کارت «تکمیل احراز هویت و مدارک» از پنل والد (همان ماشین وضعیت وب) */
  documentsCard: ReactNode;
}

export function InstallerDashboard({ user, docStatus, documentsCard, initialTab, onTabChange }: InstallerDashboardProps & { initialTab?: InstallerPanelTab; onTabChange?: (tab: InstallerPanelTab) => void }) {
  // بیلد ۰۱۹ — از نوار پایین نقش‌محور با پارامتر باز می‌شود
  const [activeTab, setActiveTab] = useState<InstallerPanelTab>(initialTab ?? "profile");
  useEffect(() => {
    onTabChange?.(activeTab);
  }, [activeTab, onTabChange]);
  const chatUnread = useChatUnreadCount(20);

  return (
    <>
      <SegmentedTabs
        options={INSTALLER_TABS.map(({ key, label }) => ({ id: key, label }))}
        value={activeTab}
        badges={{ chat: chatUnread }}
        onChange={setActiveTab}
        accentColor={COLORS.tealDark}
      />

      {activeTab === "profile" ? <ProfileTab user={user} docStatus={docStatus} documentsCard={documentsCard} /> : null}
      {activeTab === "portfolio" ? <PortfolioTab /> : null}
      {activeTab === "shop" ? <ShopTab /> : null}
      {activeTab === "calendar" ? <AvailabilityCalendarTab /> : null}
      {activeTab === "orders" ? <InstallerOrdersInbox /> : null}
      {/* بیلد ۰۱۸ — تب گفتگوهای من (چت امن) */}
      {activeTab === "chat" ? (
        <View style={styles.sectionCard}>
          <ChatThreadsSection roleLabel="نصاب" />
        </View>
      ) : null}
      {activeTab === "wallet" ? <WalletTab /> : null}
    </>
  );
}

/* ─────────── تب ۶: کیف پول و تسویه — بیلد 017 (API واقعی GET /api/wallet) ─────────── */

/** داده واقعی کیف پول نصاب از سرور */
interface InstallerWalletData {
  availableBalance: number;
  pendingBalance: number;
  totalEarned: number;
  totalWithdrawn: number;
  updatedAt: string;
}

/** یک ردیف دفتر تراکنش کیف پول */
interface WalletLedgerEntry {
  id: string;
  kind: string;
  kindLabel: string;
  amount: number;
  orderId: string | null;
  description: string;
  balanceAfter: number;
  createdAt: string;
}

function WalletTab() {
  const [wallet, setWallet] = useState<InstallerWalletData | null>(null);
  const [ledger, setLedger] = useState<WalletLedgerEntry[]>([]);
  const [payoutLockedNotice, setPayoutLockedNotice] = useState<string | null>(null);
  const [currencyNote, setCurrencyNote] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGet<{
        ok: boolean;
        wallet: InstallerWalletData;
        ledger: WalletLedgerEntry[];
        payoutLockedNotice?: string | null;
        currencyNote?: string | null;
      }>("/api/wallet");
      setWallet(result.wallet);
      setLedger(result.ledger ?? []);
      setPayoutLockedNotice(result.payoutLockedNotice ?? WALLET_PAYOUT_LOCKED_FA);
      setCurrencyNote(result.currencyNote ?? null);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionHeaderRow}>
        <Ionicons name="wallet-outline" size={16} color={COLORS.navy} />
        <Text style={styles.sectionCardTitle}>کیف پول و تسویه</Text>
        {wallet ? (
          <Text style={walletStyles.updatedAt}>بروزرسانی: {formatJalaliDateTime(wallet.updatedAt)}</Text>
        ) : null}
      </View>

      {loading ? (
        <SkeletonList rows={2} />
      ) : error ? (
        <ConnectionBanner message={error} onRetry={() => void load()} busy={loading} />
      ) : wallet ? (
        <>
          {/* سه کارت موجودی */}
          <View style={walletStyles.statRow}>
            <View style={[walletStyles.statCard, walletStyles.statTeal]}>
              <Text style={walletStyles.statLabel}>موجودی قابل برداشت</Text>
              <Text style={walletStyles.statValue}>{formatToman(wallet.availableBalance)}</Text>
            </View>
            <View style={[walletStyles.statCard, walletStyles.statAmber]}>
              <Text style={walletStyles.statLabel}>در انتظار تسویه</Text>
              <Text style={walletStyles.statValue}>{formatToman(wallet.pendingBalance)}</Text>
            </View>
          </View>
          <View style={[walletStyles.statCard, walletStyles.statSlate]}>
            <Text style={walletStyles.statLabel}>مجموع درآمد</Text>
            <Text style={walletStyles.statValue}>{formatToman(wallet.totalEarned)}</Text>
          </View>

          {/* دکمه تسویه شبا — صادقانه قفل تا بیلد 019 */}
          <PrimaryButton
            label="💳 درخواست تسویه به شبا"
            color={COLORS.textMuted}
            onPress={() => undefined}
            disabled
          />
          {payoutLockedNotice ? <Text style={walletStyles.lockedNotice}>{payoutLockedNotice}</Text> : null}
          {currencyNote ? <Text style={walletStyles.currencyNote}>{currencyNote}</Text> : null}

          {/* بیلد ۰۱۸ — فراخوانی صادقانه کیف پول یکپارچه (دستور مالک، بخش ۴) */}
          <View style={styles.nextBuildBanner}>
            <Text style={styles.nextBuildBannerText}>
              💰 در بیلد ۰۲۱: کیف پول یکپارچه هر ۳ نقش (مشتری، نصاب، فروشگاه) + تسویه شبا + لینک معرف ۳۰ روزه
            </Text>
          </View>

          {/* دفتر تراکنش‌ها */}
          <View style={walletStyles.ledgerHeader}>
            <Text style={walletStyles.ledgerTitle}>📜 دفتر تراکنش‌ها</Text>
            <Text style={walletStyles.ledgerCount}>{toPersianDigits(ledger.length)} ردیف</Text>
          </View>
          {ledger.length === 0 ? (
            <Text style={walletStyles.ledgerEmpty}>
              هنوز تراکنشی ثبت نشده است — پس از تأیید مشتری، سهم سفارش‌ها به «در انتظار تسویه» اضافه می‌شود.
            </Text>
          ) : (
            <ScrollView
              style={walletStyles.ledgerScroll}
              nestedScrollEnabled
              showsVerticalScrollIndicator={false}
            >
              {ledger.map((entry) => (
                <View key={entry.id} style={walletStyles.ledgerRow}>
                  <View style={walletStyles.ledgerTopRow}>
                    <Text style={walletStyles.ledgerKind}>{entry.kindLabel}</Text>
                    <Text
                      style={[
                        walletStyles.ledgerAmount,
                        entry.amount < 0 ? walletStyles.ledgerAmountNegative : walletStyles.ledgerAmountPositive,
                      ]}
                    >
                      {entry.amount < 0 ? "" : "+"}
                      {formatToman(entry.amount)}
                    </Text>
                  </View>
                  <Text style={walletStyles.ledgerDescription} numberOfLines={2}>
                    {entry.description}
                    {entry.orderId ? ` — سفارش: ${entry.orderId.slice(0, 8).toUpperCase()}` : ""}
                  </Text>
                  <View style={walletStyles.ledgerMetaRow}>
                    <Text style={walletStyles.ledgerMeta}>{formatJalaliDateTime(entry.createdAt)}</Text>
                    <Text style={walletStyles.ledgerMeta}>مانده: {formatToman(entry.balanceAfter)}</Text>
                  </View>
                </View>
              ))}
            </ScrollView>
          )}
        </>
      ) : null}
    </View>
  );
}

const walletStyles = StyleSheet.create({
  updatedAt: { fontSize: 10, color: COLORS.textMuted },
  statRow: { flexDirection: "row-reverse", gap: SPACING.sm },
  statCard: {
    flex: 1,
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.md,
    gap: 4,
  },
  statTeal: { backgroundColor: COLORS.tealLight, borderColor: "#99f6e4" },
  statAmber: { backgroundColor: COLORS.amberBg, borderColor: COLORS.amberBorder },
  statSlate: { backgroundColor: COLORS.slateLight, borderColor: COLORS.border },
  statLabel: { fontSize: 11, fontWeight: "700", color: COLORS.textSecondary, textAlign: "right" },
  statValue: { fontSize: 13.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  lockedNotice: { fontSize: 11, lineHeight: 18, fontWeight: "800", color: COLORS.amberText, textAlign: "right" },
  currencyNote: { fontSize: 10.5, lineHeight: 17, color: COLORS.textMuted, textAlign: "right" },
  ledgerHeader: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
  },
  ledgerTitle: { fontSize: 12.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  ledgerCount: { fontSize: 10.5, color: COLORS.textMuted },
  ledgerScroll: { maxHeight: 320 },
  ledgerRow: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingVertical: 10,
    gap: 4,
  },
  ledgerTopRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  ledgerKind: { fontSize: 12, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  ledgerAmount: { fontSize: 12.5, fontWeight: "900", fontVariant: ["tabular-nums"] },
  ledgerAmountPositive: { color: "#047857" },
  ledgerAmountNegative: { color: COLORS.danger },
  ledgerDescription: { fontSize: 11, lineHeight: 18, color: COLORS.textSecondary, textAlign: "right" },
  ledgerMetaRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  ledgerMeta: { fontSize: 10, color: COLORS.textMuted },
  ledgerEmpty: {
    fontSize: 11,
    lineHeight: 19,
    color: COLORS.textMuted,
    textAlign: "right",
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
});

/* ─────────── بیلد ۰۱۸ — کارت تخصصی وانت بار (موبایل) ─────────── */

const VANETBAR_TRADE_KEY = "pickup_truck_driver";
const VANETBAR_VEHICLE_TYPES = ["وانت", "کامیونت", "نیسان"] as const;

interface VanetbarProfile {
  vehicleType: string | null;
  loadCapacityKg: number | null;
  hasHelper: boolean | null;
}

function VanetbarProfileCard({ initial, onSaved }: { initial: VanetbarProfile | null; onSaved: () => void }) {
  const [vehicleType, setVehicleType] = useState(initial?.vehicleType ?? "");
  const [capacityText, setCapacityText] = useState(initial?.loadCapacityKg ? String(initial.loadCapacityKg) : "");
  const [hasHelper, setHasHelper] = useState(initial?.hasHelper ?? false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const capacity = Number(capacityText.replace(/[^\d]/g, ""));
    if (!VANETBAR_VEHICLE_TYPES.includes(vehicleType as (typeof VANETBAR_VEHICLE_TYPES)[number])) {
      setError("نوع خودرو را انتخاب کنید");
      return;
    }
    if (!capacity || capacity < 100 || capacity > 50000) {
      setError("ظرفیت بار باید بین ۱۰۰ تا ۵۰٬۰۰۰ کیلوگرم باشد");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiPatch("/api/profile", {
        vanetbarVehicleType: vehicleType,
        vanetbarLoadCapacityKg: capacity,
        vanetbarHasHelper: hasHelper,
      });
      onSaved();
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={vanetbarStyles.card}>
      <View style={styles.sectionHeaderRow}>
        <Ionicons name="car-sport-outline" size={16} color="#f97316" />
        <Text style={styles.sectionCardTitle}>🚚 اطلاعات تخصصی وانت بار</Text>
      </View>
      <Text style={styles.fieldHint}>
        مشخصات حمل شما در سفارش‌های وانت بار نمایش داده می‌شود؛ قیمت‌گذاری (پایه + هر کیلومتر) و شعاع پوشش از تنظیمات پلتفرم خوانده می‌شود.
      </Text>

      <Text style={styles.fieldHint}>نوع خودرو *</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={vanetbarStyles.typeRow}>
        {VANETBAR_VEHICLE_TYPES.map((type) => {
          const active = vehicleType === type;
          return (
            <Pressable
              key={type}
              accessibilityRole="button"
              onPress={() => {
                setVehicleType(type);
                setError(null);
              }}
              style={[vanetbarStyles.typePill, active && vanetbarStyles.typePillActive]}
            >
              <Text style={[vanetbarStyles.typeText, active && vanetbarStyles.typeTextActive]}>{type}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <AppTextField
        label="ظرفیت بار (کیلوگرم) *"
        placeholder="مثلاً ۱۲۰۰"
        keyboardType="number-pad"
        value={capacityText}
        onChangeText={(value) => {
          setCapacityText(value);
          setError(null);
        }}
      />

      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: hasHelper }}
        onPress={() => setHasHelper((previous) => !previous)}
        style={[vanetbarStyles.helperToggle, hasHelper && vanetbarStyles.helperToggleActive]}
      >
        <Text style={[vanetbarStyles.helperText, hasHelper && vanetbarStyles.helperTextActive]}>
          {hasHelper ? "بله — حمل با کمک‌کار" : "خیر — تک‌نفره"}
        </Text>
        <Ionicons name={hasHelper ? "checkmark-circle" : "ellipse-outline"} size={18} color={hasHelper ? COLORS.teal : COLORS.textMuted} />
      </Pressable>

      {error ? <Text style={styles.fieldInlineError}>{error}</Text> : null}
      <PrimaryButton
        label={saving ? "در حال ذخیره..." : "ذخیره اطلاعات وانت بار"}
        color="#f97316"
        onPress={() => void save()}
        disabled={saving}
      />
    </View>
  );
}

const vanetbarStyles = StyleSheet.create({
  card: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#fdba74",
    backgroundColor: "#fff7ed",
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  typeRow: { gap: SPACING.sm, paddingVertical: 4 },
  typePill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  typePillActive: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  typeText: { fontSize: 12.5, fontWeight: "800", color: COLORS.textSecondary },
  typeTextActive: { color: "#ffffff" },
  helperToggle: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    paddingHorizontal: 14,
  },
  helperToggleActive: { borderColor: COLORS.teal, backgroundColor: COLORS.tealLight },
  helperText: { fontSize: 12.5, fontWeight: "800", color: COLORS.textSecondary },
  helperTextActive: { color: COLORS.tealDark },
});

/* ─────────── تب ۱: پروفایل من — داده واقعی از سرور ─────────── */

/** داده واقعی GET /api/profile (نقش نصاب) — بیلد 014 */
interface InstallerProfileData {
  fullName: string;
  phone: string;
  city: string;
  specialties: string[];
  mainTrade: string | null;
  secondaryTrades: string[];
  trustScore: number;
  trustLabel: string;
  trustStars: number;
  punctualityScore: number | null;
  satisfactionScore: number | null;
  qualityScore: number | null;
  memberSince: { jalaliDate: string; durationText: string; totalDays: number };
  portfolioCount: number;
  /** بیلد ۰۱۸ — فیلدهای تخصصی وانت بار */
  vanetbar?: { vehicleType: string | null; loadCapacityKg: number | null; hasHelper: boolean | null };
}

function ProfileTab({
  user,
  docStatus,
  documentsCard,
}: {
  user: RegisteredUser;
  docStatus: ProfileStatus;
  documentsCard: ReactNode;
}) {
  // داده واقعی پرونده نصاب از سرور (بیلد 014)
  const [profile, setProfile] = useState<InstallerProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiGet<{ ok: boolean; role: string; profile: InstallerProfileData }>("/api/profile");
      if (data.role === "installer") {
        setProfile(data.profile);
      }
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  // شغل‌ها — پس از بارگذاری پرونده واقعی مقداردهی می‌شود
  const [mainTrade, setMainTrade] = useState("");
  const [secondaryTrades, setSecondaryTrades] = useState<string[]>([]);
  const [savingTrades, setSavingTrades] = useState(false);
  const [tradesSavedNote, setTradesSavedNote] = useState(false);
  const [tradesError, setTradesError] = useState<string | null>(null);

  // همگام‌سازی وضعیت فرم با داده واقعی سرور (فقط بار اول پس از بارگذاری)
  const [initialized, setInitialized] = useState(false);
  useEffect(() => {
    if (profile && !initialized) {
      setMainTrade(profile.mainTrade ?? "");
      setSecondaryTrades(profile.secondaryTrades);
      setInitialized(true);
    }
  }, [profile, initialized]);

  function toggleSecondary(key: string) {
    setTradesSavedNote(false);
    setSecondaryTrades((prev) => {
      if (key === mainTrade) return prev;
      if (prev.includes(key)) return prev.filter((entry) => entry !== key);
      if (prev.length >= MAX_SECONDARY_TRADES) return prev;
      return [...prev, key];
    });
  }

  function selectMain(key: string) {
    setTradesSavedNote(false);
    setMainTrade(key);
    setSecondaryTrades((prev) => prev.filter((entry) => entry !== key));
  }

  /** ذخیره واقعی شغل‌ها — PATCH /api/profile (بیلد 014) */
  async function saveTrades() {
    if (!mainTrade) return;
    setSavingTrades(true);
    setTradesError(null);
    try {
      const data = await apiPatch<{ ok: boolean; mainTrade: string; secondaryTrades: string[] }>(
        "/api/profile",
        { mainTrade, secondaryTrades },
      );
      setMainTrade(data.mainTrade);
      setSecondaryTrades(data.secondaryTrades);
      setTradesSavedNote(true);
      await loadProfile();
    } catch (err) {
      setTradesError(connectionErrorMessage(err));
    } finally {
      setSavingTrades(false);
    }
  }

  // شاخص‌های اعتبار واقعی از موتور رتبه‌بندی سرور
  const trustItems: { key: TrustScoreKey; value: number }[] = [
    { key: "punctuality", value: profile?.punctualityScore ?? 0 },
    { key: "satisfaction", value: profile?.satisfactionScore ?? 0 },
    { key: "quality", value: profile?.qualityScore ?? 0 },
  ];

  if (loading) {
    return <SkeletonList rows={2} />;
  }

  return (
    <>
      {error ? <ConnectionBanner message={error} onRetry={() => void loadProfile()} busy={loading} /> : null}

      {/* کارت هویت + روزشمار عضویت — داده واقعی سرور */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="person-circle-outline" size={18} color={COLORS.navy} />
          <Text style={styles.sectionCardTitle}>پروفایل من</Text>
        </View>
        <Text style={styles.profileName}>{profile?.fullName ?? user.displayName}</Text>
        <Text style={styles.profilePhone}>{user.phone}</Text>
        <Text style={styles.membershipLine}>{profile?.memberSince.durationText ?? "⏳ عضو نیروکار"}</Text>
        <Text style={styles.membershipJalali}>تاریخ عضویت: {profile?.memberSince.jalaliDate ?? "—"}</Text>
        <View style={styles.statusChipWrap}>
          <StatusChip status={docStatus} />
        </View>
      </View>

      {/* کارت مرحله‌ای احراز هویت و مدارک — همان ماشین وضعیت وب */}
      {documentsCard}

      {/* شغل‌های من — رجیستری مشاغل ساختمانی */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="construct-outline" size={16} color={COLORS.navy} />
          <Text style={styles.sectionCardTitle}>شغل‌های من (رجیستری مشاغل)</Text>
        </View>
        <Text style={styles.fieldHint}>
          شغل اصلی الزامی است و تا {toPersianDigits(MAX_SECONDARY_TRADES)} شغل فرعی می‌توانید انتخاب کنید. شغل‌های
          «🔒 به‌زودی» هنوز فعال نیستند.
        </Text>

        <Text style={styles.tradesLabel}>شغل اصلی</Text>
        <View style={styles.specialtyWrap}>
          {AVAILABLE_TRADES.map((trade) => {
            const active = mainTrade === trade.key;
            return (
              <Pressable
                key={trade.key}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                onPress={() => selectMain(trade.key)}
                style={({ pressed }) => [
                  styles.tradeChip,
                  active && styles.tradeChipMainActive,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text style={[styles.tradeChipText, active && styles.tradeChipTextActive]}>
                  {trade.emoji ? `${trade.emoji} ` : ""}
                  {trade.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.tradesLabel}>شغل فرعی</Text>
        <View style={styles.specialtyWrap}>
          {AVAILABLE_TRADES.map((trade) => {
            const active = secondaryTrades.includes(trade.key);
            const blocked = trade.key === mainTrade;
            return (
              <Pressable
                key={trade.key}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: active, disabled: blocked }}
                onPress={() => !blocked && toggleSecondary(trade.key)}
                style={({ pressed }) => [
                  styles.tradeChip,
                  active && styles.tradeChipSecondaryActive,
                  blocked && styles.tradeChipBlocked,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text style={[styles.tradeChipText, active && styles.tradeChipTextActive]}>
                  {trade.emoji ? `${trade.emoji} ` : ""}
                  {trade.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {!isAvailableTradeKey(mainTrade) && mainTrade !== "" ? (
          <Text style={styles.tradeWarning}>شغل ذخیره‌شده قبلی شما دیگر فعال نیست؛ شغل جدید انتخاب کنید.</Text>
        ) : null}
        {tradesError ? <Text style={styles.fieldInlineError}>{tradesError}</Text> : null}
        <Text style={styles.tradesSummary}>
          خلاصه: {mainTrade ? tradeLabels(mainTrade, secondaryTrades) : "— شغل اصلی را انتخاب کنید"}
        </Text>
        <PrimaryButton
          label={tradesSavedNote ? "✓ شغل‌ها در پرونده شما ثبت شد" : savingTrades ? "در حال ذخیره..." : "ذخیره شغل‌ها"}
          color={COLORS.teal}
          onPress={() => void saveTrades()}
          disabled={!mainTrade || savingTrades}
        />
      </View>

      {/* بیلد ۰۱۸ — کارت تخصصی وانت بار (فقط وقتی شغل وانت بار فعال است) */}
      {(() => {
        const hasVanetbar = mainTrade === VANETBAR_TRADE_KEY || secondaryTrades.includes(VANETBAR_TRADE_KEY);
        if (!hasVanetbar) return null;
        return (
          <VanetbarProfileCard
            initial={profile?.vanetbar ?? null}
            onSaved={() => void loadProfile()}
          />
        );
      })()}

      {/* شاخص‌های اعتبار و ستاره — داده واقعی موتور رتبه‌بندی سرور (بیلد 014) */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="star" size={16} color="#f59e0b" />
          <Text style={styles.sectionCardTitle}>شاخص‌های اعتبار من</Text>
        </View>
        <Text style={styles.trustSummary}>
          ستاره: {toPersianDigits((profile?.trustStars ?? 0).toFixed(1).replace(".", "٫"))} از ۵ — {profile?.trustLabel ?? "—"} (
          {toPersianDigits(profile?.trustScore ?? 0)})
        </Text>
        <View style={styles.trustBars}>
          {trustItems.map((item) => (
            <View key={item.key} style={styles.trustRow}>
              <Text style={styles.trustLabel}>{TRUST_SCORE_FA[item.key]}</Text>
              <View style={styles.trustTrack}>
                <View style={[styles.trustFill, { width: `${Math.min(100, Math.max(0, item.value))}%` }]} />
              </View>
              <Text style={styles.trustValue}>{toPersianDigits(item.value)}٪</Text>
            </View>
          ))}
        </View>
        <Text style={styles.demoNote}>
          ستاره شما با میانگین وزن‌دار سه شاخص بالا محاسبه می‌شود؛ وزن‌ها در تنظیمات پنل مدیریت تعیین می‌شود.
        </Text>
      </View>
    </>
  );
}

/* ─────────── تب ۲: نمونه‌کارهای من — API واقعی (بیلد 014) ─────────── */

interface ApiPortfolioItem {
  id: string;
  title: string;
  tradeId: string | null;
  description: string;
  imageUrl: string | null;
  imageKb: number | null;
}

function PortfolioTab() {
  // داده واقعی از سرور (GET /api/installer/portfolio)
  const [items, setItems] = useState<ApiPortfolioItem[]>([]);
  const [maxItems, setMaxItems] = useState(12);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [tradeId, setTradeId] = useState("");
  const [description, setDescription] = useState("");
  const [image, setImage] = useState<{ dataUrl: string; originalKb: number; compressedKb: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ title?: string; tradeId?: string; description?: string; form?: string }>({});
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await apiGet<{ ok: boolean; maxItems: number; items: ApiPortfolioItem[] }>(
        "/api/installer/portfolio",
      );
      setItems(data.items);
      setMaxItems(data.maxItems);
    } catch (err) {
      setLoadError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function pickImage() {
    setBusy(true);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setErrors((prev) => ({ ...prev, title: "اجازه دسترسی به گالری داده نشد" }));
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 1,
      });
      if (result.canceled || result.assets.length === 0) return;
      const compressed = await compressImageTo200KB(result.assets[0].uri);
      setImage({
        dataUrl: compressed.dataUrl,
        originalKb: compressed.originalKb,
        compressedKb: compressed.compressedKb,
      });
    } catch {
      setErrors((prev) => ({ ...prev, title: "پردازش تصویر ناموفق بود" }));
    } finally {
      setBusy(false);
    }
  }

  /** ثبت واقعی نمونه‌کار — POST /api/installer/portfolio (بیلد 014) */
  async function handleAdd() {
    const nextErrors: typeof errors = {};
    if (title.trim().length < 3) nextErrors.title = "عنوان نمونه‌کار را کامل بنویسید";
    if (!tradeId) nextErrors.tradeId = "شغل مرتبط را انتخاب کنید";
    if (description.trim().length < 5) nextErrors.description = "توضیح کوتاه را کامل بنویسید";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    if (items.length >= maxItems) return;

    setBusy(true);
    setErrors((prev) => ({ ...prev, form: undefined }));
    try {
      const data = await apiPost<{ ok: boolean; item: ApiPortfolioItem }>("/api/installer/portfolio", {
        title: title.trim(),
        tradeId,
        description: description.trim(),
        imageUrl: image?.dataUrl ?? null,
        imageKb: image?.compressedKb ?? null,
      });
      setItems((prev) => [...prev, data.item]);
      setTitle("");
      setTradeId("");
      setDescription("");
      setImage(null);
    } catch (err) {
      setErrors((prev) => ({ ...prev, form: connectionErrorMessage(err) }));
    } finally {
      setBusy(false);
    }
  }

  /** حذف واقعی نمونه‌کار — DELETE /api/installer/portfolio?id=... (بیلد 014) */
  async function handleDelete(itemId: string) {
    setDeletingId(itemId);
    try {
      await apiDelete(`/api/installer/portfolio?id=${encodeURIComponent(itemId)}`);
      setItems((prev) => prev.filter((entry) => entry.id !== itemId));
    } catch {
      /* خطا صادقانه — آیتم باقی می‌ماند */
    } finally {
      setDeletingId(null);
    }
  }

  const full = items.length >= maxItems;

  if (loading) {
    return <SkeletonList rows={2} />;
  }

  return (
    <>
      {loadError ? <ConnectionBanner message={loadError} onRetry={() => void load()} busy={loading} /> : null}

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="images-outline" size={16} color={COLORS.navy} />
          <Text style={styles.sectionCardTitle}>📸 نمونه‌کارهای من</Text>
          <View style={styles.counterChip}>
            <Text style={styles.counterText}>
              {toPersianDigits(items.length)} از {toPersianDigits(maxItems)}
            </Text>
          </View>
        </View>
        <Text style={styles.fieldHint}>
          نمونه‌کارهای این بخش در پروفایل عمومی شما نمایش داده می‌شود. تصویر به‌صورت خودکار به زیر ۲۰۰ کیلوبایت فشرده
          می‌شود و واقعاً در سرور ذخیره می‌گردد.
        </Text>
      </View>

      {items.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>هنوز نمونه‌کاری ثبت نکرده‌اید — اولین نمونه‌کار را با فرم زیر اضافه کنید.</Text>
        </View>
      ) : (
        items.map((item) => (
          <View key={item.id} style={styles.portfolioCard}>
            {item.imageUrl ? (
              <Image source={{ uri: item.imageUrl }} style={styles.portfolioImage} resizeMode="cover" />
            ) : (
              <View style={styles.portfolioPlaceholder}>
                <Text style={styles.portfolioPlaceholderEmoji}>📸</Text>
              </View>
            )}
            <View style={styles.portfolioBody}>
              <View style={styles.portfolioHeadRow}>
                <Text style={styles.portfolioTitle}>{item.title}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`حذف نمونه‌کار ${item.title}`}
                  onPress={() => void handleDelete(item.id)}
                  disabled={deletingId === item.id}
                  style={({ pressed }) => [styles.deleteButton, pressed && { opacity: 0.8 }, deletingId === item.id && { opacity: 0.5 }]}
                >
                  <Ionicons name="trash-outline" size={16} color={COLORS.danger} />
                </Pressable>
              </View>
              <Text style={styles.portfolioTrade}>
                🔧 {item.tradeId ? getTradeLabel(item.tradeId) : "شغل ثبت نشده"}
                {item.imageKb ? ` — فشرده‌شده: ${toPersianDigits(item.imageKb)}KB ✅` : ""}
              </Text>
              <Text style={styles.portfolioDescription}>{item.description}</Text>
            </View>
          </View>
        ))
      )}

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="add-circle-outline" size={16} color={COLORS.tealDark} />
          <Text style={styles.sectionCardTitle}>افزودن نمونه‌کار جدید</Text>
        </View>

        <AppTextField
          label="عنوان نمونه‌کار"
          placeholder="مثلاً دیوار تی‌وی پذیرایی ۲۰ متری"
          value={title}
          onChangeText={(value) => {
            setTitle(value);
            setErrors((prev) => ({ ...prev, title: undefined }));
          }}
          error={errors.title}
        />

        <Text style={styles.tradesLabel}>شغل مرتبط (از رجیستری)</Text>
        <View style={styles.specialtyWrap}>
          {AVAILABLE_TRADES.map((trade) => {
            const active = tradeId === trade.key;
            return (
              <Pressable
                key={trade.key}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                onPress={() => {
                  setTradeId(trade.key);
                  setErrors((prev) => ({ ...prev, tradeId: undefined }));
                }}
                style={({ pressed }) => [
                  styles.tradeChip,
                  active && styles.tradeChipMainActive,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text style={[styles.tradeChipText, active && styles.tradeChipTextActive]}>
                  {trade.emoji ? `${trade.emoji} ` : ""}
                  {trade.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {errors.tradeId ? <Text style={styles.fieldInlineError}>{errors.tradeId}</Text> : null}

        <Pressable
          accessibilityRole="button"
          onPress={() => void pickImage()}
          disabled={busy}
          style={({ pressed }) => [styles.imagePickButton, pressed && { opacity: 0.9 }, busy && { opacity: 0.6 }]}
        >
          <Ionicons name="cloud-upload-outline" size={18} color={COLORS.navy} />
          <Text style={styles.imagePickText}>
            {busy
              ? "در حال فشرده‌سازی زیر ۲۰۰KB..."
              : image
                ? `حجم اصلی: ${toPersianDigits(image.originalKb)}KB ← فشرده‌شده: ${toPersianDigits(image.compressedKb)}KB ✅`
                : "انتخاب عکس نمونه‌کار (اختیاری — خودکار فشرده می‌شود)"}
          </Text>
        </Pressable>

        <AppTextField
          label="توضیح کوتاه"
          placeholder="مثلاً اجرا با پانل ام‌دی‌اف و نور خطی"
          multiline
          value={description}
          onChangeText={(value) => {
            setDescription(value);
            setErrors((prev) => ({ ...prev, description: undefined }));
          }}
          error={errors.description}
        />

        {full ? (
          <Text style={styles.tradeWarning}>سقف نمونه‌کارها پر شده است؛ ابتدا یکی را حذف کنید.</Text>
        ) : null}

        {errors.form ? <Text style={styles.fieldInlineError}>{errors.form}</Text> : null}
        <PrimaryButton
          label={busy ? "در حال ثبت..." : "ثبت نمونه‌کار"}
          color={COLORS.teal}
          onPress={() => void handleAdd()}
          disabled={full || busy}
        />
        <Text style={styles.demoNote}>
          نمونه‌کار واقعاً در سرور ذخیره می‌شود و بلافاصله در پروفایل عمومی شما (ویترین) منتشر می‌گردد.
        </Text>
      </View>
    </>
  );
}

/* ─────────── تب ۳: فروشگاه وابسته — API واقعی (بیلد 014) ─────────── */

interface ApiAffiliationShop {
  id: string;
  shopName: string;
}

interface ApiAffiliationRequest {
  id: string;
  shopId: string;
  shopName: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  createdAt: string;
  decidedAt: string | null;
}

function ShopTab() {
  const [shops, setShops] = useState<ApiAffiliationShop[]>([]);
  const [requests, setRequests] = useState<ApiAffiliationRequest[]>([]);
  const [currentShopName, setCurrentShopName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiGet<{
        ok: boolean;
        shops: ApiAffiliationShop[];
        currentAffiliatedShopName: string | null;
        requests: ApiAffiliationRequest[];
      }>("/api/installer/affiliation");
      setShops(data.shops);
      setRequests(data.requests);
      setCurrentShopName(data.currentAffiliatedShopName);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** ارسال واقعی درخواست اتصال — POST /api/installer/affiliation (بیلد 014) */
  async function sendRequest(shopId: string) {
    setBusy(true);
    setFormError(null);
    try {
      await apiPost("/api/installer/affiliation", { shopId });
      await load();
    } catch (err) {
      setFormError(connectionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <SkeletonList rows={2} />;
  }

  const pendingShopIds = new Set(
    requests.filter((request) => request.status === "PENDING").map((request) => request.shopId),
  );

  return (
    <>
      {error ? <ConnectionBanner message={error} onRetry={() => void load()} busy={loading} /> : null}

      <HonestNotice
        title="چطور کار می‌کند؟"
        body="فروشگاه مورد نظر را انتخاب و درخواست اتصال بفرستید. تأیید توسط ادمین یا خود فروشگاه انجام می‌شود؛ پس از تأیید، برچسب «🏪 نصاب منتخب [فروشگاه]» در پروفایل عمومی شما می‌نشیند. تا وقتی تأیید نشده، پروفایل شما برچسب فروشگاه ندارد."
      />

      {currentShopName ? (
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <Ionicons name="checkmark-circle" size={16} color="#047857" />
            <Text style={styles.sectionCardTitle}>فروشگاه وابسته فعلی شما: {currentShopName}</Text>
          </View>
          <Text style={styles.shopDescription}>
            برچسب «🏪 نصاب منتخب {currentShopName}» در پروفایل عمومی شما فعال است. تغییر اتصال فقط با رسیدگی ادمین یا فروشگاه ممکن است.
          </Text>
        </View>
      ) : null}

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="storefront-outline" size={16} color={COLORS.navy} />
          <Text style={styles.sectionCardTitle}>فروشگاه‌های همکار نیروکار</Text>
        </View>
        {formError ? <Text style={styles.fieldInlineError}>{formError}</Text> : null}
        {shops.length === 0 ? (
          <Text style={styles.shopDescription}>هنوز فروشگاه فعالی در سیستم نیست.</Text>
        ) : (
          shops.map((shop) => {
            const pending = pendingShopIds.has(shop.id) || requests.some((r) => r.shopId === shop.id && r.status === "PENDING");
            return (
              <View key={shop.id} style={styles.shopRow}>
                <View style={styles.shopInfo}>
                  <Text style={styles.shopName}>🏪 {shop.shopName}</Text>
                </View>
                {currentShopName === shop.shopName ? (
                  <View style={styles.connectedChip}>
                    <Text style={styles.connectedChipText}>متصل</Text>
                  </View>
                ) : pending ? (
                  <View style={styles.pendingChip}>
                    <Text style={styles.pendingChipText}>در انتظار تأیید</Text>
                  </View>
                ) : (
                  <PrimaryButton
                    label={busy ? "..." : "درخواست اتصال"}
                    color={COLORS.teal}
                    onPress={() => void sendRequest(shop.id)}
                    disabled={busy || !!currentShopName}
                    style={styles.requestButton}
                  />
                )}
              </View>
            );
          })
        )}
        <Text style={styles.demoNote}>
          درخواست اتصال واقعاً برای ادمین و فروشگاه ارسال می‌شود و در گزارش عملیات ثبت می‌گردد.
        </Text>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  /* بیلد ۰۱۸ — بنر فراخوانی بیلدهای بعد */
  nextBuildBanner: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#c4b5fd",
    backgroundColor: "#f5f3ff",
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    marginTop: SPACING.sm,
  },
  nextBuildBannerText: { fontSize: 12, fontWeight: "700", lineHeight: 20, color: "#6d28d9" },

  sectionCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    marginTop: SPACING.md,
    gap: SPACING.sm + 2,
  },
  sectionHeaderRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
    marginBottom: 4,
  },
  sectionCardTitle: { fontSize: 14, fontWeight: "900", color: COLORS.navy, flex: 1, textAlign: "right" },

  /* پروفایل */
  profileName: { fontSize: 16, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  profilePhone: { fontSize: 12, color: COLORS.textSecondary, textAlign: "right", fontVariant: ["tabular-nums"] },
  membershipLine: { fontSize: 12, fontWeight: "800", color: COLORS.tealDark, textAlign: "right" },
  membershipJalali: { fontSize: 11, color: COLORS.textMuted, textAlign: "right" },
  statusChipWrap: { alignSelf: "flex-start", marginTop: 2 },

  /* شغل‌ها */
  fieldHint: { fontSize: 11, lineHeight: 18, color: COLORS.textMuted, textAlign: "right" },
  fieldInlineError: { fontSize: 12, color: COLORS.danger, textAlign: "right" },
  tradesLabel: { fontSize: 12.5, fontWeight: "800", color: COLORS.navy, textAlign: "right", marginTop: 4 },
  specialtyWrap: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 },
  tradeChip: {
    backgroundColor: COLORS.slateLight,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  tradeChipMainActive: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  tradeChipSecondaryActive: { backgroundColor: COLORS.tealDark, borderColor: COLORS.tealDark },
  tradeChipBlocked: { opacity: 0.4 },
  tradeChipText: { fontSize: 12, fontWeight: "700", color: COLORS.textSecondary },
  tradeChipTextActive: { color: COLORS.white, fontWeight: "800" },
  tradeWarning: { fontSize: 11.5, color: COLORS.danger, textAlign: "right" },
  tradesSummary: { fontSize: 12, fontWeight: "800", color: COLORS.navy, textAlign: "right" },
  demoNote: { fontSize: 10.5, lineHeight: 17, color: COLORS.textMuted, textAlign: "right" },

  /* شاخص‌های اعتبار */
  trustSummary: { fontSize: 12.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  trustBars: { gap: 8 },
  trustRow: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  trustLabel: { width: 84, fontSize: 11.5, fontWeight: "700", color: COLORS.textSecondary, textAlign: "right" },
  trustTrack: { flex: 1, height: 9, borderRadius: 999, backgroundColor: COLORS.slateLight, overflow: "hidden" },
  trustFill: { height: "100%", borderRadius: 999, backgroundColor: COLORS.teal },
  trustValue: { width: 44, fontSize: 11.5, fontWeight: "900", color: COLORS.navy, textAlign: "left" },

  /* نمونه‌کار */
  counterChip: {
    backgroundColor: COLORS.slateLight,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  counterText: { fontSize: 10.5, fontWeight: "800", color: COLORS.textSecondary },
  emptyCard: {
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    marginTop: SPACING.md,
  },
  emptyText: { fontSize: 12, lineHeight: 20, color: COLORS.textSecondary, textAlign: "right" },
  portfolioCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: "hidden",
    marginTop: SPACING.md,
  },
  portfolioImage: { width: "100%", height: 170 },
  portfolioPlaceholder: {
    width: "100%",
    height: 100,
    backgroundColor: COLORS.tealLight,
    alignItems: "center",
    justifyContent: "center",
  },
  portfolioPlaceholderEmoji: { fontSize: 26 },
  portfolioBody: { padding: SPACING.md, gap: 6 },
  portfolioHeadRow: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 8 },
  portfolioTitle: { flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  deleteButton: {
    width: 34,
    height: 34,
    borderRadius: RADII.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fef2f2",
  },
  portfolioTrade: { fontSize: 11, fontWeight: "800", color: COLORS.tealDark, textAlign: "right" },
  portfolioDescription: { fontSize: 11.5, lineHeight: 19, color: COLORS.textSecondary, textAlign: "right" },
  imagePickButton: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: SPACING.md,
    backgroundColor: COLORS.slateLight,
  },
  imagePickText: { flex: 1, fontSize: 11.5, fontWeight: "700", color: COLORS.navy, textAlign: "right", lineHeight: 18 },

  /* فروشگاه وابسته */
  shopRow: {
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    padding: SPACING.md,
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.md,
  },
  shopInfo: { flex: 1, minWidth: 0, gap: 3 },
  shopName: { fontSize: 13, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  shopDescription: { fontSize: 10.5, lineHeight: 17, color: COLORS.textSecondary, textAlign: "right" },
  requestButton: { height: 40, paddingHorizontal: 12 },
  connectedChip: {
    backgroundColor: "#ecfdf5",
    borderWidth: 1,
    borderColor: "#a7f3d0",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  connectedChipText: { fontSize: 10.5, fontWeight: "800", color: "#047857" },
  pendingChip: {
    backgroundColor: COLORS.amberBg,
    borderColor: COLORS.amberBorder,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  pendingChipText: { fontSize: 10.5, fontWeight: "800", color: COLORS.amberText },

  /* placeholders */
  placeholderCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: COLORS.border,
    padding: SPACING.xl,
    marginTop: SPACING.md,
    alignItems: "center",
    gap: SPACING.sm,
  },
  placeholderEmoji: { fontSize: 26 },
  placeholderTitle: { fontSize: 13.5, fontWeight: "900", color: COLORS.navy, textAlign: "center" },
  placeholderBody: { fontSize: 11.5, lineHeight: 19, color: COLORS.textSecondary, textAlign: "center" },
});
