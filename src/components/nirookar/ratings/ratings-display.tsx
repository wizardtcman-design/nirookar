"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Star } from "lucide-react";

import { RATING_CRITERIA_REGISTRY } from "@shared/rating";
import { toPersianDigits } from "@shared/installer-catalog";

import { cn } from "@/lib/utils";
import {
  fetchInstallerRatings,
  fetchShopRatings,
  fetchProductRatings,
  type RatingsSummaryData,
} from "@/services/ratings-api";

/**
 * نمایش عمومی امتیازها — بیلد 025.
 * میانگین ستاره + نوار توزیع + تفکیک معیارها + آخرین نظرات (با پاسخ).
 * کمتر از حداقل تعداد → «امتیاز کافی ثبت نشده» بدون عدد ساختگی.
 * هیچ شماره/آدرس/شناسه‌ای در خروجی نیست؛ امتیاز ناشناس کامل ناشناس می‌ماند.
 */

function StarsRow({ value, size = "size-4" }: { value: number; size?: string }) {
  return (
    <div className="flex flex-row-reverse gap-0.5" aria-label={`امتیاز ${value.toLocaleString("fa-IR")} از ۵`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          className={cn(size, value >= star - 0.4 ? "fill-amber-400 text-amber-400" : "text-slate-300")}
        />
      ))}
    </div>
  );
}

function DistributionBars({ distribution, total }: { distribution: Record<1 | 2 | 3 | 4 | 5, number>; total: number }) {
  return (
    <div className="space-y-1">
      {[5, 4, 3, 2, 1].map((star) => {
        const count = distribution[star as 1 | 2 | 3 | 4 | 5] ?? 0;
        const percent = total > 0 ? Math.round((count / total) * 100) : 0;
        return (
          <div key={star} className="flex items-center gap-2 text-[10px]">
            <span className="w-8 text-slate-500">{toPersianDigits(star)} ستاره</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-amber-400" style={{ width: `${percent}%` }} />
            </div>
            <span className="w-6 text-left text-slate-400">{toPersianDigits(count)}</span>
          </div>
        );
      })}
    </div>
  );
}

export function RatingsPanel({
  targetType,
  targetId,
  className,
  compact,
}: {
  targetType: "INSTALLER" | "SHOP" | "PRODUCT";
  targetId: string;
  className?: string;
  compact?: boolean;
}) {
  const [data, setData] = useState<RatingsSummaryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result =
        targetType === "INSTALLER"
          ? await fetchInstallerRatings(targetId)
          : targetType === "SHOP"
            ? await fetchShopRatings(targetId)
            : await fetchProductRatings(targetId);
      setData(result);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "خطا در دریافت امتیازها");
    } finally {
      setLoading(false);
    }
  }, [targetType, targetId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div aria-busy="true" className={cn("flex h-28 items-center justify-center rounded-2xl border border-slate-200/80 bg-white", className)}>
        <Loader2 className="size-5 animate-spin text-brand-teal" aria-hidden="true" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className={cn("rounded-2xl border border-slate-200/80 bg-white p-4 text-center text-xs text-slate-500", className)}>
        {error ?? "امتیازی برای نمایش وجود ندارد."}
      </div>
    );
  }

  if (data.count === 0) {
    return (
      <div className={cn("rounded-2xl border border-slate-200/80 bg-white p-4 text-center", className)}>
        <p className="text-xs font-bold text-slate-500">امتیاز کافی ثبت نشده</p>
        {data.messageFa ? <p className="mt-1 text-[10px] text-slate-400">{data.messageFa}</p> : null}
      </div>
    );
  }

  return (
    <div className={cn("space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4", className)}>
      {/* میانگین و تعداد — وقتی حداقل تعداد برآورده نشود عدد ساختگی نمایش داده نمی‌شود */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          {data.displayGate.displayable ? (
            <>
              <span className="text-2xl font-black text-brand-navy">{data.average?.toLocaleString("fa-IR")}</span>
              <div>
                <StarsRow value={data.average ?? 0} />
                <p className="mt-0.5 text-[10px] text-slate-500">
                  {toPersianDigits(data.count)} امتیاز — رضایت {toPersianDigits(data.satisfactionPercent)}٪
                </p>
              </div>
            </>
          ) : (
            <p className="text-xs font-bold text-slate-500">{data.averageLabelFa ?? "امتیاز کافی ثبت نشده"}</p>
          )}
        </div>
      </div>

      {/* توزیع */}
      <DistributionBars distribution={data.distribution} total={data.count} />

      {/* تفکیک معیارها */}
      {!compact && Object.keys(data.criteriaAverages).length > 0 ? (
        <div className="space-y-1.5 border-t border-slate-100 pt-3">
          {Object.entries(data.criteriaAverages).map(([code, value]) => {
            const label = RATING_CRITERIA_REGISTRY.find((c) => c.code === code)?.labelFa ?? code;
            return (
              <div key={code} className="flex items-center justify-between text-[11px]">
                <span className="text-slate-500">{label}</span>
                <span className="font-bold text-brand-navy">{value != null ? value.toLocaleString("fa-IR") : "—"}</span>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* آخرین نظرات با پاسخ */}
      {!compact && data.ratings.length > 0 ? (
        <div className="space-y-2 border-t border-slate-100 pt-3">
          {data.ratings.slice(0, 5).map((rating) => (
            <article key={rating.id} className="rounded-xl bg-slate-50 p-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-brand-navy">{rating.raterDisplayName}</span>
                <StarsRow value={rating.overallScore} size="size-3" />
              </div>
              {rating.comment ? <p className="mt-1.5 text-[11px] leading-5 text-slate-600">{rating.comment}</p> : null}
              {rating.replyBody ? (
                <p className="mt-2 rounded-lg bg-white p-2 text-[11px] leading-5 text-slate-500">
                  <span className="font-bold text-brand-teal-dark">پاسخ: </span>
                  {rating.replyBody}
                </p>
              ) : null}
            </article>
          ))}
        </div>
      ) : null}
    </div>
  );
}
