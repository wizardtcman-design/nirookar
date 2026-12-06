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
import { PostCompletionActions } from "@/components/nirookar/ratings/post-completion-actions";
import { ComplaintsSection } from "@/components/nirookar/complaints/complaints-ui";
import { CustomerWalletTab } from "@/components/nirookar/wallet/customer-wallet-tab";
import { formatJalaliDateTime } from "@/components/nirookar/orders/order-bits";
import {
  confirmOrderReceipt,
  fetchCustomerOrdersUnified,
  fetchOrderDetail,
  requestOrderReturn,
  type ProductOrderCardData,
  type ProductOrderDetailResponse,
} from "@/services/market-api";
import { RichHomeTab } from "@/components/nirookar/customer-home/rich-home-tab";
import { CustomerPostsTab } from "@/components/nirookar/posts/customer-posts-tab";
import { PostDetailModal } from "@/components/nirookar/posts/post-detail-modal";
import { ShopProfileModal } from "@/components/nirookar/discovery/shop-profile-modal";
import {
  formatApprovalCountdownFA,
  PAYMENT_KIND_FA,
  type PaymentIntentKind,
} from "@shared/order-core";
import { PRODUCT_ORDER_STATUS_BADGE_CLASS, type ProductOrderStatus } from "@shared/shop-products";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { toPersianDigits } from "@shared/installer-catalog";
import { navigateToView } from "@/lib/navigation";
import { usePanelTabEvent } from "@/lib/panel-tab-events";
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

type CustomerPanelTab = "home" | "discover" | "posts" | "showcase" | "favorites" | "chat" | "orders-wallet" | "wallet" | "profile";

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
  { key: "wallet", label: "کیف پول", icon: Wallet },
  { key: "profile", label: "پروفایل من", icon: UserRound },
] as const;

export function CustomerPanelView() {
  // بیلد ۰۲۰ — تب اول پنل مشتری «🏠 خانه» است (دستور مالک، بخش ۴)
  const [activeTab, setActiveTab] = useState<CustomerPanelTab>("home");

  /* بیلد 026 — پیمایش منوی کشویی به تب پنل (نگاشت کلید رجیستری → کلید تب) */
  usePanelTabEvent(
    "panel-customer",
    {
      profile: "profile",
      wallet: "wallet",
      referral: "profile",
      orders: "orders-wallet",
      posts: "posts",
      chats: "chat",
      notifications: "orders-wallet",
      complaints: "profile",
      "complaint-new": "profile",
      "complaint-list": "profile",
      "complaint-chat": "profile",
      "my-ratings": "orders-wallet",
    },
    (tab) => setActiveTab(tab as CustomerPanelTab),
  );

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

  /* بیلد 022 — تفکیک سفارش‌های خدمت و محصول در تب «سفارش‌ها و کیف پول» */
  const [orderKind, setOrderKind] = useState<"service" | "product">("service");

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
          {/* بیلد 022 — سوییچ نوع سفارش: خدمات (بیلد 015) / محصولات (بازار باسلامی) */}
          <div role="tablist" aria-label="نوع سفارش" className="flex gap-2">
            <button
              type="button"
              role="tab"
              aria-selected={orderKind === "service"}
              onClick={() => setOrderKind("service")}
              className={cn(
                "flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-2xl border px-3 text-[12.5px] font-extrabold transition-colors",
                orderKind === "service"
                  ? "border-brand-teal bg-brand-teal text-white shadow-sm"
                  : "border-slate-200 bg-white text-slate-500 hover:border-brand-teal/40",
              )}
            >
              🔧 خدمات
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={orderKind === "product"}
              onClick={() => setOrderKind("product")}
              className={cn(
                "flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-2xl border px-3 text-[12.5px] font-extrabold transition-colors",
                orderKind === "product"
                  ? "border-brand-teal bg-brand-teal text-white shadow-sm"
                  : "border-slate-200 bg-white text-slate-500 hover:border-brand-teal/40",
              )}
            >
              🛒 محصولات
            </button>
          </div>
          <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
            {orderKind === "service" ? (
              <CustomerOrdersTab
                refreshSignal={ordersRefresh}
                onOpenWizard={() => {
                  setWizardPreset(null);
                  setWizardOpen(true);
                }}
              />
            ) : (
              <ProductOrdersSection refreshSignal={ordersRefresh} />
            )}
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

      {/* ── تب «کیف پول» — بیلد 023: کیف پول یکپارچه مشتری (BNPL + دفتر تراکنش) ── */}
      {activeTab === "wallet" ? <CustomerWalletTab /> : null}

      {/* ── تب ۴: پروفایل من ── */}
      {activeTab === "profile" ? (
        <section aria-label="پروفایل من" className="space-y-4">
          {/* بیلد 025 — پشتیبانی و شکایات */}
          <ComplaintsSection />
          {/* بیلد 023 — کارت معرفی فروشگاه از کوکی nr_ref (بخش ۴.۵؛ بدون کوکی رندر نمی‌شود) */}
          {!loading && !loadError ? <ReferralAttributionCard /> : null}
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
        body="احراز هویت، خانه Rich مشتری با اسلایدشو و آگهی‌ها، سرچ یکپارچه سه‌ستونی (بیلد ۰۲۰)، کشف و جستجوی هوشمند FTS5 (بیلد ۰۱۹)، ویترین، منتخب‌ها، کیف پول، موتور سفارش، پرداخت امانی سندباکس و چت امن با پلیس سانسور (بیلد ۰۱۸) متصل به سرور است. بازار محصولات بیلد ۰۲۲ (ویترین فروشگاه‌ها، سبد خرید، چک‌اوت امانی و سفارش‌های محصول) نیز متصل به سرور است."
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

/* ═══════════════ بیلد 022 — سفارش‌های محصول (بازار باسلامی) ═══════════════ */

/**
 * لیست سفارش‌های محصول مشتری با زیرتب‌های فعال/تاریخی — از پاسخ یکپارچه
 * GET /api/customer/orders (productOrders + productOrdersHistory).
 */
function ProductOrdersSection({ refreshSignal }: { refreshSignal: number }) {
  const [subTab, setSubTab] = useState<"active" | "history">("active");
  const [orders, setOrders] = useState<ProductOrderCardData[]>([]);
  const [history, setHistory] = useState<ProductOrderCardData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detailOrderId, setDetailOrderId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchCustomerOrdersUnified();
      setOrders(data.productOrders);
      setHistory(data.productOrdersHistory);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "خطا در دریافت سفارش‌های محصول");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshSignal]);

  const shown = subTab === "active" ? orders : history;

  return (
    <div className="space-y-3">
      {/* زیرتب‌ها — هم‌الگوی سفارش‌های خدمت */}
      <div className="flex gap-2" role="tablist" aria-label="وضعیت سفارش‌های محصول">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === "active"}
          onClick={() => setSubTab("active")}
          className={cn(
            "flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border text-[12px] font-extrabold transition-colors",
            subTab === "active"
              ? "border-brand-teal bg-brand-teal text-white"
              : "border-slate-200 bg-white text-slate-500 hover:border-brand-teal/40",
          )}
        >
          📦 فعال ({toPersianDigits(orders.length)})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === "history"}
          onClick={() => setSubTab("history")}
          className={cn(
            "flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border text-[12px] font-extrabold transition-colors",
            subTab === "history"
              ? "border-brand-teal bg-brand-teal text-white"
              : "border-slate-200 bg-white text-slate-500 hover:border-brand-teal/40",
          )}
        >
          🗂️ تاریخی ({toPersianDigits(history.length)})
        </button>
      </div>

      {loading ? (
        <div aria-busy="true" aria-label="در حال دریافت سفارش‌های محصول" className="flex h-28 items-center justify-center">
          <Loader2 className="size-5 animate-spin text-brand-teal" aria-hidden="true" />
        </div>
      ) : error ? (
        <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4">
          <p className="text-[12.5px] font-bold text-rose-800">{error}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-300 bg-white px-4 text-[12px] font-extrabold text-rose-700 hover:bg-rose-100"
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            تلاش دوباره
          </button>
        </div>
      ) : shown.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-brand-slate-light/40 p-5 text-center">
          <p className="text-[13px] font-black text-brand-navy">
            {subTab === "active" ? "سفارش محصول فعالی ندارید" : "سفارش محصول تاریخی ندارید"}
          </p>
          <p className="mt-1 text-[11.5px] leading-6 text-slate-500">
            محصولات فروشگاه‌ها را از «کشف و جستجو» ببینید و به سبد خرید اضافه کنید.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {shown.map((order) => (
            <ProductOrderCard key={order.id} order={order} onOpen={() => setDetailOrderId(order.id)} />
          ))}
        </div>
      )}

      <ProductOrderDetailDialog
        orderId={detailOrderId}
        onClose={() => setDetailOrderId(null)}
        onChanged={() => void load()}
      />
    </div>
  );
}

/** Badge وضعیت سفارش محصول — از هسته مشترک (بدون آبی/ایندگو) */
function ProductOrderStatusBadge({ status, label }: { status: string; label: string }) {
  const classes =
    PRODUCT_ORDER_STATUS_BADGE_CLASS[status as ProductOrderStatus] ?? "border-slate-200 bg-slate-50 text-slate-600";
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-extrabold", classes)}>
      {label}
    </span>
  );
}

/** کارت سفارش محصول — شماره، فروشگاه، پیش‌نمایش اقلام، مبلغ و پیگیری */
function ProductOrderCard({ order, onOpen }: { order: ProductOrderCardData; onOpen: () => void }) {
  const moreCount = Math.max(0, order.itemCount - order.itemPreviews.reduce((sum, item) => sum + item.quantity, 0));

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`جزئیات سفارش ${order.orderNumber}`}
      className="w-full rounded-2xl border border-slate-200/80 bg-white p-3.5 text-right shadow-sm transition-all hover:border-brand-teal/40 hover:shadow-md"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[12.5px] font-black text-brand-navy">
          سفارش <span dir="ltr" className="text-brand-teal-dark">{order.orderNumber}</span>
        </span>
        <ProductOrderStatusBadge status={order.status} label={order.statusLabel} />
      </div>
      <p className="mt-1 text-[11.5px] font-bold text-slate-500">🏪 {order.shopName}</p>

      {/* پیش‌نمایش اقلام */}
      <div className="mt-2 space-y-1.5">
        {order.itemPreviews.map((item, index) => (
          <div key={`${order.id}-${index}`} className="flex items-center gap-2">
            <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-brand-slate-light">
              {item.productPhoto ? (
                <img src={item.productPhoto} alt="" className="size-9 rounded-lg object-cover" />
              ) : (
                <span className="text-sm" aria-hidden="true">🛍️</span>
              )}
            </span>
            <span className="min-w-0 flex-1 truncate text-[11.5px] font-bold text-slate-600">
              {item.productTitle} × {toPersianDigits(item.quantity)}
            </span>
            <span className="shrink-0 text-[11px] font-extrabold text-brand-navy">
              {item.lineTotal.toLocaleString("fa-IR")} تومان
            </span>
          </div>
        ))}
        {moreCount > 0 ? (
          <p className="text-[10.5px] font-bold text-slate-400">+ {toPersianDigits(moreCount)} مورد دیگر</p>
        ) : null}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
        <span className="text-[13px] font-black text-brand-navy">
          جمع: {order.productTotal.toLocaleString("fa-IR")} تومان
        </span>
        <span className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-bold text-slate-400">
          {order.trackingNumber ? <span dir="ltr">📬 {order.trackingNumber}</span> : null}
          {order.bnplRequested ? <span className="text-emerald-700">💳 اقساطی</span> : null}
          {formatJalaliDateTime(order.createdAt)}
        </span>
      </div>
    </button>
  );
}

/**
 * دیالوگ جزئیات سفارش محصول — تایم‌لاین، اقلام، مبالغ، آدرس/تلفن، باکس امانی،
 * شمارش معکوس تأیید خودکار و اکشن‌های تأیید دریافت / درخواست مرجوعی.
 */
function ProductOrderDetailDialog({
  orderId,
  onClose,
  onChanged,
}: {
  orderId: string | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [data, setData] = useState<ProductOrderDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnReason, setReturnReason] = useState("");
  const [returnBusy, setReturnBusy] = useState(false);
  const [returnError, setReturnError] = useState<string | null>(null);
  /* تیک ۳۰ ثانیه‌ای برای به‌روز ماندن شمارش معکوس تأیید خودکار */
  const [tick, setTick] = useState(0);

  const loadDetail = useCallback(async (id: string) => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchOrderDetail(id);
      if (result.kind !== "PRODUCT") {
        throw new Error("این سفارش از نوع محصول نیست — از تب «خدمات» ببینید.");
      }
      setData(result.data);
    } catch (loadError) {
      setData(null);
      setError(loadError instanceof Error ? loadError.message : "خطا در دریافت جزئیات سفارش");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (orderId) void loadDetail(orderId);
    else setData(null);
  }, [orderId, loadDetail]);

  useEffect(() => {
    if (!orderId) return;
    const timer = window.setInterval(() => setTick((previous) => previous + 1), 30_000);
    return () => window.clearInterval(timer);
  }, [orderId]);

  async function handleConfirmReceipt() {
    if (!data || confirming) return;
    setConfirming(true);
    try {
      await confirmOrderReceipt(data.order.id);
      toast.success("سفارش تکمیل شد و مبلغ به فروشگاه پرداخت شد");
      await loadDetail(data.order.id);
      onChanged();
    } catch (confirmError) {
      toast.error(confirmError instanceof Error ? confirmError.message : "خطا در تأیید دریافت");
    } finally {
      setConfirming(false);
    }
  }

  async function handleReturnSubmit() {
    if (!data) return;
    const reason = returnReason.trim();
    if (reason.length < 10) {
      setReturnError("دلیل مرجوعی باید حداقل ۱۰ کاراکتر باشد.");
      return;
    }
    setReturnBusy(true);
    setReturnError(null);
    try {
      await requestOrderReturn(data.order.id, reason);
      toast.success("درخواست مرجوعی ثبت شد — تا داوری ادمین تسویه متوقف می‌ماند");
      setReturnOpen(false);
      setReturnReason("");
      await loadDetail(data.order.id);
      onChanged();
    } catch (returnSubmitError) {
      /* خطای سرور (مثلاً پایان مهلت مرجوعی) عیناً نمایش داده می‌شود */
      setReturnError(returnSubmitError instanceof Error ? returnSubmitError.message : "خطا در ثبت درخواست مرجوعی");
    } finally {
      setReturnBusy(false);
    }
  }

  /* tick فقط برای راه‌اندازی رندر مجدد هر ۳۰ ثانیه — تاریخ از Date.now() تازه خوانده می‌شود */
  void tick;
  const countdown = data ? formatApprovalCountdownFA(data.order.customerApprovalDeadline) : null;

  return (
    <Dialog open={orderId !== null} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent dir="rtl" className="max-h-[88vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-right text-[15px] font-black text-brand-navy">
            جزئیات سفارش محصول {data ? <span dir="ltr" className="text-brand-teal-dark">{data.order.orderNumber}</span> : ""}
          </DialogTitle>
          <DialogDescription className="text-right text-[11.5px]">
            {data ? `🏪 ${data.order.shopName}` : "در حال دریافت جزئیات…"}
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div aria-busy="true" aria-label="در حال دریافت جزئیات سفارش" className="flex h-28 items-center justify-center">
            <Loader2 className="size-5 animate-spin text-brand-teal" aria-hidden="true" />
          </div>
        ) : error ? (
          <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-center text-[12.5px] font-bold text-rose-800">
            {error}
          </div>
        ) : data ? (
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <ProductOrderStatusBadge status={data.order.status} label={data.order.statusLabel} />
              {data.order.bnplRequested ? (
                <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-extrabold text-emerald-700">
                  💳 اقساطی
                </span>
              ) : null}
            </div>

            {/* شمارش معکوس تأیید خودکار */}
            {countdown ? (
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[12px] font-extrabold text-amber-800">
                ⏳ تأیید خودکار تا: <span dir="ltr">{countdown}</span>
              </p>
            ) : null}

            {/* اقلام */}
            <ul className="space-y-2">
              {data.order.items.map((item) => (
                <li key={item.id} className="flex items-center gap-2.5 rounded-2xl border border-slate-100 bg-brand-slate-light/30 p-2.5">
                  <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-brand-slate-light">
                    {item.productPhoto ? (
                      <img src={item.productPhoto} alt="" className="size-11 rounded-xl object-cover" />
                    ) : (
                      <span className="text-base" aria-hidden="true">🛍️</span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] font-black text-brand-navy">{item.productTitle}</span>
                    <span className="text-[11px] font-bold text-slate-500">
                      {toPersianDigits(item.quantity)} عدد ×{" "}
                      {item.unitPriceAfterDiscount.toLocaleString("fa-IR")} تومان
                    </span>
                  </span>
                  <span className="shrink-0 text-[12.5px] font-black text-brand-navy">
                    {item.lineTotal.toLocaleString("fa-IR")} تومان
                  </span>
                </li>
              ))}
            </ul>

            {/* مبالغ */}
            <div className="space-y-1.5 rounded-2xl border border-slate-200 p-3.5 text-[12.5px]">
              <SummaryRowInline label="جمع اقلام" value={`${data.order.productSubtotal.toLocaleString("fa-IR")} تومان`} />
              {data.order.productDiscount > 0 ? (
                <SummaryRowInline
                  label="تخفیف"
                  value={`− ${data.order.productDiscount.toLocaleString("fa-IR")} تومان`}
                  valueClass="text-emerald-700"
                />
              ) : null}
              <SummaryRowInline
                label="ارسال"
                value={data.order.productShipping === 0 ? "ارسال رایگان" : `${data.order.productShipping.toLocaleString("fa-IR")} تومان`}
                valueClass={data.order.productShipping === 0 ? "text-emerald-700" : undefined}
              />
              <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[13.5px] font-black text-brand-navy">
                <span>مبلغ نهایی</span>
                <span>{data.order.productTotal.toLocaleString("fa-IR")} تومان</span>
              </div>
            </div>

            {/* پیگیری و ارسال */}
            {data.order.trackingNumber ? (
              <p className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[12px] font-extrabold text-brand-navy">
                📬 کد رهگیری پستی: <span dir="ltr">{data.order.trackingNumber}</span>
              </p>
            ) : null}
            <div className="space-y-1 rounded-2xl bg-slate-50 p-3.5 text-[12px] leading-6">
              <p className="font-bold text-slate-600">
                📍 آدرس تحویل: <span className="font-extrabold text-brand-navy">{data.order.shippingAddress}</span>
              </p>
              <p className="font-bold text-slate-600">
                📞 تلفن گیرنده: <span dir="ltr" className="font-extrabold text-brand-navy">{data.order.shippingPhone}</span>
              </p>
              {data.order.shippingNotes ? (
                <p className="font-bold text-slate-600">📝 یادداشت: {data.order.shippingNotes}</p>
              ) : null}
            </div>

            {/* باکس امانی */}
            {data.order.escrowHold ? (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-[12px] leading-6 text-emerald-800">
                <p className="font-extrabold">
                  🔒 حساب امانی: {data.order.escrowHold.amountCaptured.toLocaleString("fa-IR")} تومان — وضعیت:{" "}
                  {data.order.escrowHold.status === "HELD" ? "نگه‌داری‌شده" : data.order.escrowHold.status}
                </p>
                <p className="mt-1 font-bold">{data.escrowBanner}</p>
              </div>
            ) : (
              <p className="rounded-2xl bg-slate-50 p-3.5 text-[12px] leading-6 text-slate-500">
                هنوز پرداخت امانی برای این سفارش ثبت نشده است — پرداخت را از بنر پرداخت سفارش‌های خدمت یا درگاه سندباکس ادامه دهید.
              </p>
            )}

            {/* تایم‌لاین */}
            <div>
              <h4 className="mb-2 text-[12.5px] font-black text-brand-navy">🗓️ رویدادهای سفارش</h4>
              {data.order.timeline.length === 0 ? (
                <p className="text-[12px] text-slate-500">هنوز رویدادی ثبت نشده است.</p>
              ) : (
                <ol className="space-y-3 border-r-2 border-slate-100 pr-4">
                  {data.order.timeline.map((event) => (
                    <li key={event.id} className="relative">
                      <span aria-hidden="true" className="absolute -right-[22px] top-1 size-3 rounded-full border-2 border-white bg-brand-teal shadow" />
                      <p className="text-[12px] font-extrabold text-brand-navy">{event.toStatusLabel}</p>
                      <p className="mt-0.5 text-[10.5px] text-slate-400">{formatJalaliDateTime(event.createdAt)}</p>
                      {event.note ? <p className="mt-0.5 text-[11px] leading-5 text-slate-500">{event.note}</p> : null}
                    </li>
                  ))}
                </ol>
              )}
            </div>

            {/* اعتراض‌های ثبت‌شده */}
            {data.order.objections.length > 0 ? (
              <div className="space-y-1.5 rounded-2xl border border-rose-200 bg-rose-50/70 p-3.5 text-[12px] leading-6 text-rose-800">
                {data.order.objections.map((objection) => (
                  <p key={objection.id} className="font-bold">
                    ⚠️ درخواست مرجوعی ثبت‌شده: {objection.reason}
                  </p>
                ))}
              </div>
            ) : null}

            {/* اکشن‌ها */}
            {data.actions.canConfirmReceipt || data.actions.canRequestReturn ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {data.actions.canConfirmReceipt ? (
                  <PrimaryButton type="button" onClick={() => void handleConfirmReceipt()} disabled={confirming}>
                    {confirming ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
                    ✅ محصول را دریافت کردم
                  </PrimaryButton>
                ) : null}
                {data.actions.canRequestReturn ? (
                  <button
                    type="button"
                    onClick={() => setReturnOpen(true)}
                    className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-white text-[13.5px] font-black text-rose-600 transition-colors hover:bg-rose-50"
                  >
                    ⚠️ مرجوعی
                  </button>
                ) : null}
              </div>
            ) : null}

            {/* امتیاز و شکایت پس از تکمیل — بیلد 025 */}
            {data.order.status === "COMPLETED" && data.order.escrowStatus === "RELEASED" ? (
              <PostCompletionActions
                orderId={data.order.id}
                orderNumber={data.order.orderNumber}
                orderType="PRODUCT"
                onChanged={() => void loadDetail(data.order.id)}
              />
            ) : null}
            <p className="text-[10.5px] leading-5 text-slate-400">
              مهلت مرجوعی این سفارش: {toPersianDigits(data.actions.returnWindowHours)} ساعت پس از تحویل.
            </p>
          </div>
        ) : null}
      </DialogContent>

      {/* دیالوگ درخواست مرجوعی */}
      <Dialog open={returnOpen} onOpenChange={setReturnOpen}>
        <DialogContent dir="rtl" className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-right text-[14.5px] font-black text-brand-navy">⚠️ درخواست مرجوعی محصول</DialogTitle>
            <DialogDescription className="text-right text-[11.5px] leading-6">
              دلیل مرجوعی را شفاف بنویسید (حداقل ۱۰ کاراکتر) — تا داوری ادمین، تسویه امانی متوقف می‌ماند.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={returnReason}
            onChange={(event) => setReturnReason(event.target.value)}
            rows={4}
            placeholder="مثلاً: کالا با سفارش مطابقت ندارد / در حمل آسیب دیده است…"
            aria-invalid={Boolean(returnError)}
            className="min-h-[96px] rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[13px] leading-6 outline-none focus:border-brand-teal"
          />
          {returnError ? (
            <p role="alert" className="text-xs font-bold text-rose-600">{returnError}</p>
          ) : null}
          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setReturnOpen(false)}
              className="flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white text-[13px] font-extrabold text-slate-600 hover:bg-slate-50"
            >
              انصراف
            </button>
            <button
              type="button"
              onClick={() => void handleReturnSubmit()}
              disabled={returnBusy}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-rose-600 text-[13px] font-black text-white transition-colors hover:bg-rose-700 disabled:opacity-60"
            >
              {returnBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              ثبت درخواست
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </Dialog>
  );
}

/** ردیف خلاصه مبالغ داخل دیالوگ جزئیات */
function SummaryRowInline({ label, value, valueClass }: { label: string; value: string; valueClass?: string }) {
  return (
    <p className="flex items-center justify-between gap-2 text-[12.5px]">
      <span className="font-bold text-slate-600">{label}</span>
      <span className={cn("font-extrabold text-brand-navy", valueClass)}>{value}</span>
    </p>
  );
}

/* ═══════════════ بیلد 023 — کارت معرفی فروشگاه (بخش ۴.۵ دستور مالک) ═══════════════ */

/**
 * خواندن سمت کلاینت کوکی nr_ref (که از لینک معرف فروشگاه ست شده است).
 * صادقانه: API کیف پول مشتری اطلاعات attribution برنمی‌گرداند و افزودن API جدید
 * خارج از این گام است — تنها منبع در دسترس، همین کوکی است.
 */
function readReferralCookie(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(/(?:^|;\s*)nr_ref=([^;]*)/);
  const value = match?.[1]?.trim();
  return value ? decodeURIComponent(value) : null;
}

/** کارت سپاس attribution — اگر کوکی nr_ref نباشد هیچ رندر نمی‌شود */
function ReferralAttributionCard() {
  /* خواندن یک‌باره کوکی در اولین رندر کلاینت — نمای پنل هرگز روی سرور رندر نمی‌شود */
  const [refCode] = useState<string | null>(() => readReferralCookie());

  if (!refCode) return null;

  return (
    <section
      aria-label="معرفی از طریق فروشگاه"
      className="rounded-3xl border border-emerald-200 bg-emerald-50 p-4 shadow-sm sm:p-5"
    >
      <p className="text-[12.5px] font-black leading-6 text-emerald-900">
        🛍️ شما از طریق لینک معرف یک فروشگاه به نیروکار پیوستید — با خرید از آن فروشگاه، معرف شما کمیسیون دریافت
        می‌کند.
      </p>
      <p className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-emerald-800">
        کد معرف ثبت‌شده شما:
        <span
          dir="ltr"
          className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1 font-mono text-[11.5px] font-bold text-emerald-900"
        >
          {refCode}
        </span>
      </p>
    </section>
  );
}
