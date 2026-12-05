"use client";

import { useEffect, useState } from "react";
import { Award, Clock3, Loader2, Lock, ShoppingBag, Store, Users, X } from "lucide-react";

import { getShopCategory } from "@shared/shop-categories";
import { toPersianDigits } from "@shared/installer-catalog";
import { StartChatButton } from "@/components/nirookar/chat/chat-conversation";
import { cn } from "@/lib/utils";
import type { ShopPublicProfile, ShopPublicProfileResponse } from "@/types/search";

/**
 * پروفایل عمومی فروشگاه (نسخه سبک) — بیلد ۰۱۹ (دستور مالک، بخش ۴.۲).
 *
 * - هدر گرادیان سرمه‌ای با لوگو، نام، chip دسته و «⏳ X روز در نیروکار»
 * - «🏪 نصاب‌های وابسته»: مینی‌کارت‌های افقی از نصاب‌های APPROVED
 * - «🛍️ محصولات فروشگاه»: بنر صادقانه بیلد ۰۲۰ (هیچ محصول جعلی نیست)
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
      try {
        const response = await fetch(`/api/shops/${shopId}`, { credentials: "same-origin" });
        const data = (await response.json()) as ShopPublicProfileResponse & { error?: string };
        if (cancelled) return;
        if (!response.ok || !data.ok) throw new Error(data.error ?? "خطا در دریافت پروفایل فروشگاه");
        setProfile(data.shop);
        setRelatedShops(data.relatedShops);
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

              {/* ── محصولات فروشگاه — بنر صادقانه بیلد ۰۲۰ (دستور مالک، بخش ۶) ── */}
              <section
                aria-label="محصولات فروشگاه"
                className="flex items-start gap-3 rounded-2xl border border-violet-200 bg-violet-50 p-4"
              >
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-xl" aria-hidden="true">
                  🛍️
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-black text-violet-800">
                    بزرگ‌ترین انبار دکوراسیون شهر — محصولات در بیلد ۰۲۰
                  </p>
                  <p className="mt-1 text-[11.5px] leading-5 text-violet-600">
                    🚧 ویترین محصولات با سبد خرید، تخفیف و مدیریت موجودی (مشابه باسلام) در بیلد ۰۲۰ فعال می‌شود —
                    همین حالا می‌توانید از نصاب‌های وابسته یا چت امن استفاده کنید.
                  </p>
                </div>
                <ShoppingBag className="size-4 shrink-0 text-violet-400" aria-hidden="true" />
              </section>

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
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
