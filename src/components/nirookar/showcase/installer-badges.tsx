"use client";

import { Star } from "lucide-react";

import {
  AFFILIATED_BADGE_PREFIX,
  COLLATERAL_BADGE_LABEL,
  toPersianDigits,
} from "@shared/installer-catalog";
import { formatTradesLine, getTradeLabel } from "@shared/trades";
import { TRUST_SCORE_FA, type TrustScoreKey } from "@shared/rating";
import type { MemberSinceData } from "@/types/showcase";

import { cn } from "@/lib/utils";
import { getSpecialtyLabel } from "@shared/specialties";

/** ردیف ستاره‌ای امتیاز — ۵ ستاره، پرشده تا گردِ امتیاز + عدد فارسی */
export function StarRating({
  rating,
  ratingCount,
  size = "sm",
}: {
  rating: number;
  ratingCount: number;
  size?: "sm" | "md";
}) {
  const filledCount = Math.round(Math.min(5, Math.max(0, rating)));
  const iconClass = size === "sm" ? "size-3.5" : "size-4";
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="flex items-center gap-0.5" dir="ltr" aria-label={`امتیاز ${rating} از ۵`}>
        {[1, 2, 3, 4, 5].map((star) => (
          <Star
            key={star}
            className={cn(
              iconClass,
              star <= filledCount ? "fill-amber-400 text-amber-400" : "fill-slate-200 text-slate-200",
            )}
            aria-hidden="true"
          />
        ))}
      </span>
      <span className="text-[12px] font-bold text-brand-navy">
        {toPersianDigits(rating.toFixed(1).replace(".", "٫"))}
      </span>
      <span className="text-[11px] text-slate-400">({toPersianDigits(ratingCount)} نظر)</span>
    </div>
  );
}

/** نشان طلایی ضمانت سفته — فقط برای نصاب‌های تأیید قرارداد و سفته حضوری */
export function CollateralBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-extrabold text-amber-700",
        className,
      )}
    >
      🛡️ {COLLATERAL_BADGE_LABEL}
    </span>
  );
}

/** برچسب نصاب منتخب فروشگاه وابسته */
export function AffiliatedShopBadge({ shopName, className }: { shopName: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1 truncate rounded-full border border-brand-teal/30 bg-brand-teal-light px-2.5 py-1 text-[11px] font-extrabold text-brand-teal-dark",
        className,
      )}
    >
      🏪 {AFFILIATED_BADGE_PREFIX} {shopName}
    </span>
  );
}

/** خط برچسب تخصص‌ها از کلیدها */
export function SpecialtyLabels({ specialties }: { specialties: readonly string[] }) {
  if (specialties.length === 0) return null;
  return (
    <span className="truncate text-[12px] text-slate-500">
      {specialties.map((key) => getSpecialtyLabel(key)).join("، ")}
    </span>
  );
}

/* ── بیلد 013 — مشاغل ساختمانی، روزشمار عضویت و شاخص‌های اعتبار ── */

/** چیپ شغل اصلی + شغل‌های فرعی از رجیستری مشاغل */
export function TradeChip({
  mainTrade,
  secondaryTrades = [],
  className,
}: {
  mainTrade: string | null;
  secondaryTrades?: readonly string[];
  className?: string;
}) {
  if (!mainTrade) return null;
  const line = formatTradesLine(mainTrade, secondaryTrades);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-brand-teal/25 bg-brand-teal-light/70 px-2.5 py-0.5 text-[11px] font-extrabold text-brand-teal-dark",
        className,
      )}
    >
      🔧 {line}
    </span>
  );
}

/** خط روزشمار عضویت — «⏳ عضو نیروکار از ۴۷ روز پیش» */
export function MemberSinceLine({ memberSince }: { memberSince: MemberSinceData }) {
  return <span className="text-[11px] font-semibold text-slate-400">{memberSince.durationText}</span>;
}

interface TrustScoresInput {
  punctualityScore: number | null;
  satisfactionScore: number | null;
  qualityScore: number | null;
}

/** نوار پیشرفت سه شاخص اعتبار — خوش‌قولی / رضایت مشتری / کیفیت کار */
export function TrustScoreBars({ scores, compact }: { scores: TrustScoresInput; compact?: boolean }) {
  const items: { key: TrustScoreKey; value: number | null }[] = [
    { key: "punctuality", value: scores.punctualityScore },
    { key: "satisfaction", value: scores.satisfactionScore },
    { key: "quality", value: scores.qualityScore },
  ];
  return (
    <div className={cn("w-full space-y-2", compact && "space-y-1.5")}>
      {items.map((item) => {
        const value = item.value ?? 0;
        return (
          <div key={item.key} className="flex items-center gap-2">
            <span className={cn("shrink-0 font-bold text-slate-600", compact ? "text-[10.5px]" : "text-[11.5px]")}>
              {TRUST_SCORE_FA[item.key]}
            </span>
            <div
              role="progressbar"
              aria-valuenow={item.value ?? 0}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${TRUST_SCORE_FA[item.key]}: ${item.value ?? "ثبت‌نشده"} از ۱۰۰`}
              className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"
            >
              <div
                className={cn(
                  "h-full rounded-full transition-all",
                  item.value === null
                    ? "bg-slate-300"
                    : value >= 85
                      ? "bg-emerald-500"
                      : value >= 70
                        ? "bg-brand-teal"
                        : value >= 50
                          ? "bg-amber-400"
                          : "bg-rose-400",
                )}
                style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
              />
            </div>
            <span className={cn("shrink-0 font-black text-brand-navy", compact ? "text-[10.5px]" : "text-[11.5px]")}>
              {item.value === null ? "—" : `${toPersianDigits(value)}٪`}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** برچسب کوتاه شغل برای کارت‌ها */
export function TradeShortLabel({ tradeKey }: { tradeKey: string | null }) {
  if (!tradeKey) return null;
  return <span className="text-[11px] font-bold text-slate-500">{getTradeLabel(tradeKey)}</span>;
}
