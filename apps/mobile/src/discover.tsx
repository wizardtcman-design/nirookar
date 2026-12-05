import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, Image } from "react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { apiGet, connectionErrorMessage } from "./lib/api-client";
import { cacheGetOrFetch } from "./lib/cache";
import { COLORS, RADII, SPACING } from "./theme";
import { ConnectionBanner, SkeletonList } from "./ui";
import {
  toPersianDigits,
  CITY_FALLBACK_LABEL,
  COLLATERAL_BADGE_LABEL,
} from "@shared/installer-catalog";
import { AVAILABLE_TRADES, getTradeEmoji, getTradeLabel } from "@shared/trades";
import { AVAILABLE_SHOP_CATEGORIES, getShopCategory } from "@shared/shop-categories";

/**
 * صفحه «🔍 کشف و جستجو» پنل مشتری — بیلد ۰۱۹ (دستور مالک، بخش ۹).
 *
 * هم‌ساخت کامل وب:
 *  - نوار جستجو با debounce ۳۰۰ms از /api/search
 *  - نوار سه‌دکمه فیلتر (همه / نصاب‌ها / فروشگاه‌ها)
 *  - چیپ‌های پویا از TRADES_REGISTRY و SHOP_CATEGORIES_REGISTRY (صفر هاردکد)
 *  - بخش «🏪 فروشگاه‌های مکمل این خدمت» از /api/search/recommendations
 *  - مرتب‌سازی پنج‌گانه + حالت برگزیده + empty state با پیشنهاد صادقانه
 *  - کلیک نصاب → پروفایل عمومی (بیلد ۰۱۴)؛ کلیک فروشگاه → پروفایل سبک ۰۱۹
 *
 * کش سبک: دسته‌بندی‌ها و featured با TTL پنج‌دقیقه‌ای در AsyncStorage
 * (packages مشترک ندارد — لایه موبایل طبق دستور مالک بخش ۱۰).
 * ⚠️ قانون ضد تبانی: پاسخ سرور فاقد هر داده تماسی است.
 */

export type DiscoverTypeId = "all" | "installers" | "shops";

const SORT_OPTIONS: readonly { id: string; label: string }[] = [
  { id: "relevance", label: "پیشنهاد نیروکار" },
  { id: "rating", label: "بالاترین امتیاز" },
  { id: "completedJobs", label: "بیشترین نصب" },
  { id: "newest", label: "جدیدترین" },
  { id: "collateral", label: "دارای نشان ضمانت" },
];

const ALL_MODE_LIMIT = 6;

export interface DiscoverApiInstaller {
  id: string;
  name: string;
  mainTrade: string | null;
  secondaryTrades: string[];
  rating: number;
  ratingCount: number;
  completedJobs: number;
  collateralVerified: boolean;
  affiliatedShopName: string | null;
  membershipDays: number;
  portfolioCoverUrl: string | null;
}

export interface DiscoverApiShop {
  id: string;
  name: string;
  categoryCode: string;
  categoryTitle: string;
  description: string;
  logoUrl: string | null;
  membershipDays: number;
  affiliatedInstallersCount: number;
  productCount: number;
}

interface SearchApiResponse {
  ok: boolean;
  mode: "featured" | "search";
  installers: DiscoverApiInstaller[];
  shops: DiscoverApiShop[];
  totalInstallers: number;
  totalShops: number;
  cityLabel: string;
  suggestion?: string;
  error?: string;
}

interface RecommendationsResponse {
  ok: boolean;
  complementCategories: { code: string; title: string; icon: string; realShopCount: number }[];
  shops: { id: string; name: string; categoryCode: string; categoryTitle: string; logoUrl: string | null }[];
  error?: string;
}

interface DiscoverSectionProps {
  /** کارت وانت بار در حالت برگزیده — رفتن به تب سفارش‌ها (هم‌ساخت وب) */
  onOpenVanetbar?: () => void;
}

export function DiscoverSection({ onOpenVanetbar }: DiscoverSectionProps) {
  const router = useRouter();
  const [queryInput, setQueryInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [filterType, setFilterType] = useState<DiscoverTypeId>("all");
  const [activeCategory, setActiveCategory] = useState("all");
  const [sort, setSort] = useState("relevance");

  const [results, setResults] = useState<SearchApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [recommendations, setRecommendations] = useState<RecommendationsResponse | null>(null);
  const [recsLoading, setRecsLoading] = useState(false);

  const requestSeq = useRef(0);

  /* debounce ۳۰۰ms — هم‌ساخت وب */
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(queryInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [queryInput]);

  const fetchResults = useCallback(async () => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setError(null);
    try {
      const params: string[] = [];
      if (debouncedQuery) params.push(`q=${encodeURIComponent(debouncedQuery)}`);
      params.push(`type=${filterType}`);
      if (activeCategory !== "all") params.push(`categoryCode=${encodeURIComponent(activeCategory)}`);
      params.push(`sort=${debouncedQuery ? sort : sort === "relevance" ? "rating" : sort}`);
      // کش سبک فقط برای «برگزیده» (بدون کوئری) — دستور مالک بخش ۱۰؛ کوئری زنده از سرور
      const effectiveKey = debouncedQuery
        ? `search_live_${requestSeq.current}`
        : `search_featured_${filterType}_${activeCategory}_${debouncedQuery ? sort : sort === "relevance" ? "rating" : sort}`;
      const data = debouncedQuery
        ? await apiGet<SearchApiResponse>(`/api/search?${params.join("&")}`)
        : await cacheGetOrFetch<SearchApiResponse>(effectiveKey, () =>
            apiGet<SearchApiResponse>(`/api/search?${params.join("&")}`),
          );
      if (requestSeq.current !== seq) return;
      if (!data.ok) throw new Error(data.error ?? "خطا در جستجو");
      setResults(data);
    } catch (err) {
      if (requestSeq.current !== seq) return;
      setError(connectionErrorMessage(err));
    } finally {
      if (requestSeq.current === seq) setLoading(false);
    }
  }, [debouncedQuery, filterType, activeCategory, sort]);

  useEffect(() => {
    void fetchResults();
  }, [fetchResults, reloadKey]);

  /* پیشنهادهای فروشگاه مکمل — با انتخاب هر شغل */
  useEffect(() => {
    if (filterType === "shops" || activeCategory === "all") {
      setRecommendations(null);
      return;
    }
    let cancelled = false;
    setRecsLoading(true);
    apiGet<RecommendationsResponse>(`/api/search/recommendations?tradeCode=${encodeURIComponent(activeCategory)}`)
      .then((data) => {
        if (!cancelled && data.ok) setRecommendations(data);
      })
      .catch(() => {
        if (!cancelled) setRecommendations(null);
      })
      .finally(() => {
        if (!cancelled) setRecsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filterType, activeCategory]);

  function handleFilterChange(next: DiscoverTypeId) {
    setFilterType(next);
    setActiveCategory("all");
  }

  const isFeatured = !debouncedQuery;

  const shownInstallers = useMemo(() => {
    if (!results || filterType === "shops") return [];
    if (filterType === "all" && results.mode === "search") return results.installers.slice(0, ALL_MODE_LIMIT);
    return results.installers;
  }, [results, filterType]);

  const shownShops = useMemo(() => {
    if (!results || filterType === "installers") return [];
    if (filterType === "all" && results.mode === "search") return results.shops.slice(0, ALL_MODE_LIMIT);
    return results.shops;
  }, [results, filterType]);

  const hasAnyResult = results ? results.installers.length > 0 || results.shops.length > 0 : false;

  return (
    <>
      {/* ── نوار جستجوی بزرگ ── */}
      <View style={styles.searchBarWrap}>
        <Ionicons name="search" size={18} color={COLORS.textMuted} style={styles.searchIcon} />
        <TextInput
          style={styles.searchInput}
          value={queryInput}
          onChangeText={setQueryInput}
          placeholder="دنبال چه خدمت یا فروشگاهی هستید؟ (مثلاً کناف، پرده، مصالح…)"
          placeholderTextColor={COLORS.textMuted}
          returnKeyType="search"
          accessibilityLabel="جستجو در خدمات، نصاب‌ها و فروشگاه‌ها"
        />
        {queryInput ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="پاک کردن جستجو"
            onPress={() => setQueryInput("")}
            style={styles.clearButton}
          >
            <Ionicons name="close" size={15} color={COLORS.textSecondary} />
          </Pressable>
        ) : null}
      </View>

      {/* ── نوار سه‌دکمه فیلتر ── */}
      <View style={styles.filterRow}>
        {(
          [
            { id: "all" as const, label: "همه" },
            { id: "installers" as const, label: "نصاب‌ها" },
            { id: "shops" as const, label: "فروشگاه‌ها" },
          ]
        ).map((filter) => {
          const active = filterType === filter.id;
          const count =
            results && !isFeatured
              ? filter.id === "installers"
                ? results.totalInstallers
                : filter.id === "shops"
                  ? results.totalShops
                  : results.totalInstallers + results.totalShops
              : null;
          return (
            <Pressable
              key={filter.id}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => handleFilterChange(filter.id)}
              style={({ pressed }) => [
                styles.filterButton,
                active && styles.filterButtonActive,
                pressed && { opacity: 0.9 },
              ]}
            >
              <Text style={[styles.filterText, active && styles.filterTextActive]}>{filter.label}</Text>
              {count !== null ? (
                <Text style={[styles.filterCount, active && styles.filterCountActive]}>
                  {toPersianDigits(count)} نتیجه
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>

      {/* ── چیپ‌های دسته‌بندی — پویا از رجیستری‌های مشترک ── */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipBar}>
        {filterType === "shops" ? (
          <>
            <Chip active={activeCategory === "all"} label="همه دسته‌ها" icon="🏬" onPress={() => setActiveCategory("all")} />
            {AVAILABLE_SHOP_CATEGORIES.map((category) => (
              <Chip
                key={category.code}
                active={activeCategory === category.code}
                label={category.title}
                icon={category.icon}
                onPress={() => setActiveCategory(category.code)}
              />
            ))}
          </>
        ) : (
          <>
            <Chip active={activeCategory === "all"} label="همه خدمات" icon="✨" onPress={() => setActiveCategory("all")} />
            {AVAILABLE_TRADES.map((trade) => (
              <Chip
                key={trade.key}
                active={activeCategory === trade.key}
                label={trade.label}
                icon={trade.emoji ?? "🔧"}
                onPress={() => setActiveCategory(trade.key)}
              />
            ))}
          </>
        )}
      </ScrollView>

      {/* ── فروشگاه‌های مکمل این خدمت — از نگاشت مشترک بیلد ۰۱۸ ── */}
      {filterType !== "shops" && activeCategory !== "all" ? (
        <View style={styles.complementCard}>
          <View style={styles.complementHead}>
            <Text style={styles.complementTitle}>🏪 فروشگاه‌های مکمل این خدمت: {getTradeLabel(activeCategory)}</Text>
            {recsLoading ? <Text style={styles.complementHint}>…</Text> : null}
          </View>
          {recommendations ? (
            <>
              {recommendations.complementCategories.length > 0 ? (
                <View style={styles.complementChips}>
                  {recommendations.complementCategories.map((category) => (
                    <Pressable
                      key={category.code}
                      accessibilityRole="button"
                      onPress={() => handleFilterChange("shops")}
                      style={({ pressed }) => [styles.complementChip, pressed && { opacity: 0.85 }]}
                    >
                      <Text style={styles.complementChipText}>
                        {category.icon} {category.title}
                        {category.realShopCount > 0 ? ` (${toPersianDigits(category.realShopCount)})` : ""}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : (
                <Text style={styles.complementHint}>برای این خدمت هنوز دسته مکملی ثبت نشده است.</Text>
              )}
              {recommendations.shops.length > 0 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.recommendedShopsRow}>
                  {recommendations.shops.slice(0, 8).map((shop) => (
                    <Pressable
                      key={shop.id}
                      accessibilityRole="button"
                      accessibilityLabel={`پروفایل فروشگاه ${shop.name}`}
                      onPress={() => router.push({ pathname: "/shop-profile", params: { id: shop.id } })}
                      style={({ pressed }) => [styles.recommendedShopCard, pressed && { opacity: 0.9 }]}
                    >
                      <View style={styles.recommendedShopLogo}>
                        {shop.logoUrl ? (
                          <Image source={{ uri: shop.logoUrl }} style={styles.recommendedShopLogoImage} />
                        ) : (
                          <Ionicons name="storefront-outline" size={16} color={COLORS.teal} />
                        )}
                      </View>
                      <Text style={styles.recommendedShopName} numberOfLines={1}>{shop.name}</Text>
                      <Text style={styles.recommendedShopCategory} numberOfLines={1}>
                        {getShopCategory(shop.categoryCode)?.title ?? shop.categoryTitle}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              ) : null}
            </>
          ) : null}
        </View>
      ) : null}

      {/* ── مرتب‌سازی ── */}
      <View style={styles.sortRow}>
        <Text style={styles.sortLabel}>مرتب‌سازی:</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sortChips}>
          {SORT_OPTIONS.map((option) => (
            <Pressable
              key={option.id}
              accessibilityRole="button"
              accessibilityState={{ selected: sort === option.id }}
              onPress={() => setSort(option.id)}
              style={({ pressed }) => [styles.sortChip, sort === option.id && styles.sortChipActive, pressed && { opacity: 0.9 }]}
            >
              <Text style={[styles.sortChipText, sort === option.id && styles.sortChipTextActive]} numberOfLines={1}>
                {option.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {/* ── محتوا ── */}
      {loading ? (
        <SkeletonList rows={4} />
      ) : error ? (
        <ConnectionBanner message={error} onRetry={() => setReloadKey((key) => key + 1)} busy={loading} />
      ) : results && isFeatured ? (
        <>
          {/* کارت وانت بار — حالت برگزیده (قابل خاموشی از پنل ادمین) */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="ثبت سفارش حمل بار با وانت بار"
            onPress={() => (onOpenVanetbar ? onOpenVanetbar() : undefined)}
            style={({ pressed }) => [styles.vanetbarCard, pressed && { opacity: 0.95 }]}
          >
            <View style={styles.vanetbarIconWrap}>
              <Text style={styles.vanetbarIconEmoji}>🚚</Text>
            </View>
            <View style={styles.vanetbarTextWrap}>
              <Text style={styles.vanetbarTitle}>وانت بار دارم</Text>
              <Text style={styles.vanetbarSubtitle}>
                حمل بار دکوراسیون و ساختمان — قیمت پایه + هر کیلومتر، با همان سه روش قیمت‌گذاری نیروکار
              </Text>
            </View>
            <View style={styles.vanetbarBadge}>
              <Text style={styles.vanetbarBadgeText}>سفارش حمل</Text>
            </View>
          </Pressable>

          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>✨ بهترین نصاب‌های نیروکار</Text>
            {results.installers.length === 0 ? (
              <Text style={styles.emptyText}>هنوز نصابی در ویترین نیست.</Text>
            ) : (
              results.installers.map((installer) => (
                <DiscoverInstallerCard key={installer.id} installer={installer} onPress={() => router.push({ pathname: "/installer", params: { id: installer.id } })} />
              ))
            )}
          </View>

          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>🏪 فروشگاه‌های نیروکار</Text>
            {results.shops.length === 0 ? (
              <Text style={styles.emptyText}>هنوز فروشگاهی تأیید نشده است.</Text>
            ) : (
              results.shops.map((shop) => (
                <DiscoverShopCard
                  key={shop.id}
                  shop={shop}
                  onPress={() => router.push({ pathname: "/shop-profile", params: { id: shop.id } })}
                />
              ))
            )}
          </View>
        </>
      ) : results && !hasAnyResult ? (
        <View style={styles.emptyStateCard}>
          <Ionicons name="search-outline" size={24} color={COLORS.textMuted} />
          <Text style={styles.emptyStateTitle}>چیزی مطابق با «{debouncedQuery}» پیدا نشد.</Text>
          {results.suggestion ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setQueryInput(results.suggestion ?? "")}
              style={({ pressed }) => [styles.suggestionButton, pressed && { opacity: 0.9 }]}
            >
              <Text style={styles.suggestionButtonText}>شاید منظورتان «{results.suggestion}» بود؟</Text>
            </Pressable>
          ) : (
            <Text style={styles.emptyStateHint}>
              با کلمه‌های کوتاه‌تر امتحان کنید یا یکی از چیپ‌های بالا را انتخاب کنید.
            </Text>
          )}
        </View>
      ) : results ? (
        <>
          {filterType !== "shops" ? (
            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>نصاب‌ها ({toPersianDigits(results.totalInstallers)})</Text>
              {shownInstallers.length === 0 ? (
                <Text style={styles.emptyText}>نصابی مطابق جستجو پیدا نشد.</Text>
              ) : (
                shownInstallers.map((installer) => (
                  <DiscoverInstallerCard
                    key={installer.id}
                    installer={installer}
                    onPress={() => router.push({ pathname: "/installer", params: { id: installer.id } })}
                  />
                ))
              )}
              {filterType === "all" && results.totalInstallers > ALL_MODE_LIMIT ? (
                <Pressable onPress={() => handleFilterChange("installers")} style={({ pressed }) => [styles.showAllButton, pressed && { opacity: 0.9 }]}>
                  <Text style={styles.showAllText}>همه نصاب‌ها ({toPersianDigits(results.totalInstallers)}) ←</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {filterType !== "installers" ? (
            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>فروشگاه‌ها ({toPersianDigits(results.totalShops)})</Text>
              {shownShops.length === 0 ? (
                <Text style={styles.emptyText}>فروشگاهی مطابق جستجو پیدا نشد.</Text>
              ) : (
                shownShops.map((shop) => (
                  <DiscoverShopCard
                    key={shop.id}
                    shop={shop}
                    onPress={() => router.push({ pathname: "/shop-profile", params: { id: shop.id } })}
                  />
                ))
              )}
              {filterType === "all" && results.totalShops > ALL_MODE_LIMIT ? (
                <Pressable onPress={() => handleFilterChange("shops")} style={({ pressed }) => [styles.showAllButton, pressed && { opacity: 0.9 }]}>
                  <Text style={styles.showAllText}>همه فروشگاه‌ها ({toPersianDigits(results.totalShops)}) ←</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </>
      ) : null}
    </>
  );
}

/* ─────────── اجزای کوچک ─────────── */

function Chip({ active, label, icon, onPress }: { active: boolean; label: string; icon: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, active && styles.chipActive, pressed && { opacity: 0.9 }]}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>
        {icon} {label}
      </Text>
    </Pressable>
  );
}

/** کارت فشرده نصاب — با کاور اولین نمونه‌کار */
function DiscoverInstallerCard({
  installer,
  onPress,
}: {
  installer: DiscoverApiInstaller;
  onPress: () => void;
}) {
  const trades = [
    installer.mainTrade ? `${getTradeEmoji(installer.mainTrade)} ${getTradeLabel(installer.mainTrade)}` : null,
    ...installer.secondaryTrades.map((trade) => getTradeLabel(trade)),
  ].filter(Boolean);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`پروفایل نصاب ${installer.name}`}
      onPress={onPress}
      style={({ pressed }) => [styles.installerCard, pressed && { opacity: 0.93 }]}
    >
      <View style={styles.installerCoverWrap}>
        {installer.portfolioCoverUrl ? (
          <Image source={{ uri: installer.portfolioCoverUrl }} style={styles.installerCoverImage} />
        ) : (
          <Text style={styles.installerCoverEmoji}>
            {installer.mainTrade ? getTradeEmoji(installer.mainTrade) : "👷"}
          </Text>
        )}
      </View>
      <View style={styles.installerBody}>
        <View style={styles.installerNameRow}>
          <Text style={styles.installerName} numberOfLines={1}>{installer.name}</Text>
          {installer.collateralVerified ? (
            <View style={styles.collateralBadge}>
              <Text style={styles.collateralBadgeText}>🛡️</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.installerTradesLine} numberOfLines={2}>{trades.join("، ")}</Text>
        <Text style={styles.installerStars}>
          ★ {toPersianDigits(installer.rating.toFixed(1))}{" "}
          <Text style={styles.installerStarsHint}>({toPersianDigits(installer.ratingCount)} نظر)</Text>
        </Text>
        <Text style={styles.installerStats}>
          📦 {toPersianDigits(installer.completedJobs)} نصب موفق — ⏳ {toPersianDigits(installer.membershipDays)} روز
        </Text>
        {installer.affiliatedShopName ? (
          <Text style={styles.installerShopBadge} numberOfLines={1}>🏪 {installer.affiliatedShopName}</Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/** کارت فشرده فروشگاه */
function DiscoverShopCard({ shop, onPress }: { shop: DiscoverApiShop; onPress: () => void }) {
  const category = getShopCategory(shop.categoryCode);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`پروفایل فروشگاه ${shop.name}`}
      onPress={onPress}
      style={({ pressed }) => [styles.shopCard, pressed && { opacity: 0.93 }]}
    >
      <View style={styles.shopLogoWrap}>
        {shop.logoUrl ? (
          <Image source={{ uri: shop.logoUrl }} style={styles.shopLogoImage} />
        ) : category ? (
          <Text style={styles.shopLogoEmoji}>{category.icon}</Text>
        ) : (
          <Ionicons name="storefront-outline" size={18} color={COLORS.teal} />
        )}
      </View>
      <View style={styles.shopBody}>
        <Text style={styles.shopName} numberOfLines={1}>{shop.name}</Text>
        <View style={styles.shopChipsRow}>
          <View style={styles.shopCategoryChip}>
            <Text style={styles.shopCategoryChipText} numberOfLines={1}>
              {category ? `${category.icon} ${category.title}` : shop.categoryTitle}
            </Text>
          </View>
          <View style={styles.shopAffiliatedChip}>
            <Text style={styles.shopAffiliatedChipText}>
              {toPersianDigits(shop.affiliatedInstallersCount)} نصاب وابسته
            </Text>
          </View>
        </View>
        {shop.description ? (
          <Text style={styles.shopDescription} numberOfLines={2}>{shop.description}</Text>
        ) : null}
        <Text style={styles.shopMembership}>
          ⏳ {toPersianDigits(shop.membershipDays)} روز در نیروکار — 🛍️ محصولات: بیلد ۰۲۰
        </Text>
      </View>
    </Pressable>
  );
}

/* ─────────── استایل‌ها ─────────── */

const styles = StyleSheet.create({
  searchBarWrap: {
    flexDirection: "row-reverse",
    alignItems: "center",
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.lg,
    paddingHorizontal: SPACING.md,
    minHeight: 52,
    gap: SPACING.sm,
    shadowColor: "#0f172a",
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  searchIcon: { transform: [{ scaleX: -1 }] },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: "bold",
    color: COLORS.navy,
    textAlign: "right",
    paddingVertical: SPACING.sm + 2,
  },
  clearButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: COLORS.slateLight,
    alignItems: "center",
    justifyContent: "center",
  },

  filterRow: { flexDirection: "row-reverse", gap: SPACING.sm + 2 },
  filterButton: {
    flex: 1,
    minHeight: 46,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    alignItems: "center",
    justifyContent: "center",
    gap: 1,
    paddingVertical: SPACING.xs,
  },
  filterButtonActive: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  filterText: { fontSize: 12.5, fontWeight: "800", color: COLORS.textSecondary, textAlign: "center" },
  filterTextActive: { color: COLORS.white },
  filterCount: { fontSize: 10, fontWeight: "bold", color: COLORS.textMuted },
  filterCountActive: { color: "rgba(255,255,255,0.8)" },

  chipBar: { gap: SPACING.sm, paddingVertical: 2, paddingHorizontal: 2 },
  chip: {
    minHeight: 40,
    paddingHorizontal: SPACING.md - 2,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    alignItems: "center",
    justifyContent: "center",
  },
  chipActive: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  chipText: { fontSize: 12, fontWeight: "800", color: COLORS.textSecondary, textAlign: "center" },
  chipTextActive: { color: COLORS.white },

  complementCard: {
    backgroundColor: "#f0fdf4",
    borderColor: "#bbf7d0",
    borderWidth: 1,
    borderRadius: RADII.xl,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  complementHead: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  complementTitle: { fontSize: 13, fontWeight: "900", color: "#166534", flex: 1, textAlign: "right" },
  complementChips: { flexDirection: "row-reverse", flexWrap: "wrap", gap: SPACING.xs + 2 },
  complementChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#86efac",
    backgroundColor: COLORS.white,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 5,
  },
  complementChipText: { fontSize: 11, fontWeight: "bold", color: "#15803d" },
  complementHint: { fontSize: 11.5, color: "#166534", textAlign: "right" },
  recommendedShopsRow: { gap: SPACING.sm },
  recommendedShopCard: {
    width: 148,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: "#bbf7d0",
    backgroundColor: COLORS.white,
    padding: SPACING.sm + 4,
  },
  recommendedShopLogo: {
    width: 36,
    height: 36,
    borderRadius: RADII.md,
    backgroundColor: "#f0fdf4",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
    overflow: "hidden",
  },
  recommendedShopLogoImage: { width: 36, height: 36, borderRadius: RADII.md },
  recommendedShopName: { marginTop: SPACING.xs + 2, fontSize: 12, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  recommendedShopCategory: { fontSize: 10.5, color: COLORS.textSecondary, textAlign: "right", marginTop: 1 },

  sortRow: { flexDirection: "row-reverse", alignItems: "center", gap: SPACING.xs + 2 },
  sortLabel: { fontSize: 12, fontWeight: "800", color: COLORS.textSecondary },
  sortChips: { gap: SPACING.xs + 2, paddingVertical: 2 },
  sortChip: {
    minHeight: 36,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    paddingHorizontal: SPACING.sm + 2,
    alignItems: "center",
    justifyContent: "center",
  },
  sortChipActive: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  sortChipText: { fontSize: 11, fontWeight: "bold", color: COLORS.textSecondary },
  sortChipTextActive: { color: COLORS.white },

  sectionCard: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.xl,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  sectionTitle: { fontSize: 15, fontWeight: "900", color: COLORS.navy, textAlign: "right" },

  vanetbarCard: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.md,
    borderWidth: 1,
    borderColor: "#fcd34d",
    backgroundColor: "#fff7ed",
    borderRadius: RADII.xl,
    padding: SPACING.md,
  },
  vanetbarIconWrap: {
    width: 48,
    height: 48,
    borderRadius: RADII.lg,
    backgroundColor: "#ffedd5",
    alignItems: "center",
    justifyContent: "center",
  },
  vanetbarIconEmoji: { fontSize: 24 },
  vanetbarTextWrap: { flex: 1, minWidth: 0, gap: 2 },
  vanetbarTitle: { fontSize: 14.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  vanetbarSubtitle: { fontSize: 11.5, lineHeight: 19, color: COLORS.textSecondary, textAlign: "right" },
  vanetbarBadge: {
    backgroundColor: "#f97316",
    borderRadius: 999,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.xs + 2,
  },
  vanetbarBadgeText: { color: COLORS.white, fontSize: 11, fontWeight: "900" },

  emptyStateCard: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderStyle: "dashed",
    borderRadius: RADII.xl,
    backgroundColor: COLORS.slateLight,
    padding: SPACING.lg,
    alignItems: "center",
    gap: SPACING.sm + 2,
  },
  emptyStateTitle: { fontSize: 14, fontWeight: "900", color: COLORS.navy, textAlign: "center" },
  emptyStateHint: { fontSize: 12, lineHeight: 20, color: COLORS.textSecondary, textAlign: "center" },
  suggestionButton: {
    minHeight: 44,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.teal,
    backgroundColor: COLORS.tealLight,
    paddingHorizontal: SPACING.md,
    alignItems: "center",
    justifyContent: "center",
  },
  suggestionButtonText: { fontSize: 12.5, fontWeight: "800", color: COLORS.tealDark, textAlign: "center" },

  installerCard: {
    flexDirection: "row-reverse",
    gap: SPACING.sm + 2,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    padding: SPACING.sm + 4,
  },
  installerCoverWrap: {
    width: 56,
    height: 56,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.slateLight,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  installerCoverImage: { width: 56, height: 56 },
  installerCoverEmoji: { fontSize: 22 },
  installerBody: { flex: 1, minWidth: 0, gap: 2 },
  installerNameRow: { flexDirection: "row-reverse", alignItems: "center", gap: SPACING.xs },
  installerName: { fontSize: 13.5, fontWeight: "900", color: COLORS.navy, flex: 1, textAlign: "right" },
  collateralBadge: {
    backgroundColor: COLORS.amberBg,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: COLORS.amberBorder,
  },
  collateralBadgeText: { fontSize: 10 },
  installerTradesLine: { fontSize: 11, fontWeight: "bold", color: COLORS.textSecondary, textAlign: "right" },
  installerStars: { fontSize: 11.5, fontWeight: "bold", color: "#b45309", textAlign: "right" },
  installerStarsHint: { fontSize: 10.5, color: COLORS.textMuted, fontWeight: "normal" },
  installerStats: { fontSize: 10.5, fontWeight: "bold", color: COLORS.textSecondary, textAlign: "right" },
  installerShopBadge: { fontSize: 10.5, fontWeight: "bold", color: COLORS.tealDark, textAlign: "right" },

  shopCard: {
    flexDirection: "row-reverse",
    gap: SPACING.sm + 2,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    padding: SPACING.sm + 4,
  },
  shopLogoWrap: {
    width: 56,
    height: 56,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.slateLight,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  shopLogoImage: { width: 56, height: 56 },
  shopLogoEmoji: { fontSize: 22 },
  shopBody: { flex: 1, minWidth: 0, gap: 3 },
  shopName: { fontSize: 13.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  shopChipsRow: { flexDirection: "row-reverse", flexWrap: "wrap", gap: SPACING.xs },
  shopCategoryChip: {
    borderRadius: 999,
    backgroundColor: COLORS.slateLight,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
  },
  shopCategoryChipText: { fontSize: 10.5, fontWeight: "800", color: COLORS.textSecondary },
  shopAffiliatedChip: {
    borderRadius: 999,
    backgroundColor: "#f0fdf4",
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: "#bbf7d0",
  },
  shopAffiliatedChipText: { fontSize: 10.5, fontWeight: "800", color: "#15803d" },
  shopDescription: { fontSize: 11, lineHeight: 18, color: COLORS.textSecondary, textAlign: "right" },
  shopMembership: { fontSize: 10.5, fontWeight: "bold", color: COLORS.textMuted, textAlign: "right" },

  showAllButton: {
    minHeight: 44,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.teal,
    backgroundColor: COLORS.tealLight,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: SPACING.md,
  },
  showAllText: { fontSize: 12.5, fontWeight: "800", color: COLORS.tealDark },

  emptyText: { fontSize: 12, color: COLORS.textSecondary, textAlign: "center", paddingVertical: SPACING.sm + 4 },
});

export const DISCOVER_FA_LABELS = { city: CITY_FALLBACK_LABEL, collateral: COLLATERAL_BADGE_LABEL };
