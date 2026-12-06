"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, Megaphone, Search, Sparkles, Store, Truck } from "lucide-react";

import { toPersianDigits } from "@shared/installer-catalog";
import { BannerSlideshow, BannerSlideshowSkeleton, SectionSkeleton } from "@/components/nirookar/discovery/banner-slideshow";
import { AdSlider, buildIntroduceSlide, type AdSlide } from "@/components/nirookar/ads/ads-slider";
import { CustomerPostItemCard, CustomerPostCardSkeleton } from "@/components/nirookar/posts/customer-post-card";
import { AffiliatedShopBadge, CollateralBadge, StarRating } from "@/components/nirookar/showcase/installer-badges";
import type { CustomerHomeResponse, CustomerPostCard } from "@/types/customer-posts";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";

/**
 * تب «🏠 خانه» پنل مشتری — بازطراحی Rich Home — بیلد 020 (دستور مالک، بخش ۴).
 *
 * Layout بالاپایین طبق دستور:
 *   [Hero گرادیان سرمه‌ای-فیروزه‌ای: سلام + نوار جستجو]
 *   [اسلایدشو تبلیغات]
 *   [chips دسته‌بندی → صفحه کشف با فیلتر]
 *   [🏆 برترین نصاب‌ها]
 *   [کارت وانت بار — گرادیان نارنجی-کهربایی، بالای فروشگاه‌های منتخب]
 *   [🏪 فروشگاه‌های منتخب]
 *   [📢 آگهی‌های مشتریان + ثبت آگهی]
 * همه سکشن‌ها از GET /api/customer/home با اسکلتون shimmer.
 */

interface RichHomeTabProps {
  /** جستجو → تب کشف با متن پرشده */
  onSearch: (query: string) => void;
  /** انتخاب chip دسته → تب کشف با فیلتر */
  onCategorySelect: (categoryCode: string) => void;
  onOpenInstaller: (installerId: string) => void;
  onOpenShop: (shopId: string) => void;
  onOpenPost: (postId: string) => void;
  onOrderVanetbar: () => void;
  /** رفتن به تب آگهی‌ها */
  onSeeAllPosts: () => void;
  /** رفتن به تب کشف */
  onSeeAllDiscover: () => void;
  /** رفتن به تب ویترین */
  onSeeAllInstallers: () => void;
  onSeeAllShops: () => void;
}

interface InstallerCard {
  id: string;
  name: string;
  mainTrade: string | null;
  rating: number;
  ratingCount: number;
  completedJobs: number;
  collateralVerified: boolean;
  affiliatedShopName: string | null;
  portfolioCoverUrl: string | null;
}

interface ShopCard {
  id: string;
  name: string;
  categoryCode: string;
  categoryTitle: string;
  description: string;
  logoUrl: string | null;
  affiliatedInstallersCount: number;
}

export function RichHomeTab({
  onSearch,
  onCategorySelect,
  onOpenInstaller,
  onOpenShop,
  onOpenPost,
  onOrderVanetbar,
  onSeeAllPosts,
  onSeeAllDiscover,
  onSeeAllInstallers,
  onSeeAllShops,
}: RichHomeTabProps) {
  const [home, setHome] = useState<CustomerHomeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [queryInput, setQueryInput] = useState("");

  /* ── بیلد 028 — اسلایدر تبلیغات از AdCampaign با fallback بنر legacy (S2) ── */
  const { user, adminRole } = useAuth();
  const isAdminUser = Boolean(adminRole);
  const [adSlides, setAdSlides] = useState<AdSlide[] | null>(null);
  const [adAutoplay, setAdAutoplay] = useState(5);
  const [adAspectRatio, setAdAspectRatio] = useState("16:9");
  const deviceIdRef = useRef<string>("");

  const loadHome = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/customer/home", { credentials: "same-origin" });
      const data = (await response.json()) as CustomerHomeResponse & { error?: string };
      if (!response.ok || !data.ok) throw new Error(data.error ?? "خطا در دریافت خانه");
      setHome(data);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "خطا در دریافت خانه");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHome();
  }, [loadHome]);

  /* بیلد 028 — بارگیری اسلایدهای تبلیغات + deviceId آنونیم پایدار سشن */
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem("nirookar_device_id");
      deviceIdRef.current = stored ?? Math.random().toString(36).slice(2) + Date.now().toString(36);
      if (!stored) window.localStorage.setItem("nirookar_device_id", deviceIdRef.current);
    } catch {
      deviceIdRef.current = Math.random().toString(36).slice(2);
    }
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(`/api/ads/home-slider?deviceId=${encodeURIComponent(deviceIdRef.current)}`, {
          credentials: "same-origin",
        });
        const data = (await response.json()) as {
          ok?: boolean;
          slides?: AdSlide[];
          autoplaySeconds?: number;
          aspectRatio?: string;
        };
        if (cancelled) return;
        if (data.ok && Array.isArray(data.slides)) {
          const slides: AdSlide[] = [];
          /* جایگاه خالی روز → اسلاید پیشنهادی «کسب‌وکار خود را معرفی کنید» (S2) */
          for (const slide of data.slides) {
            if (slide.kind === "INTRODUCE" && !slide.imageUrl) {
              slides.push(buildIntroduceSlide());
            } else {
              slides.push(slide);
            }
          }
          setAdSlides(slides);
          setAdAutoplay(Math.round(Number(data.autoplaySeconds ?? 5)));
          setAdAspectRatio(String(data.aspectRatio ?? "16:9"));
        }
      } catch {
        /* اسلایدر تبلیغات همیشه بی‌صدا خطا می‌خورد — fallback به بنر legacy در رندر */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function handleSubmitSearch() {
    const query = queryInput.trim();
    /* نوار جستجوی خانه — خالی هم به کشف می‌برد (کشف همه‌چیز) */
    onSearch(query);
  }

  if (loading) {
    return (
      <section aria-label="خانه مشتری" aria-busy="true" className="space-y-5">
        {/* اسکلتون hero */}
        <div className="space-y-3 rounded-3xl bg-slate-100 p-6">
          <div className="shimmer h-6 w-1/2 rounded-full" />
          <div className="shimmer h-12 w-full rounded-2xl" />
        </div>
        <BannerSlideshowSkeleton />
        <div className="flex gap-2 overflow-hidden">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="shimmer h-9 w-20 shrink-0 rounded-full" />
          ))}
        </div>
        <SectionSkeleton rows={2} />
        <SectionSkeleton rows={2} />
      </section>
    );
  }

  if (error || !home) {
    return (
      <section aria-label="خانه مشتری" className="space-y-3">
        <div role="alert" className="rounded-3xl border border-rose-200 bg-rose-50 p-5 text-[13px] font-bold text-rose-800">
          {error ?? "داده خانه یافت نشد."}
        </div>
        <button
          type="button"
          onClick={() => void loadHome()}
          className="min-h-[44px] rounded-xl border border-rose-300 bg-white px-4 text-[12.5px] font-extrabold text-rose-700"
        >
          تلاش دوباره
        </button>
      </section>
    );
  }

  return (
    <section aria-label="خانه مشتری" className="fade-slide-in space-y-5">
      {/* ── Hero گرادیان سرمه‌ای-فیروزه‌ای ── */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-bl from-brand-navy via-[#1e3a5f] to-brand-teal p-5 pb-8 text-white shadow-md">
        <WaveDecoration />
        <h1 className="text-[17px] font-black">
          سلام، {home.greeting.name} 👋
        </h1>
        <p className="mt-1 text-[12.5px] font-bold text-white/85">امروز چی لازم داری؟</p>
        <div className="relative z-10 mt-3">
          <Search className="pointer-events-none absolute right-3.5 top-1/2 size-4.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            value={queryInput}
            onChange={(event) => setQueryInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") handleSubmitSearch();
            }}
            placeholder="جستجو در خدمات، فروشگاه‌ها و آگهی‌ها…"
            aria-label="جستجو در خدمات، فروشگاه‌ها و آگهی‌ها"
            className="min-h-[48px] w-full rounded-2xl border-0 bg-white pr-11 pl-3 text-[13px] font-bold text-brand-navy shadow-sm outline-none placeholder:font-normal placeholder:text-slate-400"
          />
        </div>
      </div>

      {/* ── اسلایدشو تبلیغات — بیلد 028: ابتدا AdCampaign، سپس fallback بنر legacy ── */}
      {adSlides && adSlides.length > 0 ? (
        <AdSlider
          slides={adSlides}
          autoplaySeconds={adAutoplay}
          aspectRatio={adAspectRatio}
          deviceId={deviceIdRef.current}
          isAdmin={isAdminUser}
          onOpenShop={onOpenShop}
          onOpenInstaller={onOpenInstaller}
          onOpenPost={onOpenPost}
        />
      ) : home.banners.length > 0 ? (
        <BannerSlideshow
          banners={home.banners}
          onOpenShop={onOpenShop}
          onOpenInstaller={onOpenInstaller}
          onOpenPost={onOpenPost}
        />
      ) : null}

      {/* ── chips دسته‌بندی — پویا از رجیستری ── */}
      <div className="scrollbar-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="دسته‌بندی‌های خدمات">
        <CategoryChip active={false} label="همه" icon="✨" onClick={() => onCategorySelect("all")} />
        {home.chipTrades.map((trade) => (
          <CategoryChip
            key={trade.key}
            active={false}
            label={trade.label}
            icon={trade.emoji}
            onClick={() => onCategorySelect(trade.key)}
          />
        ))}
        <CategoryChip active={false} label="بیشتر" icon="➕" onClick={onSeeAllDiscover} />
      </div>

      {/* ── 🏆 برترین نصاب‌ها ── */}
      {home.featuredInstallers.length > 0 ? (
        <div className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-[15px] font-black text-brand-navy">
              <Sparkles className="size-4.5 text-brand-teal" aria-hidden="true" />
              🏆 برترین نصاب‌ها
            </h2>
            <button
              type="button"
              onClick={onSeeAllInstallers}
              className="flex min-h-[36px] items-center gap-1 rounded-full border border-brand-teal/40 bg-brand-teal-light/60 px-3 text-[11.5px] font-extrabold text-brand-teal-dark"
            >
              مشاهده همه
              <ChevronLeft className="size-3.5" aria-hidden="true" />
            </button>
          </div>
          {/* دسکتاپ grid — موبایل اسکرول افقی با snap */}
          <div className="scrollbar-thin -mx-4 flex snap-x gap-2.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0">
            {home.featuredInstallers.map((installer) => (
              <HomeInstallerCard key={installer.id} installer={installer} onOpen={onOpenInstaller} />
            ))}
          </div>
        </div>
      ) : null}

      {/* ── کارت وانت بار — گرادیان نارنجی-کهربایی (رفع پنهان‌بودن؛ قبل از فروشگاه‌ها) ── */}
      {home.vanetbarCard ? (
        <button
          type="button"
          onClick={onOrderVanetbar}
          aria-label="ثبت سفارش حمل بار با وانت بار"
          className="group relative flex w-full items-center gap-3.5 overflow-hidden rounded-3xl bg-gradient-to-l from-amber-500 via-orange-500 to-orange-600 p-5 text-right shadow-md transition-all hover:-translate-y-0.5 hover:shadow-lg"
        >
          <span className="pointer-events-none absolute -left-8 -top-10 size-32 rounded-full bg-white/10" aria-hidden="true" />
          <span className="pointer-events-none absolute -left-2 bottom-0 size-16 rounded-full bg-white/10" aria-hidden="true" />
          <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-white/20 text-3xl shadow-inner" aria-hidden="true">
            🚚
          </span>
          <span className="min-w-0 flex-1 text-white">
            <span className="flex items-center gap-2 text-[16px] font-black drop-shadow-sm">
              وانت بار دارم
              <Truck className="size-4.5" aria-hidden="true" />
            </span>
            <span className="mt-1 block text-[11.5px] font-bold leading-5 text-white/90">
              حمل بار دکوراسیون و مصالح — آنی و با ضمانت
            </span>
          </span>
          <span className="shrink-0 rounded-xl bg-white px-3.5 py-2.5 text-[12.5px] font-black text-orange-600 shadow-sm transition-transform group-hover:scale-105">
            ثبت سفارش حمل
          </span>
        </button>
      ) : null}

      {/* ── 🏪 فروشگاه‌های منتخب ── */}
      {home.featuredShops.length > 0 ? (
        <div className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-[15px] font-black text-brand-navy">
              <Store className="size-4.5 text-brand-teal" aria-hidden="true" />
              🏪 فروشگاه‌های منتخب
            </h2>
            <button
              type="button"
              onClick={onSeeAllShops}
              className="flex min-h-[36px] items-center gap-1 rounded-full border border-brand-teal/40 bg-brand-teal-light/60 px-3 text-[11.5px] font-extrabold text-brand-teal-dark"
            >
              مشاهده همه
              <ChevronLeft className="size-3.5" aria-hidden="true" />
            </button>
          </div>
          <div className="scrollbar-thin -mx-4 flex snap-x gap-2.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0">
            {home.featuredShops.map((shop) => (
              <HomeShopCard key={shop.id} shop={shop} onOpen={onOpenShop} />
            ))}
          </div>
        </div>
      ) : null}

      {/* ── 📢 آگهی‌های مشتریان ── */}
      {home.recentPosts.length > 0 ? (
        <div className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-[15px] font-black text-brand-navy">
              <Megaphone className="size-4.5 text-brand-teal" aria-hidden="true" />
              📢 آگهی‌های مشتریان
            </h2>
            <button
              type="button"
              onClick={onSeeAllPosts}
              className="flex min-h-[36px] items-center gap-1 rounded-full border border-brand-teal/40 bg-brand-teal-light/60 px-3 text-[11.5px] font-extrabold text-brand-teal-dark"
            >
              مشاهده همه
              <ChevronLeft className="size-3.5" aria-hidden="true" />
            </button>
          </div>
          <div className="space-y-2.5">
            {home.recentPosts.map((post: CustomerPostCard) => (
              <CustomerPostItemCard key={post.id} post={post} onOpen={onOpenPost} />
            ))}
          </div>
          <button
            type="button"
            onClick={onSeeAllPosts}
            className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-brand-teal/40 bg-brand-teal-light/40 text-[12.5px] font-extrabold text-brand-teal-dark transition-colors hover:bg-brand-teal-light"
          >
            ➕ ثبت آگهی جدید و مشاهده همه
          </button>
        </div>
      ) : null}
    </section>
  );
}

/* ─────────── اجزای کوچک ─────────── */

function CategoryChip({ active, label, icon, onClick }: { active: boolean; label: string; icon: string; onClick: () => void }) {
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

function HomeInstallerCard({ installer, onOpen }: { installer: InstallerCard; onOpen: (id: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(installer.id)}
      aria-label={`پروفایل عمومی ${installer.name}`}
      className="w-44 shrink-0 snap-start rounded-2xl border border-slate-200/80 bg-white p-3.5 text-right shadow-sm transition-all hover:border-brand-teal/40 hover:shadow-md sm:w-auto"
    >
      <span className="flex size-12 items-center justify-center overflow-hidden rounded-2xl bg-brand-slate-light text-brand-teal">
        {installer.portfolioCoverUrl ? (
          <img src={installer.portfolioCoverUrl} alt={`نمونه‌کار ${installer.name}`} className="size-12 rounded-2xl object-cover" />
        ) : (
          <span className="text-xl" aria-hidden="true">👷</span>
        )}
      </span>
      <span className="mt-2 block truncate text-[13px] font-black text-brand-navy">{installer.name}</span>
      <StarRating rating={installer.rating} ratingCount={installer.ratingCount} size="sm" />
      <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] font-bold text-slate-500">
        <span>{toPersianDigits(installer.completedJobs)} نصب موفق</span>
        {installer.collateralVerified ? <CollateralBadge className="px-1.5 py-0.5 text-[9.5px]" /> : null}
        {installer.affiliatedShopName ? <AffiliatedShopBadge shopName={installer.affiliatedShopName} className="px-1.5 py-0.5 text-[9.5px]" /> : null}
      </span>
    </button>
  );
}

function HomeShopCard({ shop, onOpen }: { shop: ShopCard; onOpen: (id: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(shop.id)}
      aria-label={`پروفایل فروشگاه ${shop.name}`}
      className="w-44 shrink-0 snap-start rounded-2xl border border-slate-200/80 bg-white p-3.5 text-right shadow-sm transition-all hover:border-brand-teal/40 hover:shadow-md sm:w-auto"
    >
      <span className="flex size-12 items-center justify-center overflow-hidden rounded-2xl bg-brand-slate-light text-brand-teal">
        {shop.logoUrl ? (
          <img src={shop.logoUrl} alt={`لوگوی ${shop.name}`} className="size-12 rounded-2xl object-cover" />
        ) : (
          <Store className="size-5" aria-hidden="true" />
        )}
      </span>
      <span className="mt-2 block truncate text-[13px] font-black text-brand-navy">{shop.name}</span>
      <span className="mt-0.5 block truncate text-[10.5px] font-bold text-slate-500">🏪 {shop.categoryTitle}</span>
      <span className="mt-1 block text-[10.5px] font-bold text-emerald-700">
        {toPersianDigits(shop.affiliatedInstallersCount)} نصاب وابسته
      </span>
    </button>
  );
}

/** موج SVG پایین hero — طبق دستور مالک بخش ۹ */
function WaveDecoration() {
  return (
    <svg
      className="pointer-events-none absolute bottom-0 left-0 right-0 h-10 w-full text-white/10"
      viewBox="0 0 400 40"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path
        d="M0,40 C60,20 100,35 150,25 C220,10 300,35 400,15 L400,40 Z"
        fill="currentColor"
      />
    </svg>
  );
}
