"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, Loader2, MapPin, RefreshCw, Search, Sparkles, Store, Truck, X } from "lucide-react";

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
import {
  SEARCH_SORT_OPTIONS,
  type SearchApiResponse,
  type SearchRecommendationsResponse,
  type SearchSortId,
  type SearchTypeId,
} from "@/types/search";
import { cn } from "@/lib/utils";

/**
 * تب «🔍 کشف و جستجو» پنل مشتری — بیلد ۰۱۹ (دستور مالک، بخش ۳).
 *
 * - نوار جستجوی بزرگ با debounce ۳۰۰ms از /api/search
 * - نوار سه‌دکمه فیلتر: همه / نصاب‌ها / فروشگاه‌ها
 * - چیپ‌های پویا: شغل از TRADES_REGISTRY، دسته فروشگاه از SHOP_CATEGORIES_REGISTRY
 *   (صفر هاردکد — فعال‌شدن شغل/دسته جدید در رجیستری بلافاصله اینجا ظاهر می‌شود)
 * - بخش «🏪 فروشگاه‌های مکمل این خدمت» با انتخاب هر شغل (از /api/search/recommendations)
 * - مرتب‌سازی پنج‌گانه + حالت برگزیده بدون کوئری + empty state با پیشنهاد FTS5
 * - کلیک نصاب → پروفایل عمومی (بیلد ۰۱۳)؛ کلیک فروشگاه → پروفایل سبک فروشگاه
 *
 * همه اعداد نمایشی (تعداد برگزیده‌ها، سقف نتایج) از تنظیمات ادمین می‌آید.
 */

interface SearchDiscoveryTabProps {
  /** باز کردن ویزارد سفارش وانت بار (کارت ویژه در حالت برگزیده) */
  onOrderVanetbar?: () => void;
  favoriteIds: ReadonlySet<string>;
  onFavoritesChanged: () => void;
  /** فراخوانی پس از ثبت سفارش از پروفایل عمومی نصاب */
  onOrderCreated?: () => void;
}

interface DiscoveryConfig {
  showVanetbarCard: boolean;
  featuredCount: number;
  maxPageSize: number;
  emptyQuerySuggestion: boolean;
}

/** حداکثر آیتم هر سکشن در حالت «همه» — دستور مالک: ۶ آیتم */
const ALL_MODE_SECTION_LIMIT = 6;

export function SearchDiscoveryTab({
  onOrderVanetbar,
  favoriteIds,
  onFavoritesChanged,
  onOrderCreated,
}: SearchDiscoveryTabProps) {
  const [queryInput, setQueryInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [filterType, setFilterType] = useState<SearchTypeId>("all");
  const [activeCategory, setActiveCategory] = useState("all");
  const [sort, setSort] = useState<SearchSortId>("relevance");

  const [results, setResults] = useState<SearchApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [recommendations, setRecommendations] = useState<SearchRecommendationsResponse | null>(null);
  const [recsLoading, setRecsLoading] = useState(false);

  const [config, setConfig] = useState<DiscoveryConfig | null>(null);

  const [selectedInstallerId, setSelectedInstallerId] = useState<string | null>(null);
  const [selectedShopId, setSelectedShopId] = useState<string | null>(null);

  const requestSeq = useRef(0);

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
        params.set("type", filterType);
        if (activeCategory !== "all") params.set("categoryCode", activeCategory);
        params.set("sort", debouncedQuery ? sort : sort === "relevance" ? "rating" : sort);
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
    [debouncedQuery, filterType, activeCategory, sort],
  );

  useEffect(() => {
    const seq = ++requestSeq.current;
    void fetchResults(seq);
  }, [fetchResults]);

  /* پیشنهادهای فروشگاه مکمل — با انتخاب هر شغل (فیلتر همه یا نصاب‌ها) */
  useEffect(() => {
    if (filterType === "shops") {
      setRecommendations(null);
      return;
    }
    if (activeCategory === "all") {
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
  }, [filterType, activeCategory]);

  /* تغییر فیلتر نوع → ریست دسته به «همه» */
  function handleFilterChange(next: SearchTypeId) {
    setFilterType(next);
    setActiveCategory("all");
  }

  function applySuggestion(suggestion: string) {
    setQueryInput(suggestion);
  }

  const isFeatured = !debouncedQuery;
  const featuredCount = config?.featuredCount ?? 6;
  const showVanetbarCard = config?.showVanetbarCard ?? true;

  /* برش سکشن‌ها در حالت «همه» — حداکثر ۶ آیتم + دکمه «همه ...» */
  const shownInstallers = useMemo(() => {
    if (!results) return [];
    if (filterType === "shops") return [];
    if (filterType === "all" && results.mode === "search") {
      return results.installers.slice(0, ALL_MODE_SECTION_LIMIT);
    }
    return results.installers;
  }, [results, filterType]);

  const shownShops = useMemo(() => {
    if (!results) return [];
    if (filterType === "installers") return [];
    if (filterType === "all" && results.mode === "search") {
      return results.shops.slice(0, ALL_MODE_SECTION_LIMIT);
    }
    return results.shops;
  }, [results, filterType]);

  const hasAnyResult = results ? results.installers.length > 0 || results.shops.length > 0 : false;
  const isFilterMode = (mode: SearchTypeId) => filterType === mode;

  return (
    <section aria-label="کشف و جستجوی خدمات و فروشگاه‌ها" className="space-y-4">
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
          placeholder="دنبال چه خدمت یا فروشگاهی هستید؟ (مثلاً کناف، پرده، مصالح…)"
          aria-label="جستجو در خدمات، نصاب‌ها و فروشگاه‌ها"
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

      {/* ── نوار سه‌دکمه فیلتر ── */}
      <div className="grid grid-cols-3 gap-2" role="group" aria-label="فیلتر نوع نتیجه">
        {(
          [
            { id: "all", label: "همه" },
            { id: "installers", label: "نصاب‌ها" },
            { id: "shops", label: "فروشگاه‌ها" },
          ] as const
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
            <button
              key={filter.id}
              type="button"
              onClick={() => handleFilterChange(filter.id)}
              aria-pressed={active}
              className={cn(
                "flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-2xl border px-3 text-[12.5px] font-extrabold transition-colors",
                active
                  ? "border-brand-teal bg-brand-teal text-white shadow-sm"
                  : "border-slate-200 bg-white text-slate-500 hover:border-brand-teal/40 hover:text-brand-teal-dark",
              )}
            >
              <span>{filter.label}</span>
              {count !== null ? (
                <span className={cn("text-[10px] font-bold", active ? "text-white/80" : "text-slate-400")}>
                  {toPersianDigits(count)} نتیجه
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* ── نوار دوم: چیپ‌های دسته‌بندی — پویا از رجیستری‌های مشترک ── */}
      <div className="scrollbar-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="دسته‌بندی‌ها">
        {isFilterMode("shops") ? (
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
        ) : (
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
        )}
      </div>

      {/* ── بخش فروشگاه‌های مکمل این خدمت — از نگاشت مشترک بیلد ۰۱۸ ── */}
      {isFilterMode("all") || isFilterMode("installers")
        ? activeCategory !== "all"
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
                          onClick={() => handleFilterChange("shops")}
                          className="rounded-full border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-700 transition-colors hover:bg-emerald-100"
                          aria-label={`مشاهده فروشگاه‌های دسته ${category.title}`}
                        >
                          {category.icon} {category.title}
                          {category.realShopCount > 0 ? (
                            <span className="mr-1 text-[10px] text-emerald-500">
                              ({toPersianDigits(category.realShopCount)} فروشگاه)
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

      {/* ── نوار سوم: مرتب‌سازی ── */}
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

            {/* بهترین نصاب‌ها */}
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
                  {results.installers.map((installer) => (
                    <SearchInstallerItem
                      key={installer.id}
                      installer={installer}
                      onOpen={setSelectedInstallerId}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* فروشگاه‌های جدید */}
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
                  {results.shops.slice(0, featuredCount).map((shop) => (
                    <SearchShopItem key={shop.id} shop={shop} onOpen={setSelectedShopId} />
                  ))}
                </div>
              )}
            </div>
          </>
        ) : !hasAnyResult ? (
          /* ── Empty state با پیشنهاد صادقانه از تطابق نرم FTS5 ── */
          <div className="rounded-3xl border border-dashed border-slate-300 bg-brand-slate-light/40 p-6 text-center">
            <p className="text-[14px] font-black text-brand-navy">
              چیزی مطابق با «{debouncedQuery}» پیدا نشد.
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
            {/* ── نتایج جستجو ── */}
            {isFilterMode("all") || isFilterMode("installers") ? (
              <div className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
                <h2 className="flex items-center gap-2 text-[15px] font-black text-brand-navy">
                  نصاب‌ها ({toPersianDigits(results.totalInstallers)})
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
                {isFilterMode("all") && results.totalInstallers > ALL_MODE_SECTION_LIMIT ? (
                  <button
                    type="button"
                    onClick={() => handleFilterChange("installers")}
                    className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-2xl border border-brand-teal/40 bg-brand-teal-light/60 text-[12.5px] font-extrabold text-brand-teal-dark transition-colors hover:bg-brand-teal-light"
                  >
                    همه نصاب‌ها ({toPersianDigits(results.totalInstallers)})
                    <ChevronLeft className="size-4" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            ) : null}

            {isFilterMode("all") || isFilterMode("shops") ? (
              <div className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
                <h2 className="flex items-center gap-2 text-[15px] font-black text-brand-navy">
                  فروشگاه‌ها ({toPersianDigits(results.totalShops)})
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
                {isFilterMode("all") && results.totalShops > ALL_MODE_SECTION_LIMIT ? (
                  <button
                    type="button"
                    onClick={() => handleFilterChange("shops")}
                    className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-2xl border border-brand-teal/40 bg-brand-teal-light/60 text-[12.5px] font-extrabold text-brand-teal-dark transition-colors hover:bg-brand-teal-light"
                  >
                    همه فروشگاه‌ها ({toPersianDigits(results.totalShops)})
                    <ChevronLeft className="size-4" aria-hidden="true" />
                  </button>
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
    </section>
  );
}

/* ─────────── اجزای کوچک ─────────── */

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
          {shop.productCount === 0 ? " — 🛍️ محصولات: بیلد ۰۲۰" : ""}
        </span>
      </span>
    </button>
  );
}
