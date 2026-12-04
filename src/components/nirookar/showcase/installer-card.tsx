"use client";

import { Award, ChevronLeft } from "lucide-react";

import type { ShowcaseInstallerCard } from "@/types/showcase";

import {
  AffiliatedShopBadge,
  CollateralBadge,
  MemberSinceLine,
  StarRating,
  TradeChip,
} from "./installer-badges";
import { toPersianDigits } from "@shared/installer-catalog";
import { cn } from "@/lib/utils";

interface InstallerCardProps {
  installer: ShowcaseInstallerCard;
  /** رتبه در جدول رقابت ستاره‌ای — از ۱ شروع می‌شود */
  rank: number;
  onOpen: (installerId: string) => void;
  /** در منتخب‌های مشتری است (نشانگر بوکمارک) */
  favorited?: boolean;
}

/** رنگ رتبه‌های سه‌گانه اول جدول رقابت */
const RANK_STYLES: Record<number, string> = {
  1: "border-amber-300 bg-amber-100 text-amber-700",
  2: "border-slate-300 bg-slate-100 text-slate-600",
  3: "border-orange-300 bg-orange-100 text-orange-700",
};

/**
 * کارت نصاب در جدول رقابت ستاره‌ای — گام ۴ بخش اول (0.1.4) + بیلد 013.
 *
 * رتبه، ستاره موتور رتبه‌بندی (میانگین وزن‌دار سه شاخص اعتبار)، شغل از
 * رجیستری مشاغل، روزشمار عضویت، تعداد نصب موفق، نشان طلایی «دارای ضمانت
 * سفته در انبار» و برچسب «نصاب منتخب فروشگاه». کلیک روی کارت، پروفایل عمومی
 * را باز می‌کند؛ هیچ داده تماسی روی کارت نیست (قانون ضد تبانی).
 */
export function InstallerCard({ installer, rank, onOpen, favorited }: InstallerCardProps) {
  return (
    <button
      type="button"
      onClick={() => onOpen(installer.id)}
      aria-label={`پروفایل عمومی ${installer.fullName}`}
      className={cn(
        "group w-full rounded-3xl border border-slate-200/80 bg-white p-4 text-right shadow-sm transition-all sm:p-5",
        "hover:border-brand-teal/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal/40",
      )}
    >
      <div className="flex items-start gap-3">
        {/* رتبه در جدول رقابت */}
        <span
          className={cn(
            "flex size-11 shrink-0 flex-col items-center justify-center rounded-2xl border text-sm font-black",
            RANK_STYLES[rank] ?? "border-slate-200 bg-brand-slate-light text-slate-500",
          )}
          aria-label={`رتبه ${toPersianDigits(rank)}`}
        >
          {toPersianDigits(rank)}
          <span className="text-[9px] font-bold opacity-75">#{toPersianDigits(rank)}</span>
        </span>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center gap-2">
            <h3 className="min-w-0 truncate text-[15px] font-black text-brand-navy">{installer.fullName}</h3>
            {favorited ? (
              <span
                className="shrink-0 rounded-full bg-brand-teal-light px-2 py-0.5 text-[10px] font-extrabold text-brand-teal-dark"
                aria-label="در نصاب‌های منتخب من"
              >
                ★ منتخب من
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <TradeChip mainTrade={installer.mainTrade} secondaryTrades={installer.secondaryTrades} />
            <MemberSinceLine memberSince={installer.memberSince} />
          </div>
          <StarRating rating={installer.rating} ratingCount={installer.ratingCount} />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-slate-500">
            <span className="flex items-center gap-1">
              <Award className="size-3.5 text-brand-teal" aria-hidden="true" />
              {toPersianDigits(installer.completedJobs)} نصب موفق
            </span>
            {installer.experienceYears ? (
              <span>سابقه {toPersianDigits(installer.experienceYears)} سال</span>
            ) : null}
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[10.5px] font-extrabold",
                installer.trustScore >= 85
                  ? "bg-emerald-50 text-emerald-700"
                  : installer.trustScore >= 70
                    ? "bg-brand-teal-light text-brand-teal-dark"
                    : "bg-amber-50 text-amber-700",
              )}
            >
              اعتبار: {installer.trustLabel} — {toPersianDigits(installer.trustScore)} از ۱۰۰
            </span>
          </div>
        </div>

        <ChevronLeft
          className="mt-1 size-5 shrink-0 text-slate-300 transition-colors group-hover:text-brand-teal"
          aria-hidden="true"
        />
      </div>

      {(installer.collateralVerified || installer.affiliatedShopName) && (
        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
          {installer.collateralVerified ? <CollateralBadge /> : null}
          {installer.affiliatedShopName ? <AffiliatedShopBadge shopName={installer.affiliatedShopName} /> : null}
        </div>
      )}
    </button>
  );
}
