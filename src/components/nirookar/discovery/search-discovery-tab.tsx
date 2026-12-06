"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, Loader2, MapPin, Megaphone, RefreshCw, Search, Sparkles, Store, Truck, X } from "lucide-react";

import { AVAILABLE_TRADES, getTradeEmoji, getTradeLabel } from "@shared/trades";
import { AVAILABLE_SHOP_CATEGORIES, getShopCategory } from "@shared/shop-categories";
import { toPersianDigits } from "@shared/installer-catalog";
import {
  CollateralBadge,
  AffiliatedShopBadge,
  StarRating,
} from "@/components/nirookar/showcase/installer-badges";
import { InstallerProfileModal } from "@/components/nirookar/showcase/installer-profile-modal";
import { ShopProfileModal } from "@/components/nirookar/discovery/shop-profile-modal";
import { ProductCard } from "@/components/nirookar/market/product-card";
import { CustomerPostItemCard } from "@/components/nirookar/posts/customer-post-card";
import { FeaturedAdsStrip } from "@/components/nirookar/ads/featured-ads-strip";
import { BOOST_BADGE_LABEL } from "@/components/nirookar/ads/featured-ads-strip";
import { PostDetailModal } from "@/components/nirookar/posts/post-detail-modal";
import {
  SEARCH_SORT_OPTIONS,
  type SearchApiResponse,
  type SearchRecommendationsResponse,
  type SearchSortId,
} from "@/types/search";
import { cn } from "@/lib/utils";

/**
 * تب «🔍 کشف و جستجو» پنل مشتری — بیلد ۰۱۹ + سرچ یکپارچه سه‌ستونی بیلد 020
 * (دستور مالک، بخش ۳.۲).
 *
 * - نوار جستجوی بزرگ با debounce ۳۰۰ms از /api/search
 * - تب‌های نتایج با شمارنده: همه گروه‌ها (blended) | 📢 آگهی‌ها | 🔧 نصاب‌ها | 🏪 فروشگاه‌ها | 🛍️ محصولات (بیلد 022)
 * - حالت «همه گروه‌ها»: سه سکشن زیر هم (۶ post + ۶ installer + ۶ shop) با «مشاهده همه»
 *   که تب مربوطه را فعال می‌کند؛ رتبه‌بندی ترکیبی bm25 نرمال‌شده × وزن تنظیمات
 * - چیپ‌های پویا: شغل از TRADES_REGISTRY، دسته فروشگاه از SHOP_CATEGORIES_REGISTRY
 *   (در تب آگهی‌ها و همه گروه‌ها هر دو رجیستری، در تب نصاب/فروشگاه فقط مربوطه)
 * - مرتب‌سازی پنج‌گانه جدید + بودجه بالاتر برای آگهی‌ها + empty state سه‌گروهی
 * - کلیک آگهی → جزئیات آگهی با گفتگو؛ کلیک نصاب → پروفایل عمومی؛ کلیک فروشگاه → پروفایل سبک
 */

interface SearchDiscoveryTabProps {
  /** باز کردن ویزارد سفارش وانت بار (کارت ویژه در حالت برگزیده) */
  onOrderVanetbar?: () => void;
  favoriteIds: ReadonlySet<string>;
  onFavoritesChanged: () => void;
  /** فراخوانی پس از ثبت سفارش از پروفایل عمومی نصاب */
  onOrderCreated?: () => void;
  /** بیلد 020 — متن جستجوی اولیه از خانه مشتری */
  initialQuery?: string;
  /** بیلد 020 — فیلتر دسته اولیه از چیپ‌های خانه مشتری */
  initialCategory?: string;
}

type ResultTab = "blended" | "posts" | "installers" | "shops" | "products" | "vanetbars";

interface DiscoveryConfig {
  showVanetbarCard: boolean;
  featuredCount: number;
  maxPageSize: number;
  emptyQuerySuggestion: boolean;
}

/** حداکثر آیتم هر سکشن در حالت «همه گروه‌ها» — دستور مالک: ۶ آیتم */
const ALL_MODE_SECTION_LIMIT = 6;

export function SearchDiscoveryTab({
  onOrderVanetbar,
  favoriteIds,
  onFavoritesChanged,
  onOrderCreated,
  initialQuery,
  initialCategory,
}: SearchDiscoveryTabProps) {
  const [queryInput, setQueryInput] = useState(initialQuery ?? "");
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery ?? "");
  /* بیلد 020 — تب اول «همه گروه‌ها» است */
  const [resultTab, setResultTab] = useState<ResultTab>("blended");
  /* بیلد 027 — فهرست وانت بارها برای فیلتر جداگانه (S10) */
  const [vanetbars, setVanetbars] = useState<{
    id: string;
    fullName: string;
    vehicleType: string | null;
    loadCapacityKg: number | null;
    serviceAreas: string[];
    verified: boolean;
    ratingAverage: number | null;
    completedTrips: number;
  }[] | null>(null);
  const [vanetbarArea, setVanetbarArea] = useState<string>("all");
  const [activeCategory, setActiveCategory] = useState(initialCategory ?? "all");
  const [sort, setSort] = useState<SearchSortId>("relevance");

  const [results, setResults] = useState<SearchApiResponse | null>(null);
  /* بیلد 028 — deviceId آنونیم برای رویدادهای تبلیغات */
  const [adsDeviceId, setAdsDeviceId] = useState("");
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem("nirookar_device_id");
      const value = stored ?? Math.random().toString(36).slice(2) + Date.now().toString(36);
      if (!stored) window.localStorage.setItem("nirookar_device_id", value);
      setAdsDeviceId(value);
    } catch {
      setAdsDeviceId(Math.random().toString(36).slice(2));
    }
  }, []);

  /* بیلد 028 — محصولات ارتقایافتهٔ PRODUCT_GRID_BOOST برای دستهٔ فعال (S2) */
  const [boostedProductIds, setBoostedProductIds] = useState<string[]>([]);
  useEffect(() => {
    if (!adsDeviceId) return;
    if (activeCategory === "all") {
      setBoostedProductIds([]);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(`/api/ads/boost?category=${encodeURIComponent(activeCategory)}`, { credentials: "same-origin" });
        const data = (await response.json()) as { ok?: boolean; productIds?: string[] };
        if (!cancelled) setBoostedProductIds(data.productIds ?? []);
      } catch {
        if (!cancelled) setBoostedProductIds([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [adsDeviceId, activeCategory]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [recommendations, setRecommendations] = useState<SearchRecommendationsResponse | null>(null);
  const [recsLoading, setRecsLoading] = useState(false);

  const [config, setConfig] = useState<DiscoveryConfig | null>(null);

  const [selectedInstallerId, setSelectedInstallerId] = useState<string | null>(null);
  const [selectedShopId, setSelectedShopId] = useState<string | null>(null);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);

  const requestSeq = useRef(0);

  /* اعمال ورودی اولیه از خانه مشتری — با تغییر props (ناوبری از چیپ‌ها) */
  useEffect(() => {
    if (initialQuery !== undefined) setQueryInput(initialQuery);
  }, [initialQuery]);
  useEffect(() => {
    if (initialCategory !== undefined) setActiveCategory(initialCategory);
  }, [initialCategory]);

  /* debounce ۳۰۰ms ورودی جستجو — طبق دستور مالک */
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(queryInput.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  /* پیکربندی عمومی صفحه کشف — از تنظیمات ادمین (صفر هاردکد) */
  useEffect(() => {
    fetch("/api/platform/config", { credentials: "same-origin" })
      .then((response) => response.json())
      .then((data: { search?: DiscoveryConfig }) => {
        if (data.search) setConfig(data.search);
      })
      .catch(() => undefined);
  }, []);

  const fetchResults = useCallback(
    async (signalSeq: number) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (debouncedQuery) params.set("q", debouncedQuery);
        params.set("type", resultTab);
        if (activeCategory !== "all") params.set("categoryCode", activeCategory);
        params.set(
          "sort",
          debouncedQuery ? sort : sort === "relevance" ? "rating" : sort,
        );
        const response = await fetch(`/api/search?${params.toString()}`, { credentials: "same-origin" });
        const data = (await response.json()) as SearchApiResponse & { error?: string };
        if (requestSeq.current !== signalSeq) return;
        if (!response.ok || !data.ok) throw new Error(data.error ?? "خطا در جستجو");
        setResults(data);
      } catch (fetchError) {
        if (requestSeq.current !== signalSeq) return;
        setError(fetchError instanceof Error ? fetchError.message : "خطا در جستجو");
      } finally {
        if (requestSeq.current === signalSeq) setLoading(false);
      }
    },
    [debouncedQuery, resultTab, activeCategory, sort],
  );

  useEffect(() => {
    const seq = ++requestSeq.current;
    void fetchResults(seq);
  }, [fetchResults]);

  /* بیلد 027 — بارگذاری فهرست وانت بارها وقتی تب «وانت بار» باز می‌شود */
  useEffect(() => {
    if (resultTab !== "vanetbars" || vanetbars) return;
    fetch("/api/vanetbars", { credentials: "same-origin" })
      .then((r) => r.json())
      .then((data) => {
        if (data?.ok) setVanetbars(data.vanetbars ?? []);
      })
      .catch(() => setVanetbars([]));
  }, [resultTab, vanetbars]);

  /* پیشنهادهای فروشگاه مکمل — با انتخاب هر شغل (در تب همه/نصاب‌ها) */
  useEffect(() => {
    if (resultTab === "shops" || resultTab === "posts") {
      setRecommendations(null);
      return;
    }
    if (activeCategory === "all") {
      setRecommendations(null);
      return;
    }
    /* فقط وقتی activeCategory یک شغل است (نه دسته فروشگاه) */
    if (!AVAILABLE_TRADES.some((trade) => trade.key === activeCategory)) {
      setRecommendations(null);
      return;
    }
    let cancelled = false;
    setRecsLoading(true);
    fetch(`/api/search/recommendations?tradeCode=${encodeURIComponent(activeCategory)}`, {
      credentials: "same-origin",
    })
      .then((response) => response.json())
      .then((data: SearchRecommendationsResponse) => {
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
  }, [resultTab, activeCategory]);

  /* تغییر تب → ریست دسته به «همه» */
  function handleTabChange(next: ResultTab) {
    setResultTab(next);
    setActiveCategory("all");
  }

  function applySuggestion(suggestion: string) {
    setQueryInput(suggestion);
  }

  /** بیلد 022 — کلیک محصول نتایج سرچ → نمای مستقل محصول (شناسه فروشگاه در لینک؛ endpoint عمومی به آن نیاز دارد) */
  function openProductFromSearch(product: { id: string; shopId: string }) {
    window.location.hash = `#/products/${encodeURIComponent(product.shopId)}/${encodeURIComponent(product.id)}`;
  }

  const isFeatured = !debouncedQuery;
  const featuredCount = config?.featuredCount ?? 6;
  const showVanetbarCard = config?.showVanetbarCard ?? true;

  /* برش سکشن‌ها در حالت «همه گروه‌ها» — حداکثر ۶ آیتم + دکمه «مشاهده همه» */
  const shownInstallers = useMemo(() => {
    if (!results) return [];
    if (resultTab === "shops" || resultTab === "posts") return [];
    if (resultTab === "blended") {
      return results.installers.slice(0, ALL_MODE_SECTION_LIMIT);
    }
    return results.installers;
  }, [results, resultTab]);

  const shownShops = useMemo(() => {
    if (!results) return [];
    if (resultTab === "installers" || resultTab === "posts" || resultTab === "products") return [];
    if (resultTab === "blended") {
      return results.shops.slice(0, ALL_MODE_SECTION_LIMIT);
    }
    return results.shops;
  }, [results, resultTab]);

  const shownPosts = useMemo(() => {
    if (!results) return [];
    if (resultTab === "installers" || resultTab === "shops" || resultTab === "products") return [];
    if (resultTab === "blended") {
      return results.posts.slice(0, ALL_MODE_SECTION_LIMIT);
    }
    return results.posts;
  }, [results, resultTab]);

  /* بیلد 022 — محصولات نتایج جستجو (تب کامل یا برش ۶تایی در حالت همه گروه‌ها) */
  const shownProducts = useMemo(() => {
    if (!results) return [];
    if (resultTab === "installers" || resultTab === "shops" || resultTab === "posts") return [];
    /* بیلد 028 — PRODUCT_GRID_BOOST: محصول ارتقایافته با بج «پیشنهاد ویژه» بالای نتایج، بدون حذف نتایج طبیعی (S2) */
    const base = resultTab === "blended" ? results.products.slice(0, ALL_MODE_SECTION_LIMIT) : results.products;
    const boosted = base.filter((product) => boostedProductIds.includes(product.id));
    const rest = base.filter((product) => !boostedProductIds.includes(product.id));
    return [...boosted, ...rest];
  }, [results, resultTab, boostedProductIds]);

  const totalAll = results
    ? results.totalInstallers + results.totalShops + results.totalPosts + results.totalProducts
    : 0;
  const hasAnyResult = results ? totalAll > 0 : false;

  /* تب‌های نتایج با شمارنده — دستور مالک بخش ۳.۲ */
  const RESULT_TABS: readonly { id: ResultTab; label: string; icon: string; count: number | null }[] = [
    { id: "blended", label: "همه گروه‌ها", icon: "✨", count: !isFeatured && results ? totalAll : null },
    { id: "posts", label: "آگهی‌ها", icon: "📢", count: !isFeatured && results ? results.totalPosts : null },
    { id: "installers", label: "نصاب‌ها", icon: "🔧", count: !isFeatured && results ? results.totalInstallers : null },
    /* بیلد 027 — فیلتر جداگانه وانت بار (S10 سند مادر) */
    { id: "vanetbars", label: "وانت بار", icon: "🚚", count: vanetbars ? vanetbars.length : null },
    { id: "shops", label: "فروشگاه‌ها", icon: "🏪", count: !isFeatured && results ? results.totalShops : null },
    { id: "products", label: "محصولات", icon: "🛍️", count: !isFeatured && results ? results.totalProducts : null },
  ];

  return (
    <section aria-label="کشف و جستجوی خدمات، آگهی‌ها، فروشگاه‌ها و محصولات" className="space-y-4">
      {/* ── نوار جستجوی بزرگ ── */}
      <div className="relative">
        <Search
          className="pointer-events-none absolute right-4 top-1/2 size-5 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <input
          type="search"
          value={queryInput}
          onChange={(event) => setQueryInput(event.target.value)}
          placeholder="دنبال چه خدمت، آگهی یا فروشگاهی هستید؟ (مثلاً کناف، پرده، مصالح…)"
          aria-label="جستجو در خدمات، آگهی‌ها، نصاب‌ها و فروشگاه‌ها"
          className="min-h-[52px] w-full rounded-2xl border border-slate-200 bg-white pr-12 pl-12 text-[13.5px] font-bold text-brand-navy shadow-sm outline-none transition-colors placeholder:font-normal placeholder:text-slate-400 focus:border-brand-teal"
        />
        {queryInput ? (
          <button
            type="button"
            onClick={() => setQueryInput("")}
            aria-label="پاک کردن جستجو"
            className="absolute left-3.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition-colors hover:bg-slate-200"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {/* ── بیلد 028 — تبلیغات ویژهٔ CATEGORY_TOP در حالت ویترین/دسته ── */}
      {isFeatured && adsDeviceId ? <FeaturedAdsStrip placement="CATEGORY_TOP" deviceId={adsDeviceId} /> : null}

      {/* ── بیلد 028 — تبلیغات ویژهٔ SEARCH_FEATURED — جدا از نتایج طبیعی با پس‌زمینهٔ ملایم ── */}
      {!isFeatured && adsDeviceId ? <FeaturedAdsStrip placement="SEARCH_FEATURED" deviceId={adsDeviceId} /> : null}

      {/* ── تب‌های نتایج با شمارنده — بیلد 020 ── */}
      <div className="scrollbar-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="نوع نتیجه">
        {RESULT_TABS.map((tab) => {
          const active = resultTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleTabChange(tab.id)}
              className={cn(
                "flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-2xl border px-3.5 text-[12.5px] font-extrabold transition-colors",
                active
                  ? "border-brand-teal bg-brand-teal text-white shadow-sm"
                  : "border-slate-200 bg-white text-slate-500 hover:border-brand-teal/40 hover:text-brand-teal-dark",
              )}
            >
              <span aria-hidden="true">{tab.icon}</span>
              {tab.label}
              {tab.count !== null ? (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10px] font-black",
                    active ? "bg-white/25 text-white" : "bg-brand-slate-light text-slate-500",
                  )}
                >
                  ({toPersianDigits(String(tab.count))})
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* ── چیپ‌های دسته‌بندی — پویا از رجیستری‌های مشترک ── */}
      <div className="scrollbar-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="دسته‌بندی‌ها">
        {resultTab === "shops" || resultTab === "products" ? (
          <>
            <CategoryChip
              active={activeCategory === "all"}
              label="همه دسته‌ها"
              icon="🏬"
              onClick={() => setActiveCategory("all")}
            />
            {AVAILABLE_SHOP_CATEGORIES.map((category) => (
              <CategoryChip
                key={category.code}
                active={activeCategory === category.code}
                label={category.title}
                icon={category.icon}
                onClick={() => setActiveCategory(category.code)}
              />
            ))}
          </>
        ) : resultTab === "installers" ? (
          <>
            <CategoryChip
              active={activeCategory === "all"}
              label="همه خدمات"
              icon="✨"
              onClick={() => setActiveCategory("all")}
            />
            {AVAILABLE_TRADES.map((trade) => (
              <CategoryChip
                key={trade.key}
                active={activeCategory === trade.key}
                label={trade.label}
                icon={trade.emoji ?? "🔧"}
                onClick={() => setActiveCategory(trade.key)}
              />
            ))}
          </>
        ) : (
          /* همه گروه‌ها و آگهی‌ها — تگ آگهی هم شغل است هم دسته فروشگاه */
          <>
            <CategoryChip
              active={activeCategory === "all"}
              label="همه"
              icon="✨"
              onClick={() => setActiveCategory("all")}
            />
            {AVAILABLE_TRADES.map((trade) => (
              <CategoryChip
                key={trade.key}
                active={activeCategory === trade.key}
                label={trade.label}
                icon={trade.emoji ?? "🔧"}
                onClick={() => setActiveCategory(trade.key)}
              />
            ))}
            {AVAILABLE_SHOP_CATEGORIES.map((category) => (
              <CategoryChip
                key={category.code}
                active={activeCategory === category.code}
                label={category.title}
                icon={category.icon}
                onClick={() => setActiveCategory(category.code)}
              />
            ))}
          </>
        )}
      </div>

      {/* ── بخش فروشگاه‌های مکمل این خدمت — از نگاشت مشترک بیلد ۰۱۸ ── */}
      {resultTab === "blended" || resultTab === "installers"
        ? activeCategory !== "all" && AVAILABLE_TRADES.some((trade) => trade.key === activeCategory)
          ? recsLoading || recommendations
            ? (
              <div className="space-y-2.5 rounded-3xl border border-emerald-200 bg-emerald-50/60 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[13px] font-black text-emerald-800">
                    🏪 فروشگاه‌های مکمل این خدمت:{" "}
                    {getTradeLabel(activeCategory)}
                  </h3>
                  {recsLoading ? <Loader2 className="size-4 animate-spin text-emerald-600" aria-hidden="true" /> : null}
                </div>
                {recommendations ? (
                  <>
                    <div className="flex flex-wrap gap-1.5">
                      {recommendations.complementCategories.map((category) => (
                        <button
                          key={category.code}
                          type="button"
                          onClick={() => handleTabChange("shops")}
                          className="rounded-full border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-700 transition-colors hover:bg-emerald-100"
                          aria-label={`مشاهده فروشگاه‌های دسته ${category.title}`}
                        >
                          {category.icon} {category.title}
                          {category.realShopCount > 0 ? (
                            <span className="mr-1 text-[10px] text-emerald-500">
                              ({toPersianDigits(String(category.realShopCount))} فروشگاه)
                            </span>
                          ) : null}
                        </button>
                      ))}
                      {recommendations.complementCategories.length === 0 ? (
                        <span className="text-[11.5px] text-emerald-700">
                          برای این خدمت هنوز دسته مکملی ثبت نشده است.
                        </span>
                      ) : null}
                    </div>
                    {recommendations.shops.length > 0 ? (
                      <div className="scrollbar-thin flex gap-2 overflow-x-auto pb-1">
                        {recommendations.shops.slice(0, 8).map((shop) => (
                          <button
                            key={shop.id}
                            type="button"
                            onClick={() => setSelectedShopId(shop.id)}
                            className="w-40 shrink-0 rounded-2xl border border-emerald-200 bg-white p-3 text-right shadow-sm transition-all hover:border-emerald-400"
                            aria-label={`پروفایل فروشگاه ${shop.name}`}
                          >
                            <span className="flex size-9 items-center justify-center overflow-hidden rounded-xl bg-emerald-50 text-emerald-600">
                              {shop.logoUrl ? (
                                                      <img src={shop.logoUrl} alt={`لوگوی ${shop.name}`} className="size-9 rounded-xl object-cover" />
                              ) : (
                                <Store className="size-4.5" aria-hidden="true" />
                              )}
                            </span>
                            <span className="mt-2 block truncate text-[12px] font-black text-brand-navy">{shop.name}</span>
                            <span className="block truncate text-[10.5px] text-slate-500">
                              {getShopCategory(shop.categoryCode)?.title ?? shop.categoryTitle}
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </>
                ) : null}
              </div>
            )
            : null
          : null
        : null}

      {/* ── نوار مرتب‌سازی ── */}
      <div className="flex items-center gap-2">
        <label htmlFor="search-sort" className="text-[12px] font-extrabold text-slate-500">
          مرتب‌سازی:
        </label>
        <select
          id="search-sort"
          value={sort}
          onChange={(event) => setSort(event.target.value as SearchSortId)}
          className="min-h-[40px] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-[12.5px] font-extrabold text-brand-navy outline-none focus:border-brand-teal"
        >
          {SEARCH_SORT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.value === "relevance" && !debouncedQuery ? `${option.label} (پیش‌فرض)` : option.label}
            </option>
          ))}
        </select>
        <span className="flex items-center gap-1 rounded-full border border-slate-200 bg-brand-slate-light/60 px-2.5 py-1 text-[11px] font-bold text-slate-500">
          <MapPin className="size-3.5 text-brand-teal" aria-hidden="true" />
          {results?.cityLabel ?? "شهر شما"}
        </span>
      </div>

      {/* ── محتوا ── */}
      {loading ? (
        <div
          aria-busy="true"
          aria-label="در حال جستجو"
          className="flex h-52 items-center justify-center rounded-3xl border border-slate-200/80 bg-white"
        >
          <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
        </div>
      ) : error ? (
        <div role="alert" className="flex flex-col items-start gap-3 rounded-3xl border border-rose-200 bg-rose-50 p-5">
          <p className="text-sm font-bold text-rose-800">{error}</p>
          <button
            type="button"
            onClick={() => void fetchResults(++requestSeq.current)}
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-300 bg-white px-4 py-2 text-[12.5px] font-extrabold text-rose-700 hover:bg-rose-100"
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            تلاش دوباره
          </button>
        </div>
      ) : resultTab === "vanetbars" ? (
        /* ── بیلد 027 — گروه وانت بار با بج نوع خودرو و ظرفیت (S10) ── */
        <div className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
          <h2 className="flex items-center gap-2 text-[15px] font-black text-brand-navy">
            <Truck className="size-4.5 text-orange-500" aria-hidden="true" />
            🚚 وانت بارهای تأییدشده
          </h2>
          <div className="scrollbar-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            <button
              type="button"
              onClick={() => setVanetbarArea("all")}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1.5 text-[12px] font-bold",
                vanetbarArea === "all" ? "border-orange-500 bg-orange-500 text-white" : "border-slate-200 text-slate-500",
              )}
            >
              همه محله‌ها
            </button>
          </div>
          {!vanetbars ? (
            <p className="py-6 text-center text-[12px] text-slate-400">در حال بارگذاری…</p>
          ) : vanetbars.filter((v) => vanetbarArea === "all" || v.serviceAreas.includes(vanetbarArea)).length === 0 ? (
            <p className="rounded-2xl border border-dashed border-slate-200 bg-brand-slate-light/50 p-4 text-center text-[12px] text-slate-500">
              هنوز وانت باری تأیید شده نیست — پس از تأیید مدارک، اینجا نمایش داده می‌شوند.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {vanetbars
                .filter((v) => vanetbarArea === "all" || v.serviceAreas.includes(vanetbarArea))
                .map((vanetbar) => (
                  <button
                    key={vanetbar.id}
                    type="button"
                    onClick={() => {
                      window.location.hash = `#/vanetbar/profile/${vanetbar.id}`;
                    }}
                    className="rounded-2xl border border-slate-200 p-3 text-right transition-colors hover:border-orange-300"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-black text-brand-navy">{vanetbar.fullName}</span>
                      <span className="text-[11px] font-bold text-emerald-600">✅ تأییدشده</span>
                    </div>
                    <p className="mt-1 text-[11.5px] text-slate-500">
                      {vanetbar.vehicleType ?? "وانت"}
                      {vanetbar.loadCapacityKg ? ` · ظرفیت ${toPersianDigits(String(vanetbar.loadCapacityKg))} کیلوگرم` : ""}
                      {` · ${toPersianDigits(String(vanetbar.completedTrips))} سفر`}
                      {vanetbar.ratingAverage ? ` · امتیاز ${vanetbar.ratingAverage.toFixed(1).replace(".", "٫")}` : ""}
                    </p>
                    <p className="mt-1 truncate text-[11px] text-slate-400">محدوده: {vanetbar.serviceAreas.join("، ") || "—"}</p>
                  </button>
                ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => onOrderVanetbar?.()}
            className="w-full rounded-2xl border border-orange-200 bg-orange-50 px-4 py-2.5 text-[12.5px] font-black text-orange-600 hover:bg-orange-100"
          >
            🚚 ثبت سفارش حمل جدید
          </button>
        </div>
      ) : results ? (
        isFeatured ? (
          <>
            {/* ── حالت برگزیده (بدون کوئری) — دستور مالک بخش ۳.۲ ── */}
            {showVanetbarCard ? (
              <button
                type="button"
                onClick={() => onOrderVanetbar?.()}
                className="flex w-full items-center gap-3 rounded-3xl border border-orange-200 bg-gradient-to-l from-orange-50 via-white to-white p-4 text-right shadow-sm transition-all hover:-translate-y-0.5 hover:border-orange-300 hover:shadow-md"
                aria-label="ثبت سفارش حمل بار با وانت بار"
              >
                <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-orange-100 text-2xl" aria-hidden="true">
                  🚚
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-[14.5px] font-black text-brand-navy">
                    وانت بار دارم
                    <Truck className="size-4 text-orange-500" aria-hidden="true" />
                  </span>
                  <span className="mt-0.5 block text-[11.5px] leading-5 text-slate-500">
                    حمل بار دکوراسیون و ساختمان — قیمت پایه + هر کیلومتر، با همان سه روش قیمت‌گذاری نیروکار
                  </span>
                </span>
                <span className="shrink-0 rounded-full bg-orange-500 px-3 py-1.5 text-[11px] font-black text-white">
                  سفارش حمل
                </span>
              </button>
            ) : null}

            {/* برگزیده: هر سه گروه — با فعال بودن تب، سکشن‌ها فیلتر می‌شوند */}
            {(resultTab === "blended" || resultTab === "posts") && results.posts.length > 0 ? (
              <div className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
                <h2 className="flex items-center gap-2 text-[15px] font-black text-brand-navy">
                  <Megaphone className="size-4.5 text-brand-teal" aria-hidden="true" />
                  📢 آگهی‌های مشتریان
                </h2>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {results.posts.slice(0, resultTab === "blended" ? ALL_MODE_SECTION_LIMIT : featuredCount).map((post) => (
                    <CustomerPostItemCard key={post.id} post={post} onOpen={setSelectedPostId} />
                  ))}
                </div>
                {resultTab === "blended" && results.totalPosts > ALL_MODE_SECTION_LIMIT ? (
                  <SeeAllButton label={`همه آگهی‌ها (${toPersianDigits(String(results.totalPosts))})`} onClick={() => handleTabChange("posts")} />
                ) : null}
              </div>
            ) : null}

            {resultTab === "blended" || resultTab === "installers" ? (
              <div className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
                <h2 className="flex items-center gap-2 text-[15px] font-black text-brand-navy">
                  <Sparkles className="size-4.5 text-brand-teal" aria-hidden="true" />
                  بهترین نصاب‌های نیروکار
                </h2>
                {results.installers.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-slate-200 bg-brand-slate-light/50 p-4 text-center text-[12px] text-slate-500">
                    هنوز نصابی در ویترین نیست.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {results.installers.slice(0, resultTab === "blended" ? ALL_MODE_SECTION_LIMIT : featuredCount).map((installer) => (
                      <SearchInstallerItem
                        key={installer.id}
                        installer={installer}
                        onOpen={setSelectedInstallerId}
                      />
                    ))}
                  </div>
                )}
                {resultTab === "blended" && results.totalInstallers > ALL_MODE_SECTION_LIMIT ? (
                  <SeeAllButton label={`همه نصاب‌ها (${toPersianDigits(String(results.totalInstallers))})`} onClick={() => handleTabChange("installers")} />
                ) : null}
              </div>
            ) : null}

            {resultTab === "blended" || resultTab === "shops" ? (
              <div className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
                <h2 className="flex items-center gap-2 text-[15px] font-black text-brand-navy">
                  <Store className="size-4.5 text-brand-teal" aria-hidden="true" />
                  فروشگاه‌های نیروکار
                </h2>
                {results.shops.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-slate-200 bg-brand-slate-light/50 p-4 text-center text-[12px] text-slate-500">
                    هنوز فروشگاهی تأیید نشده است.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {results.shops.slice(0, resultTab === "blended" ? ALL_MODE_SECTION_LIMIT : featuredCount).map((shop) => (
                      <SearchShopItem key={shop.id} shop={shop} onOpen={setSelectedShopId} />
                    ))}
                  </div>
                )}
                {resultTab === "blended" && results.totalShops > ALL_MODE_SECTION_LIMIT ? (
                  <SeeAllButton label={`همه فروشگاه‌ها (${toPersianDigits(String(results.totalShops))})`} onClick={() => handleTabChange("shops")} />
                ) : null}
              </div>
            ) : null}

            {/* ── برگزیده: محصولات فروشگاه‌ها — بیلد 022 (بازار باسلامی) ── */}
            {resultTab === "blended" || resultTab === "products" ? (
              <div className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
                <h2 className="flex items-center gap-2 text-[15px] font-black text-brand-navy">
                  🛍️ محصولات فروشگاه‌ها
                </h2>
                {results.products.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-slate-200 bg-brand-slate-light/50 p-4 text-center text-[12px] text-slate-500">
                    هنوز محصولی در بازار نیروکار ثبت نشده است.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                    {results.products.slice(0, resultTab === "blended" ? ALL_MODE_SECTION_LIMIT : featuredCount).map((product) => (
                      <ProductCard
                        key={product.id}
                        product={product}
                        showShop={{ name: product.shopName }}
                        boostBadge={boostedProductIds.includes(product.id)}
                        onClick={() => openProductFromSearch(product)}
                      />
                    ))}
                  </div>
                )}
                {resultTab === "blended" && results.totalProducts > ALL_MODE_SECTION_LIMIT ? (
                  <SeeAllButton label={`همه محصولات (${toPersianDigits(String(results.totalProducts))})`} onClick={() => handleTabChange("products")} />
                ) : null}
              </div>
            ) : null}
          </>
        ) : !hasAnyResult ? (
          /* ── Empty state با پیشنهاد صادقانه از تطابق نرم FTS5 — سه‌گروهی ── */
          <div className="rounded-3xl border border-dashed border-slate-300 bg-brand-slate-light/40 p-6 text-center">
            <p className="text-[14px] font-black text-brand-navy">
              چیزی مطابق با «{debouncedQuery}» پیدا نشد.
            </p>
            <p className="mt-1 text-[11.5px] leading-5 text-slate-500">
              نه در آگهی‌های مشتریان، نه در نصاب‌ها، نه در فروشگاه‌ها و نه در محصولات.
            </p>
            {results.suggestion ? (
              <button
                type="button"
                onClick={() => applySuggestion(results.suggestion ?? "")}
                className="mt-3 min-h-[44px] rounded-2xl border border-brand-teal/40 bg-brand-teal-light/60 px-4 text-[12.5px] font-extrabold text-brand-teal-dark transition-colors hover:bg-brand-teal-light"
              >
                شاید منظورتان «{results.suggestion}» بود؟
              </button>
            ) : (
              <p className="mt-2 text-[12px] leading-6 text-slate-500">
                با کلمه‌های کوتاه‌تر امتحان کنید (مثلاً نام خدمت یا دسته فروشگاه) یا یکی از چیپ‌های بالا را انتخاب کنید.
              </p>
            )}
          </div>
        ) : (
          <>
            {/* ── نتایج جستجو — سه سکشن در حالت همه گروه‌ها ── */}
            {(resultTab === "blended" || resultTab === "posts") ? (
              <div className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
                <h2 className="flex items-center gap-2 text-[15px] font-black text-brand-navy">
                  📢 آگهی‌ها ({toPersianDigits(String(results.totalPosts))})
                </h2>
                {shownPosts.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-slate-200 bg-brand-slate-light/50 p-4 text-center text-[12px] text-slate-500">
                    آگهی مشتری‌ای مطابق جستجو پیدا نشد.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {shownPosts.map((post) => (
                      <CustomerPostItemCard key={post.id} post={post} onOpen={setSelectedPostId} />
                    ))}
                  </div>
                )}
                {resultTab === "blended" && results.totalPosts > ALL_MODE_SECTION_LIMIT ? (
                  <SeeAllButton label={`همه آگهی‌ها (${toPersianDigits(String(results.totalPosts))})`} onClick={() => handleTabChange("posts")} />
                ) : null}
              </div>
            ) : null}

            {(resultTab === "blended" || resultTab === "installers") ? (
              <div className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
                <h2 className="flex items-center gap-2 text-[15px] font-black text-brand-navy">
                  🔧 نصاب‌ها ({toPersianDigits(String(results.totalInstallers))})
                </h2>
                {shownInstallers.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-slate-200 bg-brand-slate-light/50 p-4 text-center text-[12px] text-slate-500">
                    نصابی مطابق جستجو پیدا نشد.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {shownInstallers.map((installer) => (
                      <SearchInstallerItem
                        key={installer.id}
                        installer={installer}
                        onOpen={setSelectedInstallerId}
                      />
                    ))}
                  </div>
                )}
                {resultTab === "blended" && results.totalInstallers > ALL_MODE_SECTION_LIMIT ? (
                  <SeeAllButton label={`همه نصاب‌ها (${toPersianDigits(String(results.totalInstallers))})`} onClick={() => handleTabChange("installers")} />
                ) : null}
              </div>
            ) : null}

            {(resultTab === "blended" || resultTab === "shops") ? (
              <div className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
                <h2 className="flex items-center gap-2 text-[15px] font-black text-brand-navy">
                  🏪 فروشگاه‌ها ({toPersianDigits(String(results.totalShops))})
                </h2>
                {shownShops.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-slate-200 bg-brand-slate-light/50 p-4 text-center text-[12px] text-slate-500">
                    فروشگاهی مطابق جستجو پیدا نشد.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {shownShops.map((shop) => (
                      <SearchShopItem key={shop.id} shop={shop} onOpen={setSelectedShopId} />
                    ))}
                  </div>
                )}
                {resultTab === "blended" && results.totalShops > ALL_MODE_SECTION_LIMIT ? (
                  <SeeAllButton label={`همه فروشگاه‌ها (${toPersianDigits(String(results.totalShops))})`} onClick={() => handleTabChange("shops")} />
                ) : null}
              </div>
            ) : null}

            {/* ── محصولات مطابق جستجو — بیلد 022 (بازار باسلامی) ── */}
            {(resultTab === "blended" || resultTab === "products") ? (
              <div className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
                <h2 className="flex items-center gap-2 text-[15px] font-black text-brand-navy">
                  🛍️ محصولات ({toPersianDigits(String(results.totalProducts))})
                </h2>
                {shownProducts.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-slate-200 bg-brand-slate-light/50 p-4 text-center text-[12px] text-slate-500">
                    محصولی مطابق جستجو پیدا نشد.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                    {shownProducts.map((product) => (
                      <ProductCard
                        key={product.id}
                        product={product}
                        showShop={{ name: product.shopName }}
                        boostBadge={boostedProductIds.includes(product.id)}
                        onClick={() => openProductFromSearch(product)}
                      />
                    ))}
                  </div>
                )}
                {resultTab === "blended" && results.totalProducts > ALL_MODE_SECTION_LIMIT ? (
                  <SeeAllButton label={`همه محصولات (${toPersianDigits(String(results.totalProducts))})`} onClick={() => handleTabChange("products")} />
                ) : null}
              </div>
            ) : null}
          </>
        )
      ) : null}

      {/* پروفایل عمومی نصاب — مودال بیلد ۰۱۳ */}
      <InstallerProfileModal
        installerId={selectedInstallerId}
        onClose={() => setSelectedInstallerId(null)}
        favoriteIds={favoriteIds}
        onFavoritesChanged={onFavoritesChanged}
        onOrderCreated={onOrderCreated}
      />

      {/* پروفایل عمومی سبک فروشگاه — بیلد ۰۱۹ */}
      <ShopProfileModal
        shopId={selectedShopId}
        onClose={() => setSelectedShopId(null)}
        onOpenShop={(shopId) => setSelectedShopId(shopId)}
      />

      {/* جزئیات آگهی مشتری — بیلد 020 (کشف پنل مشتری → نقش customer) */}
      <PostDetailModal
        postId={selectedPostId}
        viewerRole="customer"
        onClose={() => setSelectedPostId(null)}
        onEdit={() => undefined}
        onChanged={() => undefined}
      />
    </section>
  );
}

/* ─────────── اجزای کوچک ─────────── */

function SeeAllButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-2xl border border-brand-teal/40 bg-brand-teal-light/60 text-[12.5px] font-extrabold text-brand-teal-dark transition-colors hover:bg-brand-teal-light"
    >
      {label}
      <ChevronLeft className="size-4" aria-hidden="true" />
    </button>
  );
}

function CategoryChip({
  active,
  label,
  icon,
  onClick,
}: {
  active: boolean;
  label: string;
  icon: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[12px] font-extrabold transition-colors",
        active
          ? "border-brand-teal bg-brand-teal text-white shadow-sm"
          : "border-slate-200 bg-white text-slate-600 hover:border-brand-teal/40 hover:text-brand-teal-dark",
      )}
    >
      <span aria-hidden="true">{icon}</span>
      {label}
    </button>
  );
}

/** کارت فشرده نصاب در نتایج جستجو — با کاور اولین نمونه‌کار */
function SearchInstallerItem({
  installer,
  onOpen,
}: {
  installer: SearchApiResponse["installers"][number];
  onOpen: (installerId: string) => void;
}) {
  const tradeLabels = [
    installer.mainTrade ? `${getTradeEmoji(installer.mainTrade)} ${getTradeLabel(installer.mainTrade)}` : null,
    ...installer.secondaryTrades.map((trade) => getTradeLabel(trade)),
  ].filter(Boolean);

  return (
    <button
      type="button"
      onClick={() => onOpen(installer.id)}
      aria-label={`پروفایل عمومی ${installer.name}`}
      className="group flex w-full gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 text-right shadow-sm transition-all hover:border-brand-teal/40 hover:shadow-md"
    >
      {/* کاور اولین نمونه‌کار — یا جای‌نگهدار شغل */}
      <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-brand-slate-light text-brand-teal">
        {installer.portfolioCoverUrl ? (
          <img src={installer.portfolioCoverUrl} alt={`نمونه‌کار ${installer.name}`} className="size-14 rounded-2xl object-cover" />
        ) : (
          <span className="text-xl" aria-hidden="true">
            {installer.mainTrade ? getTradeEmoji(installer.mainTrade) : "👷"}
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1 space-y-1">
        <span className="flex items-center gap-1.5">
          <span className="min-w-0 truncate text-[13.5px] font-black text-brand-navy">{installer.name}</span>
          {installer.collateralVerified ? <CollateralBadge className="px-2 py-0.5 text-[10px]" /> : null}
        </span>
        <span className="block truncate text-[11px] font-bold text-slate-500">
          {tradeLabels.join("، ")}
        </span>
        <StarRating rating={installer.rating} ratingCount={installer.ratingCount} size="sm" />
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10.5px] font-bold text-slate-500">
          <span>{toPersianDigits(installer.completedJobs)} نصب موفق</span>
          <span>⏳ {toPersianDigits(installer.membershipDays)} روز</span>
          {installer.affiliatedShopName ? (
            <AffiliatedShopBadge shopName={installer.affiliatedShopName} className="px-2 py-0.5 text-[10px]" />
          ) : null}
        </span>
      </span>
    </button>
  );
}

/** کارت فشرده فروشگاه در نتایج جستجو */
function SearchShopItem({
  shop,
  onOpen,
}: {
  shop: SearchApiResponse["shops"][number];
  onOpen: (shopId: string) => void;
}) {
  const category = getShopCategory(shop.categoryCode);
  return (
    <button
      type="button"
      onClick={() => onOpen(shop.id)}
      aria-label={`پروفایل فروشگاه ${shop.name}`}
      className="group flex w-full gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 text-right shadow-sm transition-all hover:border-brand-teal/40 hover:shadow-md"
    >
      <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-brand-slate-light text-brand-teal">
        {shop.logoUrl ? (
          <img src={shop.logoUrl} alt={`لوگوی ${shop.name}`} className="size-14 rounded-2xl object-cover" />
        ) : category ? (
          <span className="text-xl" aria-hidden="true">{category.icon}</span>
        ) : (
          <Store className="size-6" aria-hidden="true" />
        )}
      </span>
      <span className="min-w-0 flex-1 space-y-1">
        <span className="block truncate text-[13.5px] font-black text-brand-navy">{shop.name}</span>
        <span className="flex flex-wrap gap-1.5">
          <span className="rounded-full bg-brand-slate-light px-2 py-0.5 text-[10.5px] font-extrabold text-slate-600">
            {category ? `${category.icon} ${category.title}` : shop.categoryTitle}
          </span>
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-extrabold text-emerald-700">
            {toPersianDigits(shop.affiliatedInstallersCount)} نصاب وابسته
          </span>
        </span>
        {shop.description ? (
          <span className="block truncate text-[11px] leading-5 text-slate-500">{shop.description}</span>
        ) : null}
        <span className="block text-[10.5px] font-bold text-slate-400">
          ⏳ {toPersianDigits(shop.membershipDays)} روز در نیروکار
          {shop.productCount > 0
            ? ` — 🛍️ ${toPersianDigits(shop.productCount)} محصول`
            : " — هنوز محصولی ثبت نکرده"}
        </span>
      </span>
    </button>
  );
}
