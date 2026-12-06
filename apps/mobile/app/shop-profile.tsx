import { Ionicons } from "@expo/vector-icons";
import { useScreenTelemetry } from "../src/hooks/use-screen-telemetry";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useCallback, useEffect, useState } from "react";

import { AppShell, ConnectionBanner, PrimaryButton, SkeletonList } from "../src/ui";
import { StartChatButton } from "../src/chat";
import { ShopProductsSection } from "../src/market-product";
import { COLORS, RADII, SPACING } from "../src/theme";
import { apiGet, connectionErrorMessage } from "../src/lib/api-client";
import { toPersianDigits } from "@shared/installer-catalog";
import { RatingsPanelMobile } from "../src/ratings-complaints";
import { getShopCategory } from "@shared/shop-categories";
import { getTradeLabel } from "@shared/trades";

/**
 * پروفایل عمومی فروشگاه (نسخه سبک) — بیلد ۰۱۹ (دستور مالک، بخش ۴ و ۹).
 *
 * هم‌ساخت کامل وب:
 *  - هدر گرادیان سرمه‌ای: لوگو، نام، chip دسته، «⏳ X روز در نیروکار»
 *  - «🏪 نصاب‌های وابسته»: مینی‌کارت‌های افقی از نصاب‌های APPROVED
 *  - «🛍️ محصولات فروشگاه» — بیلد ۰۲۲: ویترین واقعی GET /api/shops/{id}/products
 *    (اسکرول ویژه‌ها + گرید دوستونی + چیپ دسته + کلیک → جزئیات محصول)
 *  - «🏬 فروشگاه‌های مرتبط»: از نگاشت مکمل هسته مشترک
 *  - باکس قفل تماس + دکمه «💬 شروع گفتگو» متصل به چت امن بیلد ۰۱۸
 *
 * ⚠️ قانون ضد زد و بند: شماره تماس، آدرس و شبا هرگز در این صفحه نیست.
 */

interface ShopPublicProfile {
  id: string;
  /** بیلد ۰۱۹ — userId کاربر برای شروع گفتگوی چت امن (peerId) */
  userId?: string;
  name: string;
  bio: string;
  logoUrl: string | null;
  categoryCode: string;
  categoryTitle: string;
  membershipDays: number;
  membershipDurationText: string;
  memberSinceJalali: string;
  installersCount: number;
  affiliatedInstallers: {
    id: string;
    name: string;
    mainTrade: string | null;
    mainTradeLabel: string | null;
    secondaryTrades: string[];
    rating: number;
    trustLabel: string;
    completedJobs: number;
    collateralVerified: boolean;
    membershipDays: number;
  }[];
}

interface ShopProfileResponse {
  ok: boolean;
  shop: ShopPublicProfile;
  relatedShops: { id: string; name: string; categoryCode: string; categoryTitle: string; logoUrl: string | null }[];
  upcomingProducts: boolean;
  /** بیلد 024 — بج اختیاری «📦 موجودی به‌روز» فقط وقتی انبار فروشگاه روشن است */
  inventoryBadge?: boolean;
  error?: string;
}

export default function ShopProfileScreen() {
  /* بیلد 021 — Telemetry خودکار صفحه */
  useScreenTelemetry("/shop-profile");

  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [profile, setProfile] = useState<ShopPublicProfile | null>(null);
  const [relatedShops, setRelatedShops] = useState<ShopProfileResponse["relatedShops"]>([]);
  const [inventoryBadge, setInventoryBadge] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiGet<ShopProfileResponse>(`/api/shops/${encodeURIComponent(String(id ?? ""))}`);
      if (!data.ok) throw new Error(data.error ?? "فروشگاه یافت نشد");
      setProfile(data.shop);
      setRelatedShops(data.relatedShops);
      setInventoryBadge(Boolean(data.inventoryBadge));
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <AppShell active="home" title="پروفایل فروشگاه">
        <SkeletonList rows={4} />
      </AppShell>
    );
  }

  if (error || !profile) {
    return (
      <AppShell active="home" title="پروفایل فروشگاه">
        {error ? (
          <ConnectionBanner message={error} onRetry={() => void load()} busy={loading} />
        ) : (
          <View style={styles.notFoundCard}>
            <Ionicons name="storefront-outline" size={28} color={COLORS.textMuted} />
            <Text style={styles.notFoundText}>فروشگاه یافت نشد</Text>
            <Text style={styles.notFoundHint}>این فروشگاه ممکن است از ویترین حذف شده باشد.</Text>
            <PrimaryButton label="بازگشت به خانه" onPress={() => router.replace("/")} />
          </View>
        )}
      </AppShell>
    );
  }

  const category = getShopCategory(profile.categoryCode);

  return (
    <AppShell active="home" title="پروفایل فروشگاه">
      {/* ── هدر گرادیان سرمه‌ای ── */}
      <View style={styles.headerCard}>
        <View style={styles.headerRow}>
          <View style={styles.logoWrap}>
            {profile.logoUrl ? (
              <Image source={{ uri: profile.logoUrl }} style={styles.logoImage} />
            ) : (
              <Ionicons name="storefront-outline" size={26} color="rgba(255,255,255,0.85)" />
            )}
          </View>
          <View style={styles.headerText}>
            <Text style={styles.shopName}>{profile.name}</Text>
            <View style={styles.headerChipsRow}>
              <View style={styles.headerChip}>
                <Text style={styles.headerChipText}>
                  {category ? `${category.icon} ${category.title}` : `🏪 ${profile.categoryTitle}`}
                </Text>
              </View>
              <Text style={styles.membershipText}>⏳ {toPersianDigits(profile.membershipDays)} روز در نیروکار</Text>
              {/* بیلد 024 — بج اختیاری «📦 موجودی به‌روز» */}
              {inventoryBadge ? (
                <View style={styles.inventoryBadgeChip}>
                  <Text style={styles.inventoryBadgeText}>📦 موجودی به‌روز</Text>
                </View>
              ) : null}
            </View>
          </View>
        </View>
        {profile.bio ? <Text style={styles.bioText}>{profile.bio}</Text> : null}
      </View>

      {/* ── نصاب‌های وابسته ── */}
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>
          🏪 نصاب‌های وابسته ({toPersianDigits(profile.installersCount)})
        </Text>
        {profile.affiliatedInstallers.length === 0 ? (
          <Text style={styles.emptyText}>هنوز نصابی به این فروشگاه متصل نشده است.</Text>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.miniCardsRow}>
            {profile.affiliatedInstallers.map((installer) => (
              <Pressable
                key={installer.id}
                accessibilityRole="button"
                accessibilityLabel={`پروفایل نصاب ${installer.name}`}
                onPress={() => router.push({ pathname: "/installer", params: { id: installer.id } })}
                style={({ pressed }) => [styles.miniInstallerCard, pressed && { opacity: 0.9 }]}
              >
                <Text style={styles.miniInstallerName} numberOfLines={1}>{installer.name}</Text>
                <Text style={styles.miniInstallerTrade} numberOfLines={1}>
                  {installer.mainTradeLabel ?? (installer.mainTrade ? getTradeLabel(installer.mainTrade) : "نصاب نیروکار")}
                </Text>
                <Text style={styles.miniInstallerStats}>
                  ★ {toPersianDigits(installer.rating.toFixed(1))} ({toPersianDigits(installer.completedJobs)} نصب)
                </Text>
                {installer.collateralVerified ? (
                  <Text style={styles.miniInstallerCollateral}>🛡️ دارای سفته</Text>
                ) : null}
              </Pressable>
            ))}
          </ScrollView>
        )}
      </View>

      {/* ── بیلد ۰۲۲ — محصولات فروشگاه: ویترین واقعی GET /api/shops/{id}/products ── */}
      <ShopProductsSection shopUserId={profile.userId ?? profile.id} />

      {/* ── بیلد 025 — امتیاز چندمعیاره فروشگاه ── */}
      <RatingsPanelMobile targetType="SHOP" targetId={profile.userId ?? profile.id} />

      {/* بیلد ۰۲۲ — برداشتن بنر «به‌زودی» بیلد ۰۱۹؛ ویترین محصولات فعال شد */}

      {/* ── فروشگاه‌های مرتبط ── */}
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>🏬 فروشگاه‌های مرتبط</Text>
        {relatedShops.length === 0 ? (
          <Text style={styles.emptyText}>فروشگاه مرتبطی برای این دسته ثبت نشده است.</Text>
        ) : (
          relatedShops.map((shop) => {
            const relatedCategory = getShopCategory(shop.categoryCode);
            return (
              <Pressable
                key={shop.id}
                accessibilityRole="button"
                accessibilityLabel={`پروفایل فروشگاه ${shop.name}`}
                onPress={() => router.replace({ pathname: "/shop-profile", params: { id: shop.id } })}
                style={({ pressed }) => [styles.relatedShopCard, pressed && { opacity: 0.9 }]}
              >
                <View style={styles.relatedShopLogo}>
                  {shop.logoUrl ? (
                    <Image source={{ uri: shop.logoUrl }} style={styles.relatedShopLogoImage} />
                  ) : relatedCategory ? (
                    <Text style={styles.relatedShopLogoEmoji}>{relatedCategory.icon}</Text>
                  ) : (
                    <Ionicons name="storefront-outline" size={16} color={COLORS.teal} />
                  )}
                </View>
                <View style={styles.relatedShopText}>
                  <Text style={styles.relatedShopName} numberOfLines={1}>{shop.name}</Text>
                  <Text style={styles.relatedShopCategory} numberOfLines={1}>
                    {relatedCategory ? `${relatedCategory.icon} ${relatedCategory.title}` : shop.categoryTitle}
                  </Text>
                </View>
                <Ionicons name="chevron-back" size={16} color={COLORS.textMuted} />
              </Pressable>
            );
          })
        )}
      </View>

      {/* ── باکس قفل تماس + چت امن ── */}
      <View style={styles.lockCard}>
        <View style={styles.lockRow}>
          <Ionicons name="lock-closed" size={16} color={COLORS.amberText} />
          <Text style={styles.lockTitle}>🔒 شماره تماس فروشگاه پس از ثبت سفارش در دسترس قرار می‌گیرد</Text>
        </View>
        <Text style={styles.lockHint}>
          برای جلوگیری از معاملات خارج از سامانه، داده تماسی قفل است؛ گفتگوی امن با پلیس ضد تبانی همین حالا فعال است.
        </Text>
        <StartChatButton peerRole="SHOP" peerId={profile.userId ?? profile.id} peerName={profile.name} />
      </View>
    </AppShell>
  );
}

/* ─────────── استایل‌ها ─────────── */

const styles = StyleSheet.create({
  headerCard: {
    backgroundColor: COLORS.navy,
    borderRadius: RADII.xl,
    padding: SPACING.lg,
    gap: SPACING.sm + 2,
  },
  headerRow: { flexDirection: "row-reverse", alignItems: "center", gap: SPACING.md },
  logoWrap: {
    width: 64,
    height: 64,
    borderRadius: RADII.lg,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  logoImage: { width: 64, height: 64, borderRadius: RADII.lg },
  headerText: { flex: 1, minWidth: 0, gap: SPACING.xs + 2 },
  shopName: { fontSize: 18, fontWeight: "900", color: COLORS.white, textAlign: "right" },
  headerChipsRow: { flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", gap: SPACING.xs + 2 },
  headerChip: {
    backgroundColor: "rgba(255,255,255,0.15)",
    borderRadius: 999,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.xs,
  },
  headerChipText: { color: COLORS.white, fontSize: 11, fontWeight: "800" },
  membershipText: { color: "rgba(255,255,255,0.85)", fontSize: 11.5, fontWeight: "bold" },
  inventoryBadgeChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.3)",
    backgroundColor: "rgba(255,255,255,0.12)",
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  inventoryBadgeText: { fontSize: 10, fontWeight: "900", color: COLORS.white },
  bioText: { fontSize: 12.5, lineHeight: 22, color: "rgba(255,255,255,0.85)", textAlign: "right" },

  sectionCard: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.xl,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  sectionTitle: { fontSize: 13.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },

  miniCardsRow: { gap: SPACING.sm + 2 },
  miniInstallerCard: {
    width: 172,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    padding: SPACING.md - 2,
    gap: 3,
  },
  miniInstallerName: { fontSize: 13, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  miniInstallerTrade: { fontSize: 11, color: COLORS.textSecondary, textAlign: "right" },
  miniInstallerStats: { fontSize: 11, fontWeight: "bold", color: "#b45309", textAlign: "right" },
  miniInstallerCollateral: { fontSize: 10.5, fontWeight: "800", color: "#047857", textAlign: "right" },

  productsBanner: {
    flexDirection: "row-reverse",
    gap: SPACING.sm + 2,
    borderWidth: 1,
    borderColor: "#ddd6fe",
    backgroundColor: "#f5f3ff",
    borderRadius: RADII.xl,
    padding: SPACING.md,
  },
  productsEmoji: { fontSize: 20 },
  productsTextWrap: { flex: 1, minWidth: 0, gap: 3 },
  productsTitle: { fontSize: 13, fontWeight: "900", color: "#5b21b6", textAlign: "right" },
  productsHint: { fontSize: 11.5, lineHeight: 20, color: "#6d28d9", textAlign: "right" },
  relatedShopCard: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.sm + 2,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    padding: SPACING.sm + 4,
  },
  relatedShopLogo: {
    width: 40,
    height: 40,
    borderRadius: RADII.md,
    backgroundColor: COLORS.slateLight,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  relatedShopLogoImage: { width: 40, height: 40, borderRadius: RADII.md },
  relatedShopLogoEmoji: { fontSize: 17 },
  relatedShopText: { flex: 1, minWidth: 0, gap: 1 },
  relatedShopName: { fontSize: 12.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  relatedShopCategory: { fontSize: 10.5, color: COLORS.textSecondary, textAlign: "right" },

  lockCard: {
    borderWidth: 1,
    borderColor: COLORS.amberBorder,
    backgroundColor: "#fffbeb",
    borderRadius: RADII.xl,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  lockRow: { flexDirection: "row-reverse", alignItems: "flex-start", gap: SPACING.xs },
  lockTitle: { flex: 1, fontSize: 12.5, fontWeight: "900", color: COLORS.amberText, textAlign: "right" },
  lockHint: { fontSize: 11.5, lineHeight: 20, color: "#a16207", textAlign: "right" },

  emptyText: { fontSize: 12, color: COLORS.textSecondary, textAlign: "center", paddingVertical: SPACING.sm + 4 },

  notFoundCard: {
    alignItems: "center",
    gap: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderStyle: "dashed",
    borderRadius: RADII.xl,
    backgroundColor: COLORS.slateLight,
    padding: SPACING.xl,
  },
  notFoundText: { fontSize: 14, fontWeight: "900", color: COLORS.navy },
  notFoundHint: { fontSize: 12, color: COLORS.textSecondary, textAlign: "center" },
});
