"use client";

import { Award, Bookmark, Check, Clock, Loader2, Lock, ShieldCheck, Target } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import {
  COLLUSION_LOCK_MESSAGE,
  CITY_FALLBACK_LABEL,
  toPersianDigits,
} from "@shared/installer-catalog";
import { AVAILABLE_TRADES, getTradeEmoji, getTradeLabel } from "@shared/trades";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { OrderWizardModal, type OrderWizardPreset } from "@/components/nirookar/orders/order-wizard-modal";
import { StartChatButton } from "@/components/nirookar/chat/chat-conversation";
import { useAuth } from "@/hooks/use-auth";
import { RatingsPanel } from "@/components/nirookar/ratings/ratings-display";
import { showcaseApi } from "@/services/showcase-api";
import type { ShowcaseInstallerProfile } from "@/types/showcase";
import { cn } from "@/lib/utils";

import {
  AffiliatedShopBadge,
  CollateralBadge,
  SpecialtyLabels,
  StarRating,
  TradeChip,
  TrustScoreBars,
} from "./installer-badges";

interface InstallerProfileModalProps {
  /** شناسه نصاب — null یعنی مودال بسته است */
  installerId: string | null;
  onClose: () => void;
  /** مجموعه منتخب‌های فعلی مشتری (شناسه‌ها) */
  favoriteIds?: ReadonlySet<string>;
  /** بعد از تغییر وضعیت منتخب فراخوانی می‌شود تا لیست‌ها تازه شوند */
  onFavoritesChanged?: () => void;
  /** بیلد 015 — پس از ثبت موفق سفارش از ویزارد، لیست سفارش‌های مشتری تازه شود */
  onOrderCreated?: () => void;
}

/**
 * مودال «پروفایل عمومی نصاب» — گام ۴ بخش اول (0.1.4).
 *
 * شامل بیوگرافی و سابقه، تخصص‌ها، نشان گارانتی نصب (از تنظیمات ادمین)،
 * نمونه‌کارها و نظرات مشتریان قبلی.
 *
 * 🔒 قفل امنیتی ضد زد و بند (Anti-Collusion): شماره موبایل و آدرس نصاب در این
 * پروفایل وجود ندارد (سرور هم هرگز ارسال نمی‌کند) و کادر قفل واضح نمایش داده
 * می‌شود: شماره فقط پس از ثبت سفارش و پرداخت امانی باز می‌شود.
 */
export function InstallerProfileModal({
  installerId,
  onClose,
  favoriteIds,
  onFavoritesChanged,
  onOrderCreated,
}: InstallerProfileModalProps) {
  const { user } = useAuth();
  const [profile, setProfile] = useState<ShowcaseInstallerProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  // بیلد 015 — ویزارد ثبت سفارش با این نصاب (سه روش قیمت‌گذاری)
  const [orderWizardOpen, setOrderWizardOpen] = useState(false);
  const [orderPreset, setOrderPreset] = useState<OrderWizardPreset | null>(null);

  const isCustomer = user?.role === "customer";
  const favorited = profile ? (favoriteIds?.has(profile.id) ?? false) : false;

  useEffect(() => {
    if (!installerId) {
      setProfile(null);
      setLoadError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    showcaseApi
      .getProfile(installerId)
      .then((result) => {
        if (!cancelled) setProfile(result);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "خطا در دریافت پروفایل نصاب");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [installerId]);

  const handleToggleFavorite = useCallback(async () => {
    if (!profile) return;
    if (!isCustomer) {
      toast.info("برای ذخیره نصاب‌های منتخب، ابتدا با نقش «مشتری هستم» وارد شوید.");
      return;
    }
    setFavoriteBusy(true);
    try {
      const nowFavorited = await showcaseApi.toggleFavorite(profile.id);
      toast.success(
        nowFavorited ? `«${profile.fullName}» به نصاب‌های منتخب شما افزوده شد` : `«${profile.fullName}» از منتخب‌های شما حذف شد`,
      );
      onFavoritesChanged?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در ذخیره منتخب‌ها");
    } finally {
      setFavoriteBusy(false);
    }
  }, [profile, isCustomer, onFavoritesChanged]);

  function handleOrderClick() {
    if (!profile) return;
    if (!isCustomer) {
      toast.info("برای ثبت سفارش، ابتدا با نقش «مشتری هستم» وارد شوید.");
      return;
    }
    // بیلد 015 — «ثبت سفارش با این نصاب»: ویزارد سه روش قیمت‌گذاری با نصاب از پیش انتخاب‌شده
    const trades = [profile.mainTrade, ...profile.secondaryTrades].filter((trade): trade is string => Boolean(trade));
    setOrderPreset({
      installerId: profile.id,
      installerName: profile.fullName,
      trades: trades.length > 0 ? trades : AVAILABLE_TRADES.map((trade) => trade.key),
    });
    setOrderWizardOpen(true);
  }

  return (
    <>
    <Dialog open={installerId !== null} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent className="max-h-[88dvh] max-w-lg overflow-y-auto rounded-3xl p-5 sm:p-6" dir="rtl">
        <DialogHeader className="space-y-1 text-right">
          <DialogTitle className="text-lg font-black text-brand-navy">
            {profile ? profile.fullName : "پروفایل عمومی نصاب"}
          </DialogTitle>
          <DialogDescription className="text-[12px] text-slate-500">
            پروفایل عمومی — {CITY_FALLBACK_LABEL}
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div aria-busy="true" aria-label="در حال دریافت پروفایل" className="flex h-48 items-center justify-center">
            <Loader2 className="size-7 animate-spin text-brand-teal" aria-hidden="true" />
          </div>
        ) : loadError ? (
          <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-800">
            {loadError}
          </div>
        ) : profile ? (
          <div className="mt-1 space-y-4">
            {/* هدر: امتیاز و آمار */}
            <div className="space-y-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <StarRating rating={profile.rating} ratingCount={profile.ratingCount} size="md" />
              {/* بیلد 025 — امتیاز چندمعیاره: توزیع + تفکیک معیارها + آخرین نظرات */}
              <RatingsPanel targetType="INSTALLER" targetId={profile.userId ?? profile.id} compact={false} className="shadow-none" />
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-slate-600">
                <span className="flex items-center gap-1">
                  <Award className="size-4 text-brand-teal" aria-hidden="true" />
                  {toPersianDigits(profile.completedJobs)} نصب موفق
                </span>
                {profile.experienceYears ? (
                  <span className="flex items-center gap-1">
                    <Clock className="size-4 text-brand-teal" aria-hidden="true" />
                    سابقه {toPersianDigits(profile.experienceYears)} سال
                  </span>
                ) : null}
                {/* بیلد 013 — روزشمار عضویت */}
                <span className="text-[11px] font-semibold text-slate-400">{profile.memberSince.durationText}</span>
              </div>
              {/* بیلد 013 — شغل از رجیستری مشاغل */}
              <TradeChip mainTrade={profile.mainTrade} secondaryTrades={profile.secondaryTrades} />
              <SpecialtyLabels specialties={profile.specialties} />
              {(profile.collateralVerified || profile.affiliatedShopName) && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {profile.collateralVerified ? <CollateralBadge /> : null}
                  {profile.affiliatedShopName ? <AffiliatedShopBadge shopName={profile.affiliatedShopName} /> : null}
                </div>
              )}
            </div>

            {/* بیلد 013 — شاخص‌های اعتبار (Trust Score Engine) */}
            <section className="space-y-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[13px] font-black text-brand-navy">شاخص‌های اعتبار</h3>
                <span
                  className={cn(
                    "rounded-full px-2.5 py-1 text-[11px] font-extrabold",
                    profile.trustScore >= 85
                      ? "bg-emerald-50 text-emerald-700"
                      : profile.trustScore >= 70
                        ? "bg-brand-teal-light text-brand-teal-dark"
                        : "bg-amber-50 text-amber-700",
                  )}
                >
                  {profile.trustLabel} — {toPersianDigits(profile.trustScore)} از ۱۰۰
                </span>
              </div>
              <TrustScoreBars
                scores={{
                  punctualityScore: profile.punctualityScore,
                  satisfactionScore: profile.satisfactionScore,
                  qualityScore: profile.qualityScore,
                }}
              />
            </section>

            {/* بیوگرافی و سابقه */}
            {profile.bio ? (
              <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
                <h3 className="mb-1.5 text-[13px] font-black text-brand-navy">درباره نصاب</h3>
                <p className="text-[12.5px] leading-6 text-slate-600">{profile.bio}</p>
              </section>
            ) : null}

            {/* نشان گارانتی نصب — پویا از تنظیمات ادمین */}
            {profile.warrantyEnabled ? (
              <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-[12.5px] font-bold text-emerald-700">
                <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
                {profile.warrantyMonths
                  ? `گارانتی نصب ${toPersianDigits(profile.warrantyMonths)} ماهه — طبق تنظیمات پلتفرم`
                  : "گارانتی نصب — طبق تنظیمات پلتفرم"}
              </div>
            ) : null}

            {/* 🔒 قفل امنیتی ضد زد و بند */}
            <div
              role="note"
              aria-label="قفل ضد تبانی"
              className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-600">
                <Lock className="size-5" aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <p className="text-[13px] font-black leading-6 text-amber-800">🔒 {COLLUSION_LOCK_MESSAGE}</p>
                <p className="text-[11.5px] leading-5 text-amber-700">
                  آدرس و شماره تماس نصاب محرمانه است تا امنیت شما و کیفیت گارانتی کار حفظ شود.
                </p>
              </div>
            </div>

            {/* نمونه‌کارها — گالری واقعی با تصاویر فشرده‌شده ۲۰۰KB (بیلد 013) */}
            {profile.portfolio.length > 0 ? (
              <section className="space-y-2">
                <h3 className="text-[13px] font-black text-brand-navy">نمونه‌کارها</h3>
                <div className="space-y-2">
                  {profile.portfolio.map((item) => (
                    <div
                      key={item.id}
                      className="overflow-hidden rounded-2xl border border-slate-200/80 bg-brand-slate-light/60"
                    >
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={`نمونه‌کار ${item.title}`}
                          className="h-44 w-full object-cover"
                          loading="lazy"
                        />
                      ) : (
                        <div
                          aria-hidden="true"
                          className="flex h-28 w-full items-center justify-center bg-gradient-to-l from-brand-teal-light via-brand-slate-light to-slate-200"
                        >
                          <span className="text-3xl">{getTradeEmoji(item.tradeId ?? "") || "📸"}</span>
                        </div>
                      )}
                      <div className="p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[13px] font-extrabold text-brand-navy">{item.title}</p>
                          {item.tradeId ? (
                            <span className="shrink-0 rounded-full border border-brand-teal/25 bg-brand-teal-light/70 px-2 py-0.5 text-[10px] font-bold text-brand-teal-dark">
                              {getTradeEmoji(item.tradeId)} {getTradeLabel(item.tradeId)}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 text-[12px] leading-6 text-slate-600">{item.description}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {/* نظرات مشتریان قبلی */}
            {profile.reviews.length > 0 ? (
              <section className="space-y-2">
                <h3 className="text-[13px] font-black text-brand-navy">نظرات مشتریان قبلی</h3>
                <div className="space-y-2">
                  {profile.reviews.map((review) => (
                    <div key={review.id} className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="text-[12.5px] font-extrabold text-brand-navy">{review.authorName}</span>
                        <span className="flex items-center gap-0.5" dir="ltr" aria-label={`امتیاز ${review.rating} از ۵`}>
                          {Array.from({ length: review.rating }).map((_, index) => (
                            <span key={index} className="text-[11px] text-amber-400" aria-hidden="true">
                              ★
                            </span>
                          ))}
                        </span>
                      </div>
                      <p className="text-[12px] leading-6 text-slate-600">{review.text}</p>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {/* اکشن‌ها */}
            <div className="space-y-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={handleOrderClick}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-brand-teal px-4 text-[14px] font-black text-white shadow-sm transition-colors hover:bg-brand-teal-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal/50"
              >
                <Target className="size-5" aria-hidden="true" />
                🎯 انتخاب این نصاب / درخواست نصب
              </button>
              {/* بیلد ۰۱۸ — شروع گفتگو: همیشه موجود (نه فقط قبل از سفارش) */}
              {profile ? (
                <StartChatButton
                  peerRole="INSTALLER"
                  peerId={profile.userId ?? profile.id}
                  peerName={profile.fullName}
                />
              ) : null}
              <button
                type="button"
                onClick={() => void handleToggleFavorite()}
                disabled={favoriteBusy}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-brand-teal/40 bg-white px-4 text-[13px] font-extrabold text-brand-teal transition-colors hover:bg-brand-teal-light/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal/40 disabled:opacity-60"
              >
                {favoriteBusy ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : favorited ? (
                  <Check className="size-4" aria-hidden="true" />
                ) : (
                  <Bookmark className="size-4" aria-hidden="true" />
                )}
                {favorited ? "در نصاب‌های منتخب من" : "⭐ افزودن به نصاب‌های منتخب من"}
              </button>
              {!isCustomer ? (
                <p className="text-center text-[11px] leading-5 text-slate-400">
                  ذخیره منتخب‌ها و ثبت درخواست پس از ورود مشتری فعال می‌شود.
                </p>
              ) : null}
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>

    {/* بیلد 015 — ویزارد ثبت سفارش سه روش با این نصاب */}
    <OrderWizardModal
      open={orderWizardOpen}
      onClose={() => setOrderWizardOpen(false)}
      presetInstaller={orderPreset}
      onCreated={(orderNumber) => {
        setOrderWizardOpen(false);
        onClose();
        onOrderCreated?.();
        toast.success(`سفارش ${orderNumber} با «${profile?.fullName ?? "نصاب"}» ثبت شد`);
      }}
    />
    </>
  );
}
