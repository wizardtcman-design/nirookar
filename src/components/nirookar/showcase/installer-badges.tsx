"use client";

import { Star } from "lucide-react";

import {
  AFFILIATED_BADGE_PREFIX,
  COLLATERAL_BADGE_LABEL,
  toPersianDigits,
} from "@shared/installer-catalog";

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
