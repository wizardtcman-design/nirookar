import { Ionicons } from "@expo/vector-icons";
import { useScreenTelemetry } from "../src/hooks/use-screen-telemetry";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useCallback, useEffect, useMemo, useState, type ComponentProps, type ReactNode } from "react";
import { tradeLabels } from "../src/use-auth-form";

import {
  AppShell,
  AppTextField,
  ConnectionBanner,
  HonestNotice,
  PrimaryButton,
  ROLE_APPEARANCE,
  SkeletonList,
  StatusChip,
  type ProfileStatus,
  type MainTabId,
} from "../src/ui";
import { COLORS, RADII, SPACING } from "../src/theme";
import { getRoleTitle, isAdminRole, useSession, type RegisteredUser } from "../src/session";
import { InstallerDashboard } from "../src/installer-panel";
import { VanetbarDashboard } from "../src/vanetbar-panel";
import { ShopDashboard } from "../src/shop-panel";
import { ChatThreadsSection, useChatUnreadCount } from "../src/chat";
import { DiscoverSection } from "../src/discover";
import { CustomerHomeSection } from "../src/customer-home";
import { CustomerPostsSection } from "../src/customer-posts";
import { CustomerOrdersSection } from "../src/orders-customer";
import { UnifiedWalletTab } from "../src/wallet-shared";
import {
  InstallerCard,
  filterInstallersByTradeKey,
  installerSpecialtiesLine,
  useShowcase,
  type ApiShowcaseInstaller,
} from "../src/showcase";
import { specialtyLabels } from "../src/use-auth-form";
import { validatePostalCode, validateRequiredText, validateSheba, type FieldValidation } from "@shared/validation";
import { CITY_FALLBACK_LABEL, SHOWCASE_FILTER_CATEGORIES, toPersianDigits } from "@shared/installer-catalog";
import { PAYMENT_KIND_FA, PAYMENT_STATUS_FA, type PaymentIntentStatus } from "@shared/order-core";
import { apiGet, apiPut, connectionErrorMessage } from "../src/lib/api-client";
import { compressImageTo200KB } from "../src/image-compressor";
import { formatJalaliDateTime } from "../src/orders-shared";
import { NotificationsBell } from "../src/notifications-bell";
import { PanelDrawerMobile } from "../src/panel-drawer";
import { subscribePanelTab } from "../src/panel-events";
import { AdminAnalytics } from "../src/admin-analytics";
import { AdminComplaintsMobile, AdminRatingsMobile, AdminReportsSummaryMobile } from "../src/ratings-complaints";
import { AdminUsers } from "../src/admin-users";
import { AdminBroadcasts } from "../src/admin-broadcasts";
import { AdminVanetbarsMobile, AdminCommissionMobile, AdminRentMobile } from "../src/admin-vanetbar";
import { MarketCartSection } from "../src/market-cart";
import * as ImagePicker from "expo-image-picker";

/**
 * پنل اختصاصی نقش — بیلد 014 (دستور مالک): اتصال واقعی به API.
 *
 * همه بخش‌ها از سرور واقعی می‌خوانند و هیچ داده نمایشی جعلی وجود ندارد:
 *  - مشتری: ویترین نصاب‌ها (API) + منتخب‌های من (API) + موتور ثبت سفارش و
 *    کارتابل سفارش‌های من (بیلد 015 — سه روش قیمت‌گذاری + اقساط BNPL) +
 *    کیف پول واقعی (GET /api/customer/wallet) + پروفایل من (داده واقعی نشست)
 *  - نصاب: پنل تب‌بندی‌شده بیلد 013 با API واقعی (نمونه‌کار، فروشگاه وابسته، مدارک)
 *  - فروشگاه: پنل ۶ تب جدید (src/shop-panel.tsx) با APIهای فروشگاه
 *  - مدیران: داشبورد مدیریتی با GET /api/admin/overview (آمار واقعی)
 *  - کارت تکمیل مدارک: PUT /api/profile/documents واقعی (بدون شبیه‌سازی)
 */

/* ─────────── بنر اتصال نشست ─────────── */

/** بنر قرمز اتصال — در بالای همه پنل‌ها وقتی نشست/سرور در دسترس نیست */
function SessionConnectionBanner() {
  const { connection, connectionMessage, retryConnection } = useSession();
  const [busy, setBusy] = useState(false);
  if (connection !== "error" || !connectionMessage) return null;
  return (
    <ConnectionBanner
      message={connectionMessage}
      busy={busy}
      onRetry={() => {
        setBusy(true);
        void retryConnection().finally(() => setBusy(false));
      }}
    />
  );
}

/* ─────────── کارت هویت مشترک ─────────── */

function IdentityCard({
  displayName,
  phone,
  role,
  status,
  extra,
  memberSinceText,
  trailing,
}: {
  displayName: string;
  phone: string;
  role: "customer" | "installer" | "shop";
  status?: ProfileStatus;
  extra?: string;
  memberSinceText?: string;
  /** بیلد 017 — زنگ اعلان‌ها در سربرگ پنل مشتری/نصاب */
  trailing?: ReactNode;
}) {
  const appearance = ROLE_APPEARANCE[role];
  return (
    <View style={styles.identityCard}>
      <View style={[styles.identityIconWrap, { backgroundColor: appearance.soft }]}>
        <Ionicons name={appearance.icon} size={30} color={appearance.color} />
      </View>
      <View style={styles.identityTextWrap}>
        <Text style={styles.identityName} numberOfLines={1}>
          {displayName}
        </Text>
        <Text style={styles.identityPhone}>{phone}</Text>
        {extra ? <Text style={styles.identityExtra} numberOfLines={2}>{extra}</Text> : null}
        {memberSinceText ? <Text style={styles.identityMembership}>{memberSinceText}</Text> : null}
      </View>
      {status ? (
        <View style={styles.identityChipWrap}>
          <StatusChip status={status} />
        </View>
      ) : null}
      {trailing ? <View style={styles.identityTrailing}>{trailing}</View> : null}
    </View>
  );
}

/* ─────────── قالب‌بندی مبلغ تومان با ارقام و جداکننده فارسی ─────────── */

function formatToman(value: number): string {
  return `${toPersianDigits(value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, "٬"))} تومان`;
}

/** بِج وضعیت پرداخت تاریخچه کیف پول مشتری — بدون آبی/ایندگو (بیلد 017) */
function CustomerPaymentStatusChip({ status }: { status: string }) {
  const key = (status ?? "INITIATED") as PaymentIntentStatus;
  const colors =
    key === "CAPTURED"
      ? { bg: "#ecfdf5", color: "#047857", border: "#a7f3d0" }
      : key === "REFUNDED" || key === "FAILED"
        ? { bg: "#fef2f2", color: "#b91c1c", border: "#fecaca" }
        : { bg: "#f8fafc", color: "#64748b", border: "#e2e8f0" };
  return (
    <View style={[styles.paymentStatusChip, { backgroundColor: colors.bg, borderColor: colors.border }]}>
      <Text style={[styles.paymentStatusChipText, { color: colors.color }]}>
        {PAYMENT_STATUS_FA[key] ?? key}
      </Text>
    </View>
  );
}

/* ─────────── داشبورد کامل مشتری — بیلد 020 + بیلد ۰۲۲: سبد بازار باسلامی ─────────── */

/**
 * تب‌های پنل مشتری — بیلد ۰۲۲ (دستور مالک): پنج تب اصلی نوار بالا
 *   خانه / 🔍 کشف / 🛒 سبد / 💬 گفتگوها / 👤 پروفایل
 * تب‌های قبلی «آگهی‌ها / ویترین / منتخب‌ها / سفارش‌ها» حذف نشده‌اند — از تب
 * «پروفایل» به‌عنوان بخش‌های دوم در دسترس‌اند (الگوی پنل فروشگاه).
 */
type CustomerPanelTab = "home" | "discover" | "cart" | "chat" | "profile" | "posts" | "showcase" | "favorites" | "orders" | "wallet";
type IoniconName = ComponentProps<typeof Ionicons>["name"];

const CUSTOMER_TABS: readonly { key: CustomerPanelTab; label: string; icon: IoniconName }[] = [
  { key: "home", label: "🏠 خانه", icon: "home-outline" },
  { key: "discover", label: "🔍 کشف", icon: "compass-outline" },
  { key: "cart", label: "🛒 سبد", icon: "cart-outline" },
  { key: "chat", label: "💬 گفتگوها", icon: "chatbubbles-outline" },
  { key: "wallet", label: "💰 کیف پول", icon: "wallet-outline" },
  { key: "profile", label: "👤 پروفایل", icon: "person-outline" },
] as const;

/** تب‌های قدیمی — در نوار بالا نیستند ولی همه از پروفایل باز می‌شوند */
const PROFILE_SUB_TABS: readonly CustomerPanelTab[] = ["orders", "posts", "showcase", "favorites"];

const PROFILE_SUB_BUTTONS: readonly { key: CustomerPanelTab; label: string; icon: IoniconName }[] = [
  { key: "orders", label: "📦 سفارش‌ها و کیف پول", icon: "receipt-outline" },
  { key: "posts", label: "📢 آگهی‌های من", icon: "megaphone-outline" },
  { key: "showcase", label: "ویترین نصاب‌ها", icon: "grid-outline" },
  { key: "favorites", label: "⭐ نصاب‌های منتخب من", icon: "star" },
] as const;

/** داده کیف پول واقعی از GET /api/customer/wallet — بیلد 017: + تاریخچه پرداخت‌ها */
interface WalletPaymentItem {
  id: string;
  orderNumber: string;
  amount: number;
  kind: string;
  status: string;
  gateway: string;
  refId: string | null;
  cardMask: string | null;
  createdAt: string;
  capturedAt: string | null;
}

interface WalletData {
  balance: number;
  bnpl: { enabled: boolean; installments: number; label: string; approved: boolean };
  /* بیلد 017 */
  payments?: WalletPaymentItem[];
  totalPaid?: number;
  totalRefunded?: number;
}

function CustomerDashboard({ user, initialTab, initialQuery, initialCategory, onTabChange }: { user: RegisteredUser; initialTab?: CustomerPanelTab; initialQuery?: string; initialCategory?: string; onTabChange?: (tab: CustomerPanelTab) => void }) {
  const router = useRouter();
  const { installers, loading, errorMessage, reload, favoriteList, toggleFavorite, favoritesLoading } = useShowcase();
  // بیلد ۰۲۲ — تب اول «🏠 خانه»؛ پنج تب اصلی + بخش‌های دوم پروفایل
  const [activeTab, setActiveTab] = useState<CustomerPanelTab>(initialTab ?? "home");
  useEffect(() => {
    onTabChange?.(activeTab);
  }, [activeTab, onTabChange]);

  /* بیلد 026 — پیمایش منوی کشویی به تب داشبورد (همگام با وب) */
  useEffect(() => {
    return subscribePanelTab(({ tab }) => {
      const mapping: Record<string, CustomerPanelTab> = {
        profile: "profile",
        wallet: "wallet",
        orders: "orders",
        posts: "posts",
        chats: "chat",
        notifications: "profile",
        complaints: "profile",
        "complaint-new": "profile",
        "complaint-list": "profile",
        "complaint-chat": "profile",
        "my-ratings": "orders",
        referral: "profile",
      };
      const mapped = tab ? mapping[tab] : undefined;
      if (mapped) setActiveTab(mapped);
    });
  }, []);
  const chatUnread = useChatUnreadCount(20);
  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [walletLoading, setWalletLoading] = useState(true);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [busyFavoriteId, setBusyFavoriteId] = useState<string | null>(null);

  /* بیلد ۰۲۲ — بِج سبد خرید: GET /api/cart/count سبک */
  const [cartCount, setCartCount] = useState(0);
  const loadCartCount = useCallback(async () => {
    try {
      const data = await apiGet<{ ok: boolean; count: number; lines: number }>("/api/cart/count");
      setCartCount(data.count ?? 0);
    } catch {
      /* مهمان یا خطا — بدون بِج */
    }
  }, []);

  useEffect(() => {
    void loadCartCount();
  }, [loadCartCount, activeTab]);

  const loadWallet = useCallback(async () => {
    setWalletLoading(true);
    setWalletError(null);
    try {
      const data = await apiGet<{ ok: boolean; wallet: WalletData }>("/api/customer/wallet");
      setWallet(data.wallet);
    } catch (error) {
      setWalletError(connectionErrorMessage(error));
    } finally {
      setWalletLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === "orders") void loadWallet();
  }, [activeTab, loadWallet]);

  const filteredInstallers = useMemo(
    () => filterInstallersByTradeKey(installers, "all"),
    [installers],
  );

  return (
    <>
      <SessionConnectionBanner />

      {/* نوار تب‌های پنل مشتری — بیلد ۰۲۲: پنج تب اصلی */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.customerTabBar}
      >
        {CUSTOMER_TABS.map((tab) => {
          const active = activeTab === tab.key || (tab.key === "profile" && PROFILE_SUB_TABS.includes(activeTab));
          return (
            <Pressable
              key={tab.key}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => setActiveTab(tab.key)}
              style={({ pressed }) => [
                styles.customerTabPill,
                active && styles.customerTabPillActive,
                pressed && { opacity: 0.9 },
              ]}
            >
              <Ionicons name={tab.icon} size={14} color={active ? "#ffffff" : COLORS.textSecondary} />
              <Text style={[styles.customerTabText, active && styles.customerTabTextActive]}>{tab.label}</Text>
              {tab.key === "chat" && chatUnread > 0 ? (
                <View style={styles.customerTabBadge}>
                  <Text style={styles.customerTabBadgeText}>{chatUnread}</Text>
                </View>
              ) : null}
              {tab.key === "cart" && cartCount > 0 ? (
                <View style={styles.customerTabBadge}>
                  <Text style={styles.customerTabBadgeText}>{cartCount > 9 ? "۹+" : toPersianDigits(cartCount)}</Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>

      {/* بیلد ۰۲۲ — نوار بازگشت برای بخش‌های دوم پروفایل (تب‌های قدیمی) */}
      {PROFILE_SUB_TABS.includes(activeTab) ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="بازگشت به پروفایل"
          onPress={() => setActiveTab("profile")}
          style={({ pressed }) => [styles.subTabBackBar, pressed && { opacity: 0.85 }]}
        >
          <Ionicons name="arrow-forward" size={14} color={COLORS.navy} />
          <Text style={styles.subTabBackText}>بازگشت به پروفایل — بخش دوم</Text>
        </Pressable>
      ) : null}

      {/* ── تب ۱: 🏠 خانه Rich — بیلد ۰۲۰ (هم‌ساخت وب) ── */}
      {activeTab === "home" ? <CustomerHomeSection /> : null}

      {/* ── تب ۲: کشف و جستجو — بیلد ۰۲۰ سرچ یکپارچه سه‌ستونی؛ بیلد ۰۲۲: + محصولات ── */}
      {activeTab === "discover" ? (
        <DiscoverSection
          initialQuery={initialQuery}
          initialCategory={initialCategory}
          onOpenVanetbar={() => router.push("/vanetbar-order")}
        />
      ) : null}

      {/* ── تب ۲: 🛒 سبد خرید بازار — بیلد ۰۲۲ (گروه‌بندی فروشگاهی + چک‌اوت امانی) ── */}
      {activeTab === "cart" ? <MarketCartSection onCountChange={setCartCount} /> : null}

      {/* ── تب ۳: 📢 آگهی‌های مشتریان — بیلد ۰۲۰ (هم‌ساخت وب) ── */}
      {activeTab === "posts" ? <CustomerPostsSection role="customer" /> : null}

      {/* ── تب ۴: ویترین نصاب‌ها — داده واقعی سرور (بیلد 014) ── */}
      {activeTab === "showcase" ? (
        <>
          {/* بیلد ۰۱۸ — کارت ویژه خدمت «وانت بار» — بخش سرویس‌ها (دستور مالک) */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="ثبت سفارش حمل بار با وانت بار"
            onPress={() => {
              /* کارت ویژه → ویزارد سفارش روی تب سفارش‌ها با شغل وانت بار */
              setActiveTab("orders");
            }}
            style={({ pressed }) => [styles.vanetbarCard, pressed && { opacity: 0.95 }]}
          >
            <View style={styles.vanetbarIconWrap}>
              <Text style={styles.vanetbarIconEmoji}>🚚</Text>
            </View>
            <View style={styles.vanetbarTextWrap}>
              <Text style={styles.vanetbarTitle}>وانت بار دارم</Text>
              <Text style={styles.vanetbarSubtitle}>
                حمل بار دکوراسیون و ساختمان — قیمت پایه + هر کیلومتر، با همان سه روش قیمت‌گذاری نیروکار (از تب سفارش‌ها)
              </Text>
            </View>
            <View style={styles.vanetbarBadge}>
              <Text style={styles.vanetbarBadgeText}>سفارش حمل</Text>
            </View>
          </Pressable>

          {/* بیلد ۰۲۲ — فراخوانی صادقانه بعدی (دستور مالک، بخش ۶) */}
          <View style={styles.nextBuildBanner}>
            <Text style={styles.nextBuildBannerText}>
              ⭐ در بیلد ۰۲۴: امتیازدهی چندمعیاره، داوری شکایات و انتشار نسخه ۱٫۰٫۰
            </Text>
          </View>

          <View style={styles.showcaseCard}>
            <Text style={styles.showcaseTitle}>جدول رقابت ستاره‌ای نصاب‌های {CITY_FALLBACK_LABEL}</Text>
            <Text style={styles.showcaseSubtitle}>
              مرتب‌شده بر اساس امتیاز و تعداد نصب موفق؛ برای دیدن پروفایل عمومی روی کارت بزنید
            </Text>

            {/* نوار دسته‌بندی خدمات — از رجیستری مشاغل (هم‌تراز وب) */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.categoryBar}
            >
              {SHOWCASE_FILTER_CATEGORIES.map((category) => (
                <View key={category.key} style={[styles.categoryPill, category.key === "all" && styles.categoryPillActive]}>
                  <Text style={[styles.categoryPillText, category.key === "all" && styles.categoryPillTextActive]}>
                    {category.emoji ? `${category.emoji} ` : ""}{category.label}
                  </Text>
                </View>
              ))}
            </ScrollView>

            {loading ? (
              <SkeletonList rows={3} />
            ) : errorMessage ? (
              <ConnectionBanner message={errorMessage} onRetry={() => void reload()} busy={loading} />
            ) : filteredInstallers.length > 0 ? (
              <View style={styles.leaderboardList}>
                {filteredInstallers.map((installer, index) => (
                  <InstallerCard key={installer.id} installer={installer} rank={index + 1} />
                ))}
              </View>
            ) : (
              <View style={styles.emptyCard}>
                <Ionicons name="search-outline" size={22} color={COLORS.textMuted} />
                <Text style={styles.emptyText}>هنوز نصابی در ویترین ثبت نشده است</Text>
              </View>
            )}
          </View>
        </>
      ) : null}

      {/* ── تب ۲: نصاب‌های منتخب من — API واقعی (بیلد 014) ── */}
      {activeTab === "favorites" ? (
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <Ionicons name="star" size={16} color="#f59e0b" />
            <Text style={styles.sectionCardTitle}>نصاب‌های منتخب من</Text>
          </View>
          {favoritesLoading ? (
            <SkeletonList rows={2} />
          ) : favoriteList.length > 0 ? (
            <View style={styles.favoriteList}>
              {favoriteList.map((installer: ApiShowcaseInstaller) => (
                <View key={installer.id} style={styles.favoriteRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`پروفایل نصاب ${installer.fullName}`}
                    onPress={() => {
                      void installer;
                    }}
                    style={styles.favoriteMain}
                  >
                    <Text style={styles.favoriteName}>{installer.fullName}</Text>
                    <Text style={styles.favoriteSpecialties} numberOfLines={1}>
                      {installerSpecialtiesLine(installer)}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`حذف ${installer.fullName} از منتخب‌ها`}
                    onPress={() => {
                      setBusyFavoriteId(installer.id);
                      void toggleFavorite(installer.id).finally(() => setBusyFavoriteId(null));
                    }}
                    hitSlop={8}
                    disabled={busyFavoriteId === installer.id}
                    style={styles.favoriteDelete}
                  >
                    <Ionicons name="trash-outline" size={16} color={COLORS.danger} />
                  </Pressable>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.favoriteEmpty}>
              هنوز نصابی انتخاب نکرده‌اید — از پروفایل نصاب «⭐ افزودن به نصاب‌های منتخب من» را بزنید
            </Text>
          )}
        </View>
      ) : null}

      {/* ── تب ۳: گفتگوهای من — بیلد ۰۱۸ (چت امن) ── */}
      {activeTab === "chat" ? (
        <View style={styles.sectionCard}>
          <ChatThreadsSection roleLabel="مشتری" />
        </View>
      ) : null}

      {/* ── تب ۴: سفارش‌ها و کیف پول — موتور سفارش واقعی (بیلد 015) ── */}
      {activeTab === "orders" ? (
        <>
          <CustomerOrdersSection />

          <View style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <Ionicons name="wallet-outline" size={16} color={COLORS.navy} />
              <Text style={styles.sectionCardTitle}>کیف پول و اعتبار اقساطی</Text>
            </View>
            {walletLoading ? (
              <SkeletonList rows={1} />
            ) : walletError ? (
              <ConnectionBanner message={walletError} onRetry={() => void loadWallet()} busy={walletLoading} />
            ) : wallet ? (
              <>
                <View style={styles.walletRow}>
                  <Text style={styles.walletBalance}>{formatToman(wallet.balance)}</Text>
                  <View style={styles.walletLiveChip}>
                    <Text style={styles.walletLiveChipText}>موجودی واقعی</Text>
                  </View>
                </View>
                {wallet.bnpl.enabled ? (
                  <Text style={styles.walletBnplText}>
                    اعتبار اقساطی فعال — پرداخت در {toPersianDigits(wallet.bnpl.installments)} قسط بدون ضامن
                  </Text>
                ) : (
                  <Text style={styles.walletBnplText}>اعتبار اقساطی غیرفعال</Text>
                )}

                {/* بیلد ۰۱۸ — فراخوانی صادقانه کیف پول یکپارچه (دستور مالک، بخش ۴) */}
                <View style={styles.nextBuildBanner}>
                  <Text style={styles.nextBuildBannerText}>
                    💰 در بیلد ۰۲۱: کیف پول یکپارچه هر ۳ نقش (مشتری، نصاب، فروشگاه) + تسویه شبا + لینک معرف ۳۰ روزه
                  </Text>
                </View>

                {/* ── بیلد 017 — مجموع پرداخت‌ها + مبلغ بازگشتی + تاریخچه پرداخت‌ها ── */}
                <View style={styles.walletTotalsRow}>
                  <View style={styles.walletTotalBox}>
                    <Text style={styles.walletTotalLabel}>مجموع پرداخت‌ها</Text>
                    <Text style={styles.walletTotalValue}>{formatToman(wallet.totalPaid ?? 0)}</Text>
                  </View>
                  <View style={styles.walletTotalBox}>
                    <Text style={styles.walletTotalLabel}>مبلغ بازگشتی</Text>
                    <Text style={[styles.walletTotalValue, styles.walletTotalRefund]}>{formatToman(wallet.totalRefunded ?? 0)}</Text>
                  </View>
                </View>

                {(wallet.payments?.length ?? 0) > 0 ? (
                  <View style={styles.walletHistoryWrap}>
                    <Text style={styles.walletHistoryTitle}>🧾 تاریخچه پرداخت‌ها (Sandbox)</Text>
                    <ScrollView
                      style={styles.walletHistoryScroll}
                      nestedScrollEnabled
                      showsVerticalScrollIndicator={false}
                    >
                      {wallet.payments!.map((payment) => (
                        <View key={payment.id} style={styles.walletPaymentRow}>
                          <View style={styles.walletPaymentTop}>
                            <Text style={styles.walletPaymentAmount}>{formatToman(payment.amount)}</Text>
                            <CustomerPaymentStatusChip status={payment.status} />
                          </View>
                          <Text style={styles.walletPaymentMeta}>
                            {PAYMENT_KIND_FA[payment.kind as keyof typeof PAYMENT_KIND_FA] ?? payment.kind}
                            {payment.orderNumber ? ` — سفارش ${payment.orderNumber}` : ""}
                          </Text>
                          {payment.refId ? (
                            <Text style={styles.walletPaymentMeta}>
                              شماره پیگیری: <Text style={styles.walletLtrValue}>{payment.refId}</Text>
                            </Text>
                          ) : null}
                          {payment.cardMask ? (
                            <Text style={styles.walletPaymentMeta}>
                              کارت: <Text style={styles.walletLtrValue}>{payment.cardMask}</Text>
                            </Text>
                          ) : null}
                          <Text style={styles.walletPaymentMeta}>
                            {formatJalaliDateTime(payment.capturedAt ?? payment.createdAt)}
                          </Text>
                        </View>
                      ))}
                    </ScrollView>
                  </View>
                ) : null}
              </>
            ) : null}
          </View>
        </>
      ) : null}

      {/* ── تب ۵: 💰 کیف پول یکپارچه سه‌نقشی — بیلد 023 (ماژول مشترک با وب) ── */}
      {activeTab === "wallet" ? <UnifiedWalletTab /> : null}

      {/* ── تب پروفایل من — داده واقعی نشست + بخش‌های دوم (بیلد ۰۲۲) ── */}
      {activeTab === "profile" ? (
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <Ionicons name="person-outline" size={16} color={COLORS.navy} />
            <Text style={styles.sectionCardTitle}>پروفایل مشتری</Text>
          </View>

          {/* بخش‌های دوم — همه مقصدهای قبلی نوار تب‌ها اینجا در دسترس‌اند */}
          <View style={styles.profileSubGrid}>
            {PROFILE_SUB_BUTTONS.map((button) => (
              <Pressable
                key={button.key}
                accessibilityRole="button"
                accessibilityLabel={button.label}
                onPress={() => setActiveTab(button.key)}
                style={({ pressed }) => [styles.profileSubButton, pressed && { opacity: 0.85 }]}
              >
                <Ionicons name={button.icon} size={16} color={COLORS.navy} />
                <Text style={styles.profileSubButtonText}>{button.label}</Text>
                <Ionicons name="chevron-back" size={13} color={COLORS.textMuted} />
              </Pressable>
            ))}
          </View>

          <View style={styles.customerInfoList}>
            <View style={styles.customerInfoRow}>
              <Text style={styles.customerInfoLabel}>نام و نام خانوادگی</Text>
              <Text style={styles.customerInfoValue}>{user.displayName}</Text>
            </View>
            <View style={styles.customerInfoRow}>
              <Text style={styles.customerInfoLabel}>شماره موبایل</Text>
              <Text style={styles.customerInfoValue}>{user.phone}</Text>
            </View>
            {user.nationalId ? (
              <View style={styles.customerInfoRow}>
                <Text style={styles.customerInfoLabel}>کد ملی</Text>
                <Text style={styles.customerInfoValue}>{user.nationalId}</Text>
              </View>
            ) : null}
            <View style={styles.customerInfoRow}>
              <Text style={styles.customerInfoLabel}>شهر</Text>
              <Text style={styles.customerInfoValue}>{CITY_FALLBACK_LABEL}</Text>
            </View>
          </View>
        </View>
      ) : null}
    </>
  );
}

/* ─────────── کارت تکمیل مدارک نصاب/فروشگاه — PUT واقعی (بیلد 014) ─────────── */

interface DocumentForm {
  postalCode: string;
  address: string;
  sheba: string;
}

interface DocumentErrors {
  postalCode?: string;
  address?: string;
  sheba?: string;
}

function DocumentsCard({
  roleLabel,
  isShop,
  status,
  onSubmitted,
}: {
  roleLabel: string;
  isShop: boolean;
  status: ProfileStatus;
  onSubmitted: () => Promise<void>;
}) {
  const [form, setForm] = useState<DocumentForm>({ postalCode: "", address: "", sheba: "" });
  const [errors, setErrors] = useState<DocumentErrors>({});
  const [submitDocError, setSubmitDocError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [docImages, setDocImages] = useState<{ idPhoto: string | null; certPhoto: string | null }>({
    idPhoto: null,
    certPhoto: null,
  });
  const [compressingKey, setCompressingKey] = useState<"idPhoto" | "certPhoto" | null>(null);

  const isEditable = status === "INCOMPLETE" || status === "REJECTED";

  function update<K extends keyof DocumentForm>(key: K, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  }

  /** انتخاب و فشرده‌سازی واقعی مدرک (≤۲۰۰KB) — بیلد 014 */
  async function pickDocImage(key: "idPhoto" | "certPhoto") {
    setCompressingKey(key);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setSubmitDocError("اجازه دسترسی به گالری داده نشد");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 1,
      });
      if (result.canceled || result.assets.length === 0) return;
      const compressed = await compressImageTo200KB(result.assets[0].uri);
      setDocImages((prev) => ({ ...prev, [key]: compressed.dataUrl }));
    } catch {
      setSubmitDocError("پردازش تصویر ناموفق بود");
    } finally {
      setCompressingKey(null);
    }
  }

  async function handleSubmit() {
    const nextErrors: DocumentErrors = {};
    const postalCheck: FieldValidation = validatePostalCode(form.postalCode);
    if (!postalCheck.ok) nextErrors.postalCode = postalCheck.message;
    const addressCheck: FieldValidation = validateRequiredText(form.address, 10);
    if (!addressCheck.ok) nextErrors.address = addressCheck.message ?? "آدرس دقیق را کامل وارد کنید";
    const shebaCheck: FieldValidation = validateSheba(form.sheba);
    if (!shebaCheck.ok) nextErrors.sheba = shebaCheck.message;
    setErrors(nextErrors);

    if (!docImages.idPhoto) {
      setSubmitDocError("تصویر شناسنامه/کارت ملی باید پیوست شود");
      return;
    }
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    setSubmitDocError(null);
    try {
      // PUT واقعی /api/profile/documents — کد پستی، شبا Mod-97، آدرس محرمانه، مدارک
      await apiPut("/api/profile/documents", {
        postalCode: form.postalCode.replace(/\D/g, ""),
        sheba: form.sheba.replace(/\s/g, "").toUpperCase(),
        ...(isShop
          ? { address: form.address.trim(), logoUrl: docImages.certPhoto ?? docImages.idPhoto, nationalCardUrl: docImages.idPhoto }
          : { residenceAddress: form.address.trim(), photoUrl: docImages.idPhoto, nationalCardUrl: docImages.certPhoto ?? docImages.idPhoto }),
      });
      await onSubmitted();
    } catch (error) {
      setSubmitDocError(error instanceof Error ? error.message : "ارسال مدارک ناموفق بود");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionHeaderRow}>
        <Ionicons name="clipboard-outline" size={16} color={COLORS.navy} />
        <Text style={styles.sectionCardTitle}>تکمیل احراز هویت و مدارک {roleLabel}</Text>
      </View>
      <Text style={styles.docIntro}>
        برای فعال شدن پرونده، اطلاعات مالی و آدرس را تکمیل کنید. آدرس محرمانه است و فقط برای هماهنگی مراجعه
        حضوری استفاده می‌شود.
      </Text>

      <StatusChip status={status} />

      {isEditable ? (
        <View style={styles.docForm}>
          <AppTextField
            label="کد پستی (۱۰ رقم)"
            placeholder="کد پستی ۱۰ رقمی"
            keyboardType="number-pad"
            value={form.postalCode}
            onChangeText={(value) => update("postalCode", value)}
            error={errors.postalCode}
          />
          <AppTextField
            label={isShop ? "آدرس دقیق فروشگاه (محرمانه)" : "آدرس دقیق محل سکونت (محرمانه)"}
            placeholder="خیابان، کوچه، پلاک، واحد"
            multiline
            style={styles.multiline}
            value={form.address}
            onChangeText={(value) => update("address", value)}
            error={errors.address}
          />
          <AppTextField
            label="شماره شبا (IR + ۲۴ رقم)"
            placeholder="IR..."
            autoCapitalize="characters"
            value={form.sheba}
            onChangeText={(value) => update("sheba", value)}
            error={errors.sheba}
          />

          <Text style={styles.docsLabel}>پیوست مدارک</Text>
          <View style={styles.docButtons}>
            <AttachButton
              label="تصویر شناسنامه / کارت ملی"
              attached={docImages.idPhoto !== null}
              busy={compressingKey === "idPhoto"}
              onPress={() => void pickDocImage("idPhoto")}
            />
            <AttachButton
              label={isShop ? "لوگو یا تصویر سردر" : "مدرک مهارتی / جواز کسب"}
              attached={docImages.certPhoto !== null}
              busy={compressingKey === "certPhoto"}
              onPress={() => void pickDocImage("certPhoto")}
            />
          </View>
          {submitDocError ? <Text style={styles.docError}>{submitDocError}</Text> : null}

          <Text style={styles.softeNote}>
            پس از ارسال مدارک، قرارداد و سفته به‌صورت حضوری در دفتر بررسی و تأیید می‌شود.
          </Text>

          <PrimaryButton
            label={submitting ? "در حال ارسال..." : "ارسال مدارک برای بررسی"}
            color={COLORS.teal}
            onPress={() => void handleSubmit()}
            disabled={submitting}
          />
        </View>
      ) : status === "PENDING_VERIFICATION" ? (
        <View style={styles.pendingBox}>
          <Ionicons name="time-outline" size={18} color={COLORS.amberText} />
          <Text style={styles.pendingText}>
            مدارک شما ارسال شده و در انتظار بررسی ادمین است. پس از تأیید حضوری قرارداد و سفته، پرونده فعال می‌شود.
          </Text>
        </View>
      ) : (
        <View style={styles.activeBox}>
          <Ionicons name="checkmark-circle" size={20} color="#047857" />
          <Text style={styles.activeText}>
            پرونده شما فعال است. اطلاعات بانکی و آدرس با موفقیت تأیید شده است.
          </Text>
        </View>
      )}
    </View>
  );
}

/** دکمه پیوست واقعی مدارک — انتخاب از گالری + فشرده‌ساز ۲۰۰KB (بیلد 014) */
function AttachButton({
  label,
  attached,
  busy,
  onPress,
}: {
  label: string;
  attached: boolean;
  busy: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={attached || busy}
      style={({ pressed }) => [styles.attachButton, attached && styles.attachButtonDone, pressed && { opacity: 0.9 }]}
    >
      <Ionicons
        name={attached ? "checkmark-circle" : busy ? "hourglass-outline" : "cloud-upload-outline"}
        size={16}
        color={attached ? "#047857" : COLORS.navy}
      />
      <Text style={[styles.attachText, attached && styles.attachTextDone]} numberOfLines={2}>
        {attached ? `${label} — پیوست شد` : busy ? `${label} — در حال فشرده‌سازی...` : label}
      </Text>
    </Pressable>
  );
}

/* ─────────── داشبورد مدیریتی — آمار واقعی سرور (بیلد 014) ─────────── */

interface AdminOverviewStats {
  users: number;
  customers: number;
  installersPending: number;
  installersActive: number;
  installersIncomplete: number;
  shopsPending: number;
  shopsActive: number;
  shopsIncomplete: number;
  orders: number;
}

function MiniChip({ label, tone }: { label: string; tone: string }) {
  const colors = TONE_COLORS[tone] ?? TONE_COLORS.slate;
  return (
    <View style={[styles.miniChip, { backgroundColor: colors.bg }]}>
      <Text style={[styles.miniChipText, { color: colors.text }]}>{label}</Text>
    </View>
  );
}

const TONE_COLORS: Record<string, { bg: string; text: string }> = {
  green: { bg: "#ecfdf5", text: "#047857" },
  amber: { bg: COLORS.amberBg, text: COLORS.amberText },
  red: { bg: "#fef2f2", text: "#b91c1c" },
  slate: { bg: COLORS.slateLight, text: COLORS.textSecondary },
  teal: { bg: COLORS.tealLight, text: COLORS.tealDark },
};

function AdminDashboard({ adminTitle }: { adminTitle: string }) {
  /* بیلد 025 — تب چهارم: شکایات/امتیازها/گزارش (نوار پایین تغییری نمی‌کند) */
  const [adminTab, setAdminTab] = useState<"analytics" | "users" | "broadcasts" | "reviews" | "b027">("analytics");

  const TABS: { id: "analytics" | "users" | "broadcasts" | "reviews" | "b027"; label: string; icon: ComponentProps<typeof Ionicons>["name"] }[] = [
    { id: "analytics", label: "📊 آمار", icon: "stats-chart-outline" },
    { id: "users", label: "👥 کاربران", icon: "people-outline" },
    { id: "broadcasts", label: "📨 اعلان", icon: "megaphone-outline" },
    { id: "reviews", label: "🛡️ شکایات/امتیاز", icon: "shield-outline" },
    /* بیلد 027 — وانت بارها + کمیسیون + اجارهٔ غرفه (S9) */
    { id: "b027", label: "🚚 وانت/مالی", icon: "cube-outline" },
  ];

  return (
    <>
      <SessionConnectionBanner />

      <View style={styles.adminBanner}>
        <Ionicons name="shield-checkmark" size={18} color="#b45309" />
        <Text style={styles.adminBannerText}>
          پنل مدیریت — نقش: {adminTitle} (بیلد 021 — آمار خودکار + مدیریت کاربران + اعلان گروهی)
        </Text>
      </View>

      {/* تب‌های پنل مدیریت — بیلد 021 + بیلد 025 */}
      <View style={styles.adminTabRow}>
        {TABS.map((tab) => (
          <Pressable
            key={tab.id}
            accessibilityRole="button"
            accessibilityLabel={tab.label}
            onPress={() => setAdminTab(tab.id)}
            style={[styles.adminTabChip, adminTab === tab.id && styles.adminTabChipActive]}
          >
            <Ionicons name={tab.icon} size={13} color={adminTab === tab.id ? COLORS.white : COLORS.textSecondary} />
            <Text style={[styles.adminTabChipText, adminTab === tab.id && styles.adminTabChipTextActive]}>{tab.label}</Text>
          </Pressable>
        ))}
      </View>

      {adminTab === "analytics" ? <AdminAnalytics /> : null}
      {adminTab === "users" ? <AdminUsers /> : null}
      {adminTab === "broadcasts" ? <AdminBroadcasts /> : null}
      {adminTab === "reviews" ? <AdminReviewsTabMobile /> : null}
      {/* بیلد 027 — وانت بارها + کمیسیون + اجاره */}
      {adminTab === "b027" ? <AdminBuild027TabMobile /> : null}

      <HonestNotice
        title="مدیریت کامل"
        body="عملیات پیشرفته (تنظیمات، Audit Log، فروشگاه‌ها، سفارش‌ها، اقدام مالی شکایت، خروجی CSV) در پنل مدیریت نسخه وب انجام می‌شود؛ این بخش صف شکایات، امتیازها و گزارش خلاصه با API واقعی سرور را نمایش می‌دهد."
      />
    </>
  );
}

/** بیلد 025 — تب شکایات/امتیازها/گزارش پنل مدیریت موبایل */
function AdminReviewsTabMobile() {
  const [subTab, setSubTab] = useState<"complaints" | "ratings" | "reports">("complaints");

  return (
    <View>
      <View style={styles.adminTabRow}>
        {([
          { id: "complaints", label: "صف شکایات" },
          { id: "ratings", label: "امتیازها" },
          { id: "reports", label: "گزارش خلاصه" },
        ] as const).map((tab) => (
          <Pressable
            key={tab.id}
            accessibilityRole="button"
            onPress={() => setSubTab(tab.id)}
            style={[styles.adminTabChip, subTab === tab.id && styles.adminTabChipActive]}
          >
            <Text style={[styles.adminTabChipText, subTab === tab.id && styles.adminTabChipTextActive]}>{tab.label}</Text>
          </Pressable>
        ))}
      </View>
      {subTab === "complaints" ? <AdminComplaintsMobile /> : null}
      {subTab === "ratings" ? <AdminRatingsMobile /> : null}
      {subTab === "reports" ? <AdminReportsSummaryMobile /> : null}
    </View>
  );
}

/** بیلد 027 — تب وانت بار/کمیسیون/اجاره پنل مدیریت موبایل (S9) */
function AdminBuild027TabMobile() {
  const [subTab, setSubTab] = useState<"vanetbars" | "commission" | "rent">("vanetbars");

  return (
    <View>
      <View style={styles.adminTabRow}>
        {([
          { id: "vanetbars", label: "🚚 وانت بارها" },
          { id: "commission", label: "💰 کمیسیون حرفه‌ها" },
          { id: "rent", label: "🏷️ اجارهٔ غرفه" },
        ] as const).map((tab) => (
          <Pressable
            key={tab.id}
            accessibilityRole="button"
            onPress={() => setSubTab(tab.id)}
            style={[styles.adminTabChip, subTab === tab.id && styles.adminTabChipActive]}
          >
            <Text style={[styles.adminTabChipText, subTab === tab.id && styles.adminTabChipTextActive]}>{tab.label}</Text>
          </Pressable>
        ))}
      </View>
      {subTab === "vanetbars" ? <AdminVanetbarsMobile /> : null}
      {subTab === "commission" ? <AdminCommissionMobile /> : null}
      {subTab === "rent" ? <AdminRentMobile /> : null}
    </View>
  );
}

/* ─────────── صفحه اصلی پنل ─────────── */

export default function PanelScreen() {
  /* بیلد 021 — Telemetry خودکار صفحه */
  useScreenTelemetry("/panel");

  const router = useRouter();
  // بیلد ۰۲۰ — نوار پایین نقش‌محور با پارامتر tab + q/categoryCode از خانه مشتری
  const routeParams = useLocalSearchParams<{ tab?: string; q?: string; categoryCode?: string; trade?: string }>();
  const { user, logout, deleteMyAccount, profileStatus, refreshProfileStatus } = useSession();

  const adminTitle = useMemo(
    () => (user && isAdminRole(user.role) ? getRoleTitle(user.role) : null),
    [user],
  );

  if (!user) {
    // بدون نشست — به ورود هدایت می‌شود
    return (
      <AppShell active="auth" title="پنل کاربری">
        <View style={styles.guestCard}>
          <Ionicons name="lock-closed-outline" size={30} color={COLORS.textMuted} />
          <Text style={styles.guestText}>برای دیدن پنل، ابتدا وارد حساب خود شوید.</Text>
          <PrimaryButton label="رفتن به ورود" onPress={() => router.replace("/login")} />
        </View>
      </AppShell>
    );
  }

  if (adminTitle) {
    return (
      <AppShell active="auth" title="پنل مدیریت">
        <AdminDashboard adminTitle={adminTitle} />
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            void logout().finally(() => router.replace("/login"));
          }}
          style={({ pressed }) => [styles.logoutWide, pressed && { opacity: 0.85 }]}
        >
          <Ionicons name="log-out-outline" size={16} color={COLORS.danger} />
          <Text style={styles.logoutWideText}>خروج از حساب مدیر</Text>
        </Pressable>
      </AppShell>
    );
  }

  const isInstaller = user.role === "installer";
  const isShop = user.role === "shop";
  const roleLabel = isInstaller ? "نصاب" : isShop ? "فروشگاه" : "مشتری";

  const profileExtra = isInstaller
    ? `شغل‌ها: ${tradeLabels((user as { mainTrade?: string }).mainTrade, [])}`
    : isShop
      ? `نام فروشگاه: ${(user as { shopName?: string }).shopName ?? user.displayName}`
      : user.nationalId
        ? `کد ملی: ${user.nationalId}`
        : undefined;

  const docStatus = (isInstaller || isShop ? (profileStatus ?? "INCOMPLETE") : undefined) as ProfileStatus | undefined;

  // بیلد ۰۲۲ — پارامتر تب نوار پایین برای فروشگاه (محصولات / سفارش‌ها / نصاب‌ها / درخواست‌ها / پروفایل)
  const shopInitialTab =
    routeParams.tab === "installers" ||
    routeParams.tab === "requests" ||
    routeParams.tab === "profile" ||
    routeParams.tab === "home" ||
    routeParams.tab === "products" ||
    routeParams.tab === "orders"
      ? (routeParams.tab as "installers" | "requests" | "profile" | "home" | "products" | "orders")
      : undefined;

  /* هایلایت نوار پایین نقش‌محور — از تب جاری پنل نگاشت می‌شود (بیلد ۰۲۲: + سبد/محصولات) */
  const [navTab, setNavTab] = useState<MainTabId>(() =>
    routeParams.tab === "posts"
      ? "panel-posts"
      : routeParams.tab === "discover"
        ? "panel-discover"
        : routeParams.tab === "chat"
          ? "panel-chat"
          : routeParams.tab === "profile"
            ? "panel-profile"
            : routeParams.tab === "orders"
              ? "panel-orders"
              : routeParams.tab === "cart"
                ? "panel-cart"
                : routeParams.tab === "products"
                  ? "panel-products"
                  : routeParams.tab === "calendar"
                    ? "panel-calendar"
                    : routeParams.tab === "installers"
                      ? "panel-installers"
                      : routeParams.tab === "requests"
                        ? "panel-requests"
                        : user?.role === "installer" || user?.role === "shop"
                          ? "panel-profile"
                          : "home",
  );
  /* بیلد 026 — منوی کشویی سه‌خط (همگام با وب) + نوع سرویس ارائه‌دهنده */
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [providerKind, setProviderKind] = useState<string>("SERVICE");

  useEffect(() => {
    let cancelled = false;
    apiGet<{ ok: boolean; context?: { providerKind?: string } }>("/api/me/panel-context")
      .then((data) => {
        if (!cancelled && data.ok && data.context?.providerKind) {
          setProviderKind(data.context.providerKind);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const handlePanelTabChange = useCallback((tab: string) => {
    const mapped: Record<string, MainTabId> = {
      home: "home",
      discover: "panel-discover",
      posts: "panel-posts",
      chat: "panel-chat",
      profile: "panel-profile",
      orders: "panel-orders",
      cart: "panel-cart",
      products: "panel-products",
      calendar: "panel-calendar",
      installers: "panel-installers",
      requests: "panel-requests",
      /* بیلد 027 — تب‌های پنل وانت بار */
      trips: "panel-orders",
      revenue: "home",
      vehicle: "panel-profile",
    };
    const next = mapped[tab];
    if (next) setNavTab(next);
  }, []);

  const refreshStatus = useCallback(async () => {
    await refreshProfileStatus();
  }, [refreshProfileStatus]);

  return (
    <AppShell active={navTab} title={`پنل ${roleLabel}`}>
      {/* بیلد 026 — ردیف منوی کشویی: نام + نقش، زیر آن دکمه سه‌خط */}
      <View style={styles.drawerRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="باز کردن منو"
          onPress={() => setDrawerOpen(true)}
          style={({ pressed }) => [styles.drawerButton, pressed && { opacity: 0.8 }]}
        >
          <Ionicons name="menu" size={20} color={COLORS.navy} />
        </Pressable>
      </View>
      <PanelDrawerMobile
        visible={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        dashboardType={
          isInstaller
            ? (providerKind === "TRANSPORT" ? "VANETBAR" : "INSTALLER")
            : user.role === "shop"
              ? "SHOP"
              : "CUSTOMER"
        }
        displayName={user.displayName}
        roleLabel={roleLabel}
      />
      <IdentityCard
        displayName={user.displayName}
        phone={user.phone}
        role={user.role as "customer" | "installer" | "shop"}
        status={docStatus}
        extra={profileExtra}
        trailing={isInstaller || user.role === "customer" ? <NotificationsBell /> : undefined}
      />

      {isInstaller ? (
        providerKind === "TRANSPORT" ? (
          /* بیلد 027 — پنل مستقل وانت بار موبایل (جدای پنل نصاب) */
          <VanetbarDashboard
            onTabChange={handlePanelTabChange}
          />
        ) : (
          <InstallerDashboard
            user={user}
            docStatus={docStatus ?? "INCOMPLETE"}
            onTabChange={handlePanelTabChange}
            documentsCard={
              <DocumentsCard
                roleLabel={roleLabel}
                isShop={false}
                status={docStatus ?? "INCOMPLETE"}
                onSubmitted={refreshStatus}
              />
            }
          />
        )
      ) : isShop ? (
        <ShopDashboard user={user} initialTab={shopInitialTab} onTabChange={handlePanelTabChange} />
      ) : (
        <CustomerDashboard
          user={user}
          initialTab={
            routeParams.tab === "home" ||
            routeParams.tab === "discover" ||
            routeParams.tab === "cart" ||
            routeParams.tab === "posts" ||
            routeParams.tab === "showcase" ||
            routeParams.tab === "favorites" ||
            routeParams.tab === "chat" ||
            routeParams.tab === "orders" ||
            routeParams.tab === "profile"
              ? (routeParams.tab as CustomerPanelTab)
              : undefined
          }
          initialQuery={typeof routeParams.q === "string" ? routeParams.q : undefined}
          initialCategory={typeof routeParams.categoryCode === "string" ? routeParams.categoryCode : undefined}
          onTabChange={handlePanelTabChange}
        />
      )}

      <View style={[styles.roleColorCard, { backgroundColor: ROLE_APPEARANCE[user.role as "customer" | "installer" | "shop"].soft }]}>
        <Ionicons name={ROLE_APPEARANCE[user.role as "customer" | "installer" | "shop"].icon} size={20} color={ROLE_APPEARANCE[user.role as "customer" | "installer" | "shop"].color} />
        <Text style={[styles.roleColorText, { color: ROLE_APPEARANCE[user.role as "customer" | "installer" | "shop"].color }]}>
          پنل {roleLabel} موبایل — متصل به سرور واقعی نیروکار (بیلد 014)
        </Text>
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => {
          void logout().finally(() => router.replace("/login"));
        }}
        style={({ pressed }) => [styles.logoutWide, pressed && { opacity: 0.85 }]}
      >
        <Ionicons name="log-out-outline" size={16} color={COLORS.danger} />
        <Text style={styles.logoutWideText}>خروج از حساب</Text>
      </Pressable>

      {/* بیلد 011 — حذف حساب واقعی و ثبت‌نام مجدد (محیط آزمایشی مالک) */}
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          Alert.alert(
            "حذف حساب من",
            "حساب شما با همه پرونده‌اش از سرور حذف می‌شود و از صفر ثبت‌نام می‌کنید. مطمئن هستید؟",
            [
              { text: "انصراف", style: "cancel" },
              {
                text: "حذف حساب من",
                style: "destructive",
                onPress: () => {
                  void deleteMyAccount().finally(() => router.replace("/login"));
                },
              },
            ],
          );
        }}
        style={({ pressed }) => [styles.deleteAccountWide, pressed && { opacity: 0.85 }]}
      >
        <Ionicons name="trash-outline" size={16} color={COLORS.danger} />
        <Text style={styles.deleteAccountText}>حذف حساب من و ثبت‌نام مجدد</Text>
      </Pressable>
    </AppShell>
  );
}

/* ─────────── استایل‌ها ─────────── */

const styles = StyleSheet.create({
  /* بیلد ۰۱۸ — کارت ویژه وانت بار + بنر بیلد بعد */
  vanetbarCard: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.md,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#fdba74",
    backgroundColor: "#fff7ed",
    padding: SPACING.md,
  },
  vanetbarIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: "#ffedd5",
    alignItems: "center",
    justifyContent: "center",
  },
  vanetbarIconEmoji: { fontSize: 22 },
  vanetbarTextWrap: { flex: 1 },
  vanetbarTitle: { fontSize: 14.5, fontWeight: "900", color: COLORS.navy },
  vanetbarSubtitle: { marginTop: 2, fontSize: 11.5, lineHeight: 19, color: COLORS.textSecondary },
  vanetbarBadge: { backgroundColor: "#f97316", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  vanetbarBadgeText: { color: "#ffffff", fontSize: 11, fontWeight: "800" },
  nextBuildBanner: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#c4b5fd",
    backgroundColor: "#f5f3ff",
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
  },
  nextBuildBannerText: { fontSize: 12, fontWeight: "700", lineHeight: 20, color: "#6d28d9" },

  /* هویت کوتاه */
  identityCard: {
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
  identityIconWrap: { width: 56, height: 56, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  identityTextWrap: { flex: 1, minWidth: 0, gap: 2 },
  identityName: { fontSize: 16, fontWeight: "900", color: COLORS.navy },
  identityPhone: { fontSize: 12, color: COLORS.textSecondary, fontVariant: ["tabular-nums"] },
  identityExtra: { fontSize: 11, color: COLORS.textSecondary, lineHeight: 17 },
  identityMembership: { fontSize: 10.5, color: COLORS.textMuted },
  identityChipWrap: { alignItems: "flex-end", gap: 4 },
  identityTrailing: { alignItems: "flex-end" },

  /* ── بیلد 017 — کیف پول مشتری: مجموع پرداخت‌ها + تاریخچه (Sandbox) ── */
  paymentStatusChip: {
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  paymentStatusChipText: { fontSize: 10, fontWeight: "800" },
  walletTotalsRow: { flexDirection: "row-reverse", gap: SPACING.sm },
  walletTotalBox: {
    flex: 1,
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: 4,
  },
  walletTotalLabel: { fontSize: 11, fontWeight: "700", color: COLORS.textSecondary, textAlign: "right" },
  walletTotalValue: { fontSize: 13, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  walletTotalRefund: { color: COLORS.danger },
  walletHistoryWrap: { gap: SPACING.sm },
  walletHistoryTitle: { fontSize: 12.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  walletHistoryScroll: { maxHeight: 260 },
  walletPaymentRow: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingVertical: 10,
    gap: 4,
  },
  walletPaymentTop: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  walletPaymentAmount: { fontSize: 12.5, fontWeight: "900", color: COLORS.tealDark },
  walletPaymentMeta: { fontSize: 10.5, lineHeight: 17, color: COLORS.textSecondary, textAlign: "right" },
  walletLtrValue: { writingDirection: "ltr", fontVariant: ["tabular-nums"] },

  /* بنر اتصال جلسه */
  sessionBannerGap: { marginBottom: SPACING.md },

  /* تب‌های پنل مشتری */
  customerDemoTag: { fontSize: 10.5, color: COLORS.textMuted, textAlign: "center" },
  customerTabBar: { gap: 8, paddingBottom: 4 },
  customerTabPill: {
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
  customerTabPillActive: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  customerTabText: { fontSize: 12, fontWeight: "800", color: COLORS.textSecondary },
  customerTabBadge: { backgroundColor: "#f97316", borderRadius: 999, minWidth: 16, paddingHorizontal: 5, paddingVertical: 1, alignItems: "center" },
  customerTabBadgeText: { color: "#ffffff", fontSize: 10, fontWeight: "800" },
  customerTabTextActive: { color: "#ffffff" },

  /* بیلد ۰۲۲ — بازگشت بخش‌های دوم پروفایل + دکمه‌های بخش دوم */
  subTabBackBar: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 6,
    backgroundColor: COLORS.tealLight,
    borderWidth: 1,
    borderColor: "#99f6e4",
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
  },
  subTabBackText: { fontSize: 11.5, fontWeight: "900", color: COLORS.tealDark },
  profileSubGrid: { gap: 6 },
  profileSubButton: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 11,
  },
  profileSubButtonText: { flex: 1, fontSize: 12, fontWeight: "900", color: COLORS.navy },

  /* ویترین */
  promoBanner: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.md,
    backgroundColor: COLORS.tealLight,
    borderRadius: RADII.lg,
    padding: SPACING.md,
  },
  promoBannerText: { flex: 1, fontSize: 12, fontWeight: "800", color: COLORS.tealDark, lineHeight: 18 },
  showcaseCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm + 2,
  },
  showcaseTitle: { fontSize: 14.5, fontWeight: "900", color: COLORS.navy },
  showcaseSubtitle: { fontSize: 11, color: COLORS.textSecondary, lineHeight: 17 },
  categoryBar: { gap: 6, paddingVertical: 4 },
  categoryPill: {
    backgroundColor: COLORS.slateLight,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  categoryPillActive: { backgroundColor: COLORS.navy },
  categoryPillText: { fontSize: 11.5, fontWeight: "800", color: COLORS.textSecondary },
  categoryPillTextActive: { color: "#ffffff" },
  leaderboardList: { gap: SPACING.sm + 2 },
  emptyCard: {
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.lg,
    paddingVertical: 28,
  },
  emptyText: { fontSize: 12, fontWeight: "800", color: COLORS.textMuted },
  showcaseDemoNote: { fontSize: 10, color: COLORS.textMuted, textAlign: "center" },

  /* منتخب‌ها */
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
  favoriteList: { gap: 8 },
  favoriteRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.md,
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  favoriteMain: { flex: 1, minWidth: 0, gap: 2 },
  favoriteName: { fontSize: 13, fontWeight: "900", color: COLORS.navy },
  favoriteSpecialties: { fontSize: 11, color: COLORS.textSecondary },
  favoriteDelete: { padding: 6 },
  favoriteEmpty: { fontSize: 11.5, lineHeight: 19, color: COLORS.textSecondary },

  /* سفارش‌ها و کیف پول */
  walletRow: { flexDirection: "row-reverse", alignItems: "center", gap: SPACING.md },
  walletBalance: { fontSize: 20, fontWeight: "900", color: COLORS.navy },
  walletDemoChip: { backgroundColor: COLORS.slateLight, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  walletDemoChipText: { fontSize: 10, fontWeight: "800", color: COLORS.textMuted },
  walletLiveChip: { backgroundColor: "#ecfdf5", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  walletLiveChipText: { fontSize: 10, fontWeight: "800", color: "#047857" },
  walletBnplText: { fontSize: 11, color: COLORS.textSecondary, lineHeight: 17 },
  walletPromoNote: { fontSize: 10.5, color: COLORS.textMuted, lineHeight: 16 },

  /* پروفایل مشتری */
  customerInfoList: { gap: 8 },
  customerInfoRow: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
  },
  customerInfoLabel: { fontSize: 11, fontWeight: "700", color: COLORS.textMuted },
  customerInfoValue: { fontSize: 12.5, fontWeight: "900", color: COLORS.navy },
  customerAvatarNote: { fontSize: 10, color: COLORS.textMuted, lineHeight: 15 },

  /* کارت مدارک */
  docIntro: { fontSize: 11.5, lineHeight: 19, color: COLORS.textSecondary },
  docForm: { gap: SPACING.md },
  multiline: { minHeight: 80 },
  docsLabel: { fontSize: 12, fontWeight: "900", color: COLORS.navy },
  docButtons: { gap: 8 },
  docError: { fontSize: 11, fontWeight: "800", color: COLORS.danger },
  softeNote: { fontSize: 10.5, color: COLORS.textMuted, lineHeight: 16 },
  pendingBox: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.md,
    backgroundColor: COLORS.amberBg,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  pendingText: { flex: 1, fontSize: 11.5, lineHeight: 19, color: COLORS.amberText, fontWeight: "700" },
  activeBox: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.md,
    backgroundColor: "#ecfdf5",
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  activeText: { flex: 1, fontSize: 11.5, lineHeight: 19, color: "#047857", fontWeight: "700" },
  attachButton: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    backgroundColor: COLORS.white,
    padding: SPACING.md,
  },
  attachButtonDone: { borderColor: "#a7f3d0", backgroundColor: "#ecfdf5" },
  attachText: { flex: 1, fontSize: 11.5, fontWeight: "800", color: COLORS.navy, lineHeight: 17 },
  attachTextDone: { color: "#047857" },

  /* مدیریت */
  adminBanner: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.md,
    backgroundColor: COLORS.amberBg,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  adminBannerText: { flex: 1, fontSize: 11.5, fontWeight: "800", color: COLORS.amberText, lineHeight: 17 },
  adminTabRow: { flexDirection: "row-reverse", gap: 8 },
  adminTabChip: {
    flex: 1,
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingVertical: 9,
  },
  adminTabChipActive: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  adminTabChipText: { fontSize: 11.5, fontWeight: "900", color: COLORS.textSecondary },
  adminTabChipTextActive: { color: COLORS.white },
  statsGrid: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 },
  statCard: {
    flexGrow: 1,
    flexBasis: "30%",
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: SPACING.md,
    alignItems: "center",
  },
  statValue: { fontSize: 17, fontWeight: "900", color: COLORS.navy },
  statLabel: { fontSize: 9.5, fontWeight: "700", color: COLORS.textMuted, textAlign: "center", marginTop: 2 },
  miniChip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  miniChipText: { fontSize: 10, fontWeight: "800" },
  adminList: { gap: 6 },
  adminRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.md,
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  adminRowTitle: { fontSize: 12.5, fontWeight: "900", color: COLORS.navy },
  adminRowSub: { fontSize: 10, color: COLORS.textMuted },

  /* مهمان و رنگ نقش */
  guestCard: {
    alignItems: "center",
    gap: SPACING.md,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.xl,
    padding: SPACING.xl,
  },
  guestText: { fontSize: 13, fontWeight: "800", color: COLORS.textSecondary, textAlign: "center" },
  roleColorCard: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.md,
    borderRadius: RADII.lg,
    padding: SPACING.md,
  },
  roleColorText: { flex: 1, fontSize: 11, fontWeight: "800", lineHeight: 17 },

  /* خروج و حذف حساب */
  /* بیلد 026 — ردیف دکمه منوی کشویی */
  drawerRow: {
    flexDirection: "row-reverse",
    justifyContent: "flex-start",
    marginTop: SPACING.sm,
  },
  drawerButton: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#0f172a",
    shadowOpacity: 0.05,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  logoutWide: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "#fef2f2",
    borderRadius: RADII.md,
    paddingVertical: 12,
  },
  logoutWideText: { fontSize: 12, fontWeight: "900", color: COLORS.danger },
  deleteAccountWide: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 8,
  },
  deleteAccountText: { fontSize: 11, fontWeight: "800", color: COLORS.danger },
});
