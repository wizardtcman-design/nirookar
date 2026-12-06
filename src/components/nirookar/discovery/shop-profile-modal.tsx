"use client";

import { Award, ChevronLeft, ChevronRight, Clock3, Loader2, Lock, Search, Store, Users, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { getShopCategory } from "@shared/shop-categories";
import {
  discountValueText,
  PUBLIC_PRODUCT_SORTS,
  PUBLIC_PRODUCT_SORT_FA,
  type PublicProductSort,
} from "@shared/shop-products";
import { toPersianDigits } from "@shared/installer-catalog";
import { StartChatButton } from "@/components/nirookar/chat/chat-conversation";
import { ProductCard } from "@/components/nirookar/market/product-card";
import { RatingsPanel } from "@/components/nirookar/ratings/ratings-display";
import { cn } from "@/lib/utils";
import { fetchShopProducts, type ShopProductsData } from "@/services/market-api";
import type { ShopPublicProfile, ShopPublicProfileResponse } from "@/types/search";

/**
 * پروفایل عمومی فروشگاه (نسخه سبک) — بیلد ۰۱۹ + ویترین محصولات واقعی بیلد ۰۲۲.
 *
 * - هدر گرادیان سرمه‌ای با لوگو، نام، chip دسته و «⏳ X روز در نیروکار»
 * - «🏪 نصاب‌های وابسته»: مینی‌کارت‌های افقی از نصاب‌های APPROVED
 * - «🛍️ محصولات فروشگاه»: بخش واقعی بیلد ۰۲۲ — محصول شاخص + گرید کامل با
 *   جستجوی داخلی، چیپ دسته، مرتب‌سازی پنج‌گانه و صفحه‌بندی (سبک باسلام)
 * - «🏬 فروشگاه‌های مرتبط»: از نگاشت مکمل هسته مشترک (بیلد ۰۱۸)
 * - باکس قفل تماس: شماره تماس پس از ثبت سفارش باز می‌شود + دکمه چت بیلد ۰۱۸
 *
 * ⚠️ قانون ضد تبانی: این صفحه هرگز شماره تماس، آدرس و شبا ندارد.
 */

interface ShopProfileModalProps {
  shopId: string | null;
  onClose: () => void;
  /** کلیک روی فروشگاه مرتبط — باز کردن پروفایل همان فروشگاه */
  onOpenShop?: (shopId: string) => void;
}

export function ShopProfileModal({ shopId, onClose, onOpenShop }: ShopProfileModalProps) {
  const [profile, setProfile] = useState<ShopPublicProfile | null>(null);
  const [relatedShops, setRelatedShops] = useState<ShopPublicProfileResponse["relatedShops"]>([]);
  /* بیلد ۰۲۲ — ویترین محصولات واقعی از همان پاسخ پروفایل */
  const [productsTotal, setProductsTotal] = useState(0);
  const [featuredProducts, setFeaturedProducts] = useState<ShopPublicProfileResponse["featuredProducts"]>([]);
  const [inventoryBadge, setInventoryBadge] = useState(false);
  const [activeDiscounts, setActiveDiscounts] = useState<ShopPublicProfileResponse["activeDiscounts"]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!shopId) return;
    let cancelled = false;
    const load = async (): Promise<void> => {
      // بیلد ۰۱۹ — همه resetها داخل زنجیره async تا setState همگام در effect انجام نشود
      await Promise.resolve();
      if (cancelled) return;
      setLoading(true);
      setError(null);
      setProfile(null);
      setRelatedShops([]);
      setProductsTotal(0);
      setFeaturedProducts([]);
      setActiveDiscounts([]);
      try {
        const response = await fetch(`/api/shops/${shopId}`, { credentials: "same-origin" });
        const data = (await response.json()) as ShopPublicProfileResponse & { error?: string };
        if (cancelled) return;
        if (!response.ok || !data.ok) throw new Error(data.error ?? "خطا در دریافت پروفایل فروشگاه");
        setProfile(data.shop);
        setRelatedShops(data.relatedShops);
        setProductsTotal(data.productsTotal ?? 0);
        setFeaturedProducts(data.featuredProducts ?? []);
        setInventoryBadge(Boolean(data.inventoryBadge));
        setActiveDiscounts(data.activeDiscounts ?? []);
      } catch (loadError: unknown) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "خطا در دریافت پروفایل فروشگاه");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [shopId]);

  if (!shopId) return null;

  const category = profile ? getShopCategory(profile.categoryCode) : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="پروفایل عمومی فروشگاه"
      className="fixed inset-0 z-50 flex items-end justify-center bg-brand-navy/40 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="scrollbar-thin max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
        onClick={(event) => event.stopPropagation()}
      >
        {loading ? (
          <div className="flex h-64 items-center justify-center" aria-busy="true" aria-label="در حال بارگذاری پروفایل فروشگاه">
            <Loader2 className="size-7 animate-spin text-brand-teal" aria-hidden="true" />
          </div>
        ) : error ? (
          <div role="alert" className="flex flex-col items-center gap-3 p-8 text-center">
            <p className="text-sm font-bold text-rose-700">{error}</p>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-slate-200 px-4 text-[12.5px] font-extrabold text-slate-600"
            >
              بستن
            </button>
          </div>
        ) : profile ? (
          <>
            {/* ── هدر گرادیان سرمه‌ای ── */}
            <div className="relative rounded-t-3xl bg-gradient-to-bl from-brand-navy via-brand-navy to-slate-700 p-5 text-white">
              <button
                type="button"
                onClick={onClose}
                aria-label="بستن پروفایل فروشگاه"
                className="absolute left-4 top-4 flex size-9 items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
              <div className="flex items-center gap-3.5">
                <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white/10">
                  {profile.logoUrl ? (
                    <img src={profile.logoUrl} alt={`لوگوی ${profile.name}`} className="size-16 rounded-2xl object-cover" />
                  ) : (
                    <Store className="size-8 text-white/80" aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-lg font-black">{profile.name}</h2>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {category ? (
                      <span className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-extrabold">
                        {category.icon} {category.title}
                      </span>
                    ) : (
                      <span className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-extrabold">
                        🏪 {profile.categoryTitle}
                      </span>
                    )}
                    <span className="flex items-center gap-1 text-[11.5px] font-bold text-white/85">
                      <Clock3 className="size-3.5" aria-hidden="true" />
                      ⏳ {toPersianDigits(profile.membershipDays)} روز در نیروکار
                    </span>
                    {/* بیلد 024 — بج اختیاری «📦 موجودی به‌روز» فقط وقتی انبار فروشگاه روشن است */}
                    {inventoryBadge ? (
                      <span className="flex items-center gap-1 rounded-full border border-white/30 bg-white/10 px-2.5 py-1 text-[10.5px] font-black text-white">
                        📦 موجودی به‌روز
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
              {profile.bio ? (
                <p className="mt-3 text-[12.5px] leading-6 text-white/85">{profile.bio}</p>
              ) : null}
            </div>

            <div className="space-y-4 p-4 sm:p-5">
              {/* ── نصاب‌های وابسته ── */}
              <section aria-label="نصاب‌های وابسته فروشگاه" className="space-y-2.5">
                <h3 className="flex items-center gap-1.5 text-[13.5px] font-black text-brand-navy">
                  <Users className="size-4 text-brand-teal" aria-hidden="true" />
                  نصاب‌های وابسته ({toPersianDigits(profile.installersCount)})
                </h3>
                {profile.affiliatedInstallers.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-slate-200 bg-brand-slate-light/50 p-3.5 text-center text-[12px] text-slate-500">
                    هنوز نصابی به این فروشگاه متصل نشده است.
                  </p>
                ) : (
                  <div className="scrollbar-thin flex gap-2.5 overflow-x-auto pb-1.5">
                    {profile.affiliatedInstallers.map((installer) => (
                      <div
                        key={installer.id}
                        className="w-44 shrink-0 rounded-2xl border border-slate-200/80 bg-white p-3.5 text-right shadow-sm"
                      >
                        <p className="truncate text-[13px] font-black text-brand-navy">{installer.name}</p>
                        <p className="mt-0.5 truncate text-[11px] text-slate-500">
                          {installer.mainTradeLabel ?? "نصاب نیروکار"}
                        </p>
                        <div className="mt-1.5 flex items-center gap-1 text-[11px] font-bold text-amber-600">
                          ★ {toPersianDigits(installer.rating.toFixed(1))}
                          <span className="text-slate-400">({toPersianDigits(installer.completedJobs)} نصب)</span>
                        </div>
                        {installer.collateralVerified ? (
                          <div className="mt-1.5 flex items-center gap-1 text-[10.5px] font-extrabold text-emerald-700">
                            <Award className="size-3.5" aria-hidden="true" />
                            🛡️ دارای سفته
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* ── محصولات فروشگاه — ویترین واقعی بیلد ۰۲۲ (دستور مالک، بخش ۶) ── */}
              <ShopProductsSection
                shopUserId={profile.userId}
                productsTotal={productsTotal}
                featuredProducts={featuredProducts}
                activeDiscounts={activeDiscounts}
                onClose={onClose}
              />

              {/* ── فروشگاه‌های مرتبط ── */}
              <section aria-label="فروشگاه‌های مرتبط" className="space-y-2.5">
                <h3 className="flex items-center gap-1.5 text-[13.5px] font-black text-brand-navy">
                  <span aria-hidden="true">🏬</span>
                  فروشگاه‌های مرتبط
                </h3>
                {relatedShops.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-slate-200 bg-brand-slate-light/50 p-3.5 text-center text-[12px] text-slate-500">
                    فروشگاه مرتبطی برای این دسته ثبت نشده است.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {relatedShops.map((shop) => {
                      const relatedCategory = getShopCategory(shop.categoryCode);
                      return (
                        <button
                          key={shop.id}
                          type="button"
                          onClick={() => onOpenShop?.(shop.id)}
                          className={cn(
                            "flex items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-white p-3 text-right shadow-sm",
                            "transition-all hover:border-brand-teal/40 hover:shadow-md",
                          )}
                          aria-label={`پروفایل فروشگاه ${shop.name}`}
                        >
                          <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-brand-slate-light text-brand-teal">
                            {shop.logoUrl ? (
                                        <img src={shop.logoUrl} alt={`لوگوی ${shop.name}`} className="size-10 rounded-xl object-cover" />
                            ) : relatedCategory ? (
                              <span className="text-lg" aria-hidden="true">{relatedCategory.icon}</span>
                            ) : (
                              <Store className="size-5" aria-hidden="true" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[12.5px] font-black text-brand-navy">{shop.name}</span>
                            <span className="block truncate text-[10.5px] text-slate-500">
                              {relatedCategory ? `${relatedCategory.icon} ${relatedCategory.title}` : shop.categoryTitle}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* ── باکس قفل تماس + چت امن (قانون ضد زد و بند) ── */}
              <section
                aria-label="ارتباط با فروشگاه"
                className="space-y-2.5 rounded-2xl border border-amber-200 bg-amber-50/70 p-4"
              >
                <p className="flex items-center gap-1.5 text-[12.5px] font-black text-amber-800">
                  <Lock className="size-4 shrink-0" aria-hidden="true" />
                  🔒 شماره تماس فروشگاه پس از ثبت سفارش در دسترس قرار می‌گیرد
                </p>
                <p className="text-[11.5px] leading-5 text-amber-700">
                  برای جلوگیری از معاملات خارج از سامانه، داده تماسی قفل است؛ گفتگوی امن با پلیس ضد تبانی همین حالا فعال است.
                </p>
                <StartChatButton peerRole="SHOP" peerId={profile.userId ?? profile.id} peerName={profile.name} />
              </section>
              {/* بیلد 025 — امتیاز چندمعیاره فروشگاه */}
              <RatingsPanel targetType="SHOP" targetId={profile.userId ?? profile.id} compact={false} />
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}

/* ─────────── بخش محصولات فروشگاه — بیلد ۰۲۲ ─────────── */

/** اندازه صفحه ویترین محصولات فروشگاه */
const SHOP_PRODUCTS_PAGE_SIZE = 8;

interface ShopProductsSectionProps {
  /** userId مالک فروشگاه — endpoint عمومی محصولات */
  shopUserId: string;
  productsTotal: number;
  featuredProducts: ShopPublicProfileResponse["featuredProducts"];
  activeDiscounts: ShopPublicProfileResponse["activeDiscounts"];
  onClose: () => void;
}

/**
 * ویترین کامل محصولات فروشگاه داخل پروفایل — جستجوی داخلی، چیپ دسته،
 * مرتب‌سازی پنج‌گانه (پیشنهادی/ارزان‌ترین/گران‌ترین/جدیدترین/پرفروش‌ترین)،
 * صفحه‌بندی و اسکرول افقی محصولات شاخص.
 */
function ShopProductsSection({ shopUserId, productsTotal, featuredProducts, activeDiscounts, onClose }: ShopProductsSectionProps) {
  const [data, setData] = useState<ShopProductsData | null>(null);
  const [loading, setLoading] = useState(productsTotal > 0);
  const [error, setError] = useState<string | null>(null);

  const [queryInput, setQueryInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState<PublicProductSort>("featured");
  const [page, setPage] = useState(1);

  /* debounce جستجوی داخلی */
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(queryInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  const loadProducts = useCallback(
    async (signalPage: number) => {
      setLoading(true);
      setError(null);
      try {
        const response = await fetchShopProducts(shopUserId, {
          q: debouncedQuery || undefined,
          categoryCode: category,
          sort,
          page: signalPage,
          pageSize: SHOP_PRODUCTS_PAGE_SIZE,
        });
        setData(response);
      } catch (loadError: unknown) {
        setError(loadError instanceof Error ? loadError.message : "خطا در دریافت محصولات فروشگاه");
      } finally {
        setLoading(false);
      }
    },
    [shopUserId, debouncedQuery, category, sort],
  );

  useEffect(() => {
    if (productsTotal <= 0) {
      setLoading(false);
      return;
    }
    void loadProducts(page);
  }, [productsTotal, loadProducts, page]);

  function openProduct(productId: string) {
    /* نمای مستقل محصول — شناسه فروشگاه هم در لینک است (endpoint عمومی به آن نیاز دارد) */
    window.location.hash = `#/products/${encodeURIComponent(shopUserId)}/${encodeURIComponent(productId)}`;
    onClose();
  }

  if (productsTotal === 0) {
    return (
      <section aria-label="محصولات فروشگاه" className="rounded-2xl border border-dashed border-slate-200 bg-brand-slate-light/40 p-4 text-center">
        <p className="text-[13px] font-black text-brand-navy">🛍️ محصولات فروشگاه</p>
        <p className="mt-1.5 text-[12px] leading-6 text-slate-500">این فروشگاه هنوز محصولی ثبت نکرده است.</p>
      </section>
    );
  }

  const total = data?.total ?? productsTotal;
  const maxPage = Math.max(1, Math.ceil(total / SHOP_PRODUCTS_PAGE_SIZE));

  return (
    <section aria-label="محصولات فروشگاه" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[13.5px] font-black text-brand-navy">
          🛍️ محصولات فروشگاه ({toPersianDigits(total)})
        </h3>
        <span className="text-[11px] font-bold text-slate-400">سبد خرید فعال است</span>
      </div>

      {/* چیپ تخفیف‌های فعال */}
      {activeDiscounts.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {activeDiscounts.map((discount) => (
            <span
              key={discount.id}
              className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-extrabold text-emerald-700"
            >
              🎁 تخفیف فعال: {discount.title} ({discountValueText(discount.type, discount.value)})
            </span>
          ))}
        </div>
      ) : null}

      {/* محصولات شاخص — اسکرول افقی */}
      {featuredProducts.length > 0 && !debouncedQuery && category === "all" && sort === "featured" && page === 1 ? (
        <div className="scrollbar-thin flex gap-2 overflow-x-auto pb-1.5">
          {featuredProducts.map((product) => (
            <ProductCard
              key={product.id}
              product={{ ...product, isFeatured: true }}
              onClick={() => openProduct(product.id)}
              className="w-36 shrink-0 sm:w-40"
            />
          ))}
        </div>
      ) : null}

      {/* جستجوی داخلی */}
      <div className="relative">
        <Search
          className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <input
          type="search"
          value={queryInput}
          onChange={(event) => setQueryInput(event.target.value)}
          placeholder="جستجو در محصولات این فروشگاه…"
          aria-label="جستجو در محصولات فروشگاه"
          className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pr-10 text-[13px] font-bold text-brand-navy outline-none transition-colors placeholder:font-normal placeholder:text-slate-400 focus:border-brand-teal"
        />
      </div>

      {/* چیپ دسته‌ها از categoriesUsed واقعی endpoint محصولات */}
      {data && data.categoriesUsed.length > 1 ? (
        <div className="scrollbar-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="دسته‌های محصولات فروشگاه">
          <button
            type="button"
            onClick={() => {
              setCategory("all");
              setPage(1);
            }}
            aria-pressed={category === "all"}
            className={cn(
              "flex min-h-[40px] shrink-0 items-center rounded-full border px-3 text-[11.5px] font-extrabold transition-colors",
              category === "all"
                ? "border-brand-teal bg-brand-teal text-white"
                : "border-slate-200 bg-white text-slate-600 hover:border-brand-teal/40",
            )}
          >
            همه دسته‌ها
          </button>
          {data.categoriesUsed.map((entry) => (
            <button
              key={entry.code}
              type="button"
              onClick={() => {
                setCategory(entry.code);
                setPage(1);
              }}
              aria-pressed={category === entry.code}
              className={cn(
                "flex min-h-[40px] shrink-0 items-center rounded-full border px-3 text-[11.5px] font-extrabold transition-colors",
                category === entry.code
                  ? "border-brand-teal bg-brand-teal text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:border-brand-teal/40",
              )}
            >
              {entry.title}
            </button>
          ))}
        </div>
      ) : null}

      {/* مرتب‌سازی پنج‌گانه */}
      <div className="flex items-center gap-2">
        <label htmlFor="shop-products-sort" className="text-[11.5px] font-extrabold text-slate-500">
          مرتب‌سازی:
        </label>
        <select
          id="shop-products-sort"
          value={sort}
          onChange={(event) => {
            setSort(event.target.value as PublicProductSort);
            setPage(1);
          }}
          className="min-h-[40px] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-[12px] font-extrabold text-brand-navy outline-none focus:border-brand-teal"
        >
          {PUBLIC_PRODUCT_SORTS.map((sortId) => (
            <option key={sortId} value={sortId}>
              {PUBLIC_PRODUCT_SORT_FA[sortId]}
            </option>
          ))}
        </select>
      </div>

      {/* گرید محصولات */}
      {loading ? (
        <div aria-busy="true" aria-label="در حال دریافت محصولات" className="flex h-36 items-center justify-center rounded-2xl border border-slate-200/80 bg-white">
          <Loader2 className="size-5 animate-spin text-brand-teal" aria-hidden="true" />
        </div>
      ) : error ? (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-[12.5px] font-bold text-rose-800">
          {error}
        </div>
      ) : !data || data.products.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-200 bg-brand-slate-light/50 p-4 text-center text-[12px] text-slate-500">
          محصولی مطابق این فیلترها پیدا نشد.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {data.products.map((product) => (
            <ProductCard key={product.id} product={product} onClick={() => openProduct(product.id)} />
          ))}
        </div>
      )}

      {/* صفحه‌بندی */}
      {maxPage > 1 && !loading && !error ? (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setPage((previous) => Math.max(1, previous - 1))}
            disabled={page <= 1}
            className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white text-[12.5px] font-extrabold text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-40"
          >
            <ChevronRight className="size-4" aria-hidden="true" />
            قبلی
          </button>
          <span className="shrink-0 text-[11.5px] font-bold text-slate-500">
            صفحه {toPersianDigits(page)} از {toPersianDigits(maxPage)}
          </span>
          <button
            type="button"
            onClick={() => setPage((previous) => Math.min(maxPage, previous + 1))}
            disabled={page >= maxPage}
            className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-2xl border border-brand-teal/40 bg-brand-teal-light/60 text-[12.5px] font-extrabold text-brand-teal-dark transition-colors hover:bg-brand-teal-light disabled:opacity-40"
          >
            بعدی
            <ChevronLeft className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </section>
  );
}
