"use client";

import {
  Bookmark,
  House,
  LayoutGrid,
  Loader2,
  MapPin,
  Megaphone,
  Medal,
  MessagesSquare,
  RefreshCw,
  Search,
  Smartphone,
  Trash2,
  Truck,
  UserRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { AccountResetCard } from "@/components/nirookar/account-reset-card";
import { HonestNotice } from "@/components/nirookar/honest-notice";
import { ImageUploadField } from "@/components/nirookar/image-upload-field";
import { NotificationsBell } from "@/components/nirookar/notifications-bell";
import { PanelHeader } from "@/components/nirookar/panel-header";
import { PrimaryButton } from "@/components/nirookar/primary-button";
import { SearchDiscoveryTab } from "@/components/nirookar/discovery/search-discovery-tab";
import { PaymentStatusBadge } from "@/components/nirookar/orders/order-bits";
import {
  AffiliatedShopBadge,
  CollateralBadge,
  SpecialtyLabels,
  StarRating,
} from "@/components/nirookar/showcase/installer-badges";
import { InstallerProfileModal } from "@/components/nirookar/showcase/installer-profile-modal";
import { CategoryFilterBar } from "@/components/nirookar/showcase/category-filter-bar";
import { InstallerCard } from "@/components/nirookar/showcase/installer-card";
import { PromoBanner } from "@/components/nirookar/showcase/promo-banner";
import { CustomerOrdersTab } from "@/components/nirookar/orders/customer-orders-tab";
import { OrderWizardModal, type OrderWizardPreset } from "@/components/nirookar/orders/order-wizard-modal";
import { ChatThreadsTab } from "@/components/nirookar/chat/chat-threads-tab";
import { formatJalaliDateTime } from "@/components/nirookar/orders/order-bits";
import { RichHomeTab } from "@/components/nirookar/customer-home/rich-home-tab";
import { CustomerPostsTab } from "@/components/nirookar/posts/customer-posts-tab";
import { PostDetailModal } from "@/components/nirookar/posts/post-detail-modal";
import { ShopProfileModal } from "@/components/nirookar/discovery/shop-profile-modal";
import { PAYMENT_KIND_FA, type PaymentIntentKind } from "@shared/order-core";
import { toPersianDigits } from "@shared/installer-catalog";
import { navigateToView } from "@/lib/navigation";
import { authRepository } from "@/services";
import { showcaseApi } from "@/services/showcase-api";
import type { CustomerOwnProfile } from "@/types/auth";
import type { CustomerWalletData, ShowcaseInstallerCard } from "@/types/showcase";

/**
 * پنل شخصی مشتری — بیلد 020 (دستور مالک، بخش ۴ و ۷.۳): خانه Rich + آگهی‌ها.
 *
 * تب‌ها (به ترتیب دستور مالک):
 *   ۱) 🏠 خانه: Hero گرادیان + اسلایدشو + chips + برترین نصاب‌ها + کارت وانت بار
 *      (گرادیان نارنجی، بالای فروشگاه‌ها) + فروشگاه‌های منتخب + آگهی‌های مشتریان
 *   ۲) 🔍 کشف و جستجو: سرچ یکپارچه سه‌ستونی (آگهی‌ها + نصاب‌ها + فروشگاه‌ها)
 *   ۳) 📢 آگهی‌ها: لیست عمومی + آگهی‌های من + ثبت/ویرایش/بستن آگهی
 *   ۴) ویترین نصاب‌ها
 *   ۵) نصاب‌های منتخب من (علاقه‌مندی‌ها)
 *   ۶) گفتگوهای من
 *   ۷) سفارش‌های من و کیف پول
 *   ۸) پروفایل من
 * همه امکانات قبلی حفظ شده؛ هیچ داده جعلی نمایش داده نمی‌شود.
 */

type CustomerPanelTab = "home" | "discover" | "posts" | "showcase" | "favorites" | "chat" | "orders-wallet" | "profile";

interface PanelTabItem {
  key: CustomerPanelTab;
  label: string;
  icon: LucideIcon;
}

const PANEL_TABS: readonly PanelTabItem[] = [
  { key: "home", label: "🏠 خانه", icon: House },
  { key: "discover", label: "🔍 کشف و جستجو", icon: Search },
  { key: "posts", label: "📢 آگهی‌ها", icon: Megaphone },
  { key: "showcase", label: "ویترین نصاب‌ها", icon: LayoutGrid },
  { key: "favorites", label: "منتخب‌های من", icon: Bookmark },
  { key: "chat", label: "گفتگوهای من", icon: MessagesSquare },
  { key: "orders-wallet", label: "سفارش‌ها و کیف پول", icon: Wallet },
  { key: "profile", label: "پروفایل من", icon: UserRound },
] as const;

export function CustomerPanelView() {
  // بیلد ۰۲۰ — تب اول پنل مشتری «🏠 خانه» است (دستور مالک، بخش ۴)
  const [activeTab, setActiveTab] = useState<CustomerPanelTab>("home");

  /* بیلد 020 — ناوبری از خانه به کشف با متن/فیلتر (key باعث بازراه‌اندازی کامل تب کشف می‌شود) */
  const [discoverSeed, setDiscoverSeed] = useState<{ query: string; category: string; nonce: number }>({
    query: "",
    category: "all",
    nonce: 0,
  });

  const [profile, setProfile] = useState<CustomerOwnProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [favorites, setFavorites] = useState<ShowcaseInstallerCard[]>([]);
  const [favoritesLoading, setFavoritesLoading] = useState(true);
  const [wallet, setWallet] = useState<CustomerWalletData | null>(null);
  const [walletLoading, setWalletLoading] = useState(true);

  // ویترین — همان داده جدول رقابت ستاره‌ای که قبلاً در خانه بود؛ حالا داخل پنل مشتری
  const [activeCategory, setActiveCategory] = useState("all");
  const [installers, setInstallers] = useState<ShowcaseInstallerCard[]>([]);
  const [cityLabel, setCityLabel] = useState("شهر شما");
  const [showcaseLoading, setShowcaseLoading] = useState(true);
  const [showcaseError, setShowcaseError] = useState<string | null>(null);

  const [photoDraft, setPhotoDraft] = useState<string | null>(null);
  const [photoSaving, setPhotoSaving] = useState(false);

  const [selectedInstallerId, setSelectedInstallerId] = useState<string | null>(null);

  // بیلد 015 — ویزارد ثبت سفارش (سه روش قیمت‌گذاری) + سیگنال تازه‌سازی لیست سفارش‌ها
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardPreset, setWizardPreset] = useState<OrderWizardPreset | null>(null);
  // بیلد ۰۱۸ — پیش‌انتخاب شغل (کارت ویژه وانت بار)
  const [wizardPresetTrade, setWizardPresetTrade] = useState<string | null>(null);
  const [ordersRefresh, setOrdersRefresh] = useState(0);

  /* بیلد 020 — پروفایل فروشگاه از خانه + جزئیات آگهی از خانه */
  const [selectedShopId, setSelectedShopId] = useState<string | null>(null);
  const [selectedHomePostId, setSelectedHomePostId] = useState<string | null>(null);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await authRepository.getMyProfile();
      if (result.ok && result.role === "customer") {
        setProfile(result.profile);
        setPhotoDraft(result.profile.photoUrl);
      } else {
        setLoadError("حساب مشتری برای این نشست یافت نشد.");
      }
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "خطا در خواندن پروفایل");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadFavorites = useCallback(async () => {
    setFavoritesLoading(true);
    try {
      setFavorites(await showcaseApi.listFavorites());
    } catch {
      setFavorites([]);
    } finally {
      setFavoritesLoading(false);
    }
  }, []);

  const loadWallet = useCallback(async () => {
    setWalletLoading(true);
    try {
      setWallet(await showcaseApi.getWallet());
    } catch {
      setWallet(null);
    } finally {
      setWalletLoading(false);
    }
  }, []);

  const loadInstallers = useCallback(async (categoryKey: string) => {
    setShowcaseLoading(true);
    setShowcaseError(null);
    try {
      const result = await showcaseApi.list(categoryKey);
      setInstallers(result.installers);
      setCityLabel(result.cityLabel);
    } catch (error) {
      setShowcaseError(error instanceof Error ? error.message : "خطا در دریافت ویترین نصاب‌ها");
    } finally {
      setShowcaseLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
    void loadFavorites();
    void loadWallet();
  }, [loadProfile, loadFavorites, loadWallet]);

  useEffect(() => {
    void loadInstallers(activeCategory);
  }, [loadInstallers, activeCategory]);

  async function handleSavePhoto() {
    setPhotoSaving(true);
    try {
      await authRepository.updateCustomerPhoto(photoDraft);
      setProfile((previous) => (previous ? { ...previous, photoUrl: photoDraft } : previous));
      toast.success(photoDraft ? "عکس پروفایل ذخیره شد" : "عکس پروفایل حذف شد");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در ذخیره عکس پروفایل");
    } finally {
      setPhotoSaving(false);
    }
  }

  async function handleRemoveFavorite(installerId: string, fullName: string) {
    try {
      await showcaseApi.toggleFavorite(installerId);
      setFavorites((previous) => previous.filter((favorite) => favorite.id !== installerId));
      toast.info(`«${fullName}» از نصاب‌های منتخب شما حذف شد`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در حذف منتخب");
    }
  }

  const favoriteIds = new Set(favorites.map((favorite) => favorite.id));

  return (
    <div className="mx-auto w-full max-w-2xl space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <PanelHeader title="پنل مشتری" />
        </div>
        {/* بیلد 017 — زنگ اعلان‌های درون‌برنامه‌ای (هر ۴۵ ثانیه) */}
        <NotificationsBell className="mt-1 shrink-0" />
      </div>

      {/* ── نوار تب‌های پنل مشتری ── */}
      <div
        role="tablist"
        aria-label="بخش‌های پنل مشتری"
        className="scrollbar-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
      >
        {PANEL_TABS.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                "flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-full border px-4 text-[12.5px] font-extrabold transition-colors",
                active
                  ? "border-brand-teal bg-brand-teal text-white shadow-sm"
                  : "border-slate-200 bg-white text-slate-500 hover:border-brand-teal/40 hover:text-brand-teal-dark",
              )}
            >
              <tab.icon className="size-4 shrink-0" aria-hidden="true" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ── تب ۱: 🏠 خانه Rich — بیلد ۰۲۰ (دستور مالک، بخش ۴) ── */}
      {activeTab === "home" ? (
        <RichHomeTab
          onSearch={(query) => {
            setDiscoverSeed((previous) => ({ query, category: "all", nonce: previous.nonce + 1 }));
            setActiveTab("discover");
          }}
          onCategorySelect={(categoryCode) => {
            setDiscoverSeed((previous) => ({ query: "", category: categoryCode, nonce: previous.nonce + 1 }));
            setActiveTab("discover");
          }}
          onOpenInstaller={(installerId) => setSelectedInstallerId(installerId)}
          onOpenShop={(shopId) => setSelectedShopId(shopId)}
          onOpenPost={(postId) => setSelectedHomePostId(postId)}
          onOrderVanetbar={() => {
            setWizardPreset(null);
            setWizardPresetTrade("pickup_truck_driver");
            setWizardOpen(true);
          }}
          onSeeAllPosts={() => setActiveTab("posts")}
          onSeeAllDiscover={() => {
            setDiscoverSeed((previous) => ({ query: "", category: "all", nonce: previous.nonce + 1 }));
            setActiveTab("discover");
          }}
          onSeeAllInstallers={() => setActiveTab("showcase")}
          onSeeAllShops={() => {
            setDiscoverSeed((previous) => ({ query: "", category: "all", nonce: previous.nonce + 1 }));
            setActiveTab("discover");
          }}
        />
      ) : null}

      {/* ── تب ۲: کشف و جستجو — بیلد ۰۲۰ سرچ یکپارچه سه‌ستونی ── */}
      {activeTab === "discover" ? (
        <SearchDiscoveryTab
          key={`discover-${discoverSeed.nonce}`}
          initialQuery={discoverSeed.query}
          initialCategory={discoverSeed.category}
          favoriteIds={favoriteIds}
          onFavoritesChanged={() => void loadFavorites()}
          onOrderVanetbar={() => {
            setWizardPreset(null);
            setWizardPresetTrade("pickup_truck_driver");
            setWizardOpen(true);
          }}
          onOrderCreated={() => setOrdersRefresh((previous) => previous + 1)}
        />
      ) : null}

      {/* ── تب ۳: 📢 آگهی‌های مشتریان — بیلد ۰۲۰ (دستور مالک، بخش ۷.۳) ── */}
      {activeTab === "posts" ? (
        <CustomerPostsTab viewerRole="customer" viewerCity={profile?.city ?? ""} />
      ) : null}

      {/* ── تب ۲: ویترین نصاب‌ها (منتقل‌شده از صفحه خانه — بیلد 009) ── */}
      {activeTab === "showcase" ? (
        <section aria-label="ویترین و انتخاب نصاب" className="space-y-4">
          <PromoBanner />

          {/* بیلد ۰۱۸ — کارت ویژه خدمت «وانت بار» — بخش سرویس‌ها (دستور مالک) */}
          <button
            type="button"
            onClick={() => {
              setWizardPreset(null);
              setWizardPresetTrade("pickup_truck_driver");
              setWizardOpen(true);
            }}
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

          {/* بیلد ۰۲۲ — فراخوانی صادقانه بعدی (دستور مالک، بخش ۶) */}
          <div className="flex items-start gap-2.5 rounded-2xl border border-violet-200 bg-violet-50 px-4 py-3 text-[12px] font-bold leading-6 text-violet-700">
            <span aria-hidden="true" className="text-base">⭐</span>
            در بیلد ۰۲۲: امتیازدهی چندمعیاره، داوری شکایات و انتشار نسخه ۱٫۰٫۰
          </div>

          <div className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span aria-hidden="true" className="h-6 w-1.5 rounded-full bg-brand-teal" />
                <h2 className="text-lg font-black text-brand-navy">جدول رقابت ستاره‌ای نصاب‌های {cityLabel}</h2>
              </div>
              <span className="flex items-center gap-1 rounded-full border border-slate-200 bg-brand-slate-light/60 px-2.5 py-1 text-[11px] font-bold text-slate-500">
                <MapPin className="size-3.5 text-brand-teal" aria-hidden="true" />
                {cityLabel}
              </span>
            </div>
            <p className="flex items-center gap-1.5 text-[12px] text-slate-500">
              <Medal className="size-4 text-amber-500" aria-hidden="true" />
              مرتب‌شده بر اساس امتیاز و تعداد نصب موفق؛ برای دیدن پروفایل عمومی روی کارت بزنید
            </p>

            <CategoryFilterBar value={activeCategory} onChange={setActiveCategory} />

            {showcaseLoading ? (
              <div
                aria-busy="true"
                aria-label="در حال دریافت ویترین نصاب‌ها"
                className="flex h-48 items-center justify-center rounded-2xl border border-slate-200/80 bg-white"
              >
                <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
              </div>
            ) : showcaseError ? (
              <div
                role="alert"
                className="flex flex-col items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-5"
              >
                <p className="text-sm font-bold text-rose-800">{showcaseError}</p>
                <button
                  type="button"
                  onClick={() => void loadInstallers(activeCategory)}
                  className="flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-300 bg-white px-4 py-2 text-[12.5px] font-extrabold text-rose-700 hover:bg-rose-100"
                >
                  <RefreshCw className="size-4" aria-hidden="true" />
                  تلاش دوباره
                </button>
              </div>
            ) : installers.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-brand-slate-light/50 p-6 text-center">
                <p className="text-sm font-black text-brand-navy">نصابی برای این دسته در ویترین نیست</p>
                <p className="mt-1.5 text-[12px] text-slate-500">دسته دیگری را انتخاب کنید یا «همه خدمات» را ببینید.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {installers.map((installer, index) => (
                  <InstallerCard
                    key={installer.id}
                    installer={installer}
                    rank={index + 1}
                    onOpen={setSelectedInstallerId}
                    favorited={favoriteIds.has(installer.id)}
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      ) : null}

      {/* ── تب ۲: نصاب‌های منتخب من ── */}
      {activeTab === "favorites" ? (
        <section aria-label="نصاب‌های منتخب من" className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center gap-2">
            <Bookmark className="size-4 text-brand-teal" aria-hidden="true" />
            <h2 className="text-[14px] font-black text-brand-navy">نصاب‌های منتخب من</h2>
          </div>
          {favoritesLoading ? (
            <div aria-busy="true" className="flex h-20 items-center justify-center">
              <Loader2 className="size-5 animate-spin text-brand-teal" aria-hidden="true" />
            </div>
          ) : favorites.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-brand-slate-light/50 p-4 text-center">
              <p className="text-[12.5px] font-bold text-slate-600">هنوز نصابی انتخاب نکرده‌اید</p>
              <p className="mt-1 text-[11.5px] leading-5 text-slate-500">
                از تب «ویترین نصاب‌ها» یا پروفایل عمومی نصاب‌ها، نصاب مورد علاقه‌تان را با «افزودن به نصاب‌های منتخب
                من» ذخیره کنید.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab("showcase")}
                className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-brand-teal/40 bg-brand-teal-light/60 px-4 text-[13px] font-extrabold text-brand-teal-dark transition-colors hover:bg-brand-teal-light"
              >
                <LayoutGrid className="size-4" aria-hidden="true" />
                رفتن به ویترین نصاب‌ها
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {favorites.map((installer) => (
                <div
                  key={installer.id}
                  className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm"
                >
                  <div className="flex items-start gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedInstallerId(installer.id)}
                      className="min-w-0 flex-1 text-right"
                      aria-label={`پروفایل عمومی ${installer.fullName}`}
                    >
                      <p className="text-[13.5px] font-black text-brand-navy">{installer.fullName}</p>
                      <div className="mt-1">
                        <StarRating rating={installer.rating} ratingCount={installer.ratingCount} />
                      </div>
                      <div className="mt-1">
                        <SpecialtyLabels specialties={installer.specialties} />
                      </div>
                      {installer.affiliatedShopName ? (
                        <div className="mt-1.5">
                          <AffiliatedShopBadge shopName={installer.affiliatedShopName} />
                        </div>
                      ) : null}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRemoveFavorite(installer.id, installer.fullName)}
                      aria-label={`حذف ${installer.fullName} از منتخب‌ها`}
                      className="flex size-9 shrink-0 items-center justify-center rounded-lg text-rose-500 transition-colors hover:bg-rose-50"
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                  {installer.collateralVerified ? (
                    <div className="mt-2">
                      <CollateralBadge />
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {/* ── تب ۳: گفتگوهای من — بیلد ۰۱۸ ── */}
      {activeTab === "chat" ? (
        <section className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
          <ChatThreadsTab roleLabel="مشتری" />
        </section>
      ) : null}

      {/* ── تب ۴: سفارش‌های من و کیف پول / اعتبار اقساطی ── */}
      {activeTab === "orders-wallet" ? (
        <section aria-label="سفارش‌ها و کیف پول" className="space-y-4">
          <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
            <CustomerOrdersTab
              refreshSignal={ordersRefresh}
              onOpenWizard={() => {
                setWizardPreset(null);
                setWizardOpen(true);
              }}
            />
          </div>

          <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center gap-2">
              <Wallet className="size-4 text-brand-teal" aria-hidden="true" />
              <h2 className="text-[14px] font-black text-brand-navy">کیف پول و اعتبار اقساطی</h2>
            </div>
            {walletLoading ? (
              <div aria-busy="true" className="flex h-16 items-center justify-center">
                <Loader2 className="size-5 animate-spin text-brand-teal" aria-hidden="true" />
              </div>
            ) : wallet ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-brand-slate-light/60 px-4 py-3">
                  <span className="text-[12.5px] font-bold text-slate-600">موجودی کیف پول</span>
                  <span className="text-[15px] font-black text-brand-navy">
                    {wallet.balance.toLocaleString("fa-IR")} تومان
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 px-4 py-3">
                  <span className="text-[12.5px] font-bold text-slate-600">اعتبار خرید اقساطی</span>
                  {wallet.bnpl.enabled ? (
                    <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-700">
                      فعال — پرداخت در {wallet.bnpl.installments.toLocaleString("fa-IR")} قسط بدون ضامن
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-bold text-slate-500">
                      غیرفعال — توسط مدیریت پلتفرم
                    </span>
                  )}
                </div>

                {/* بیلد 017 — مجموع پرداخت‌ها و بازگشتی‌ها + تاریخچه پرداخت‌های سندباکس */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
                    <p className="text-[11px] font-bold text-slate-500">مجموع پرداخت‌ها</p>
                    <p className="mt-1 text-[14px] font-black text-brand-navy">{wallet.totalPaid.toLocaleString("fa-IR")} تومان</p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
                    <p className="text-[11px] font-bold text-slate-500">مبلغ بازگشتی</p>
                    <p className="mt-1 text-[14px] font-black text-rose-600">{wallet.totalRefunded.toLocaleString("fa-IR")} تومان</p>
                  </div>
                </div>

                <details className="rounded-2xl border border-slate-200 bg-white">
                  <summary className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2 px-4 text-[12.5px] font-black text-brand-navy">
                    <span>🧾 تاریخچه پرداخت‌ها (Sandbox)</span>
                    <span className="text-[11px] font-bold text-slate-400">{toPersianDigits(wallet.payments.length)} تراکنش</span>
                  </summary>
                  {wallet.payments.length === 0 ? (
                    <p className="border-t border-slate-100 p-4 text-[11.5px] leading-6 text-slate-500">
                      هنوز پرداختی ثبت نشده — رسیدهای پرداخت امانی و متمم اینجا نمایش داده می‌شوند.
                    </p>
                  ) : (
                    <ul className="scrollbar-thin max-h-96 space-y-1.5 overflow-y-auto border-t border-slate-100 p-3">
                      {wallet.payments.map((payment) => (
                        <li key={payment.id} className="rounded-xl border border-slate-100 bg-brand-slate-light/30 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[12px] font-black text-brand-navy">
                              {PAYMENT_KIND_FA[payment.kind as PaymentIntentKind] ?? payment.kind}
                              {payment.orderNumber ? (
                                <span dir="ltr" className="mr-1.5 text-[10.5px] font-bold text-brand-teal-dark">{payment.orderNumber}</span>
                              ) : null}
                            </span>
                            <PaymentStatusBadge status={payment.status} />
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10.5px] text-slate-500">
                            <span className="font-extrabold text-brand-navy">{payment.amount.toLocaleString("fa-IR")} تومان</span>
                            {payment.refId ? <span>refId: <span dir="ltr">{payment.refId}</span></span> : null}
                            <span>{formatJalaliDateTime(payment.capturedAt ?? payment.createdAt)}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </details>
                <p className="text-[11px] leading-5 text-slate-400">
                  وضعیت اعتبار اقساطی به‌صورت زنده از تنظیمات پنل مدیریت خوانده می‌شود؛ فعال‌سازی واقعی پرداخت اقساطی در
                  گام پرداخت انجام می‌شود.
                </p>

                {/* بیلد ۰۲۱ — فراخوانی صادقانه کیف پول یکپارچه (دستور مالک، بخش ۶) */}
                <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12px] font-bold leading-6 text-amber-800">
                  <span aria-hidden="true" className="text-base">💰</span>
                  در بیلد ۰۲۳: کیف پول یکپارچه هر سه نقش + تسویه شبا + لینک معرف ۳۰ روزه
                </div>
              </div>
            ) : (
              <p className="text-[12px] text-slate-500">برای نمایش کیف پول دوباره وارد شوید.</p>
            )}
          </div>
        </section>
      ) : null}

      {/* ── تب ۴: پروفایل من ── */}
      {activeTab === "profile" ? (
        <section aria-label="پروفایل من">
          {loading ? (
            <div
              aria-busy="true"
              aria-label="در حال بارگذاری حساب"
              className="flex h-40 items-center justify-center rounded-3xl border border-slate-200/80 bg-white"
            >
              <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
            </div>
          ) : loadError ? (
            <div role="alert" className="rounded-3xl border border-rose-200 bg-rose-50 p-5 text-sm font-bold text-rose-800">
              {loadError}
            </div>
          ) : profile ? (
            <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm">
              <h2 className="mb-3 text-[14px] font-black text-brand-navy">پروفایل مشتری</h2>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
                <div className="flex min-w-0 flex-1 items-center gap-4">
                  <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-brand-teal-light text-brand-teal">
                    {profile.photoUrl ? (
                      <img
                        src={profile.photoUrl}
                        alt={`عکس ${profile.displayName}`}
                        className="size-14 rounded-2xl object-cover"
                      />
                    ) : (
                      <UserRound className="size-7" aria-hidden="true" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base font-black text-brand-navy">{profile.displayName}</p>
                    <p dir="ltr" className="mt-0.5 flex items-center gap-1 text-right text-[12px] text-slate-500">
                      <Smartphone className="size-3.5 shrink-0" aria-hidden="true" />
                      {profile.phone}
                    </p>
                    <p className="mt-0.5 text-[12px] text-slate-500">
                      کد ملی: {profile.nationalId ? profile.nationalId : "—"}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-[12px] text-slate-500">
                      <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
                      {profile.city}
                      {profile.neighborhood ? ` — ${profile.neighborhood}` : ""}
                    </p>
                  </div>
                </div>
                <div className="shrink-0 self-start sm:self-center">
                  <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-700">
                    حساب فعال
                  </span>
                </div>
              </div>

              {/* انتخاب عکس پروفایل — اختیاری طبق قانون مشتری */}
              <div className="mt-4 space-y-2 border-t border-slate-100 pt-4">
                <ImageUploadField
                  id="customer-photo"
                  label="عکس پروفایل"
                  value={photoDraft}
                  onChange={setPhotoDraft}
                  hint="اختیاری است؛ فقط شما آن را در پنل خودتان می‌بینید."
                />
                {photoDraft !== profile.photoUrl ? (
                  <button
                    type="button"
                    onClick={() => void handleSavePhoto()}
                    disabled={photoSaving}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-brand-teal px-4 text-[13.5px] font-black text-white transition-colors hover:bg-brand-teal-dark disabled:opacity-60"
                  >
                    {photoSaving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
                    ذخیره عکس پروفایل
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      <HonestNotice
        title="وضعیت سامانه"
        body="احراز هویت، خانه Rich مشتری با اسلایدشو و آگهی‌ها، سرچ یکپارچه سه‌ستونی (بیلد ۰۲۰)، کشف و جستجوی هوشمند FTS5 (بیلد ۰۱۹)، ویترین، منتخب‌ها، کیف پول، موتور سفارش، پرداخت امانی سندباکس و چت امن با پلیس سانسور (بیلد ۰۱۸) متصل به سرور است. ویترین محصولات فروشگاه (سبد خرید) در بیلد ۰۲۱ کامل می‌شود."
      />

      {/* بیلد 011 — حذف حساب من و ثبت‌نام مجدد (محیط آزمایشی مالک) */}
      <AccountResetCard />

      <PrimaryButton
        type="button"
        className="bg-slate-100 text-brand-navy hover:bg-slate-200"
        onClick={() => navigateToView("home")}
      >
        <span className="flex items-center gap-2">
          <House className="size-5" aria-hidden="true" />
          بازگشت به صفحه اصلی
        </span>
      </PrimaryButton>

      {/* بیلد 015 — ویزارد ثبت سفارش (از تب سفارش‌ها یا پروفایل عمومی نصاب) */}
      <OrderWizardModal
        open={wizardOpen}
        onClose={() => {
          setWizardOpen(false);
          setWizardPresetTrade(null);
        }}
        presetInstaller={wizardPreset}
        presetTrade={wizardPresetTrade}
        onCreated={() => {
          setOrdersRefresh((previous) => previous + 1);
          setActiveTab("orders-wallet");
        }}
      />

      {/* پروفایل عمومی نصاب — مودال با قفل ضد تبانی (از ویترین یا منتخب‌ها باز می‌شود) */}
      <InstallerProfileModal
        installerId={selectedInstallerId}
        onClose={() => setSelectedInstallerId(null)}
        favoriteIds={favoriteIds}
        onFavoritesChanged={() => void loadFavorites()}
        onOrderCreated={() => setOrdersRefresh((previous) => previous + 1)}
      />

      {/* بیلد ۰۲۰ — پروفایل سبک فروشگاه از کارت‌های خانه Rich */}
      <ShopProfileModal
        shopId={selectedShopId}
        onClose={() => setSelectedShopId(null)}
        onOpenShop={(shopId) => setSelectedShopId(shopId)}
      />

      {/* بیلد ۰۲۰ — جزئیات آگهی از کارت‌های خانه Rich */}
      <PostDetailModal
        postId={selectedHomePostId}
        viewerRole="customer"
        onClose={() => setSelectedHomePostId(null)}
        onEdit={() => undefined}
        onChanged={() => undefined}
      />
    </div>
  );
}
