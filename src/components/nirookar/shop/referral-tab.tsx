"use client";

import { Check, Loader2, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { toPersianDigits } from "@shared/installer-catalog";
import { formatJalaliDate } from "@shared/membership";

import { formatToman } from "@/components/nirookar/orders/order-bits";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  fetchReferralEarnings,
  fetchReferralLink,
  referralQrUrl,
  type ReferralLinkData,
  type ReferralStatsData,
} from "@/services/wallet-api";

/**
 * تب «لینک معرف من» پنل فروشگاه — بیلد 023 (بخش ۴.۴ دستور مالک).
 *
 * لینک idempotent از GET /api/shop/referral-link (سرویس wallet-api) + کد QR از
 * تصویر API وب (referralQrUrl — بدون کتابخانه QR) + آمار کلیک/ثبت‌نام و
 * درآمدهای اخیر از GET /api/shop/referral-earnings.
 * همه اعداد فارسی؛ دکمه‌ها حداقل ۴۴px برای لمس راحت موبایل.
 */

type ReferralStats = ReferralStatsData["stats"];

/** کارت کوچک آمار کلیک/ثبت‌نام */
function StatCard({ label, value, tone }: { label: string; value: string; tone?: "teal" }) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 text-center shadow-sm">
      <p className={cn("text-xl font-black", tone === "teal" ? "text-brand-teal-dark" : "text-brand-navy")}>{value}</p>
      <p className="mt-1 text-[11px] font-bold leading-5 text-slate-500">{label}</p>
    </div>
  );
}

export function ReferralTab() {
  const [link, setLink] = useState<ReferralLinkData | null>(null);
  const [stats, setStats] = useState<ReferralStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [qrFailed, setQrFailed] = useState(false);
  /** با هر به‌روزرسانی زیاد می‌شود تا <img> کد QR دوباره mount شود */
  const [qrNonce, setQrNonce] = useState(0);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* پاک‌سازی تایمر «کپی شد ✓» هنگام unmount */
  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const loadAll = useCallback(async () => {
    // هر دو endpoint مستقل‌اند — خطای یکی نباید دیگری را بکشد.
    // نکته لینت: setState ها همگی بعد از await و در بلوک try/finally هستند تا
    // رندر آبشاری همزمان در افکت mount رخ ندهد.
    try {
      const [linkResult, statsResult] = await Promise.allSettled([fetchReferralLink(), fetchReferralEarnings()]);
      if (linkResult.status === "fulfilled") {
        setLink(linkResult.value);
      } else {
        setLinkError(linkResult.reason instanceof Error ? linkResult.reason.message : "خطا در خواندن لینک معرف");
      }
      if (statsResult.status === "fulfilled") {
        setStats(statsResult.value.stats);
      } else {
        setStatsError(statsResult.reason instanceof Error ? statsResult.reason.message : "خطا در خواندن آمار معرف");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const copyUrl = useCallback(async (): Promise<boolean> => {
    if (!link) return false;
    try {
      await navigator.clipboard.writeText(link.url);
      return true;
    } catch {
      return false;
    }
  }, [link]);

  const handleCopy = useCallback(async () => {
    setNotice(null);
    const ok = await copyUrl();
    if (ok) {
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
    } else {
      setNotice("کپی خودکار ممکن نشد — لینک را دستی انتخاب و کپی کنید.");
    }
  }, [copyUrl]);

  const handleShare = useCallback(async () => {
    setNotice(null);
    if (!link) return;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: "نیروکار",
          text: "از لینک معرف من برای ثبت‌نام در نیروکار استفاده کنید:",
          url: link.url,
        });
        return;
      } catch (error) {
        // بستن شیت اشتراک‌گذاری توسط کاربر = بدون پیام
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    const ok = await copyUrl();
    setNotice(
      ok
        ? "اشتراک‌گذاری سیستمی در این مرورگر پشتیبانی نمی‌شود؛ لینک در حافظه کپی شد ✓"
        : "کپی خودکار ممکن نشد — لینک را دستی انتخاب و کپی کنید.",
    );
  }, [copyUrl, link]);

  const handleRefresh = useCallback(() => {
    setNotice(null);
    setQrFailed(false);
    setQrNonce((previous) => previous + 1);
    setLoading(true);
    setLinkError(null);
    setStatsError(null);
    void loadAll();
  }, [loadAll]);

  const loadingLink = loading && !link;

  return (
    <div className="space-y-4">
      {/* ── کارت بزرگ لینک معرف ── */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[15px] font-black text-brand-navy">🔗 لینک معرف من</h2>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading}
            className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-[12px] font-extrabold text-slate-600 transition-colors hover:border-brand-teal/40 hover:text-brand-teal-dark disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="size-4" aria-hidden="true" />
            )}
            به‌روزرسانی
          </button>
        </div>

        <div className="mt-4 flex flex-col items-stretch gap-4 sm:flex-row sm:items-start">
          {/* کد QR — PNG سشن‌محور از API وب */}
          <div className="flex shrink-0 flex-col items-center gap-2">
            <div className="flex size-[200px] items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
              {loadingLink ? (
                <Skeleton className="size-full rounded-xl" aria-label="در حال بارگذاری کد QR" />
              ) : qrFailed ? (
                <p className="px-3 text-center text-[11.5px] font-bold leading-6 text-slate-400">
                  کد QR موقتاً در دسترس نیست
                </p>
              ) : link ? (
                <img
                  key={qrNonce}
                  src={referralQrUrl()}
                  alt="کد QR لینک معرف"
                  className="size-full object-contain"
                  onError={() => setQrFailed(true)}
                />
              ) : (
                <p className="px-3 text-center text-[11.5px] font-bold leading-6 text-slate-400">
                  برای نمایش کد QR، لینک معرف باید ساخته شود
                </p>
              )}
            </div>
            <p className="text-[11px] text-slate-400">دوربین موبایل را روی کد بگیرید</p>
          </div>

          {/* لینک خواندنی + دکمه‌های کپی/اشتراک */}
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <Input
              readOnly
              dir="ltr"
              value={link?.url ?? ""}
              aria-label="لینک معرف شما"
              onFocus={(event) => event.currentTarget.select()}
              className="h-11 rounded-xl border-slate-200 bg-brand-slate-light/40 font-mono text-[12px] text-brand-navy"
            />
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => void handleCopy()}
                disabled={!link}
                className={cn(
                  "flex min-h-[44px] min-w-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-[13px] font-black transition-colors disabled:opacity-60",
                  copied ? "bg-emerald-600 text-white" : "bg-brand-teal text-white hover:bg-brand-teal-dark",
                )}
                aria-live="polite"
              >
                {copied ? <Check className="size-4" aria-hidden="true" /> : null}
                {copied ? "کپی شد ✓" : "📋 کپی لینک"}
              </button>
              <button
                type="button"
                onClick={() => void handleShare()}
                disabled={!link}
                className="flex min-h-[44px] min-w-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-brand-teal bg-white px-4 text-[13px] font-black text-brand-teal-dark transition-colors hover:bg-brand-teal-light/60 disabled:opacity-60"
              >
                📤 اشتراک‌گذاری
              </button>
            </div>
            {notice ? (
              <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-[11.5px] font-bold leading-5 text-amber-800">{notice}</p>
            ) : null}
            {link ? (
              <div className="flex flex-wrap items-center gap-2 text-[11.5px] font-bold">
                <span className="inline-flex items-center gap-1 rounded-full bg-brand-slate-light/60 px-3 py-1.5 text-slate-600">
                  ⏳ پنجره اعتبار: {toPersianDigits(link.windowDays)} روز
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1.5 text-emerald-700">
                  💸 سهم شما: {toPersianDigits(link.sharePercent)}٪ از کمیسیون پلتفرم هر سفارش
                </span>
              </div>
            ) : !linkError ? (
              <div className="flex flex-wrap gap-2">
                <Skeleton className="h-8 w-44 rounded-full" />
                <Skeleton className="h-8 w-60 rounded-full" />
              </div>
            ) : null}
          </div>
        </div>

        {/* توضیح صادقانه سازوکار معرفی */}
        <p className="mt-4 rounded-2xl border border-slate-100 bg-brand-slate-light/30 px-4 py-3 text-[12px] leading-6 text-slate-600">
          مشتری‌هایی که از لینک شما ثبت‌نام کنند، تا پایان پنجره اعتبار از کمیسیون پلتفرمِ هر سفارش‌شان سهم می‌گیرید — بدون
          هیچ هزینه‌ای از جیب شما یا مشتری.
        </p>

        {linkError ? (
          <p role="alert" className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-[12px] font-bold leading-6 text-rose-800">
            {linkError}
          </p>
        ) : null}
      </section>

      {/* ── آمار معرف ── */}
      <section aria-label="آمار لینک معرف" className="space-y-4">
        {statsError ? (
          <p role="alert" className="rounded-3xl border border-rose-200 bg-rose-50 p-4 text-[12px] font-bold leading-6 text-rose-800">
            {statsError}
          </p>
        ) : null}
        {stats ? (
          <>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <StatCard label="کلیک ۲۴ ساعت" value={toPersianDigits(stats.clicks24h)} />
              <StatCard label="کلیک ۷ روز" value={toPersianDigits(stats.clicks7d)} />
              <StatCard label="کلیک کل" value={toPersianDigits(stats.clicksTotal)} />
              <StatCard label="ثبت‌نام‌ها" value={toPersianDigits(stats.registrations)} tone="teal" />
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[12px] font-black text-emerald-800">درآمد از معرف</p>
                <p className="text-lg font-black text-emerald-700">{formatToman(stats.totalEarned)}</p>
              </div>
              <p className="mt-1 text-[11px] leading-5 text-emerald-800/80">
                مجموع سهم شما از کمیسیون پلتفرم سفارش‌های مشتریان معرفی‌شده
              </p>
            </div>
          </>
        ) : !statsError ? (
          <>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Skeleton className="h-[84px] rounded-2xl" />
              <Skeleton className="h-[84px] rounded-2xl" />
              <Skeleton className="h-[84px] rounded-2xl" />
              <Skeleton className="h-[84px] rounded-2xl" />
            </div>
            <Skeleton className="h-[84px] rounded-2xl" />
          </>
        ) : null}
      </section>

      {/* ── آخرین درآمدهای معرف ── */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[14px] font-black text-brand-navy">آخرین درآمدهای معرف</h2>
          {stats && stats.earnings.length > 0 ? (
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-black text-emerald-700">
              {toPersianDigits(stats.earnings.length)} مورد
            </span>
          ) : null}
        </div>

        {stats ? (
          stats.earnings.length === 0 ? (
            <p className="mt-4 rounded-2xl border border-dashed border-slate-200 bg-brand-slate-light/30 px-4 py-6 text-center text-[12px] font-bold leading-6 text-slate-500">
              هنوز درآمدی از معرفی ثبت نشده — لینک را با مشتریان خود به اشتراک بگذارید.
            </p>
          ) : (
            <ul className="scrollbar-thin mt-4 max-h-96 space-y-3 overflow-y-auto px-1 pb-1">
              {stats.earnings.map((earning) => (
                <li key={earning.id} className="rounded-2xl border border-slate-200 bg-white p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12.5px] font-extrabold text-brand-navy">
                      سفارش{" "}
                      <span dir="ltr" className="font-mono text-[11.5px] font-bold text-slate-500">
                        {earning.orderId.slice(-8)}
                      </span>
                    </span>
                    <span className="text-[11px] text-slate-400">{formatJalaliDate(earning.createdAt)}</span>
                  </div>
                  <div className="mt-2.5 grid gap-2 rounded-xl bg-brand-slate-light/30 px-3 py-2.5 sm:grid-cols-3">
                    <div className="flex items-center justify-between gap-2 sm:flex-col sm:justify-center sm:text-center">
                      <p className="text-[10.5px] font-bold text-slate-500">کمیسیون پایه</p>
                      <p className="text-[12px] font-extrabold text-brand-navy">{formatToman(earning.commissionBaseAmount)}</p>
                    </div>
                    <div className="flex items-center justify-between gap-2 sm:flex-col sm:justify-center sm:text-center">
                      <p className="text-[10.5px] font-bold text-slate-500">درصد شما</p>
                      <p className="text-[12px] font-extrabold text-brand-navy">{toPersianDigits(earning.shopSharePercent)}٪</p>
                    </div>
                    <div className="flex items-center justify-between gap-2 sm:flex-col sm:justify-center sm:text-center">
                      <p className="text-[10.5px] font-bold text-slate-500">سهم شما</p>
                      <p className="text-[12px] font-black text-emerald-700">{formatToman(earning.shopShareAmount)}</p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )
        ) : !statsError ? (
          <div className="mt-4 space-y-3">
            <Skeleton className="h-24 rounded-2xl" />
            <Skeleton className="h-24 rounded-2xl" />
          </div>
        ) : null}
      </section>
    </div>
  );
}
