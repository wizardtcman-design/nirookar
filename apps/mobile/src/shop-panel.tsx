import { subscribePanelTab } from "./panel-events";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { useCallback, useEffect, useMemo, useState, type ComponentProps, lazy, Suspense} from "react";

import { PrimaryButton, SkeletonList, StatusChip, type ProfileStatus, HonestNotice } from "./ui";
import { COLORS, RADII, SPACING } from "./theme";
import { ChatThreadsSection, useChatUnreadCount } from "./chat";
import { ShopCategoryCardMobile } from "./shop-category-card";
import { UnifiedWalletTab } from "./wallet-shared";
import { ReferralTab } from "./referral-tab";
/* بیلد 024 — انبار lazy-load می‌شود تا حجم باندل محصولات رشد نکند */
const InventorySection = lazy(() =>
  import("./shop-inventory").then((module) => ({ default: module.InventorySection })),
);
import { apiGet, apiPatch, apiPost, apiDelete, connectionErrorMessage } from "./lib/api-client";
import { compressImageTo200KB } from "./image-compressor";
import { toPersianDigits } from "@shared/installer-catalog";
import { PanelRatingsSectionMobile, ComplaintsSectionMobile } from "./ratings-complaints";
import { getTradeLabel } from "@shared/trades";
import {
  DISCOUNT_TYPE_FA,
  PRODUCT_ORDER_STATUS_FA,
  SHOP_PRODUCT_SORT_FA,
  discountValueText,
  generateCouponCode,
  validateDiscountForm,
  validateProductForm,
  type ShopProductSort,
} from "@shared/shop-products";
import { SHOP_CATEGORIES_REGISTRY } from "@shared/shop-categories";
import { formatToman, formatJalaliDateTime } from "./orders-shared";
import type { RegisteredUser } from "./session";

/**
 * پنل فروشگاه موبایل — بیلد ۰۲۲ (دستور مالک): بازار باسلامی هم‌تراز وب.
 *
 * نوار تب بالای پنل (همان الگوی تب‌های بیلد ۰۱۹) اینک چهار تب اصلی است:
 *   ۱) 🏠 خانه — داشبورد واقعی GET /api/shop/dashboard (۴ KPI + آخرین سفارش‌ها
 *      + موجودی در حال اتمام + تخفیف‌های فعال + لینک‌های سریع)
 *   ۲) 🛍️ محصولات — مدیریت کامل: جستجو، فیلتر دسته/وضعیت/موجودی، سوییچ فعال،
 *      فرم ۴ مرحله‌ای محصول با فشرده‌ساز ۲۰۰KB + آپلود واقعی، تخفیف‌ها و حذف
 *   ۳) 📦 سفارش‌ها — چیپ وضعیت + جزئیات کامل با تایم‌لاین، یادداشت داخلی و
 *      انتقال‌های مجاز (آماده‌سازی/ارسال با شماره پیگیری/تحویل/لغو)
 *   ۴) 👤 پروفایل — کارت پروفایل + بخش‌های دوم: نصاب‌های وابسته، درخواست‌های
 *      اتصال، ویترین فروشگاه، گفتگوها و کیف پول (بدون تغییر پیاده‌سازی قبلی)
 *
 * هیچ داده نمایشی جعلی وجود ندارد؛ همه endpointهای /api/shop/* با RBAC سرور.
 */

type IoniconName = ComponentProps<typeof Ionicons>["name"];

/* ─────────── مدل‌های داده ─────────── */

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

/* ── بیلد ۰۲۲ — محصولات ── */

interface ShopProductData {
  id: string;
  title: string;
  description: string;
  price: number;
  comparePrice: number | null;
  /* بیلد 024 — فیلد قدیمی stock حذف شد؛ وضعیت از helper مشترک هسته */
  availability: {
    status: "UNLIMITED" | "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
    available: number | null;
    onHand: number | null;
    reserved: number | null;
    threshold: number | null;
    label: string;
    lastMovementAt: string | null;
  };
  trackStock: boolean;
  sku: string | null;
  photos: string[];
  categoryCode: string;
  tags: string[];
  isActive: boolean;
  isFeatured: boolean;
  viewsCount: number;
  salesCount: number;
  createdAt: string;
  updatedAt: string;
}

interface ShopProductsLimits {
  maxActivePerShop: number;
  featuredMaxPerShop: number;
  maxPhotosPerProduct: number;
  maxPhotoSizeKb: number;
  lowStockThreshold: number;
  maxDiscountPercent: number;
}

interface ProductsListResponse {
  ok: boolean;
  products: ShopProductData[];
  total: number;
  page: number;
  pageSize: number;
  counters: { all: number; active: number; inactive: number; lowStock: number; outOfStock: number; featured: number };
  limits: ShopProductsLimits;
  profileStatus: string;
}

interface ShopDiscountData {
  id: string;
  title: string;
  type: "PERCENTAGE" | "FIXED";
  value: number;
  code: string | null;
  isCoupon: boolean;
  appliesTo: "ALL" | "SELECTED";
  productIds: string[];
  minSpend: number | null;
  maxUses: number | null;
  usedCount: number;
  validFrom: string | null;
  validTo: string | null;
  isActive: boolean;
  phase: "active" | "scheduled" | "expired" | "paused";
  createdAt: string;
}

interface DiscountsListResponse {
  ok: boolean;
  discounts: ShopDiscountData[];
  counts: { active: number; scheduled: number; expired: number; all: number };
}

/* ── بیلد ۰۲۲ — سفارش‌های محصول فروشگاه ── */

interface ShopOrderListItem {
  id: string;
  orderNumber: string;
  status: string;
  statusLabel: string;
  escrowStatus: string;
  customerPhone: string | null;
  customerName: string;
  productTotal: number;
  productShipping: number;
  productDiscount: number;
  itemCount: number;
  itemPreviews: { productTitle: string; productPhoto: string | null; quantity: number }[];
  moreItems: number;
  trackingNumber: string | null;
  createdAt: string;
  shippedAt: string | null;
  deliveredAt: string | null;
}

interface ShopOrderDetailData {
  id: string;
  orderNumber: string;
  status: string;
  statusLabel: string;
  escrowStatus: string;
  customerName: string;
  shippingPhone: string | null;
  shippingAddress: string | null;
  shippingNotes: string | null;
  shippingLocked: boolean;
  trackingNumber: string | null;
  productSubtotal: number;
  productShipping: number;
  productDiscount: number;
  productTotal: number;
  bnplRequested: boolean;
  internalNote: string | null;
  createdAt: string;
  shippedAt: string | null;
  deliveredAt: string | null;
  items: {
    id: string;
    productTitle: string;
    productPhoto: string | null;
    unitPrice: number;
    unitPriceAfterDiscount: number;
    quantity: number;
    lineTotal: number;
  }[];
  escrow: { amountCaptured: number; status: string; platformShareAmount: number; shopShareAmount: number } | null;
  timeline: {
    id: string;
    eventType: string;
    fromStatus: string | null;
    toStatus: string;
    toStatusLabel: string;
    actorName: string;
    note: string;
    createdAt: string;
  }[];
  objections: { id: string; reason: string; status: string; objectionType: string; createdAt: string }[];
}

/* ── بیلد ۰۲۲ — داشبورد فروشگاه ── */

interface ShopDashboardData {
  ok: boolean;
  shopName: string;
  profileStatus: string;
  kpis: { activeProducts: number; newOrders: number; lowStockCount: number; monthRevenue: number; activeDiscounts: number };
  recentOrders: {
    id: string;
    orderNumber: string;
    status: string;
    productTotal: number;
    customerName: string;
    createdAt: string;
    items: { productTitle: string; quantity: number }[];
  }[];
  lowStockProducts: { id: string; title: string; available: number; cover: string | null; price: number; status: string; label: string }[];
  activeDiscounts: { id: string; title: string; type: string; value: number; isCoupon: boolean }[];
}

/* ─────────── تب‌های پنل فروشگاه — بیلد ۰۲۲ ─────────── */

type ShopPanelTab = "home" | "products" | "orders" | "profile" | "wallet" | "referral" | "rent";
/** بخش‌های دوم تب پروفایل — همه از تب «پروفایل» در دسترس‌اند */
type ShopProfileSection = "docs" | "installers" | "requests" | "showcase" | "chat" | "wallet";

const SHOP_TABS: readonly { key: ShopPanelTab; label: string; icon: IoniconName }[] = [
  { key: "home", label: "🏠 خانه", icon: "home-outline" },
  { key: "products", label: "🛍️ محصولات", icon: "cube-outline" },
  { key: "orders", label: "📦 سفارش‌ها", icon: "receipt-outline" },
  { key: "wallet", label: "💰 کیف پول", icon: "wallet-outline" },
  { key: "referral", label: "🔗 لینک معرف", icon: "link-outline" },
  /* بیلد 027 — بخش اجاره و صورتحساب (S7 سند مادر) */
  { key: "rent", label: "🏷️ اجاره", icon: "pricetag-outline" },
  { key: "profile", label: "👤 پروفایل", icon: "person-outline" },
] as const;

export function ShopDashboard({
  user,
  initialTab,
  onTabChange,
}: {
  user: RegisteredUser;
  initialTab?: ShopPanelTab | "installers" | "requests";
  onTabChange?: (tab: string) => void;
}) {
  /* بیلد ۰۲۲ — چهار تب اصلی؛ پارامترهای قدیمی نصاب‌ها/درخواست‌ها → تب پروفایل */
  const [activeTab, setActiveTab] = useState<ShopPanelTab>(() =>
    initialTab === "home" || initialTab === "products" || initialTab === "orders"
      ? initialTab
      : "home",
  );
  const [profileSection, setProfileSection] = useState<ShopProfileSection>(
    initialTab === "installers" ? "installers" : initialTab === "requests" ? "requests" : "docs",
  );
  /* سیگنال باز کردن صفحه تخفیف‌ها از داشبورد/میان‌بر */
  const [discountsOpenSignal, setDiscountsOpenSignal] = useState(0);
  useEffect(() => {
    onTabChange?.(activeTab);
  }, [activeTab, onTabChange]);

  /* بیلد 026 — پیمایش منوی کشویی به تب داشبورد (همگام با وب) */
  useEffect(() => {
    return subscribePanelTab(({ tab }) => {
      const mapping: Record<string, ShopPanelTab> = {
        profile: "profile",
        products: "products",
        orders: "orders",
        discounts: "products",
        wallet: "wallet",
        chats: "profile",
        notifications: "orders",
        ratings: "profile",
        complaints: "profile",
        "complaint-list": "profile",
        referral: "referral",
        /* بیلد 027 — اجارهٔ غرفه از منوی کشویی */
        rent: "rent",
        "rent-invoices": "rent",
      };
      const mapped = tab ? mapping[tab] : undefined;
      if (mapped) setActiveTab(mapped);
    });
  }, []);
  const chatUnread = useChatUnreadCount(20);

  const openDiscounts = useCallback(() => {
    setActiveTab("products");
    setDiscountsOpenSignal((value) => value + 1);
  }, []);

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
            </Pressable>
          );
        })}
        {/* میان‌بر گفتگو — با بِج خوانده‌نشده (بخش دوم پروفایل) */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="گفتگوهای من"
          onPress={() => {
            setActiveTab("profile");
            setProfileSection("chat");
          }}
          style={({ pressed }) => [styles.tabPill, pressed && { opacity: 0.9 }]}
        >
          <Ionicons name="chatbubbles-outline" size={13} color={COLORS.textSecondary} />
          <Text style={styles.tabText}>💬</Text>
          {chatUnread > 0 ? (
            <View style={styles.tabBadge}>
              <Text style={styles.tabBadgeText}>{chatUnread}</Text>
            </View>
          ) : null}
        </Pressable>
      </ScrollView>

      {activeTab === "home" ? (
        <DashboardTab
          onNavigate={(tab) => setActiveTab(tab)}
          onOpenDiscounts={openDiscounts}
          onOpenProfileSection={(section) => {
            setActiveTab("profile");
            setProfileSection(section);
          }}
        />
      ) : null}
      {activeTab === "products" ? <ProductsTab discountsOpenSignal={discountsOpenSignal} /> : null}
      {activeTab === "orders" ? <OrdersTab /> : null}
      {/* بیلد 023 — کیف پول یکپارچه سه‌نقشی (ماژول مشترک با وب) */}
      {activeTab === "wallet" ? <UnifiedWalletTab /> : null}
      {/* بیلد 023 — لینک معرف فروشگاه + آمار و QR */}
      {activeTab === "referral" ? <ReferralTab /> : null}
      {/* بیلد 027 — اجاره و صورتحساب */}
      {activeTab === "rent" ? <ShopRentTab /> : null}
      {activeTab === "profile" ? (
        <View style={{ gap: SPACING.md }}>
          <ProfileTab user={user} section={profileSection} onSectionChange={setProfileSection} />
          {/* بیلد 025 — بخش امتیازها (پاسخ‌دادن + روند) — بخشی از پروفایل */}
          {user?.id ? <PanelRatingsSectionMobile role="shop" userId={user.id} /> : null}
          {/* بیلد 025 — پشتیبانی و شکایات */}
          <ComplaintsSectionMobile />
        </View>
      ) : null}
    </>
  );
}

/** سیگنال باز کردن تخفیف‌ها — از داشبورد با شمارنده state بالا فرستاده می‌شود */

/* ─────────── تب ۱: 🏠 خانه — داشبورد فروشگاه ─────────── */

function DashboardTab({
  onNavigate,
  onOpenDiscounts,
  onOpenProfileSection,
}: {
  onNavigate: (tab: ShopPanelTab) => void;
  onOpenDiscounts: () => void;
  onOpenProfileSection: (section: ShopProfileSection) => void;
}) {
  const [data, setData] = useState<ShopDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const result = await apiGet<ShopDashboardData>("/api/shop/dashboard");
      setData(result);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <SkeletonList rows={3} />;
  if (error) return <ErrorBox message={error} onRetry={() => void load()} busy={loading} />;
  if (!data) return null;

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      nestedScrollEnabled
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={COLORS.teal} colors={[COLORS.teal]} />
      }
    >
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="speedometer-outline" size={16} color={COLORS.navy} />
          <Text style={styles.sectionCardTitle}>داشبورد فروشگاه — {data.shopName}</Text>
          <StatusChip status={data.profileStatus as ProfileStatus} />
        </View>

        {/* ۴ KPI */}
        <View style={styles.kpiGrid}>
          <KpiCard label="محصولات فعال" value={toPersianDigits(data.kpis.activeProducts)} icon="cube" tone="teal" />
          <KpiCard label="سفارش‌های جدید" value={toPersianDigits(data.kpis.newOrders)} icon="receipt" tone="amber" />
          <KpiCard label="درآمد این ماه" value={formatToman(data.kpis.monthRevenue)} icon="wallet" tone="green" small />
          <KpiCard label="موجودی کم" value={toPersianDigits(data.kpis.lowStockCount)} icon="warning" tone="red" />
        </View>

        {/* لینک‌های سریع */}
        <View style={styles.quickRow}>
          <QuickLink icon="cube-outline" label="محصولات" onPress={() => onNavigate("products")} />
          <QuickLink icon="gift-outline" label="تخفیف‌ها" onPress={onOpenDiscounts} />
          <QuickLink icon="receipt-outline" label="سفارش‌ها" onPress={() => onNavigate("orders")} />
          <QuickLink icon="people-outline" label="نصاب‌ها" onPress={() => onOpenProfileSection("installers")} />
        </View>
      </View>

      {/* آخرین سفارش‌ها */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="time-outline" size={16} color={COLORS.navy} />
          <Text style={styles.sectionCardTitle}>آخرین سفارش‌ها</Text>
          <Pressable accessibilityRole="button" onPress={() => onNavigate("orders")}>
            <Text style={styles.linkText}>همه ←</Text>
          </Pressable>
        </View>
        {data.recentOrders.length === 0 ? (
          <Text style={styles.emptyInline}>هنوز سفارش محصولی ثبت نشده است.</Text>
        ) : (
          data.recentOrders.map((order) => (
            <View key={order.id} style={styles.recentOrderRow}>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text style={styles.recentOrderTitle} numberOfLines={1}>
                  {order.items.map((item) => `${item.productTitle} ×${toPersianDigits(item.quantity)}`).join(" • ")}
                </Text>
                <Text style={styles.recentOrderMeta}>
                  {order.customerName} — {formatJalaliDateTime(order.createdAt)}
                </Text>
              </View>
              <View style={{ alignItems: "flex-end", gap: 3 }}>
                <Text style={styles.recentOrderAmount}>{formatToman(order.productTotal)}</Text>
                <OrderStatusBadge status={order.status} />
              </View>
            </View>
          ))
        )}
      </View>

      {/* موجودی در حال اتمام */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="warning-outline" size={16} color={COLORS.amberText} />
          <Text style={styles.sectionCardTitle}>موجودی در حال اتمام</Text>
          <Pressable accessibilityRole="button" onPress={() => onNavigate("products")}>
            <Text style={styles.linkText}>مدیریت ←</Text>
          </Pressable>
        </View>
        {data.lowStockProducts.length === 0 ? (
          <Text style={styles.emptyInline}>✅ موجودی همه محصولات فعال کافی است.</Text>
        ) : (
          data.lowStockProducts.map((product) => (
            <View key={product.id} style={styles.lowStockRow}>
              <View style={styles.lowStockThumb}>
                {product.cover ? (
                  <Image source={{ uri: product.cover }} style={styles.lowStockThumbImage} />
                ) : (
                  <Ionicons name="cube-outline" size={14} color={COLORS.textMuted} />
                )}
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.lowStockTitle} numberOfLines={1}>{product.title}</Text>
                <Text style={styles.lowStockMeta}>{formatToman(product.price)}</Text>
              </View>
              <View style={styles.lowStockBadge}>
                <Text style={styles.lowStockBadgeText}>{product.label} — {toPersianDigits(product.available)}</Text>
              </View>
            </View>
          ))
        )}
      </View>

      {/* تخفیف‌های فعال */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="gift-outline" size={16} color={COLORS.navy} />
          <Text style={styles.sectionCardTitle}>تخفیف‌های فعال ({toPersianDigits(data.kpis.activeDiscounts)})</Text>
          <Pressable accessibilityRole="button" onPress={onOpenDiscounts}>
            <Text style={styles.linkText}>مدیریت ←</Text>
          </Pressable>
        </View>
        {data.activeDiscounts.length === 0 ? (
          <Text style={styles.emptyInline}>تخفیف فعالی وجود ندارد — از تب محصولات «🎁 تخفیف‌ها» را بزنید.</Text>
        ) : (
          <View style={styles.discountChipsWrap}>
            {data.activeDiscounts.map((discount) => (
              <View key={discount.id} style={[styles.discountChip, discount.isCoupon && styles.discountChipCoupon]}>
                <Text style={[styles.discountChipText, discount.isCoupon && styles.discountChipCouponText]}>
                  {discount.isCoupon ? "🎟️ " : "🎁 "}
                  {discount.title} — {discountValueText(discount.type, discount.value)}
                </Text>
              </View>
            ))}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

function KpiCard({ label, value, icon, tone, small }: { label: string; value: string; icon: IoniconName; tone: "teal" | "amber" | "green" | "red"; small?: boolean }) {
  const tones: Record<string, { bg: string; color: string }> = {
    teal: { bg: COLORS.tealLight, color: COLORS.tealDark },
    amber: { bg: COLORS.amberBg, color: COLORS.amberText },
    green: { bg: "#ecfdf5", color: "#047857" },
    red: { bg: "#fef2f2", color: "#b91c1c" },
  };
  const palette = tones[tone];
  return (
    <View style={[styles.kpiCard, { backgroundColor: palette.bg }]}>
      <Ionicons name={icon} size={16} color={palette.color} />
      <Text style={[styles.kpiValue, small && styles.kpiValueSmall]} numberOfLines={1}>{value}</Text>
      <Text style={[styles.kpiLabel, { color: palette.color }]}>{label}</Text>
    </View>
  );
}

function QuickLink({ icon, label, onPress }: { icon: IoniconName; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.quickLink, pressed && { opacity: 0.85 }]}
    >
      <Ionicons name={icon} size={15} color={COLORS.navy} />
      <Text style={styles.quickLinkText}>{label}</Text>
    </Pressable>
  );
}

/** رنگ بِج وضعیت سفارش محصول — بدون آبی/ایندگو (قانون طراحی) */
const PRODUCT_STATUS_COLORS: Record<string, { bg: string; color: string; border: string }> = {
  PENDING_PAYMENT: { bg: "#fffbeb", color: "#b45309", border: "#fcd34d" },
  PAID: { bg: "#ecfdf5", color: "#047857", border: "#a7f3d0" },
  PREPARING: { bg: "#f5f3ff", color: "#6d28d9", border: "#ddd6fe" },
  SHIPPED: { bg: COLORS.tealLight, color: COLORS.tealDark, border: "#99f6e4" },
  DELIVERED: { bg: COLORS.tealLight, color: COLORS.tealDark, border: "#99f6e4" },
  AWAITING_CUSTOMER_APPROVAL: { bg: "#fefce8", color: "#854d0e", border: "#fde047" },
  COMPLETED: { bg: "#ecfdf5", color: "#047857", border: "#a7f3d0" },
  CANCELLED: { bg: "#fef2f2", color: "#b91c1c", border: "#fecaca" },
};

function OrderStatusBadge({ status }: { status: string }) {
  const colors = PRODUCT_STATUS_COLORS[status] ?? PRODUCT_STATUS_COLORS.PENDING_PAYMENT;
  return (
    <View style={[styles.statusBadge, { backgroundColor: colors.bg, borderColor: colors.border }]}>
      <Text style={[styles.statusBadgeText, { color: colors.color }]}>
        {PRODUCT_ORDER_STATUS_FA[status as keyof typeof PRODUCT_ORDER_STATUS_FA] ?? status}
      </Text>
    </View>
  );
}

/* ─────────── تب ۲: 🛍️ محصولات من ─────────── */

const PAGE_SIZE = 10;

function ProductsTab({ discountsOpenSignal }: { discountsOpenSignal: number }) {
  /* بیلد 024 — segmented control سه‌گانه: ویترین | انبار | کاردکس (نوار پایین تغییر نمی‌کند) */
  const [marketSegment, setMarketSegment] = useState<"vitrine" | "inventory" | "kardex">("vitrine");
  const [products, setProducts] = useState<ShopProductData[]>([]);
  const [counters, setCounters] = useState<ProductsListResponse["counters"] | null>(null);
  const [limits, setLimits] = useState<ShopProductsLimits | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  /* فیلترها */
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [activeFilter, setActiveFilter] = useState<"all" | "true" | "false">("all");
  const [stockFilter, setStockFilter] = useState<"all" | "UNLIMITED" | "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK">("all");
  const [sort, setSort] = useState<ShopProductSort>("newest");

  /* فرم و اکشن‌ها */
  const [formOpen, setFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ShopProductData | null>(null);
  const [actionSheetProduct, setActionSheetProduct] = useState<ShopProductData | null>(null);
  const [discountsOpen, setDiscountsOpen] = useState(false);
  const [prefillDiscountProduct, setPrefillDiscountProduct] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  /* باز کردن تخفیف‌ها از داشبورد/هدر */
  useEffect(() => {
    if (discountsOpenSignal > 0) setDiscountsOpen(true);
  }, [discountsOpenSignal]);

  /* debounce جستجو */
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchInput.trim()), 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchParams = useCallback(
    (targetPage: number) => {
      const params: string[] = [`page=${targetPage}`, `pageSize=${PAGE_SIZE}`, `sort=${sort}`];
      if (debouncedQuery) params.push(`q=${encodeURIComponent(debouncedQuery)}`);
      if (categoryFilter !== "all") params.push(`categoryCode=${encodeURIComponent(categoryFilter)}`);
      if (activeFilter !== "all") params.push(`isActive=${activeFilter}`);
      if (stockFilter !== "all") params.push(`stockStatus=${stockFilter}`);
      return params.join("&");
    },
    [debouncedQuery, categoryFilter, activeFilter, stockFilter, sort],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiGet<ProductsListResponse>(`/api/shop/products?${fetchParams(1)}`);
      setProducts(data.products);
      setCounters(data.counters);
      setLimits(data.limits);
      setTotal(data.total);
      setPage(1);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [fetchParams]);

  useEffect(() => {
    void load();
  }, [load]);

  async function loadMore() {
    if (loadingMore || products.length >= total) return;
    setLoadingMore(true);
    try {
      const data = await apiGet<ProductsListResponse>(`/api/shop/products?${fetchParams(page + 1)}`);
      setProducts((prev) => {
        const ids = new Set(prev.map((product) => product.id));
        return [...prev, ...data.products.filter((product) => !ids.has(product.id))];
      });
      setPage((value) => value + 1);
      setTotal(data.total);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoadingMore(false);
    }
  }

  async function toggleActive(product: ShopProductData) {
    setTogglingId(product.id);
    try {
      await apiPost(`/api/shop/products/${encodeURIComponent(product.id)}/toggle-active`);
      await load();
    } catch (err) {
      Alert.alert("تغییر وضعیت ناموفق", connectionErrorMessage(err));
    } finally {
      setTogglingId(null);
    }
  }

  function confirmDelete(product: ShopProductData) {
    Alert.alert(
      "حذف محصول",
      `«${product.title}» حذف می‌شود (اگر در سفارش فعال باشد سرور اجازه نمی‌دهد). مطمئن هستید؟`,
      [
        { text: "انصراف", style: "cancel" },
        {
          text: "حذف",
          style: "destructive",
          onPress: () => {
            void (async () => {
              try {
                await apiDelete(`/api/shop/products/${encodeURIComponent(product.id)}`);
                setActionSheetProduct(null);
                await load();
              } catch (err) {
                Alert.alert("حذف ناموفق", connectionErrorMessage(err));
              }
            })();
          },
        },
      ],
    );
  }

  if (discountsOpen) {
    return (
      <View style={styles.fullScreenPage}>
        <View style={styles.pageHeadRow}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setDiscountsOpen(false);
              setPrefillDiscountProduct(null);
              void load();
            }}
            hitSlop={10}
            style={styles.pageBackButton}
          >
            <Ionicons name="arrow-forward" size={20} color={COLORS.navy} />
          </Pressable>
          <Text style={styles.pageTitle}>تخفیف‌های فروشگاه</Text>
        </View>
        <DiscountsScreen
          prefillProductId={prefillDiscountProduct}
          onBack={() => {
            setDiscountsOpen(false);
            setPrefillDiscountProduct(null);
            void load();
          }}
        />
      </View>
    );
  }

  return (
    <>
      {/* ── بیلد 024 — segmented control سه‌گانه زیربخش محصولات ── */}
      <View style={styles.marketSegmentBar}>
        {(
          [
            { key: "vitrine", label: "ویترین", icon: "grid-outline" as const },
            { key: "inventory", label: "انبار", icon: "cube-outline" as const },
            { key: "kardex", label: "کاردکس", icon: "receipt-outline" as const },
          ] as const
        ).map((segment) => {
          const active = marketSegment === segment.key;
          return (
            <Pressable
              key={segment.key}
              accessibilityRole="button"
              accessibilityLabel={segment.label}
              onPress={() => setMarketSegment(segment.key)}
              style={({ pressed }) => [
                styles.marketSegmentPill,
                active && styles.marketSegmentPillActive,
                pressed && { opacity: 0.9 },
              ]}
            >
              <Ionicons name={segment.icon} size={13} color={active ? COLORS.navy : COLORS.textSecondary} />
              <Text style={[styles.marketSegmentText, active && styles.marketSegmentTextActive]}>{segment.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {marketSegment !== "vitrine" ? (
        <Suspense fallback={<ActivityIndicator color={COLORS.teal} style={{ paddingVertical: 28 }} />}>
          <InventorySection mode={marketSegment === "inventory" ? "items" : "kardex"} />
        </Suspense>
      ) : (
      <ScrollView
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={COLORS.teal} colors={[COLORS.teal]} />
        }
      >
        {/* KPI ردیف */}
        {counters ? (
          <View style={styles.productKpiRow}>
            <MiniStat label="همه" value={counters.all} tone="slate" />
            <MiniStat label="فعال" value={counters.active} tone="green" />
            <MiniStat label="غیرفعال" value={counters.inactive} tone="slate" />
            <MiniStat label="موجودی کم" value={counters.lowStock} tone="amber" />
            <MiniStat label="ناموجود" value={counters.outOfStock} tone="red" />
          </View>
        ) : null}

        {/* جستجو + دکمه تخفیف‌ها + محصول جدید */}
        <View style={styles.sectionCard}>
          <View style={styles.searchRow}>
            <View style={styles.searchInputWrap}>
              <Ionicons name="search" size={15} color={COLORS.textMuted} />
              <TextInput
                style={styles.searchInput}
                value={searchInput}
                onChangeText={setSearchInput}
                placeholder="جستجوی عنوان یا کد کالا (SKU)"
                placeholderTextColor={COLORS.textMuted}
                textAlign="right"
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="تخفیف‌ها"
              onPress={() => setDiscountsOpen(true)}
              style={({ pressed }) => [styles.discountsButton, pressed && { opacity: 0.9 }]}
            >
              <Text style={styles.discountsButtonText}>🎁 تخفیف‌ها</Text>
            </Pressable>
          </View>

          {/* فیلتر دسته */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChips}>
            <FilterChip active={categoryFilter === "all"} label="همه دسته‌ها" onPress={() => setCategoryFilter("all")} />
            {SHOP_CATEGORIES_REGISTRY.map((category) => (
              <FilterChip
                key={category.code}
                active={categoryFilter === category.code}
                label={`${category.icon} ${category.title}`}
                onPress={() => setCategoryFilter(category.code)}
              />
            ))}
          </ScrollView>

          {/* فیلتر وضعیت + موجودی + مرتب‌سازی */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChips}>
            <FilterChip active={activeFilter === "all"} label="وضعیت: همه" onPress={() => setActiveFilter("all")} />
            <FilterChip active={activeFilter === "true"} label="فعال" onPress={() => setActiveFilter("true")} />
            <FilterChip active={activeFilter === "false"} label="غیرفعال" onPress={() => setActiveFilter("false")} />
            <FilterChip active={stockFilter === "all"} label="موجودی: همه" onPress={() => setStockFilter("all")} />
            <FilterChip active={stockFilter === "UNLIMITED"} label="نامحدود" onPress={() => setStockFilter("UNLIMITED")} />
            <FilterChip active={stockFilter === "IN_STOCK"} label="موجود" onPress={() => setStockFilter("IN_STOCK")} />
            <FilterChip active={stockFilter === "LOW_STOCK"} label="کم‌موجود" onPress={() => setStockFilter("LOW_STOCK")} />
            <FilterChip active={stockFilter === "OUT_OF_STOCK"} label="ناموجود" onPress={() => setStockFilter("OUT_OF_STOCK")} />
            <FilterChip active={sort === "newest"} label={SHOP_PRODUCT_SORT_FA.newest} onPress={() => setSort("newest")} />
            <FilterChip active={sort === "top-selling"} label={SHOP_PRODUCT_SORT_FA["top-selling"]} onPress={() => setSort("top-selling")} />
            <FilterChip active={sort === "low-stock"} label={SHOP_PRODUCT_SORT_FA["low-stock"]} onPress={() => setSort("low-stock")} />
          </ScrollView>

          <PrimaryButton
            label="➕ محصول جدید"
            color="#b45309"
            onPress={() => {
              setEditingProduct(null);
              setFormOpen(true);
            }}
          />
          {limits ? (
            <Text style={styles.limitsHint}>
              سقف محصولات فعال: {toPersianDigits(limits.maxActivePerShop)} — حداقل موجودی هشدار: {toPersianDigits(limits.lowStockThreshold)} — حداکثر عکس: {toPersianDigits(limits.maxPhotosPerProduct)}
            </Text>
          ) : null}
        </View>

        {/* لیست محصولات */}
        {loading ? (
          <SkeletonList rows={3} />
        ) : error ? (
          <ErrorBox message={error} onRetry={() => void load()} busy={loading} />
        ) : products.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="cube-outline" size={26} color={COLORS.textMuted} />
            <Text style={styles.emptyText}>محصولی با این فیلترها یافت نشد</Text>
            <Text style={styles.emptyNote}>اولین محصول خود را با دکمه «➕ محصول جدید» ثبت کنید.</Text>
          </View>
        ) : (
          <>
            {products.map((product) => (
              <ProductRowCard
                key={product.id}
                product={product}
                toggling={togglingId === product.id}
                onToggle={() => void toggleActive(product)}
                onOpenActions={() => setActionSheetProduct(product)}
              />
            ))}
            {products.length < total ? (
              <PrimaryButton
                label={loadingMore ? "..." : `بیشتر (${toPersianDigits(products.length)} از ${toPersianDigits(total)})`}
                color={COLORS.navy}
                onPress={() => void loadMore()}
                disabled={loadingMore}
              />
            ) : (
              <Text style={styles.endOfListText}>همه محصولات نمایش داده شد ({toPersianDigits(total)}).</Text>
            )}
          </>
        )}
      </ScrollView>
      )}
      {/* پایان شرط سگمنت ویترین — بیلد 024 */}

      {/* اکشن‌شیت محصول (لانگ‌پرس / آیکون ⋯) */}
      <Modal visible={actionSheetProduct !== null} transparent animationType="fade" onRequestClose={() => setActionSheetProduct(null)}>
        <Pressable style={styles.sheetBackdrop} onPress={() => setActionSheetProduct(null)}>
          <View style={styles.sheetCard}>
            <Text style={styles.sheetTitle} numberOfLines={2}>
              {actionSheetProduct?.title}
            </Text>
            <SheetAction
              icon="create-outline"
              label="ویرایش محصول"
              onPress={() => {
                setEditingProduct(actionSheetProduct);
                setActionSheetProduct(null);
                setFormOpen(true);
              }}
            />
            <SheetAction
              icon="gift-outline"
              label="تخفیف این محصول"
              onPress={() => {
                setPrefillDiscountProduct(actionSheetProduct?.id ?? null);
                setActionSheetProduct(null);
                setDiscountsOpen(true);
              }}
            />
            <SheetAction
              icon="trash-outline"
              label="حذف با تأیید"
              danger
              onPress={() => {
                const target = actionSheetProduct;
                setActionSheetProduct(null);
                if (target) confirmDelete(target);
              }}
            />
            <Pressable accessibilityRole="button" onPress={() => setActionSheetProduct(null)} style={styles.sheetCancel}>
              <Text style={styles.sheetCancelText}>بستن</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      {/* فرم ۴ مرحله‌ای محصول */}
      {formOpen && limits ? (
        <ProductFormModal
          editing={editingProduct}
          limits={limits}
          onClose={() => {
            setFormOpen(false);
            setEditingProduct(null);
          }}
          onSaved={() => {
            setFormOpen(false);
            setEditingProduct(null);
            void load();
          }}
        />
      ) : null}
    </>
  );
}

function MiniStat({ label, value, tone }: { label: string; value: number; tone: "slate" | "green" | "amber" | "red" }) {
  const tones: Record<string, { bg: string; color: string }> = {
    slate: { bg: COLORS.slateLight, color: COLORS.textSecondary },
    green: { bg: "#ecfdf5", color: "#047857" },
    amber: { bg: COLORS.amberBg, color: COLORS.amberText },
    red: { bg: "#fef2f2", color: "#b91c1c" },
  };
  const palette = tones[tone];
  return (
    <View style={[styles.miniStat, { backgroundColor: palette.bg }]}>
      <Text style={[styles.miniStatValue, { color: palette.color }]}>{toPersianDigits(value)}</Text>
      <Text style={styles.miniStatLabel}>{label}</Text>
    </View>
  );
}

function FilterChip({ active, label, onPress }: { active: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => [styles.filterChip, active && styles.filterChipActive, pressed && { opacity: 0.9 }]}
    >
      <Text style={[styles.filterChipText, active && styles.filterChipTextActive]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

/* بیلد 024 — رنگ بج از وضعیت هسته مشترک (هم‌رنگ با وب) */
const AVAILABILITY_BADGE_COLORS: Record<string, { bg: string; color: string }> = {
  UNLIMITED: { bg: COLORS.slateLight, color: COLORS.textSecondary },
  IN_STOCK: { bg: "#ecfdf5", color: "#047857" },
  LOW_STOCK: { bg: COLORS.amberBg, color: COLORS.amberText },
  OUT_OF_STOCK: { bg: "#fef2f2", color: "#b91c1c" },
};

function ProductRowCard({
  product,
  toggling,
  onToggle,
  onOpenActions,
}: {
  product: ShopProductData;
  toggling: boolean;
  onToggle: () => void;
  onOpenActions: () => void;
}) {
  const badge = AVAILABILITY_BADGE_COLORS[product.availability.status] ?? AVAILABILITY_BADGE_COLORS["IN_STOCK"];
  const hasCompare = product.comparePrice !== null && (product.comparePrice ?? 0) > product.price;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`اقدامات محصول ${product.title}`}
      onLongPress={onOpenActions}
      delayLongPress={350}
      onPress={onOpenActions}
      style={({ pressed }) => [styles.productCard, pressed && { opacity: 0.96 }]}
    >
      <View style={styles.productThumb}>
        {product.photos[0] ? (
          <Image source={{ uri: product.photos[0] }} style={styles.productThumbImage} />
        ) : (
          <Ionicons name="image-outline" size={18} color={COLORS.textMuted} />
        )}
        {product.isFeatured ? (
          <View style={styles.featuredMiniBadge}>
            <Text style={styles.featuredMiniBadgeText}>ویژه</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.productBody}>
        <View style={styles.productTitleRow}>
          <Text style={styles.productTitle} numberOfLines={2}>{product.title}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="باز کردن اقدامات"
            onPress={onOpenActions}
            hitSlop={8}
            style={styles.productActionsButton}
          >
            <Ionicons name="ellipsis-vertical" size={16} color={COLORS.textSecondary} />
          </Pressable>
        </View>
        <View style={styles.productPriceRow}>
          <Text style={styles.productPrice}>{formatToman(product.price)}</Text>
          {hasCompare ? <Text style={styles.productCompare}>{formatToman(product.comparePrice ?? 0)}</Text> : null}
        </View>
        <View style={styles.productMetaRow}>
          {/* بیلد 024 — بج فقط برای کالای انباردار؛ کالای نامحدود بج موجودی ندارد */}
          {product.availability.status !== "UNLIMITED" ? (
            <View style={[styles.stockBadge, { backgroundColor: badge.bg }]}>
              <Text style={[styles.stockBadgeText, { color: badge.color }]}>{product.availability.label}</Text>
            </View>
          ) : null}
          <Text style={styles.productMetaText}>
            فروش: {toPersianDigits(product.salesCount)}
            {product.sku ? ` — ${product.sku}` : ""}
          </Text>
        </View>
      </View>
      <View style={styles.productSwitchWrap}>
        <Switch
          value={product.isActive}
          onValueChange={onToggle}
          disabled={toggling}
          trackColor={{ false: COLORS.border, true: COLORS.teal }}
          thumbColor={COLORS.white}
          accessibilityLabel={`فعال/غیرفعال ${product.title}`}
        />
        <Text style={styles.productSwitchLabel}>{product.isActive ? "فعال" : "غیرفعال"}</Text>
      </View>
    </Pressable>
  );
}

/* ─────────── فرم ۴ مرحله‌ای محصول ─────────── */

const FORM_STEPS_FA = ["۱. پایه", "۲. قیمت", "۳. عکس‌ها", "۴. بازبینی"] as const;

interface ProductFormState {
  title: string;
  description: string;
  categoryCode: string;
  tags: string;
  price: string;
  comparePrice: string;
  /* بیلد 024 — فیلد قدیمی stock حذف شد؛ بخش انبار جایگزین شد */
  trackStock: boolean;
  trackThreshold: string;
  sku: string;
  photos: { url: string; sizeKb: number }[];
}

function ProductFormModal({
  editing,
  limits,
  onClose,
  onSaved,
}: {
  editing: ShopProductData | null;
  limits: ShopProductsLimits;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<ProductFormState>({
    title: editing?.title ?? "",
    description: editing?.description ?? "",
    categoryCode: editing?.categoryCode ?? SHOP_CATEGORIES_REGISTRY[0]?.code ?? "general_tools",
    tags: (editing?.tags ?? []).join("، "),
    price: editing ? String(editing.price) : "",
    comparePrice: editing?.comparePrice != null ? String(editing.comparePrice) : "",
    trackStock: editing?.trackStock ?? false,
    trackThreshold: editing?.availability.threshold != null ? String(editing.availability.threshold) : "",
    sku: editing?.sku ?? "",
    photos: (editing?.photos ?? []).map((url) => ({ url, sizeKb: 0 })),
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  function update<K extends keyof ProductFormState>(key: K, value: ProductFormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setError(null);
  }

  /** انتخاب عکس (گالری یا دوربین) → فشرده‌ساز ۲۰۰KB → POST /api/shop/products/photo */
  async function pickAndUploadPhoto(source: "library" | "camera") {
    if (form.photos.length >= limits.maxPhotosPerProduct) {
      setError(`حداکثر ${toPersianDigits(limits.maxPhotosPerProduct)} عکس برای هر محصول مجاز است.`);
      return;
    }
    setUploading(true);
    setError(null);
    try {
      let assetUri: string | null = null;
      if (source === "library") {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
          setError("اجازه دسترسی به گالری داده نشد.");
          return;
        }
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.Images,
          quality: 1,
        });
        if (result.canceled || result.assets.length === 0) return;
        assetUri = result.assets[0].uri;
      } else {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setError("اجازه دوربین داده نشد.");
          return;
        }
        const result = await ImagePicker.launchCameraAsync({ quality: 1 });
        if (result.canceled || result.assets.length === 0) return;
        assetUri = result.assets[0].uri;
      }
      const compressed = await compressImageTo200KB(assetUri);
      const uploaded = await apiPost<{ ok: boolean; url: string; sizeKb: number }>("/api/shop/products/photo", {
        dataUrl: compressed.dataUrl,
      });
      setForm((prev) => ({
        ...prev,
        photos: [...prev.photos, { url: uploaded.url, sizeKb: uploaded.sizeKb }],
      }));
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setUploading(false);
    }
  }

  function removePhoto(index: number) {
    setForm((prev) => ({ ...prev, photos: prev.photos.filter((_, i) => i !== index) }));
  }

  /** گام‌به‌گام اعتبارسنجی سمت کلاینت — همان validateProductForm مشترک سرور */
  function validateStep(current: number): boolean {
    if (current === 0) {
      if (form.title.trim().length < 3) {
        setError("عنوان محصول باید حداقل ۳ کاراکتر باشد.");
        return false;
      }
      if (form.description.trim().length < 3) {
        setError("توضیحات محصول باید حداقل ۳ کاراکتر باشد.");
        return false;
      }
      return true;
    }
    if (current === 1) {
      const price = Number(form.price.replace(/[^\d]/g, ""));
      if (!(price > 0)) {
        setError("قیمت محصول باید بزرگ‌تر از صفر باشد.");
        return false;
      }
      if (form.comparePrice.trim()) {
        const comparePrice = Number(form.comparePrice.replace(/[^\d]/g, ""));
        if (comparePrice > 0 && comparePrice <= price) {
          setError("قیمت خط‌خورده باید بیشتر از قیمت اصلی باشد.");
          return false;
        }
      }
      /* بیلد 024 — موجودی از انبار مدیریت می‌شود؛ اعتبارسنجی قدیمی stock حذف شد */
      return true;
    }
    if (current === 2) {
      if (form.photos.length < 1) {
        setError("حداقل یک عکس محصول الزامی است.");
        return false;
      }
      return true;
    }
    return true;
  }

  function goNext() {
    if (!validateStep(step)) return;
    setError(null);
    setStep((value) => Math.min(FORM_STEPS_FA.length - 1, value + 1));
  }

  async function submit() {
    const tags = form.tags
      .split(/[،,]/)
      .map((tag) => tag.trim())
      .filter(Boolean)
      .slice(0, 5);
    const validation = validateProductForm(
      {
        title: form.title,
        description: form.description,
        price: Number(form.price.replace(/[^\d]/g, "") || "0"),
        comparePrice: form.comparePrice.trim() ? Number(form.comparePrice.replace(/[^\d]/g, "")) : null,
        sku: form.sku.trim() || null,
        photos: form.photos.map((photo) => photo.url),
        categoryCode: form.categoryCode,
        tags,
      },
      {
        maxPhotosPerProduct: limits.maxPhotosPerProduct,
        maxActivePerShop: limits.maxActivePerShop,
        featuredMaxPerShop: limits.featuredMaxPerShop,
        maxDiscountPercent: limits.maxDiscountPercent,
      },
    );
    if (!validation.ok) {
      setError(validation.error);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      /* بیلد 024 — ردیابی موجودی و آستانه اختصاصی از مسیر انبار (PATCH tracking) */
      const payload = { ...validation.value, trackStock: form.trackStock };
      let savedId: string | null = editing?.id ?? null;
      if (editing) {
        await apiPatch(`/api/shop/products/${encodeURIComponent(editing.id)}`, payload);
      } else {
        const created = await apiPost<{ ok: boolean; product: { id: string } }>("/api/shop/products", payload);
        savedId = created?.product?.id ?? null;
      }
      if (savedId) {
        try {
          await apiPatch(`/api/shop/products/${encodeURIComponent(savedId)}/tracking`, {
            trackStock: form.trackStock,
            lowStockThreshold: form.trackThreshold ? Math.max(1, Number(form.trackThreshold.replace(/[^\d]/g, "") || "1")) : null,
          });
        } catch {
          /* محصول ثبت شد؛ تنظیم ردیابی بعداً از تب انبار ممکن است */
        }
      }
      Alert.alert("ثبت شد", editing ? "ویرایش محصول با موفقیت ذخیره شد." : "محصول جدید در ویترین شما فعال شد.");
      onSaved();
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={styles.fullScreenPage}>
        <View style={styles.pageHeadRow}>
          <Pressable accessibilityRole="button" onPress={onClose} hitSlop={10} style={styles.pageBackButton}>
            <Ionicons name="close" size={20} color={COLORS.navy} />
          </Pressable>
          <Text style={styles.pageTitle}>{editing ? "ویرایش محصول" : "محصول جدید"}</Text>
        </View>

        {/* نشانگر مراحل */}
        <View style={styles.stepRow}>
          {FORM_STEPS_FA.map((label, index) => (
            <View key={label} style={[styles.stepChip, index === step && styles.stepChipActive, index < step && styles.stepChipDone]}>
              <Text style={[styles.stepChipText, index === step && styles.stepChipTextActive]}>{label}</Text>
            </View>
          ))}
        </View>

        <ScrollView style={styles.pageBody} nestedScrollEnabled keyboardShouldPersistTaps="handled">
          {step === 0 ? (
            <View style={styles.formGap}>
              <Text style={styles.fieldLabel}>عنوان محصول *</Text>
              <TextInput
                style={styles.input}
                value={form.title}
                onChangeText={(value) => update("title", value)}
                placeholder="مثلاً: ورق کناف ۱۲ میل ایران‌گچ"
                placeholderTextColor={COLORS.textMuted}
              />
              <Text style={styles.fieldLabel}>توضیحات *</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={form.description}
                onChangeText={(value) => update("description", value)}
                placeholder="مشخصات کامل، ابعاد، برند و شرایط فروش"
                placeholderTextColor={COLORS.textMuted}
                multiline
              />
              <Text style={styles.fieldLabel}>دسته محصول *</Text>
              <View style={styles.categoryPickWrap}>
                {SHOP_CATEGORIES_REGISTRY.map((category) => (
                  <Pressable
                    key={category.code}
                    accessibilityRole="button"
                    accessibilityState={{ selected: form.categoryCode === category.code }}
                    onPress={() => update("categoryCode", category.code)}
                    style={({ pressed }) => [
                      styles.categoryPick,
                      form.categoryCode === category.code && styles.categoryPickActive,
                      pressed && { opacity: 0.9 },
                    ]}
                  >
                    <Text style={[styles.categoryPickText, form.categoryCode === category.code && styles.categoryPickTextActive]} numberOfLines={1}>
                      {category.icon} {category.title}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.fieldLabel}>تگ‌ها (با ویرگول جدا کنید — حداکثر ۵)</Text>
              <TextInput
                style={styles.input}
                value={form.tags}
                onChangeText={(value) => update("tags", value)}
                placeholder="مثلاً: کناف، سقف، ایران‌گچ"
                placeholderTextColor={COLORS.textMuted}
              />
            </View>
          ) : null}

          {step === 1 ? (
            <View style={styles.formGap}>
              <Text style={styles.fieldLabel}>قیمت فروش (تومان) *</Text>
              <TextInput
                style={styles.input}
                value={form.price}
                onChangeText={(value) => update("price", value)}
                keyboardType="number-pad"
                placeholder="450000"
                placeholderTextColor={COLORS.textMuted}
              />
              <Text style={styles.fieldLabel}>قیمت خط‌خورده (اختیاری — برای نمایش تخفیف دائمی)</Text>
              <TextInput
                style={styles.input}
                value={form.comparePrice}
                onChangeText={(value) => update("comparePrice", value)}
                keyboardType="number-pad"
                placeholder="520000"
                placeholderTextColor={COLORS.textMuted}
              />
              {/* ── بیلد 024 — بخش موجودی (جایگزین فیلد قدیمی stock) ── */}
              <View style={{ borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.slateLight, padding: 12, gap: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={styles.fieldLabel}>ردیابی موجودی این کالا</Text>
                    <Text style={{ fontSize: 10.5, lineHeight: 17, color: COLORS.textSecondary }}>
                      اگر ردیابی خاموش باشد، این محصول بدون محدودیت قابل خرید است
                    </Text>
                  </View>
                  <Switch
                    value={form.trackStock}
                    onValueChange={(value) => update("trackStock", value)}
                    trackColor={{ false: COLORS.border, true: COLORS.teal }}
                    thumbColor={COLORS.white}
                    accessibilityLabel="ردیابی موجودی این کالا"
                  />
                </View>
                {form.trackStock ? (
                  <>
                    <Text style={styles.fieldLabel}>آستانه هشدار کم‌موجودی (اختیاری — خالی = پیش‌فرض فروشگاه)</Text>
                    <TextInput
                      style={styles.input}
                      value={form.trackThreshold}
                      onChangeText={(value) => update("trackThreshold", value.replace(/[^\d]/g, ""))}
                      keyboardType="number-pad"
                      placeholder="5"
                      placeholderTextColor={COLORS.textMuted}
                    />
                  </>
                ) : null}
              </View>
              <Text style={styles.fieldLabel}>کد کالا / SKU (اختیاری)</Text>
              <TextInput
                style={styles.input}
                value={form.sku}
                onChangeText={(value) => update("sku", value)}
                autoCapitalize="characters"
                placeholder="KNAF-12-IR"
                placeholderTextColor={COLORS.textMuted}
              />
            </View>
          ) : null}

          {step === 2 ? (
            <View style={styles.formGap}>
              <Text style={styles.fieldLabel}>
                عکس‌های محصول — حداقل ۱، حداکثر {toPersianDigits(limits.maxPhotosPerProduct)} (فشرده‌سازی تضمینی زیر {toPersianDigits(limits.maxPhotoSizeKb)} کیلوبایت)
              </Text>
              <View style={styles.photoGrid}>
                {form.photos.map((photo, index) => (
                  <View key={`${photo.url}-${index}`} style={styles.photoCell}>
                    <Image source={{ uri: photo.url }} style={styles.photoCellImage} />
                    {photo.sizeKb > 0 ? (
                      <Text style={styles.photoCellSize}>{toPersianDigits(photo.sizeKb)}KB</Text>
                    ) : null}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`حذف عکس ${index + 1}`}
                      onPress={() => removePhoto(index)}
                      style={styles.photoRemove}
                    >
                      <Ionicons name="close" size={13} color={COLORS.white} />
                    </Pressable>
                  </View>
                ))}
                {form.photos.length < limits.maxPhotosPerProduct ? (
                  <>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void pickAndUploadPhoto("library")}
                      disabled={uploading}
                      style={({ pressed }) => [styles.photoAddCell, pressed && { opacity: 0.85 }]}
                    >
                      <Ionicons name="images-outline" size={20} color={COLORS.navy} />
                      <Text style={styles.photoAddText}>گالری</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void pickAndUploadPhoto("camera")}
                      disabled={uploading}
                      style={({ pressed }) => [styles.photoAddCell, pressed && { opacity: 0.85 }]}
                    >
                      <Ionicons name="camera-outline" size={20} color={COLORS.navy} />
                      <Text style={styles.photoAddText}>دوربین</Text>
                    </Pressable>
                  </>
                ) : null}
              </View>
              {uploading ? <Text style={styles.uploadingText}>⏳ در حال فشرده‌سازی و آپلود عکس...</Text> : null}
            </View>
          ) : null}

          {step === 3 ? (
            <View style={styles.formGap}>
              <View style={styles.reviewBox}>
                <ReviewRow label="عنوان" value={form.title} />
                <ReviewRow label="دسته" value={SHOP_CATEGORIES_REGISTRY.find((category) => category.code === form.categoryCode)?.title ?? form.categoryCode} />
                <ReviewRow label="قیمت" value={formatToman(Number(form.price.replace(/[^\d]/g, "") || "0"))} />
                {form.comparePrice.trim() ? (
                  <ReviewRow label="قیمت خط‌خورده" value={formatToman(Number(form.comparePrice.replace(/[^\d]/g, "") || "0"))} />
                ) : null}
                <ReviewRow label="موجودی" value={form.trackStock ? `انباردار${form.trackThreshold ? ` — آستانه ${toPersianDigits(form.trackThreshold)}` : ""}` : "نامحدود (بدون بج)"} />
                {form.sku.trim() ? <ReviewRow label="SKU" value={form.sku} /> : null}
                <ReviewRow label="عکس‌ها" value={`${toPersianDigits(form.photos.length)} عکس آپلود‌شده`} />
                {form.tags.trim() ? <ReviewRow label="تگ‌ها" value={form.tags} /> : null}
                <ReviewRow label="توضیحات" value={form.description} />
              </View>
              <Text style={styles.reviewHint}>
                پس از ثبت، محصول با وضعیت «فعال» در ویترین عمومی فروشگاه نمایش داده می‌شود (تا سقف مجاز).
              </Text>
            </View>
          ) : null}

          {error ? <Text style={styles.formError}>{error}</Text> : null}
        </ScrollView>

        <View style={styles.formFooter}>
          {step > 0 ? (
            <Pressable accessibilityRole="button" onPress={() => setStep((value) => value - 1)} style={styles.backStepButton}>
              <Text style={styles.backStepText}>← مرحله قبل</Text>
            </Pressable>
          ) : (
            <View style={{ width: 90 }} />
          )}
          {step < FORM_STEPS_FA.length - 1 ? (
            <PrimaryButton label="مرحله بعد ←" color={COLORS.navy} onPress={goNext} />
          ) : (
            <PrimaryButton
              label={saving ? "در حال ثبت..." : editing ? "💾 ذخیره ویرایش" : "✅ ثبت محصول"}
              color={COLORS.teal}
              onPress={() => void submit()}
              disabled={saving}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.reviewRowWrap}>
      <Text style={styles.reviewRowLabel}>{label}</Text>
      <Text style={styles.reviewRowValue} numberOfLines={3}>{value || "—"}</Text>
    </View>
  );
}

/* ─────────── 🎁 تخفیف‌ها — مدیریت کامل ─────────── */

function DiscountsScreen({ onBack, prefillProductId }: { onBack: () => void; prefillProductId?: string | null }) {
  const [discounts, setDiscounts] = useState<ShopDiscountData[]>([]);
  const [counts, setCounts] = useState<DiscountsListResponse["counts"] | null>(null);
  const [products, setProducts] = useState<ShopProductData[]>([]);
  const [limits, setLimits] = useState<ShopProductsLimits | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingDiscount, setEditingDiscount] = useState<ShopDiscountData | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [discountsResult, productsResult] = await Promise.all([
        apiGet<DiscountsListResponse>("/api/shop/discounts"),
        apiGet<ProductsListResponse>("/api/shop/products?pageSize=50"),
      ]);
      setDiscounts(discountsResult.discounts);
      setCounts(discountsResult.counts);
      setProducts(productsResult.products);
      setLimits(productsResult.limits);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /* باز شدن خودکار فرم با «تخفیف این محصول» */
  useEffect(() => {
    if (prefillProductId && products.length > 0 && !formOpen && !editingDiscount) {
      setFormOpen(true);
    }
    // فقط وقتی prefill عوض شود
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillProductId, products.length]);

  async function toggleDiscount(discount: ShopDiscountData) {
    setBusyId(discount.id);
    try {
      await apiPost(`/api/shop/discounts/${encodeURIComponent(discount.id)}/toggle-active`);
      await load();
    } catch (err) {
      Alert.alert("تغییر وضعیت ناموفق", connectionErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  function confirmDelete(discount: ShopDiscountData) {
    Alert.alert("حذف تخفیف", `«${discount.title}» حذف شود؟`, [
      { text: "انصراف", style: "cancel" },
      {
        text: "حذف",
        style: "destructive",
        onPress: () => {
          void (async () => {
            try {
              await apiDelete(`/api/shop/discounts/${encodeURIComponent(discount.id)}`);
              await load();
            } catch (err) {
              Alert.alert("حذف ناموفق", connectionErrorMessage(err));
            }
          })();
        },
      },
    ]);
  }

  return (
    <>
      <ScrollView
        style={styles.pageBody}
        nestedScrollEnabled
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={COLORS.teal} colors={[COLORS.teal]} />
        }
      >
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <Ionicons name="gift-outline" size={16} color={COLORS.navy} />
            <Text style={styles.sectionCardTitle}>🎁 تخفیف‌های فروشگاه</Text>
          </View>
          {counts ? (
            <View style={styles.productKpiRow}>
              <MiniStat label="فعال" value={counts.active} tone="green" />
              <MiniStat label="زمان‌بندی‌شده" value={counts.scheduled} tone="amber" />
              <MiniStat label="منقضی" value={counts.expired} tone="red" />
            </View>
          ) : null}
          <PrimaryButton
            label="➕ تخفیف جدید"
            color={COLORS.navy}
            onPress={() => {
              setEditingDiscount(null);
              setFormOpen(true);
            }}
          />
        </View>

        {loading ? (
          <SkeletonList rows={3} />
        ) : error ? (
          <ErrorBox message={error} onRetry={() => void load()} busy={loading} />
        ) : discounts.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="gift-outline" size={26} color={COLORS.textMuted} />
            <Text style={styles.emptyText}>هنوز تخفیفی نساخته‌اید</Text>
            <Text style={styles.emptyNote}>تخفیف خودکار روی ویترین اعمال می‌شود؛ کوپن فقط با کد در چک‌اوت فعال می‌شود.</Text>
          </View>
        ) : (
          discounts.map((discount) => (
            <View key={discount.id} style={styles.discountCard}>
              <View style={styles.discountCardHead}>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={styles.discountCardTitle} numberOfLines={1}>{discount.title}</Text>
                  <Text style={styles.discountCardMeta}>
                    {DISCOUNT_TYPE_FA[discount.type]} — {discountValueText(discount.type, discount.value)}
                    {discount.isCoupon ? ` — کوپن ${discount.code}` : ""}
                    {` — ${discount.appliesTo === "ALL" ? "همه محصولات" : `${toPersianDigits(discount.productIds.length)} محصول منتخب`}`}
                  </Text>
                  {discount.minSpend ? (
                    <Text style={styles.discountCardMeta}>حداقل خرید: {formatToman(discount.minSpend)}</Text>
                  ) : null}
                  {discount.validFrom || discount.validTo ? (
                    <Text style={styles.discountCardMeta}>
                      بازه: {discount.validFrom ? discount.validFrom.slice(0, 10) : "—"} تا {discount.validTo ? discount.validTo.slice(0, 10) : "—"}
                    </Text>
                  ) : null}
                  {discount.maxUses != null ? (
                    <Text style={styles.discountCardMeta}>سهمیه: {toPersianDigits(discount.usedCount)}/{toPersianDigits(discount.maxUses)}</Text>
                  ) : null}
                </View>
                <View style={{ alignItems: "flex-end", gap: 6 }}>
                  <PhaseChip phase={discount.phase} />
                  <Switch
                    value={discount.isActive}
                    onValueChange={() => void toggleDiscount(discount)}
                    disabled={busyId === discount.id}
                    trackColor={{ false: COLORS.border, true: COLORS.teal }}
                    thumbColor={COLORS.white}
                    accessibilityLabel={`فعال/غیرفعال تخفیف ${discount.title}`}
                  />
                </View>
              </View>
              <View style={styles.discountActionsRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setEditingDiscount(discount);
                    setFormOpen(true);
                  }}
                  style={({ pressed }) => [styles.discountActionButton, pressed && { opacity: 0.85 }]}
                >
                  <Ionicons name="create-outline" size={14} color={COLORS.navy} />
                  <Text style={styles.discountActionText}>ویرایش</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => confirmDelete(discount)}
                  style={({ pressed }) => [styles.discountActionButton, pressed && { opacity: 0.85 }]}
                >
                  <Ionicons name="trash-outline" size={14} color={COLORS.danger} />
                  <Text style={[styles.discountActionText, { color: COLORS.danger }]}>حذف</Text>
                </Pressable>
              </View>
            </View>
          ))
        )}
      </ScrollView>

      {formOpen ? (
        <DiscountFormModal
          editing={editingDiscount}
          products={products}
          prefillProductId={prefillProductId}
          maxDiscountPercent={limits?.maxDiscountPercent ?? 90}
          onClose={() => {
            setFormOpen(false);
            setEditingDiscount(null);
          }}
          onSaved={() => {
            setFormOpen(false);
            setEditingDiscount(null);
            void load();
          }}
        />
      ) : null}
    </>
  );
}

function PhaseChip({ phase }: { phase: string }) {
  const map: Record<string, { label: string; bg: string; color: string }> = {
    active: { label: "فعال", bg: "#ecfdf5", color: "#047857" },
    scheduled: { label: "زمان‌بندی‌شده", bg: COLORS.amberBg, color: COLORS.amberText },
    expired: { label: "منقضی", bg: "#fef2f2", color: "#b91c1c" },
    paused: { label: "موقتاً خاموش", bg: COLORS.slateLight, color: COLORS.textSecondary },
  };
  const palette = map[phase] ?? map.paused;
  return (
    <View style={[styles.phaseChip, { backgroundColor: palette.bg }]}>
      <Text style={[styles.phaseChipText, { color: palette.color }]}>{palette.label}</Text>
    </View>
  );
}

function DiscountFormModal({
  editing,
  products,
  prefillProductId,
  maxDiscountPercent,
  onClose,
  onSaved,
}: {
  editing: ShopDiscountData | null;
  products: ShopProductData[];
  prefillProductId?: string | null;
  maxDiscountPercent: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState(editing?.title ?? "");
  const [type, setType] = useState<"PERCENTAGE" | "FIXED">(editing?.type ?? "PERCENTAGE");
  const [value, setValue] = useState(editing ? String(editing.value) : "");
  const [isCoupon, setIsCoupon] = useState(editing?.isCoupon ?? false);
  const [code, setCode] = useState(editing?.code ?? "");
  const [appliesTo, setAppliesTo] = useState<"ALL" | "SELECTED">(editing?.appliesTo ?? "ALL");
  const [selectedProducts, setSelectedProducts] = useState<string[]>(
    editing?.productIds ?? (prefillProductId ? [prefillProductId] : []),
  );
  const [minSpend, setMinSpend] = useState(editing?.minSpend != null ? String(editing.minSpend) : "");
  const [maxUses, setMaxUses] = useState(editing?.maxUses != null ? String(editing.maxUses) : "");
  const [validFrom, setValidFrom] = useState(editing?.validFrom ? editing.validFrom.slice(0, 10) : "");
  const [validTo, setValidTo] = useState(editing?.validTo ? editing.validTo.slice(0, 10) : "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function toggleProduct(productId: string) {
    setSelectedProducts((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId],
    );
  }

  async function submit() {
    const validation = validateDiscountForm(
      {
        title,
        type,
        value: Number(value.replace(/[^\d]/g, "") || "0"),
        code: isCoupon ? code : null,
        isCoupon,
        appliesTo,
        productIds: appliesTo === "SELECTED" ? selectedProducts : [],
        minSpend: minSpend.trim() ? Number(minSpend.replace(/[^\d]/g, "")) : null,
        maxUses: maxUses.trim() ? Number(maxUses.replace(/[^\d]/g, "")) : null,
        validFrom: validFrom.trim() ? new Date(`${validFrom.trim()}T00:00:00.000Z`).toISOString() : null,
        validTo: validTo.trim() ? new Date(`${validTo.trim()}T23:59:59.999Z`).toISOString() : null,
      },
      { maxDiscountPercent },
    );
    if (!validation.ok) {
      setError(validation.error);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        await apiPatch(`/api/shop/discounts/${encodeURIComponent(editing.id)}`, validation.value);
      } else {
        await apiPost("/api/shop/discounts", validation.value);
      }
      Alert.alert("ثبت شد", editing ? "ویرایش تخفیف ذخیره شد." : "تخفیف جدید ساخته شد.");
      onSaved();
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={styles.fullScreenPage}>
        <View style={styles.pageHeadRow}>
          <Pressable accessibilityRole="button" onPress={onClose} hitSlop={10} style={styles.pageBackButton}>
            <Ionicons name="close" size={20} color={COLORS.navy} />
          </Pressable>
          <Text style={styles.pageTitle}>{editing ? "ویرایش تخفیف" : "تخفیف جدید"}</Text>
        </View>

        <ScrollView style={styles.pageBody} nestedScrollEnabled keyboardShouldPersistTaps="handled">
          <View style={styles.formGap}>
            <Text style={styles.fieldLabel}>عنوان تخفیف *</Text>
            <TextInput style={styles.input} value={title} onChangeText={setTitle} placeholder="مثلاً: حراج پایان فصل کناف" placeholderTextColor={COLORS.textMuted} />

            <Text style={styles.fieldLabel}>نوع تخفیف *</Text>
            <View style={styles.radioRow}>
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ selected: type === "PERCENTAGE" }}
                onPress={() => setType("PERCENTAGE")}
                style={[styles.radioButton, type === "PERCENTAGE" && styles.radioButtonActive]}
              >
                <Text style={[styles.radioButtonText, type === "PERCENTAGE" && styles.radioButtonTextActive]}>
                  {type === "PERCENTAGE" ? "🔵" : "⚪"} درصدی
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ selected: type === "FIXED" }}
                onPress={() => setType("FIXED")}
                style={[styles.radioButton, type === "FIXED" && styles.radioButtonActive]}
              >
                <Text style={[styles.radioButtonText, type === "FIXED" && styles.radioButtonTextActive]}>
                  {type === "FIXED" ? "🔵" : "⚪"} مبلغ ثابت
                </Text>
              </Pressable>
            </View>

            <Text style={styles.fieldLabel}>{type === "PERCENTAGE" ? `درصد تخفیف (۱ تا ${toPersianDigits(maxDiscountPercent)}) *` : "مبلغ تخفیف (تومان، حداقل ۱٬۰۰۰) *"}</Text>
            <TextInput style={styles.input} value={value} onChangeText={setValue} keyboardType="number-pad" placeholder={type === "PERCENTAGE" ? "15" : "50000"} placeholderTextColor={COLORS.textMuted} />

            {/* کوپن */}
            <View style={styles.switchRow}>
              <Switch
                value={isCoupon}
                onValueChange={setIsCoupon}
                trackColor={{ false: COLORS.border, true: COLORS.teal }}
                thumbColor={COLORS.white}
                accessibilityLabel="کوپن با کد"
              />
              <Text style={styles.switchLabel}>🎟️ کوپن با کد (وگرنه تخفیف خودکار ویترین)</Text>
            </View>
            {isCoupon ? (
              <View style={styles.couponCodeRow}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={code}
                  onChangeText={(text) => setCode(text.toUpperCase())}
                  autoCapitalize="characters"
                  placeholder="کد ۴ تا ۱۶ کاراکتری لاتین"
                  placeholderTextColor={COLORS.textMuted}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="تولید کد تصادفی"
                  onPress={() => setCode(generateCouponCode())}
                  style={({ pressed }) => [styles.diceButton, pressed && { opacity: 0.85 }]}
                >
                  <Text style={styles.diceText}>🎲</Text>
                </Pressable>
              </View>
            ) : null}

            {/* اعمال روی */}
            <Text style={styles.fieldLabel}>اعمال روی *</Text>
            <View style={styles.radioRow}>
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ selected: appliesTo === "ALL" }}
                onPress={() => setAppliesTo("ALL")}
                style={[styles.radioButton, appliesTo === "ALL" && styles.radioButtonActive]}
              >
                <Text style={[styles.radioButtonText, appliesTo === "ALL" && styles.radioButtonTextActive]}>
                  {appliesTo === "ALL" ? "🔵" : "⚪"} همه محصولات
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ selected: appliesTo === "SELECTED" }}
                onPress={() => setAppliesTo("SELECTED")}
                style={[styles.radioButton, appliesTo === "SELECTED" && styles.radioButtonActive]}
              >
                <Text style={[styles.radioButtonText, appliesTo === "SELECTED" && styles.radioButtonTextActive]}>
                  {appliesTo === "SELECTED" ? "🔵" : "⚪"} محصولات منتخب
                </Text>
              </Pressable>
            </View>
            {appliesTo === "SELECTED" ? (
              <View style={styles.productPickList}>
                {products.length === 0 ? (
                  <Text style={styles.emptyInline}>اول از تب محصولات محصول ثبت کنید.</Text>
                ) : (
                  products.map((product) => (
                    <Pressable
                      key={product.id}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: selectedProducts.includes(product.id) }}
                      onPress={() => toggleProduct(product.id)}
                      style={styles.productPickRow}
                    >
                      <Ionicons
                        name={selectedProducts.includes(product.id) ? "checkbox" : "square-outline"}
                        size={17}
                        color={selectedProducts.includes(product.id) ? COLORS.teal : COLORS.textMuted}
                      />
                      <Text style={styles.productPickText} numberOfLines={1}>{product.title}</Text>
                    </Pressable>
                  ))
                )}
              </View>
            ) : null}

            <Text style={styles.fieldLabel}>حداقل مبلغ خرید (اختیاری)</Text>
            <TextInput style={styles.input} value={minSpend} onChangeText={setMinSpend} keyboardType="number-pad" placeholder="1000000" placeholderTextColor={COLORS.textMuted} />

            <Text style={styles.fieldLabel}>حداکثر تعداد استفاده (اختیاری)</Text>
            <TextInput style={styles.input} value={maxUses} onChangeText={setMaxUses} keyboardType="number-pad" placeholder="100" placeholderTextColor={COLORS.textMuted} />

            {/* بازه زمانی — TextInput میلادی ساده؛ انتخابگر شمسی به‌زودی */}
            <Text style={styles.fieldLabel}>از تاریخ (اختیاری — فرمت YYYY-MM-DD میلادی)</Text>
            <TextInput style={styles.input} value={validFrom} onChangeText={setValidFrom} placeholder="2026-03-01" placeholderTextColor={COLORS.textMuted} />
            <Text style={styles.fieldLabel}>تا تاریخ (اختیاری — فرمت YYYY-MM-DD میلادی)</Text>
            <TextInput style={styles.input} value={validTo} onChangeText={setValidTo} placeholder="2026-03-15" placeholderTextColor={COLORS.textMuted} />
            <Text style={styles.wipHint}>🚧 انتخابگر تاریخ شمسی به‌زودی — فعلاً تاریخ میلادی را دقیق وارد کنید.</Text>

            {error ? <Text style={styles.formError}>{error}</Text> : null}
          </View>
        </ScrollView>

        <View style={styles.formFooter}>
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.backStepButton}>
            <Text style={styles.backStepText}>انصراف</Text>
          </Pressable>
          <PrimaryButton
            label={saving ? "در حال ثبت..." : editing ? "💾 ذخیره ویرایش" : "✅ ساخت تخفیف"}
            color={COLORS.teal}
            onPress={() => void submit()}
            disabled={saving}
          />
        </View>
      </View>
    </Modal>
  );
}

/* ─────────── تب ۳: 📦 سفارش‌های محصول ─────────── */

type OrderStatusFilter = "new" | "preparing" | "shipped" | "delivered" | "cancelled" | "all" | "active";

const ORDER_FILTERS: readonly { key: OrderStatusFilter; label: string }[] = [
  { key: "new", label: "جدید" },
  { key: "preparing", label: "آماده‌سازی" },
  { key: "shipped", label: "ارسال‌شده" },
  { key: "delivered", label: "تحویل‌شده" },
  { key: "cancelled", label: "لغو" },
  { key: "all", label: "همه" },
];

function OrdersTab() {
  const [statusFilter, setStatusFilter] = useState<OrderStatusFilter>("active");
  const [orders, setOrders] = useState<ShopOrderListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);

  /* فیلتر پیش‌فرض «فعال» = همان پارامتر active سرور */
  const effectiveFilter = statusFilter;

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await apiGet<{
        ok: boolean;
        orders: ShopOrderListItem[];
        total: number;
      }>(`/api/shop/orders?status=${encodeURIComponent(effectiveFilter)}&pageSize=30`);
      setOrders(data.orders);
      setTotal(data.total);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [effectiveFilter]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  if (detailId) {
    return <ShopOrderDetail orderId={detailId} onBack={() => setDetailId(null)} onChanged={() => void load()} />;
  }

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      nestedScrollEnabled
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={COLORS.teal} colors={[COLORS.teal]} />
      }
    >
      {/* چیپ‌های وضعیت */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChips}>
        <FilterChip active={effectiveFilter === "active"} label="فعال" onPress={() => setStatusFilter("active")} />
        {ORDER_FILTERS.map((filter) => (
          <FilterChip
            key={filter.key}
            active={effectiveFilter === filter.key}
            label={filter.label}
            onPress={() => setStatusFilter(filter.key)}
          />
        ))}
      </ScrollView>

      <Text style={styles.ordersCountHint}>{toPersianDigits(total)} سفارش در این فیلتر</Text>

      {loading ? (
        <SkeletonList rows={3} />
      ) : error ? (
        <ErrorBox message={error} onRetry={() => void load()} busy={loading} />
      ) : orders.length === 0 ? (
        <View style={styles.emptyCard}>
          <Ionicons name="receipt-outline" size={26} color={COLORS.textMuted} />
          <Text style={styles.emptyText}>سفارشی در این وضعیت نیست</Text>
        </View>
      ) : (
        orders.map((order) => (
          <Pressable
            key={order.id}
            accessibilityRole="button"
            accessibilityLabel={`جزئیات سفارش ${order.orderNumber}`}
            onPress={() => setDetailId(order.id)}
            style={({ pressed }) => [styles.orderCard, pressed && { opacity: 0.95 }]}
          >
            <View style={styles.orderCardHead}>
              <Text style={styles.orderNumberText}>{order.orderNumber}</Text>
              <OrderStatusBadge status={order.status} />
            </View>
            <View style={styles.orderPreviewsRow}>
              {order.itemPreviews.map((item, index) => (
                <Text key={`${order.id}-${index}`} style={styles.orderPreviewText} numberOfLines={1}>
                  {item.productTitle} × {toPersianDigits(item.quantity)}
                  {order.moreItems > 0 && index === order.itemPreviews.length - 1 ? ` +${toPersianDigits(order.moreItems)}` : ""}
                </Text>
              ))}
            </View>
            <View style={styles.orderMetaRow}>
              <Text style={styles.orderMetaText}>👤 {order.customerName}</Text>
              <Text style={styles.orderMetaText}>{formatJalaliDateTime(order.createdAt)}</Text>
            </View>
            <View style={styles.orderMetaRow}>
              <Text style={styles.orderTotalText}>{formatToman(order.productTotal)}</Text>
              {order.customerPhone ? (
                <View style={styles.phoneChip}>
                  <Text style={styles.phoneChipText}>📞 باز شد</Text>
                </View>
              ) : (
                <View style={styles.phoneChipLocked}>
                  <Text style={styles.phoneChipLockedText}>🔒 تماس قفل</Text>
                </View>
              )}
              {order.escrowStatus === "HELD" || order.escrowStatus === "RELEASED" ? (
                <View style={styles.phoneChip}>
                  <Text style={styles.phoneChipText}>🔒 امانی</Text>
                </View>
              ) : null}
            </View>
          </Pressable>
        ))
      )}
    </ScrollView>
  );
}

/* ── جزئیات سفارش فروشگاه — مودال کامل ── */

function ShopOrderDetail({ orderId, onBack, onChanged }: { orderId: string; onBack: () => void; onChanged: () => void }) {
  const [detail, setDetail] = useState<ShopOrderDetailData | null>(null);
  const [allowedTransitions, setAllowedTransitions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  /* یادداشت داخلی */
  const [internalNote, setInternalNote] = useState("");
  const [noteSaved, setNoteSaved] = useState(false);

  /* ارسال — شماره پیگیری */
  const [shippingModalOpen, setShippingModalOpen] = useState(false);
  const [trackingNumber, setTrackingNumber] = useState("");

  /* لغو — دلیل */
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await apiGet<{
        ok: boolean;
        order: ShopOrderDetailData;
        allowedTransitions: string[];
      }>(`/api/shop/orders/${encodeURIComponent(orderId)}`);
      setDetail(data.order);
      setAllowedTransitions(data.allowedTransitions ?? []);
      setInternalNote(data.order.internalNote ?? "");
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    void load();
  }, [load]);

  /** انتقال وضعیت — POST /api/shop/orders/[id]/status */
  async function transition(toStatus: string, extra?: { trackingNumber?: string }) {
    if (!detail) return;
    setBusy(true);
    setActionError(null);
    setActionMessage(null);
    try {
      await apiPost(`/api/shop/orders/${encodeURIComponent(orderId)}/status`, {
        status: toStatus,
        ...extra,
      });
      setActionMessage(`✅ وضعیت سفارش به «${PRODUCT_ORDER_STATUS_FA[toStatus as keyof typeof PRODUCT_ORDER_STATUS_FA] ?? toStatus}» تغییر کرد.`);
      await load();
      onChanged();
    } catch (err) {
      setActionError(connectionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  /** ثبت یادداشت داخلی — بدون تغییر وضعیت */
  async function saveNote() {
    setBusy(true);
    setActionError(null);
    setNoteSaved(false);
    try {
      await apiPost(`/api/shop/orders/${encodeURIComponent(orderId)}/status`, { internalNote });
      setNoteSaved(true);
    } catch (err) {
      setActionError(connectionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  /** لغو با دلیل — POST /api/shop/orders/[id]/cancel */
  async function cancelOrder() {
    if (cancelReason.trim().length < 5) {
      setActionError("دلیل لغو باید حداقل ۵ کاراکتر باشد.");
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      await apiPost(`/api/shop/orders/${encodeURIComponent(orderId)}/cancel`, { reason: cancelReason.trim() });
      setCancelOpen(false);
      setActionMessage("✅ سفارش لغو شد — اگر پرداخت امانی بود، مبلغ به مشتری بازمی‌گردد.");
      await load();
      onChanged();
    } catch (err) {
      setActionError(connectionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <SkeletonList rows={3} />;
  if (error) return <ErrorBox message={error} onRetry={() => void load()} busy={loading} />;
  if (!detail) return null;

  return (
    <ScrollView showsVerticalScrollIndicator={false} nestedScrollEnabled>
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Pressable accessibilityRole="button" onPress={onBack} hitSlop={10} style={styles.detailBackButton}>
            <Ionicons name="arrow-forward" size={18} color={COLORS.navy} />
          </Pressable>
          <Text style={styles.sectionCardTitle}>سفارش {detail.orderNumber}</Text>
          <OrderStatusBadge status={detail.status} />
        </View>

        {/* اقلام */}
        <Text style={styles.blockTitle}>🧺 اقلام سفارش</Text>
        {detail.items.map((item) => (
          <View key={item.id} style={styles.itemRowPlain}>
            <View style={styles.itemThumbSmall}>
              {item.productPhoto ? <Image source={{ uri: item.productPhoto }} style={styles.itemThumbSmallImage} /> : null}
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={styles.itemTitleSmall} numberOfLines={1}>{item.productTitle}</Text>
              <Text style={styles.itemMetaSmall}>
                {toPersianDigits(item.quantity)} × {formatToman(item.unitPriceAfterDiscount)}
              </Text>
            </View>
            <Text style={styles.itemLineTotalSmall}>{formatToman(item.lineTotal)}</Text>
          </View>
        ))}

        {/* جمع‌ها */}
        <View style={styles.totalsBox}>
          <TotalRowInline label="جمع اقلام" value={detail.productSubtotal} />
          {detail.productDiscount > 0 ? <TotalRowInline label="تخفیف" value={-detail.productDiscount} highlight /> : null}
          <TotalRowInline label="ارسال" value={detail.productShipping} />
          <TotalRowInline label="مبلغ کل" value={detail.productTotal} strong />
          {detail.bnplRequested ? <Text style={styles.bnplInlineText}>💳 مشتری درخواست خرید اقساطی داده است</Text> : null}
        </View>

        {/* ارسال — قفل تا پرداخت امانی (قانون ضد زد و بند) */}
        <Text style={styles.blockTitle}>🚚 ارسال و گیرنده</Text>
        {detail.shippingLocked ? (
          <View style={styles.lockedBox}>
            <Text style={styles.lockedText}>
              🔒 آدرس و شماره تماس گیرنده پس از پرداخت امانی (escrowStatus=HELD) باز می‌شود — حتی در پیام خطا نمایش داده نمی‌شود.
            </Text>
          </View>
        ) : (
          <View style={styles.shippingInfoBox}>
            <Text style={styles.shippingInfoText}>گیرنده: {detail.customerName}</Text>
            <Text style={styles.shippingInfoText}>تماس: {detail.shippingPhone ?? "—"}</Text>
            <Text style={styles.shippingInfoText}>آدرس: {detail.shippingAddress ?? "—"}</Text>
            {detail.shippingNotes ? <Text style={styles.shippingInfoText}>یادداشت مشتری: {detail.shippingNotes}</Text> : null}
            {detail.trackingNumber ? (
              <Text style={styles.shippingInfoText}>شماره پیگیری: <Text style={styles.ltrValue}>{detail.trackingNumber}</Text></Text>
            ) : null}
          </View>
        )}

        {/* حساب امانی */}
        {detail.escrow ? (
          <View style={styles.escrowBox}>
            <Text style={styles.escrowBoxTitle}>🔒 حساب امانی — {detail.escrow.status}</Text>
            <Text style={styles.escrowBoxText}>مبلغ نگهداری‌شده: {formatToman(detail.escrow.amountCaptured)}</Text>
            <Text style={styles.escrowBoxText}>سهم فروشگاه: {formatToman(detail.escrow.shopShareAmount)}</Text>
            <Text style={styles.escrowBoxText}>سهم پلتفرم: {formatToman(detail.escrow.platformShareAmount)}</Text>
            <Text style={styles.escrowBoxNote}>پس از تأیید مشتری (یا مهلت تأیید خودکار) تسویه می‌شود.</Text>
          </View>
        ) : null}

        {/* مرجوعی‌ها */}
        {detail.objections.length > 0 ? (
          <View style={styles.objectionBox}>
            <Text style={styles.escrowBoxTitle}>⚠️ درخواست مرجوعی مشتری</Text>
            {detail.objections.map((objection) => (
              <Text key={objection.id} style={styles.escrowBoxText}>
                {objection.reason} — {objection.status === "OPEN" ? "باز" : "رسیدگی‌شده"} ({formatJalaliDateTime(objection.createdAt)})
              </Text>
            ))}
          </View>
        ) : null}

        {/* اقدامات مجاز */}
        {allowedTransitions.length > 0 ? (
          <>
            <Text style={styles.blockTitle}>⚡ اقدامات مجاز</Text>
            <View style={styles.actionsRow}>
              {allowedTransitions.includes("PREPARING") ? (
                <PrimaryButton label="🔨 شروع آماده‌سازی" color="#6d28d9" onPress={() => void transition("PREPARING")} disabled={busy} />
              ) : null}
              {allowedTransitions.includes("SHIPPED") ? (
                <PrimaryButton
                  label="📦 ثبت ارسال"
                  color={COLORS.teal}
                  onPress={() => {
                    setTrackingNumber("");
                    setShippingModalOpen(true);
                  }}
                  disabled={busy}
                />
              ) : null}
              {allowedTransitions.includes("DELIVERED") ? (
                <PrimaryButton label="✅ تحویل شد" color="#047857" onPress={() => void transition("DELIVERED")} disabled={busy} />
              ) : null}
              {allowedTransitions.includes("CANCELLED") ? (
                <PrimaryButton label="🚫 لغو سفارش" color={COLORS.coral} onPress={() => setCancelOpen(true)} disabled={busy} />
              ) : null}
            </View>
          </>
        ) : null}

        {actionMessage ? <Text style={styles.actionMessage}>{actionMessage}</Text> : null}
        {actionError ? <Text style={styles.actionError}>{actionError}</Text> : null}

        {/* یادداشت داخلی */}
        <Text style={styles.blockTitle}>📝 یادداشت داخلی (برای خودتان — مشتری نمی‌بیند)</Text>
        <TextInput
          style={[styles.input, styles.textArea]}
          value={internalNote}
          onChangeText={setInternalNote}
          placeholder="مثلاً: ارسال با باربری بم — کد رهگیری جداگانه پیام شد"
          placeholderTextColor={COLORS.textMuted}
          multiline
        />
        <PrimaryButton label={busy ? "..." : noteSaved ? "✅ ذخیره شد" : "💾 ذخیره یادداشت"} color={COLORS.navy} onPress={() => void saveNote()} disabled={busy} />

        {/* تایم‌لاین */}
        <Text style={styles.blockTitle}>🕓 تایم‌لاین سفارش</Text>
        <View style={styles.timelineWrap}>
          {detail.timeline.map((event) => (
            <View key={event.id} style={styles.timelineRow}>
              <View style={styles.timelineDot} />
              <View style={styles.timelineBody}>
                <Text style={styles.timelineTitle}>{event.toStatusLabel}</Text>
                <Text style={styles.timelineMeta}>
                  {event.actorName} — {formatJalaliDateTime(event.createdAt)}
                </Text>
                {event.note ? <Text style={styles.timelineNote}>{event.note}</Text> : null}
              </View>
            </View>
          ))}
        </View>
      </View>

      {/* مودال ثبت ارسال — شماره پیگیری اجباری */}
      <Modal visible={shippingModalOpen} transparent animationType="fade" onRequestClose={() => setShippingModalOpen(false)}>
        <Pressable style={styles.sheetBackdrop} onPress={() => setShippingModalOpen(false)}>
          <View style={styles.sheetCard}>
            <Text style={styles.sheetTitle}>ثبت ارسال سفارش {detail.orderNumber}</Text>
            <Text style={styles.sheetHint}>
              طبق دستور مالک، ارسال بدون شماره پیگیری مجاز نیست — شماره پیگیری مرسوله (پست/باربری) را وارد کنید.
            </Text>
            <TextInput
              style={styles.input}
              value={trackingNumber}
              onChangeText={setTrackingNumber}
              placeholder="مثلاً: ۲۳۵۴۹۸۷۶۵۴۳۲"
              placeholderTextColor={COLORS.textMuted}
              textAlign="right"
            />
            <PrimaryButton
              label="✅ ثبت ارسال"
              color={COLORS.teal}
              onPress={() => {
                if (trackingNumber.trim().length < 3) {
                  setActionError("شماره پیگیری باید حداقل ۳ کاراکتر باشد.");
                  return;
                }
                setShippingModalOpen(false);
                void transition("SHIPPED", { trackingNumber: trackingNumber.trim() });
              }}
              disabled={busy}
            />
            <Pressable accessibilityRole="button" onPress={() => setShippingModalOpen(false)} style={styles.sheetCancel}>
              <Text style={styles.sheetCancelText}>انصراف</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      {/* مودال لغو با دلیل */}
      <Modal visible={cancelOpen} transparent animationType="fade" onRequestClose={() => setCancelOpen(false)}>
        <Pressable style={styles.sheetBackdrop} onPress={() => setCancelOpen(false)}>
          <View style={styles.sheetCard}>
            <Text style={styles.sheetTitle}>لغو سفارش {detail.orderNumber}</Text>
            <Text style={styles.sheetHint}>
              لغو فقط پیش از ارسال مجاز است. اگر پرداخت امانی انجام شده باشد، مبلغ کامل به مشتری بازمی‌گردد.
            </Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              value={cancelReason}
              onChangeText={setCancelReason}
              placeholder="دلیل لغو (حداقل ۵ کاراکتر) — مثلاً: اتمام موجودی انبار"
              placeholderTextColor={COLORS.textMuted}
              multiline
            />
            <PrimaryButton label="🚫 ثبت لغو" color={COLORS.coral} onPress={() => void cancelOrder()} disabled={busy} />
            <Pressable accessibilityRole="button" onPress={() => setCancelOpen(false)} style={styles.sheetCancel}>
              <Text style={styles.sheetCancelText}>انصراف</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </ScrollView>
  );
}

function TotalRowInline({ label, value, highlight, strong }: { label: string; value: number; highlight?: boolean; strong?: boolean }) {
  return (
    <View style={styles.totalRow}>
      <Text style={styles.totalLabel}>{label}</Text>
      <Text style={[styles.totalValue, highlight && { color: "#047857" }, strong && { fontSize: 13, color: COLORS.navy }]}>
        {formatToman(Math.abs(value))}
      </Text>
    </View>
  );
}

/* ─────────── تب ۴: 👤 پروفایل + بخش‌های دوم ─────────── */

const PROFILE_SECTIONS: readonly { key: ShopProfileSection; label: string; icon: IoniconName }[] = [
  { key: "docs", label: "اطلاعات فروشگاه", icon: "storefront-outline" },
  { key: "installers", label: "نصاب‌های وابسته", icon: "people-outline" },
  { key: "requests", label: "درخواست‌های اتصال", icon: "clipboard-outline" },
  { key: "showcase", label: "ویترین فروشگاه", icon: "eye-outline" },
  { key: "chat", label: "گفتگوهای من", icon: "chatbubbles-outline" },
  { key: "wallet", label: "کیف پول و تسویه", icon: "wallet-outline" },
] as const;

function ProfileTab({
  user,
  section,
  onSectionChange,
}: {
  user: RegisteredUser;
  section: ShopProfileSection;
  onSectionChange: (section: ShopProfileSection) => void;
}) {
  /* تب دوم داخل پروفایل — همه پیاده‌سازی‌های قبلی دست‌نخورده از اینجا در دسترس‌اند */
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabBar}>
        {PROFILE_SECTIONS.map((item) => {
          const active = section === item.key;
          return (
            <Pressable
              key={item.key}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => onSectionChange(item.key)}
              style={({ pressed }) => [styles.tabPill, active && styles.tabPillActiveProfile, pressed && { opacity: 0.9 }]}
            >
              <Ionicons name={item.icon} size={13} color={active ? "#ffffff" : COLORS.textSecondary} />
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {section === "docs" ? <ProfileDocsTab user={user} /> : null}
      {section === "installers" ? <AffiliatedTab /> : null}
      {section === "requests" ? <RequestsTab onDecided={() => undefined} /> : null}
      {section === "showcase" ? <ShowcasePreviewTab /> : null}
      {section === "chat" ? (
        <View style={styles.sectionCard}>
          <ChatThreadsSection roleLabel="فروشگاه" />
        </View>
      ) : null}
      {section === "wallet" ? <UnifiedWalletTab /> : null}
    </>
  );
}

/* ── اطلاعات فروشگاه (پیاده‌سازی قبلی — دست‌نخورده) ── */

function ProfileDocsTab({ user }: { user: RegisteredUser }) {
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
  if (error) return <ErrorBox message={error} onRetry={() => void load()} busy={loading} />;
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
            پرونده فعال است — ویترین محصولات شما (تب 🛍️ محصولات) برای مشتریان نمایش داده می‌شود.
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

      <ShopCategoryCardMobile initialCategoryCode={null} />
    </View>
  );
}

/* ── نصاب‌های وابسته (پیاده‌سازی قبلی — دست‌نخورده) ── */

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
          پس از تأیید درخواست‌های اتصال، نصاب‌ها با برچسب «🏪 نصاب منتخب این فروشگاه» در ویترین نمایش داده می‌شوند.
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

/* ── درخواست‌های اتصال (پیاده‌سازی قبلی — دست‌نخورده) ── */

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

/* ── ویترین فروشگاه (پیاده‌سازی قبلی — دست‌نخورده) ── */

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
      <Text style={styles.hintText}>این همان چیزی است که مشتری از فروشگاه شما می‌بیند — محصولات از تب 🛍️ محصولات.</Text>

      <View style={styles.previewShopCard}>
        <Ionicons name="storefront" size={26} color={COLORS.navy} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.previewShopName}>{overview.profile.shopName}</Text>
          <Text style={styles.previewShopMeta}>{overview.membership.memberSinceText}</Text>
          <Text style={styles.previewShopMeta}>
            {overview.profile.status === "ACTIVE"
              ? "ویترین فعال است — محصولات فعال شما در صفحه فروشگاه نمایش داده می‌شود."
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

function SheetAction({ icon, label, danger, onPress }: { icon: IoniconName; label: string; danger?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.sheetAction, pressed && { opacity: 0.85 }]}
    >
      <Ionicons name={icon} size={17} color={danger ? COLORS.danger : COLORS.navy} />
      <Text style={[styles.sheetActionText, danger && { color: COLORS.danger }]}>{label}</Text>
    </Pressable>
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
  /* تب‌ها */
  tabBar: { gap: 8, paddingBottom: 4 },
  /* بیلد 024 — segmented control ویترین|انبار|کاردکس */
  marketSegmentBar: {
    flexDirection: "row",
    gap: 6,
    backgroundColor: COLORS.slateLight,
    borderRadius: 16,
    padding: 4,
  },
  marketSegmentPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    borderRadius: 12,
    paddingVertical: 9,
  },
  marketSegmentPillActive: {
    backgroundColor: COLORS.white,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 1,
  },
  marketSegmentText: { fontSize: 12, fontWeight: "700", color: COLORS.textSecondary },
  marketSegmentTextActive: { fontWeight: "900", color: COLORS.navy },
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
  tabPillActiveProfile: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  tabText: { fontSize: 11.5, fontWeight: "800", color: COLORS.textSecondary },
  tabTextActive: { color: "#ffffff" },
  tabBadge: { backgroundColor: "#f97316", borderRadius: 999, minWidth: 16, paddingHorizontal: 5, paddingVertical: 1, alignItems: "center" },
  tabBadgeText: { color: "#ffffff", fontSize: 10, fontWeight: "800" },

  /* کارت‌ها */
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
  linkText: { fontSize: 11.5, fontWeight: "900", color: COLORS.tealDark },
  blockTitle: { fontSize: 12.5, fontWeight: "900", color: COLORS.navy, marginTop: 4 },
  hintText: { fontSize: 11, lineHeight: 18, color: COLORS.textSecondary },

  /* داشبورد */
  kpiGrid: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 },
  kpiCard: {
    flexGrow: 1,
    flexBasis: "47%",
    borderRadius: RADII.md,
    padding: SPACING.md,
    alignItems: "center",
    gap: 3,
  },
  kpiValue: { fontSize: 15, fontWeight: "900", color: COLORS.navy, fontVariant: ["tabular-nums"] },
  kpiValueSmall: { fontSize: 11.5 },
  kpiLabel: { fontSize: 10.5, fontWeight: "800" },
  quickRow: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 },
  quickLink: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 5,
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  quickLinkText: { fontSize: 11.5, fontWeight: "900", color: COLORS.navy },
  recentOrderRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingVertical: 8,
  },
  recentOrderTitle: { fontSize: 11.5, fontWeight: "800", color: COLORS.navy },
  recentOrderMeta: { fontSize: 10, color: COLORS.textMuted, fontVariant: ["tabular-nums"] },
  recentOrderAmount: { fontSize: 11.5, fontWeight: "900", color: COLORS.tealDark, fontVariant: ["tabular-nums"] },
  lowStockRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.sm,
    backgroundColor: COLORS.amberBg,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
    marginBottom: 6,
  },
  lowStockThumb: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: "#fcd34d",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  lowStockThumbImage: { width: 34, height: 34 },
  lowStockTitle: { fontSize: 11.5, fontWeight: "800", color: COLORS.amberText },
  lowStockMeta: { fontSize: 10, color: "#a16207", fontVariant: ["tabular-nums"] },
  lowStockBadge: { backgroundColor: "#fde68a", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4 },
  lowStockBadgeText: { fontSize: 10, fontWeight: "900", color: COLORS.amberText },
  discountChipsWrap: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 6 },
  discountChip: { backgroundColor: COLORS.tealLight, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  discountChipText: { fontSize: 10.5, fontWeight: "800", color: COLORS.tealDark },
  discountChipCoupon: { backgroundColor: "#fef3c7" },
  discountChipCouponText: { color: COLORS.amberText },

  statusBadge: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 9, paddingVertical: 4 },
  statusBadgeText: { fontSize: 10, fontWeight: "900" },

  /* محصولات */
  productKpiRow: { flexDirection: "row-reverse", gap: 6 },
  miniStat: {
    flex: 1,
    borderRadius: RADII.md,
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: "center",
    gap: 2,
  },
  miniStatValue: { fontSize: 13, fontWeight: "900", fontVariant: ["tabular-nums"] },
  miniStatLabel: { fontSize: 9, fontWeight: "700", color: COLORS.textMuted },
  searchRow: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  searchInputWrap: {
    flex: 1,
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 6,
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    paddingHorizontal: 10,
  },
  searchInput: { flex: 1, fontSize: 12.5, color: COLORS.text, paddingVertical: 9 },
  discountsButton: {
    backgroundColor: "#fef3c7",
    borderWidth: 1,
    borderColor: "#fcd34d",
    borderRadius: RADII.md,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  discountsButtonText: { fontSize: 11, fontWeight: "900", color: COLORS.amberText },
  filterChips: { gap: 6, paddingVertical: 2 },
  filterChip: {
    backgroundColor: COLORS.slateLight,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  filterChipActive: { backgroundColor: COLORS.navy },
  filterChipText: { fontSize: 11, fontWeight: "800", color: COLORS.textSecondary },
  filterChipTextActive: { color: "#ffffff" },
  limitsHint: { fontSize: 9.5, color: COLORS.textMuted, textAlign: "right", lineHeight: 15 },

  productCard: {
    flexDirection: "row-reverse",
    alignItems: "flex-start",
    gap: SPACING.sm,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.lg,
    padding: SPACING.md,
  },
  productThumb: {
    width: 62,
    height: 62,
    borderRadius: RADII.md,
    backgroundColor: COLORS.slateLight,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  productThumbImage: { width: 62, height: 62 },
  featuredMiniBadge: { position: "absolute", top: 2, right: 2, backgroundColor: "#f59e0b", borderRadius: 999, paddingHorizontal: 5, paddingVertical: 1 },
  featuredMiniBadgeText: { color: COLORS.white, fontSize: 8, fontWeight: "900" },
  productBody: { flex: 1, minWidth: 0, gap: 4 },
  productTitleRow: { flexDirection: "row-reverse", alignItems: "flex-start", gap: 4 },
  productTitle: { flex: 1, fontSize: 12.5, fontWeight: "800", color: COLORS.navy, lineHeight: 18 },
  productActionsButton: { padding: 2 },
  productPriceRow: { flexDirection: "row-reverse", alignItems: "baseline", gap: 6 },
  productPrice: { fontSize: 12.5, fontWeight: "900", color: COLORS.tealDark, fontVariant: ["tabular-nums"] },
  productCompare: { fontSize: 10, color: COLORS.textMuted, textDecorationLine: "line-through", fontVariant: ["tabular-nums"] },
  productMetaRow: { flexDirection: "row-reverse", alignItems: "center", gap: 6, flexWrap: "wrap" },
  productMetaText: { fontSize: 10, color: COLORS.textSecondary, fontVariant: ["tabular-nums"], flexShrink: 1 },
  stockBadge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  stockBadgeText: { fontSize: 9.5, fontWeight: "900" },
  productSwitchWrap: { alignItems: "center", gap: 2 },
  productSwitchLabel: { fontSize: 9.5, fontWeight: "800", color: COLORS.textSecondary },

  endOfListText: { fontSize: 10.5, color: COLORS.textMuted, textAlign: "center", paddingVertical: SPACING.sm },

  /* اکشن‌شیت */
  sheetBackdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.45)", justifyContent: "center", padding: SPACING.lg },
  sheetCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  sheetTitle: { fontSize: 14, fontWeight: "900", color: COLORS.navy, textAlign: "right", lineHeight: 22 },
  sheetHint: { fontSize: 11, lineHeight: 18, color: COLORS.textSecondary, textAlign: "right" },
  sheetAction: { flexDirection: "row-reverse", alignItems: "center", gap: 8, backgroundColor: COLORS.slateLight, borderRadius: RADII.md, padding: SPACING.md },
  sheetActionText: { fontSize: 12.5, fontWeight: "900", color: COLORS.navy },
  sheetCancel: { alignItems: "center", paddingVertical: 6 },
  sheetCancelText: { fontSize: 12, fontWeight: "800", color: COLORS.textSecondary },

  /* فرم تمام‌صفحه */
  fullScreenPage: { flex: 1, backgroundColor: COLORS.bg, padding: SPACING.lg, gap: SPACING.sm },
  pageHeadRow: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  pageBackButton: { padding: 6 },
  pageTitle: { fontSize: 15, fontWeight: "900", color: COLORS.navy, flex: 1 },
  pageBody: { flex: 1 },
  stepRow: { flexDirection: "row-reverse", gap: 6 },
  stepChip: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingVertical: 6,
    alignItems: "center",
  },
  stepChipActive: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  stepChipDone: { backgroundColor: COLORS.tealLight, borderColor: "#99f6e4" },
  stepChipText: { fontSize: 9.5, fontWeight: "800", color: COLORS.textSecondary },
  stepChipTextActive: { color: COLORS.white },
  formGap: { gap: SPACING.sm + 2, paddingBottom: SPACING.lg },
  fieldLabel: { fontSize: 11.5, fontWeight: "900", color: COLORS.navy, textAlign: "right", marginTop: 4 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    backgroundColor: COLORS.white,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    fontSize: 13,
    color: COLORS.text,
    textAlign: "right",
  },
  textArea: { minHeight: 80, textAlignVertical: "top" },
  categoryPickWrap: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 6 },
  categoryPick: {
    backgroundColor: COLORS.slateLight,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  categoryPickActive: { backgroundColor: COLORS.navy },
  categoryPickText: { fontSize: 11, fontWeight: "800", color: COLORS.textSecondary },
  categoryPickTextActive: { color: COLORS.white },
  radioRow: { flexDirection: "row-reverse", gap: 8 },
  radioButton: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingVertical: 10,
    alignItems: "center",
  },
  radioButtonActive: { backgroundColor: COLORS.tealLight, borderColor: COLORS.teal },
  radioButtonText: { fontSize: 11.5, fontWeight: "800", color: COLORS.textSecondary },
  radioButtonTextActive: { color: COLORS.tealDark },
  switchRow: { flexDirection: "row-reverse", alignItems: "center", gap: SPACING.sm },
  switchLabel: { flex: 1, fontSize: 11, fontWeight: "700", color: COLORS.textSecondary, lineHeight: 17 },
  couponCodeRow: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  diceButton: { backgroundColor: COLORS.slateLight, borderRadius: RADII.md, padding: 12 },
  diceText: { fontSize: 16 },
  productPickList: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    maxHeight: 200,
    padding: SPACING.sm,
    gap: 2,
  },
  productPickRow: { flexDirection: "row-reverse", alignItems: "center", gap: 8, paddingVertical: 5 },
  productPickText: { flex: 1, fontSize: 11.5, fontWeight: "700", color: COLORS.navy },
  photoGrid: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 },
  photoCell: { width: 96, height: 96, borderRadius: RADII.md, overflow: "hidden", backgroundColor: COLORS.slateLight },
  photoCellImage: { width: 96, height: 96 },
  photoCellSize: {
    position: "absolute",
    bottom: 3,
    left: 3,
    backgroundColor: "rgba(15,23,42,0.7)",
    color: COLORS.white,
    fontSize: 8.5,
    fontWeight: "800",
    borderRadius: 999,
    paddingHorizontal: 5,
    paddingVertical: 1,
    overflow: "hidden",
  },
  photoRemove: { position: "absolute", top: 3, left: 3, backgroundColor: "rgba(220,38,38,0.9)", borderRadius: 999, padding: 4 },
  photoAddCell: {
    width: 96,
    height: 96,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    backgroundColor: COLORS.white,
  },
  photoAddText: { fontSize: 10, fontWeight: "800", color: COLORS.navy },
  uploadingText: { fontSize: 11, fontWeight: "800", color: COLORS.amberText, textAlign: "right" },
  reviewBox: { backgroundColor: COLORS.slateLight, borderRadius: RADII.md, padding: SPACING.md, gap: 6 },
  reviewRowWrap: { flexDirection: "row-reverse", justifyContent: "space-between", gap: SPACING.sm },
  reviewRowLabel: { fontSize: 10.5, fontWeight: "700", color: COLORS.textMuted },
  reviewRowValue: { flex: 1, fontSize: 11, fontWeight: "800", color: COLORS.navy, textAlign: "right" },
  reviewHint: { fontSize: 10.5, lineHeight: 17, color: COLORS.textMuted, textAlign: "right" },
  formError: { fontSize: 11.5, fontWeight: "800", color: COLORS.danger, lineHeight: 18, textAlign: "right" },
  formFooter: { flexDirection: "row-reverse", alignItems: "center", gap: 8, paddingTop: SPACING.sm },
  backStepButton: { paddingHorizontal: 10, paddingVertical: 10 },
  backStepText: { fontSize: 12, fontWeight: "900", color: COLORS.textSecondary },
  wipHint: { fontSize: 10, color: "#6d28d9", lineHeight: 16, textAlign: "right" },

  /* تخفیف‌ها */
  discountCard: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  discountCardHead: { flexDirection: "row-reverse", alignItems: "flex-start", gap: SPACING.sm },
  discountCardTitle: { fontSize: 12.5, fontWeight: "900", color: COLORS.navy },
  discountCardMeta: { fontSize: 10.5, color: COLORS.textSecondary, lineHeight: 17 },
  phaseChip: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4 },
  phaseChipText: { fontSize: 9.5, fontWeight: "900" },
  discountActionsRow: { flexDirection: "row-reverse", gap: 8 },
  discountActionButton: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 4,
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  discountActionText: { fontSize: 11, fontWeight: "900", color: COLORS.navy },

  /* سفارش‌ها */
  ordersCountHint: { fontSize: 10.5, color: COLORS.textMuted, textAlign: "right" },
  orderCard: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: 6,
    marginBottom: 8,
  },
  orderCardHead: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 8 },
  orderNumberText: { fontSize: 12.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  orderPreviewsRow: { gap: 2 },
  orderPreviewText: { fontSize: 11, fontWeight: "700", color: COLORS.textSecondary },
  orderMetaRow: { flexDirection: "row-reverse", alignItems: "center", gap: 8, flexWrap: "wrap" },
  orderMetaText: { fontSize: 10, color: COLORS.textMuted, fontVariant: ["tabular-nums"] },
  orderTotalText: { fontSize: 12.5, fontWeight: "900", color: COLORS.tealDark, fontVariant: ["tabular-nums"] },
  phoneChip: { backgroundColor: "#ecfdf5", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  phoneChipText: { fontSize: 9.5, fontWeight: "900", color: "#047857" },
  phoneChipLocked: { backgroundColor: COLORS.slateLight, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  phoneChipLockedText: { fontSize: 9.5, fontWeight: "900", color: COLORS.textSecondary },
  detailBackButton: { padding: 4 },

  itemRowPlain: { flexDirection: "row-reverse", alignItems: "center", gap: SPACING.sm, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  itemThumbSmall: { width: 40, height: 40, borderRadius: 10, backgroundColor: COLORS.slateLight, overflow: "hidden" },
  itemThumbSmallImage: { width: 40, height: 40 },
  itemTitleSmall: { fontSize: 11.5, fontWeight: "800", color: COLORS.navy },
  itemMetaSmall: { fontSize: 10, color: COLORS.textSecondary, fontVariant: ["tabular-nums"] },
  itemLineTotalSmall: { fontSize: 11.5, fontWeight: "900", color: COLORS.tealDark, fontVariant: ["tabular-nums"] },
  totalsBox: { backgroundColor: COLORS.slateLight, borderRadius: RADII.md, padding: SPACING.md, gap: 4 },
  totalRow: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" },
  totalLabel: { fontSize: 11, color: COLORS.textSecondary, fontWeight: "700" },
  totalValue: { fontSize: 11.5, fontWeight: "900", color: COLORS.navy, fontVariant: ["tabular-nums"] },
  bnplInlineText: { fontSize: 10.5, fontWeight: "800", color: "#6d28d9" },

  lockedBox: { backgroundColor: COLORS.amberBg, borderWidth: 1, borderColor: COLORS.amberBorder, borderRadius: RADII.md, padding: SPACING.md },
  lockedText: { fontSize: 11, lineHeight: 19, fontWeight: "700", color: COLORS.amberText },
  shippingInfoBox: { backgroundColor: COLORS.slateLight, borderRadius: RADII.md, padding: SPACING.md, gap: 3 },
  shippingInfoText: { fontSize: 11, lineHeight: 18, color: COLORS.text, textAlign: "right" },
  ltrValue: { writingDirection: "ltr", fontVariant: ["tabular-nums"] },
  escrowBox: { backgroundColor: COLORS.tealLight, borderRadius: RADII.md, padding: SPACING.md, gap: 3 },
  escrowBoxTitle: { fontSize: 11.5, fontWeight: "900", color: COLORS.tealDark },
  escrowBoxText: { fontSize: 10.5, color: COLORS.tealDark, fontVariant: ["tabular-nums"] },
  escrowBoxNote: { fontSize: 9.5, color: COLORS.tealDark, opacity: 0.8 },
  objectionBox: { backgroundColor: "#fef2f2", borderWidth: 1, borderColor: "#fecaca", borderRadius: RADII.md, padding: SPACING.md, gap: 3 },

  actionsRow: { gap: 8 },
  actionMessage: {
    fontSize: 11.5,
    fontWeight: "800",
    color: COLORS.tealDark,
    backgroundColor: COLORS.tealLight,
    borderRadius: RADII.md,
    padding: SPACING.md,
    lineHeight: 18,
  },
  actionError: { fontSize: 11.5, fontWeight: "800", color: COLORS.danger, lineHeight: 18, textAlign: "right" },

  timelineWrap: { gap: 8 },
  timelineRow: { flexDirection: "row-reverse", gap: SPACING.sm },
  timelineDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: COLORS.teal, marginTop: 6 },
  timelineBody: { flex: 1, minWidth: 0, gap: 2, paddingBottom: 6, borderRightWidth: 2, borderRightColor: COLORS.border, paddingRight: 10 },
  timelineTitle: { fontSize: 11.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  timelineMeta: { fontSize: 10, color: COLORS.textMuted, textAlign: "right", fontVariant: ["tabular-nums"] },
  timelineNote: { fontSize: 10.5, lineHeight: 16, color: COLORS.textSecondary, textAlign: "right" },

  /* پروفایل (پیاده‌سازی قبلی) */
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

  /* عمومی */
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

  /* ── بیلد 027 — استایل‌های اجارهٔ غرفه ── */
  rentCard: {
    backgroundColor: "#fff",
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  rentCardTitle: { fontSize: 13.5, fontWeight: "800", color: COLORS.navy },
  rentCardBody: { fontSize: 12.5, color: COLORS.slateLight, lineHeight: 20 },
  rentSectionTitle: { fontSize: 14, fontWeight: "800", color: COLORS.navy },
  rentStatusChip: { fontSize: 12.5, fontWeight: "800", color: "#047857" },
});

/* ═══════════ بیلد 027 — تب اجاره و صورتحساب (S7 سند مادر) ═══════════ */

interface RentInvoiceMobile {
  id: string;
  total: number;
  status: string;
  statusLabel: string;
  dueAt: string | null;
  paidAt: string | null;
}

interface ShopRentViewMobile {
  billingEnabled: boolean;
  subscriptionStatus: string;
  daysRemaining: number;
  trialEndsAt: string | null;
  nextDueAt: string | null;
  monthlyAmount: number;
  invoices: RentInvoiceMobile[];
  suspendNotice: string | null;
}

const RENT_STATUS_FA_MOBILE: Record<string, string> = {
  TRIAL: "دورهٔ رایگان",
  ACTIVE: "فعال",
  PAST_DUE: "سرسوخته",
  SUSPENDED: "تعلیق‌شده",
  CANCELLED: "لغو‌شده",
  FREE: "رایگان دائمی",
  NONE: "بدون اشتراک",
};

function ShopRentTab() {
  const [rent, setRent] = useState<ShopRentViewMobile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGet<{ ok: boolean; rent: ShopRentViewMobile }>("/api/shop/rent");
      setRent(result.rent);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const payInvoice = async (invoiceId: string) => {
    setBusyId(invoiceId);
    try {
      await apiPost("/api/shop/rent", { invoiceId });
      Alert.alert("پرداخت شد", "پرداخت فاکتور اجاره با موفقیت انجام شد.");
      await load();
    } catch (err) {
      Alert.alert("خطا", connectionErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <SkeletonList rows={3} />;
  if (error || !rent) return <HonestNotice title="خطا" body={error ?? "وضعیت اجاره در دسترس نیست."} />;

  return (
    <View style={{ gap: SPACING.md }}>
      <HonestNotice
        title="اجارهٔ غرفه"
        body="اجاره فقط برای فروشگاه است — نصاب و وانت بار هیچ فاکتور اجاره نمی‌گیرند."
      />
      {rent.suspendNotice ? <HonestNotice title="تعلیق" body={rent.suspendNotice} /> : null}

      <View style={styles.rentCard}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={styles.rentCardTitle}>وضعیت اشتراک</Text>
          <Text style={[styles.rentStatusChip, rent.subscriptionStatus === "SUSPENDED" && { color: "#B91C1C" }, rent.subscriptionStatus === "TRIAL" && { color: "#B45309" }]}>
            {RENT_STATUS_FA_MOBILE[rent.subscriptionStatus] ?? rent.subscriptionStatus}
          </Text>
        </View>
        <Text style={styles.rentCardBody}>
          {rent.subscriptionStatus === "TRIAL" && rent.daysRemaining > 0
            ? `${toPersianDigits(rent.daysRemaining)} روز باقی‌ماندهٔ دورهٔ رایگان`
            : rent.subscriptionStatus === "FREE"
              ? "این فروشگاه رایگان دائمی است — هیچ فاکتوری صادر نمی‌شود."
              : rent.nextDueAt
                ? `سررسید بعدی: ${new Intl.DateTimeFormat("fa-IR", { dateStyle: "short" }).format(new Date(rent.nextDueAt))}`
                : "—"}
        </Text>
        {rent.monthlyAmount > 0 ? (
          <Text style={styles.rentCardBody}>مبلغ ماهانه: {rent.monthlyAmount.toLocaleString("fa-IR")} تومان</Text>
        ) : null}
      </View>

      <Text style={styles.rentSectionTitle}>فاکتورها ({toPersianDigits(rent.invoices.length)})</Text>
      {rent.invoices.length === 0 ? (
        <HonestNotice title="فاکتوری نیست" body="پس از پایان دورهٔ رایگان، نخستین فاکتور صادر می‌شود." />
      ) : (
        rent.invoices.map((invoice) => {
          const payable = invoice.status === "ISSUED" || invoice.status === "OVERDUE" || invoice.status === "DRAFT";
          return (
            <View key={invoice.id} style={styles.rentCard}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={styles.rentCardTitle}>{invoice.statusLabel}</Text>
                <Text style={styles.rentCardBody}>{invoice.total.toLocaleString("fa-IR")} تومان</Text>
              </View>
              <Text style={styles.rentCardBody}>
                سررسید: {invoice.dueAt ? new Intl.DateTimeFormat("fa-IR", { dateStyle: "short" }).format(new Date(invoice.dueAt)) : "—"}
                {invoice.paidAt ? ` · پرداخت: ${new Intl.DateTimeFormat("fa-IR", { dateStyle: "short" }).format(new Date(invoice.paidAt))}` : ""}
              </Text>
              {payable ? (
                <PrimaryButton
                  label={busyId === invoice.id ? "در حال پرداخت…" : "پرداخت از کیف پول"}
                  onPress={() => void payInvoice(invoice.id)}
                  disabled={busyId === invoice.id}
                />
              ) : null}
            </View>
          );
        })
      )}
    </View>
  );
}
