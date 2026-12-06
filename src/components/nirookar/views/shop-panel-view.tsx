"use client";

import {
  BadgeCheck,
  CircleCheck,
  ClipboardList,
  Eye,
  FileCheck2,
  HardHat,
  House,
  ImageUp,
  Link2,
  Loader2,
  MapPin,
  MessagesSquare,
  Package,
  Percent,
  Pencil,
  ShieldCheck,
  Smartphone,
  Star,
  Store,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import {
  normalizeDigits,
  validatePostalCode,
  validateSheba,
  type FieldValidation,
} from "@shared/validation";
import { PanelRatingsSection } from "@/components/nirookar/ratings/panel-ratings-section";
import { ComplaintsSection } from "@/components/nirookar/complaints/complaints-ui";
import { toPersianDigits } from "@shared/installer-catalog";
import { getTradeLabel } from "@shared/trades";

import { PanelHeader, ProfileStatusChip } from "@/components/nirookar/panel-header";
import { AccountResetCard } from "@/components/nirookar/account-reset-card";
import { AppTextField } from "@/components/nirookar/app-text-field";
import { ImageUploadField } from "@/components/nirookar/image-upload-field";
import { PrimaryButton } from "@/components/nirookar/primary-button";
import { useAuth } from "@/hooks/use-auth";
import { navigateToView } from "@/lib/navigation";
import { usePanelTabEvent } from "@/lib/panel-tab-events";
import {
  fetchShopAffiliationRequests,
  fetchShopInstallers,
  fetchShopOverview,
  decideShopAffiliationRequest,
  submitShopDocuments,
  type ShopAffiliatedInstaller,
  type ShopAffiliationRequest,
  type ShopOverview,
} from "@/services/shop-api";
import { ChatThreadsTab } from "@/components/nirookar/chat/chat-threads-tab";
import { ShopWalletTab } from "@/components/nirookar/wallet/shop-wallet-tab";
import { ShopCategoryCard } from "@/components/nirookar/chat/shop-category-card";
import { ShopBioCard } from "@/components/nirookar/shop/shop-bio-card";
import { DashboardTab, type MarketTabKey } from "@/components/nirookar/shop/market/dashboard-tab";
import { DiscountsTab } from "@/components/nirookar/shop/market/discounts-tab";
import { InventoryTab } from "@/components/nirookar/shop/market/inventory-tab";
import { ProductsTab } from "@/components/nirookar/shop/market/products-tab";
import { ShopOrdersTab } from "@/components/nirookar/shop/market/shop-orders-tab";
import { ReferralTab } from "@/components/nirookar/shop/referral-tab";
import { cn } from "@/lib/utils";

/**
 * پنل فروشگاه — بیلد 014 (دستور مالک): بازطراحی کامل با ۶ تب، هم‌تراز با
 * پنل نصاب (بیلد 013) و در وب و موبایل هم‌ساخت:
 *
 *  ۱) پروفایل فروشگاه — نام، روزشمار عضویت (تابع مشترک)، وضعیت احراز هویت و
 *     کارت تکمیل مدارک (کد پستی ۱۰ رقمی، شبا Mod-97، آدرس محرمانه، لوگو)
 *  ۲) نصاب‌های وابسته من — لیست نصاب‌هایی که با تأیید ادمین/فروشگاه متصل شده‌اند
 *  ۳) درخواست‌های اتصال — فروشگاه هم می‌تواند تأیید/رد کند (+ ادمین) — Audit Log
 *  ۴) ویترین فروشگاه — پیش‌نمایش عمومی همان چیزی که مشتری می‌بیند
 *  ۵) محصولات فروشگاه — صادقانه: 🚧 در گام ۹ فعال می‌شود
 *  ۶) کیف پول و تسویه — صادقانه: 🚧 در گام ۹ (کیف پول دفتری) فعال می‌شود
 */

interface FormErrors {
  [key: string]: string | undefined;
}

/**
 * تب‌های پنل فروشگاه — بیلد 022: بازار محصولات (خانه، محصولات، تخفیف‌ها،
 * سفارش‌های فروشگاه) + تب‌های قبلی پنل. بیلد 023: تب «لینک معرف من».
 */
type ShopPanelTab =
  | "dashboard"
  | "products"
  | "discounts"
  | "orders"
  | "profile"
  | "installers"
  | "requests"
  | "showcase"
  | "chat"
  | "wallet"
  | "referral";

const PANEL_TABS: readonly { key: ShopPanelTab; label: string; icon: LucideIcon }[] = [
  { key: "dashboard", label: "خانه فروشگاه", icon: House },
  { key: "products", label: "محصولات من", icon: Package },
  { key: "discounts", label: "تخفیف‌ها", icon: Percent },
  { key: "orders", label: "سفارش‌های فروشگاه", icon: ClipboardList },
  { key: "profile", label: "پروفایل فروشگاه", icon: Store },
  { key: "installers", label: "نصاب‌های وابسته من", icon: Users },
  { key: "requests", label: "درخواست‌های اتصال", icon: FileCheck2 },
  { key: "showcase", label: "ویترین فروشگاه", icon: Eye },
  { key: "chat", label: "گفتگوهای من", icon: MessagesSquare },
  { key: "wallet", label: "کیف پول", icon: Wallet },
  // بیلد 023 — بخش ۴.۴ دستور مالک: معرفی مشتری با لینک اختصاصی
  { key: "referral", label: "لینک معرف من", icon: Link2 },
];

export function ShopPanelView() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<ShopPanelTab>("dashboard");

  /* بیلد 026 — پیمایش منوی کشویی به تب پنل */
  usePanelTabEvent(
    "panel-shop",
    {
      profile: "profile",
      products: "products",
      inventory: "products",
      orders: "orders",
      discounts: "discounts",
      wallet: "wallet",
      chats: "chat",
      notifications: "orders",
      ratings: "profile",
      complaints: "profile",
      "complaint-list": "profile",
      referral: "referral",
      requests: "requests",
      installers: "installers",
      showcase: "showcase",
    },
    (tab) => setActiveTab(tab as ShopPanelTab),
  );
  const [overview, setOverview] = useState<ShopOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** بیلد 022 — محصولی که از تب محصولات با «تخفیف این محصول» انتخاب شده */
  const [discountPreselect, setDiscountPreselect] = useState<string | null>(null);
  /** بیلد 024 — segmented control سه‌گانه زیربخش محصولات: ویترین | انبار | کاردکس */
  const [marketSegment, setMarketSegment] = useState<"vitrine" | "inventory" | "kardex">("vitrine");
  const [productsRefreshTick, setProductsRefreshTick] = useState(0);

  const handleManageDiscounts = useCallback(
    (productId?: string) => {
      setDiscountPreselect(productId ?? null);
      setActiveTab("discounts");
    },
    [],
  );

  const handleDashboardNavigate = useCallback(
    (tab: MarketTabKey) => {
      setActiveTab(tab);
    },
    [],
  );

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await fetchShopOverview();
      setOverview(result);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "خطا در خواندن پروفایل");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const profile = overview?.profile ?? null;
  const status = overview?.profile.status ?? "INCOMPLETE";

  return (
    <div className="mx-auto w-full max-w-2xl space-y-5">
      <PanelHeader title="پنل فروشگاه" />

      {/* ── نوار تب‌های پنل فروشگاه (بیلد 014) ── */}
      <div
        role="tablist"
        aria-label="بخش‌های پنل فروشگاه"
        className="scrollbar-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
      >
        {PANEL_TABS.map((tab) => {
          const active = activeTab === tab.key;
          const Icon = tab.icon;
          const pendingCount =
            tab.key === "requests" ? (overview?.counters.pendingAffiliationRequests ?? 0) : 0;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                "flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-[12px] font-bold transition-colors",
                active
                  ? "border-brand-coral bg-brand-coral text-white shadow-sm"
                  : "border-slate-200 bg-white text-slate-600 hover:border-brand-coral/40 hover:text-brand-coral",
              )}
            >
              <Icon className="size-3.5" aria-hidden="true" />
              {tab.label}
              {pendingCount > 0 ? (
                <span
                  className={cn(
                    "rounded-full px-1.5 text-[10px] font-black",
                    active ? "bg-white/25 text-white" : "bg-amber-100 text-amber-700",
                  )}
                >
                  {toPersianDigits(pendingCount)}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* ── محتوای تب‌ها ── */}
      {activeTab === "profile" ? (
        <div className="space-y-4">
          <ProfileTab
            user={user}
            overview={overview}
            status={status}
            loading={loading}
            loadError={loadError}
            onReload={loadProfile}
          />
          {/* بیلد 025 — بخش امتیازها (پاسخ‌دادن + روند) */}
          {user?.id ? <PanelRatingsSection role="shop" userId={user.id} /> : null}
          {/* بیلد 025 — پشتیبانی و شکایات */}
          <ComplaintsSection />
        </div>
      ) : null}
      {activeTab === "installers" ? <AffiliatedTab shopName={profile?.shopName ?? ""} /> : null}
      {activeTab === "requests" ? <RequestsTab /> : null}
      {activeTab === "showcase" ? <ShowcasePreviewTab overview={overview} /> : null}
      {activeTab === "dashboard" ? <DashboardTab onNavigate={handleDashboardNavigate} /> : null}
      {activeTab === "products" ? (
        <div className="space-y-4">
          {/* ── بیلد 024 — segmented control سه‌گانه (انبار اختیاری) ── */}
          <div role="tablist" aria-label="بخش محصولات" className="grid grid-cols-3 gap-1 rounded-2xl border border-slate-200/80 bg-slate-100/70 p-1">
            {(
              [
                { key: "vitrine", label: "ویترین" },
                { key: "inventory", label: "انبار" },
                { key: "kardex", label: "کاردکس" },
              ] as const
            ).map((segment) => {
              const active = marketSegment === segment.key;
              return (
                <button
                  key={segment.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setMarketSegment(segment.key)}
                  className={cn(
                    "min-h-[40px] rounded-xl px-3 text-[12px] font-black transition-colors",
                    active ? "bg-white text-brand-navy shadow-sm" : "text-slate-500 hover:text-brand-navy",
                  )}
                >
                  {segment.label}
                </button>
              );
            })}
          </div>
          {marketSegment === "vitrine" ? (
            <ProductsTab
              onManageDiscounts={handleManageDiscounts}
              defaultCategoryCode={profile?.categoryCode ?? "general_tools"}
            />
          ) : (
            <InventoryTab
              mode={marketSegment === "inventory" ? "items" : "kardex"}
              onProductsChanged={() => setProductsRefreshTick((tick) => tick + 1)}
            />
          )}
        </div>
      ) : null}
      {activeTab === "discounts" ? <DiscountsTab preselectedProductId={discountPreselect} /> : null}
      {activeTab === "orders" ? <ShopOrdersTab /> : null}
      {activeTab === "chat" ? (
        <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
          <ChatThreadsTab roleLabel="فروشگاه" />
        </div>
      ) : null}
      {activeTab === "wallet" ? <ShopWalletTab /> : null}
      {activeTab === "referral" ? <ReferralTab /> : null}

      {/* بیلد 011 — حذف حساب من و ثبت‌نام مجدد (محیط آزمایشی مالک) */}
      <AccountResetCard />

      <PrimaryButton
        type="button"
        variant="coral"
        className="bg-slate-100 text-brand-navy hover:bg-slate-200"
        onClick={() => navigateToView("home")}
      >
        <span className="flex items-center gap-2">
          <House className="size-5" aria-hidden="true" />
          بازگشت به صفحه اصلی
        </span>
      </PrimaryButton>
    </div>
  );
}

/* ─────────── تب ۱: پروفایل فروشگاه ─────────── */

function ProfileTab({
  user,
  overview,
  status,
  loading,
  loadError,
  onReload,
}: {
  user: ReturnType<typeof useAuth>["user"];
  overview: ShopOverview | null;
  status: string;
  loading: boolean;
  loadError: string | null;
  onReload: () => Promise<void>;
}) {
  if (loading) {
    return (
      <div
        aria-busy="true"
        aria-label="در حال بارگذاری پرونده"
        className="flex h-40 items-center justify-center rounded-3xl border border-slate-200/80 bg-white"
      >
        <Loader2 className="size-6 animate-spin text-brand-coral" aria-hidden="true" />
      </div>
    );
  }
  if (loadError) {
    return (
      <div role="alert" className="rounded-3xl border border-rose-200 bg-rose-50 p-5 text-sm font-bold text-rose-800">
        {loadError}
      </div>
    );
  }
  if (!overview) return null;

  const profile = overview.profile;

  return (
    <>
      <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-brand-coral/10 text-brand-coral">
              {profile.logoUrl ? (
                <img src={profile.logoUrl} alt={`لوگوی ${profile.shopName}`} className="size-14 rounded-2xl object-cover" />
              ) : (
                <Store className="size-7" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-black text-brand-navy">
                {profile.shopName ?? user?.displayName ?? "—"}
              </p>
              <p className="mt-0.5 text-[12px] text-slate-500">مالک: {profile.ownerName ?? "—"}</p>
              <p dir="ltr" className="mt-0.5 flex items-center gap-1 text-right text-[12px] text-slate-500">
                <Smartphone className="size-3.5 shrink-0" aria-hidden="true" />
                {profile.phone ?? "—"}
              </p>
            </div>
          </div>
          <div className="shrink-0 self-start sm:self-center">
            <ProfileStatusChip status={status} />
          </div>
        </div>

        {/* روزشمار عضویت — تابع مشترک وب و موبایل (بیلد 014) */}
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl bg-brand-coral/5 px-3.5 py-2.5 text-[12px] font-bold text-brand-navy">
          <span>{overview.membership.memberSinceText}</span>
          <span className="text-slate-400">|</span>
          <span>تاریخ عضویت: {overview.membership.memberSinceJalali}</span>
        </div>
      </section>

      {status !== "ACTIVE" ? (
        <ShopVerificationCard profile={profile} status={status} onSubmitted={onReload} />
      ) : (
        <section className="rounded-3xl border border-emerald-200 bg-emerald-50 p-5">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600">
              <BadgeCheck className="size-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-black text-emerald-900">پرونده فروشگاه فعال است</p>
              <p className="mt-1 text-[12px] leading-6 text-emerald-800">
                احراز هویت کامل شد. نصاب‌ها می‌توانند از تب «درخواست‌های اتصال» به فروشگاه شما متصل شوند و برچسب
                «نصاب منتخب» دریافت کنند. غرفه محصولات در گام ۹ فعال می‌شود.
              </p>
            </div>
          </div>
        </section>
      )}

      <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <h2 className="flex items-center gap-2 text-[13px] font-black text-brand-navy">
          <ClipboardList className="size-4 text-brand-coral" aria-hidden="true" />
          خلاصه پرونده
        </h2>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-[11px] font-bold text-slate-500">کد ملی مالک</dt>
            <dd dir="ltr" className="mt-1 text-right text-[12px] font-bold text-slate-700">{profile.nationalId}</dd>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <dt className="text-[11px] font-bold text-slate-500">وضعیت مدارک</dt>
            <dd className="mt-1 text-[12px] font-bold text-slate-700">
              {status === "INCOMPLETE" ? "هنوز ارسال نشده" : status === "ACTIVE" ? "تأیید شده" : "ارسال شده — در انتظار تأیید حضوری"}
            </dd>
          </div>
        </dl>
      </section>

      {/* بیلد ۰۱۸ — دسته‌بندی فروشگاه + پیشنهاد «فروشگاه‌های مکمل کسب‌وکار شما» */}
      <ShopCategoryCard initialCategoryCode={profile?.categoryCode ?? null} onChanged={onReload} />

      {/* بیلد ۰۱۹ — توضیح عمومی فروشگاه (پروفایل عمومی + ایندکس جستجو) */}
      <ShopBioCard initialBio={profile?.bio ?? ""} onChanged={onReload} />
    </>
  );
}

/* ── کارت مرحله‌ای «تکمیل احراز هویت و مدارک» فروشگاه — PATCH /api/shop/me ── */
function ShopVerificationCard({
  profile,
  status,
  onSubmitted,
}: {
  profile: ShopOverview["profile"];
  status: string;
  onSubmitted: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(status === "INCOMPLETE" || status === "REJECTED");
  const [postalCode, setPostalCode] = useState(profile.postalCode ?? "");
  const [address, setAddress] = useState(profile.address ?? "");
  const [sheba, setSheba] = useState(profile.sheba ?? "");
  const [contactPhone, setContactPhone] = useState(profile.contactPhone);
  const [logo, setLogo] = useState<string | null>(profile.logoUrl);
  const [card, setCard] = useState<string | null>(profile.nationalCardUrl);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const nextErrors: FormErrors = {
      postalCode: check(validatePostalCode(postalCode)),
      address: address.trim().length >= 10 ? undefined : "آدرس دقیق فروشگاه را کامل وارد کنید",
      sheba: check(validateSheba(sheba)),
      contactPhone: /^09\d{9}$/.test(normalizeDigits(contactPhone).replace(/\D/g, "")) ? undefined : "شماره تماس معتبر نیست",
      logo: logo ? undefined : "لوگو یا تصویر سردر فروشگاه الزامی است",
      card: card ? undefined : "تصویر کارت ملی مالک الزامی است",
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    setSubmitting(true);
    try {
      const result = await submitShopDocuments({
        postalCode: normalizeDigits(postalCode).replace(/\D/g, ""),
        address: address.trim(),
        sheba: normalizeDigits(sheba).replace(/\s/g, "").toUpperCase(),
        logoUrl: logo as string,
        nationalCardUrl: card as string,
        contactPhone: normalizeDigits(contactPhone).replace(/\D/g, ""),
      });
      if (result.status === "PENDING_VERIFICATION") {
        toast.success("مدارک ثبت شد — پرونده در انتظار تأیید حضوری است");
      }
      setEditing(false);
      await onSubmitted();
    } catch (error) {
      setErrors({ form: error instanceof Error ? error.message : "خطای نامشخص" });
    } finally {
      setSubmitting(false);
    }
  }

  if (!editing) {
    return (
      <section className="rounded-3xl border border-amber-200 bg-amber-50 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-600">
              <FileCheck2 className="size-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-black text-amber-900">مدارک شما ثبت شده است</p>
              <p className="mt-1 text-[12px] leading-6 text-amber-800">
                وضعیت: در انتظار تأیید حضوری. پس از مراجعه حضوری، امضای قرارداد و تحویل سفته، ادمین غرفه فروشگاه شما را فعال می‌کند.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-2 text-[12px] font-bold text-amber-800 transition-colors hover:bg-amber-100"
          >
            <Pencil className="size-3.5" aria-hidden="true" />
            ویرایش مدارک
          </button>
        </div>

        <ol className="mt-4 space-y-2.5">
          {[
            { label: "ارسال مدارک از پنل شخصی", done: true },
            { label: "مراجعه حضوری و امضای قرارداد در دفتر نیروکار", done: false },
            { label: "تحویل سفته ضمانت و تأیید مدیر (فعال شدن غرفه)", done: false },
          ].map((step) => (
            <li key={step.label} className="flex items-center gap-2.5 text-[12px] font-bold text-amber-900">
              <CircleCheck className={cn("size-4 shrink-0", step.done ? "text-emerald-600" : "text-amber-400")} aria-hidden="true" />
              {step.label}
            </li>
          ))}
        </ol>
      </section>
    );
  }

  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-coral/10 text-brand-coral">
          <ImageUp className="size-5" aria-hidden="true" />
        </span>
        <div>
          <h2 className="text-sm font-black text-brand-navy">تکمیل احراز هویت و مدارک فروشگاه</h2>
          <p className="mt-1 text-[12px] leading-6 text-slate-500">
            برای فعال شدن غرفه، موارد زیر را کامل کنید. اطلاعات فروشگاه فقط در پنل مدیریت نگهداری می‌شود.
          </p>
        </div>
      </div>

      <form className="mt-4 space-y-4" noValidate onSubmit={handleSubmit}>
        {errors.form ? (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3.5">
            <p className="text-xs font-bold leading-6 text-rose-800">{errors.form}</p>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <AppTextField
            id="sp-postal"
            name="postalCode"
            label="کد پستی ۱۰ رقمی"
            placeholder="مثلاً 1454773111"
            value={postalCode}
            onChange={(v) => {
              setPostalCode(v);
              setErrors((p) => ({ ...p, postalCode: undefined }));
            }}
            error={errors.postalCode}
            inputMode="numeric"
            hint="طبق استاندارد پستی ایران؛ پنج رقم اول بدون ۰ و ۲"
          />
          <AppTextField
            id="sp-phone"
            name="contactPhone"
            label="شماره تماس فروشگاه"
            placeholder="09xxxxxxxxx"
            value={contactPhone}
            onChange={(v) => {
              setContactPhone(v);
              setErrors((p) => ({ ...p, contactPhone: undefined }));
            }}
            error={errors.contactPhone}
            inputMode="tel"
          />
        </div>

        <div className="w-full">
          <label htmlFor="sp-address" className="mb-1.5 block text-[13px] font-bold text-brand-navy">
            آدرس دقیق فروشگاه <span className="text-rose-500">*</span>
          </label>
          <textarea
            id="sp-address"
            name="address"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            rows={3}
            placeholder="خیابان، بازار، پلاک، واحد"
            className={cn(
              "w-full rounded-xl border bg-white p-3.5 text-[14px] text-slate-900 outline-none transition-shadow placeholder:text-slate-400",
              errors.address ? "border-red-400 focus:ring-2 focus:ring-red-100" : "border-slate-200 focus:border-brand-coral focus:ring-2 focus:ring-brand-coral/15",
            )}
          />
          {errors.address ? <p role="alert" className="mt-1 text-xs font-medium text-red-600">{errors.address}</p> : null}
        </div>

        <AppTextField
          id="sp-sheba"
          name="sheba"
          label="شماره شبا (IBAN)"
          placeholder="IR______________________"
          value={sheba}
          onChange={(v) => {
            setSheba(v);
            setErrors((p) => ({ ...p, sheba: undefined }));
          }}
          error={errors.sheba}
          dir="ltr"
          hint="برای تسویه‌حساب فروش‌ها استفاده می‌شود"
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <ImageUploadField id="sp-logo" label="لوگو یا تصویر سردر" required value={logo} onChange={(v) => { setLogo(v); setErrors((p) => ({ ...p, logo: undefined })); }} error={errors.logo} />
          <ImageUploadField id="sp-card" label="تصویر کارت ملی مالک" required value={card} onChange={(v) => { setCard(v); setErrors((p) => ({ ...p, card: undefined })); }} error={errors.card} />
        </div>

        <PrimaryButton type="submit" variant="coral" disabled={submitting}>
          <span className="flex items-center gap-2">
            <ShieldCheck className="size-5" aria-hidden="true" />
            {submitting ? "در حال ارسال..." : "ثبت و ارسال مدارک"}
          </span>
        </PrimaryButton>

        <p className="flex items-start gap-1.5 text-[11px] leading-5 text-slate-400">
          <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          پس از ارسال، وضعیت پرونده به «در انتظار تأیید حضوری» تغییر می‌کند؛ فعال شدن غرفه پس از امضای قرارداد و تحویل سفته در دفتر انجام می‌شود.
        </p>
      </form>
    </section>
  );
}

/* ─────────── تب ۲: نصاب‌های وابسته من ─────────── */

function AffiliatedTab({ shopName }: { shopName: string }) {
  const [installers, setInstallers] = useState<ShopAffiliatedInstaller[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setInstallers(await fetchShopInstallers());
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در خواندن لیست نصاب‌ها");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div aria-busy="true" className="flex h-40 items-center justify-center rounded-3xl border border-slate-200/80 bg-white">
        <Loader2 className="size-6 animate-spin text-brand-coral" aria-hidden="true" />
      </div>
    );
  }
  if (error) {
    return (
      <div role="alert" className="rounded-3xl border border-rose-200 bg-rose-50 p-5">
        <p className="text-sm font-bold text-rose-800">{error}</p>
        <button
          type="button"
          onClick={() => void load()}
          className="mt-3 rounded-xl bg-rose-100 px-4 py-2 text-[12px] font-bold text-rose-800 hover:bg-rose-200"
        >
          تلاش مجدد
        </button>
      </div>
    );
  }

  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <h2 className="flex items-center gap-2 text-[13px] font-black text-brand-navy">
        <Users className="size-4 text-brand-coral" aria-hidden="true" />
        نصاب‌های وابسته به {shopName || "فروشگاه شما"}
      </h2>
      <p className="mt-1.5 text-[12px] leading-6 text-slate-500">
        این نصاب‌ها با تأیید ادمین (یا رسیدگی خود شما در تب «درخواست‌های اتصال») به فروشگاه شما متصل شده‌اند و در
        ویترین عمومی با برچسب «🏪 نصاب منتخب» نمایش داده می‌شوند.
      </p>

      {installers.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
          <HardHat className="mx-auto size-8 text-slate-300" aria-hidden="true" />
          <p className="mt-3 text-[13px] font-bold text-slate-600">هنوز نصابی به فروشگاه شما متصل نشده است</p>
          <p className="mt-1 text-[11px] leading-5 text-slate-400">
            پس از ارسال درخواست اتصال توسط نصاب‌ها، آن‌ها را در تب «درخواست‌های اتصال» تأیید کنید.
          </p>
        </div>
      ) : (
        <ul className="mt-4 space-y-3">
          {installers.map((installer) => (
            <li key={installer.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-black text-brand-navy">{installer.fullName}</p>
                  <p className="mt-0.5 text-[11px] font-bold text-brand-teal">
                    🔧 {installer.mainTradeLabel ?? (installer.mainTrade ? getTradeLabel(installer.mainTrade) : "شغل ثبت نشده")}
                  </p>
                </div>
                <div className="flex items-center gap-1 text-[12px] font-black text-amber-600">
                  <Star className="size-3.5 fill-amber-500 text-amber-500" aria-hidden="true" />
                  {toPersianDigits(installer.rating.toFixed(1).replace(".", "٫"))}
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-slate-600 ring-1 ring-slate-200">
                  اعتبار: {installer.trustLabel} ({toPersianDigits(installer.trustScore)} از ۱۰۰)
                </span>
                <span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-slate-600 ring-1 ring-slate-200">
                  {toPersianDigits(installer.completedJobs)} نصب موفق
                </span>
                <span
                  className={cn(
                    "rounded-full px-2.5 py-1 text-[10px] font-bold ring-1",
                    installer.collateralVerified
                      ? "bg-amber-50 text-amber-700 ring-amber-200"
                      : "bg-slate-50 text-slate-500 ring-slate-200",
                  )}
                >
                  {installer.collateralVerified ? "🛡️ دارای ضمانت سفته" : "سفته حضوری — در انتظار"}
                </span>
                <span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-slate-500 ring-1 ring-slate-200">
                  {installer.memberSinceText}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ─────────── تب ۳: درخواست‌های اتصال (تأیید/رد توسط فروشگاه) ─────────── */

function RequestsTab() {
  const [requests, setRequests] = useState<ShopAffiliationRequest[]>([]);
  const [shopName, setShopName] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchShopAffiliationRequests();
      setRequests(data.requests);
      setShopName(data.shopName);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در خواندن درخواست‌ها");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function decide(requestId: string, decision: "approve" | "reject") {
    setBusyId(requestId);
    try {
      const result = await decideShopAffiliationRequest(requestId, decision);
      toast.success(result.message);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "عملیات ناموفق بود");
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <div aria-busy="true" className="flex h-40 items-center justify-center rounded-3xl border border-slate-200/80 bg-white">
        <Loader2 className="size-6 animate-spin text-brand-coral" aria-hidden="true" />
      </div>
    );
  }
  if (error) {
    return (
      <div role="alert" className="rounded-3xl border border-rose-200 bg-rose-50 p-5">
        <p className="text-sm font-bold text-rose-800">{error}</p>
        <button
          type="button"
          onClick={() => void load()}
          className="mt-3 rounded-xl bg-rose-100 px-4 py-2 text-[12px] font-bold text-rose-800 hover:bg-rose-200"
        >
          تلاش مجدد
        </button>
      </div>
    );
  }

  const pending = requests.filter((request) => request.status === "PENDING");
  const decided = requests.filter((request) => request.status !== "PENDING");

  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <h2 className="flex items-center gap-2 text-[13px] font-black text-brand-navy">
        <ClipboardList className="size-4 text-brand-coral" aria-hidden="true" />
        درخواست‌های اتصال نصاب‌ها به {shopName || "فروشگاه شما"}
      </h2>
      <p className="mt-1.5 text-[12px] leading-6 text-slate-500">
        فروشگاه هم می‌تواند درخواست‌های اتصال را تأیید یا رد کند (هم‌زمان ادمین نیز این اختیار را دارد). هر تصمیم در
        گزارش عملیات (Audit Log) ثبت می‌شود. با تأیید، برچسب «🏪 نصاب منتخب {shopName}» در ویترین عمومی می‌نشیند.
      </p>

      {pending.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
          <ClipboardList className="mx-auto size-8 text-slate-300" aria-hidden="true" />
          <p className="mt-3 text-[13px] font-bold text-slate-600">درخواست بازی برای رسیدگی نیست</p>
        </div>
      ) : (
        <ul className="mt-4 space-y-3">
          {pending.map((request) => (
            <li key={request.id} className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-black text-brand-navy">{request.installerName}</p>
                  <p className="mt-0.5 text-[11px] font-bold text-slate-500">
                    {request.installerMainTrade ? `🔧 ${getTradeLabel(request.installerMainTrade)} — ` : ""}
                    وضعیت پرونده: {request.installerStatus === "ACTIVE" ? "فعال" : request.installerStatus === "PENDING_VERIFICATION" ? "در انتظار تأیید" : "ناقص"}
                  </p>
                </div>
                {request.installerCollateralVerified ? (
                  <span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-amber-700 ring-1 ring-amber-200">
                    🛡️ دارای سفته
                  </span>
                ) : null}
              </div>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  disabled={busyId === request.id}
                  onClick={() => void decide(request.id, "approve")}
                  className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-[12px] font-bold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
                >
                  {busyId === request.id ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <BadgeCheck className="size-3.5" aria-hidden="true" />}
                  تأیید اتصال
                </button>
                <button
                  type="button"
                  disabled={busyId === request.id}
                  onClick={() => void decide(request.id, "reject")}
                  className="flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-4 py-2 text-[12px] font-bold text-rose-700 transition-colors hover:bg-rose-50 disabled:opacity-60"
                >
                  رد درخواست
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {decided.length > 0 ? (
        <div className="mt-5">
          <h3 className="text-[12px] font-black text-slate-500">تاریخچه رسیدگی‌شده‌ها</h3>
          <ul className="mt-2 space-y-2">
            {decided.map((request) => (
              <li
                key={request.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-[12px] font-bold text-slate-700">{request.installerName}</p>
                  <p className="text-[10px] text-slate-400">
                    رسیدگی: {request.decidedByName ?? "—"}
                  </p>
                </div>
                <span
                  className={cn(
                    "rounded-full px-2.5 py-1 text-[10px] font-black",
                    request.status === "APPROVED" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700",
                  )}
                >
                  {request.status === "APPROVED" ? "تأیید شده" : "رد شده"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

/* ─────────── تب ۴: ویترین فروشگاه (پیش‌نمایش عمومی) ─────────── */

function ShowcasePreviewTab({ overview }: { overview: ShopOverview | null }) {
  const [installers, setInstallers] = useState<ShopAffiliatedInstaller[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const data = await fetchShopInstallers();
        if (!cancelled) setInstallers(data);
      } catch {
        /* پیش‌نمایش — خطا صادقانه در خود لیست نشان داده می‌شود */
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!overview) return null;
  const { profile } = overview;
  const activeInstallers = installers.filter((installer) => installer.status === "ACTIVE");

  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <h2 className="flex items-center gap-2 text-[13px] font-black text-brand-navy">
        <Eye className="size-4 text-brand-coral" aria-hidden="true" />
        پیش‌نمایش ویترین عمومی فروشگاه
      </h2>
      <p className="mt-1.5 text-[12px] leading-6 text-slate-500">
        این همان چیزی است که مشتری از فروشگاه شما می‌بیند.
      </p>

      {/* کارت فروشگاه در ویترین */}
      <div className="mt-4 rounded-2xl border border-slate-200 p-4">
        <div className="flex items-center gap-4">
          <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-brand-coral/10 text-brand-coral">
            {profile.logoUrl ? (
              <img src={profile.logoUrl} alt={`لوگوی ${profile.shopName}`} className="size-14 rounded-2xl object-cover" />
            ) : (
              <Store className="size-7" aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[15px] font-black text-brand-navy">{profile.shopName}</p>
            <p className="mt-0.5 text-[11px] text-slate-500">{overview.membership.memberSinceText}</p>
            <p className="mt-0.5 text-[11px] font-bold text-slate-600">
              وضعیت ویترین: {profile.status === "ACTIVE" ? "فعال (قابل نمایش برای مشتری)" : "هنوز فعال نشده — پس از تأیید مدارک و قرارداد حضوری فعال می‌شود"}
            </p>
          </div>
        </div>
      </div>

      {/* نصاب‌های زیرمجموعه با برچسب عمومی */}
      <h3 className="mt-5 text-[12px] font-black text-slate-600">
        نصاب‌های منتخب این فروشگاه ({toPersianDigits(activeInstallers.length)})
      </h3>
      {loading ? (
        <div className="mt-3 flex h-24 items-center justify-center rounded-2xl bg-slate-50">
          <Loader2 className="size-5 animate-spin text-slate-400" aria-hidden="true" />
        </div>
      ) : activeInstallers.length === 0 ? (
        <div className="mt-3 rounded-2xl bg-slate-50 p-5 text-center">
          <HardHat className="mx-auto size-7 text-slate-300" aria-hidden="true" />
          <p className="mt-2 text-[12px] font-bold text-slate-500">
            هنوز نصاب منتخبی در ویترین نیست — پس از تأیید اتصال نصاب‌های دارای پرونده فعال، اینجا با برچسب
            «🏪 نصاب منتخب {profile.shopName}» نمایش داده می‌شوند.
          </p>
        </div>
      ) : (
        <ul className="mt-3 space-y-2">
          {activeInstallers.map((installer) => (
            <li key={installer.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-[13px] font-black text-brand-navy">{installer.fullName}</p>
                <p className="text-[10px] font-bold text-brand-teal">
                  {installer.mainTradeLabel ?? (installer.mainTrade ? getTradeLabel(installer.mainTrade) : "—")}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-brand-coral/10 px-2.5 py-1 text-[10px] font-black text-brand-coral">
                  🏪 نصاب منتخب این فروشگاه
                </span>
                <span className="flex items-center gap-1 text-[11px] font-black text-amber-600">
                  <Star className="size-3 fill-amber-500 text-amber-500" aria-hidden="true" />
                  {toPersianDigits(installer.rating.toFixed(1).replace(".", "٫"))}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ── ابزار مشترک ── */
function check(validation: FieldValidation): string | undefined {
  return validation.ok ? undefined : validation.message;
}
