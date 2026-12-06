"use client";

import { useEffect, useState } from "react";
import { Megaphone } from "lucide-react";
import { toast } from "sonner";

import { ADS_FA } from "@shared/ads-core";
import { toPersianDigits } from "@shared/installer-catalog";
import { navigateToView } from "@/lib/navigation";
import type { AdSlide } from "@/components/nirookar/ads/ads-slider";
import { cn } from "@/lib/utils";

/**
 * نوار تبلیغات ویژهٔ صفحهٔ دسته و جستجو — بیلد 028 (S2 سند مادر).
 *
 * - کمپین‌های CATEGORY_TOP و SEARCH_FEATURED از /api/ads/placement/[placement]
 * - آگهی تبلیغاتی «جدا از نتایج طبیعی» و با پس‌زمینهٔ متفاوت ملایم نمایش داده می‌شود
 * - کلیک → ثبت AdEvent CLICK (مستقیم، نه batch) سپس ناوبری
 * - اگر کمپینی نیست، کل نوار رندر نمی‌شود — بدون placeholder خالی
 */

interface FeaturedAdsStripProps {
  placement: "CATEGORY_TOP" | "SEARCH_FEATURED";
  deviceId: string;
  /** کلاس‌دل اختیاری برای فاصله‌دهی بیرونی */
  className?: string;
}

export function FeaturedAdsStrip({ placement, deviceId, className }: FeaturedAdsStripProps) {
  const [slides, setSlides] = useState<AdSlide[]>([]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(`/api/ads/placement/${placement}`, { credentials: "same-origin" });
        const data = (await response.json()) as { ok?: boolean; slides?: AdSlide[] };
        if (!cancelled && data.ok) setSlides(data.slides ?? []);
      } catch {
        /* بی‌صدا — نوار رندر نمی‌شود */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [placement]);

  if (slides.length === 0) return null;

  async function handleOpen(slide: AdSlide) {
    if (slide.campaignId) {
      void fetch(`/api/ads/events?deviceId=${encodeURIComponent(deviceId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ events: [{ campaignId: slide.campaignId, eventType: "CLICK" }] }),
        keepalive: true,
      }).catch(() => undefined);
    }
    if (slide.linkType === "EXTERNAL" && slide.linkTarget) {
      const confirmed = window.confirm(`${ADS_FA.externalLinkConfirm}\n${ADS_FA.externalLinkBody}`);
      if (confirmed) window.open(slide.linkTarget, "_blank", "noopener,noreferrer");
      return;
    }
    if (slide.linkType === "SHOP" && slide.linkTarget) navigateToView("home");
    else if (slide.linkType === "POST" && slide.linkTarget) navigateToView("panel-customer");
    else if (slide.linkType === "NONE") toast.info(slide.title);
  }

  return (
    <section
      aria-label="تبلیغات ویژهٔ این صفحه"
      className={cn("rounded-3xl border border-amber-200/70 bg-amber-50/60 p-3", className)}
    >
      <div className="mb-2 flex items-center gap-1.5">
        <Megaphone className="size-3.5 text-amber-600" aria-hidden="true" />
        <span className="text-[11px] font-black text-amber-800">پیشنهادهای ویژه — جدا از نتایج طبیعی</span>
      </div>
      <div className="scrollbar-thin flex gap-2 overflow-x-auto pb-1">
        {slides.map((slide) => (
          <button
            key={slide.id}
            type="button"
            onClick={() => void handleOpen(slide)}
            className="flex min-h-[64px] w-56 shrink-0 items-center gap-2.5 rounded-2xl border border-amber-200 bg-white p-2.5 text-right transition-transform hover:-translate-y-0.5"
          >
            {slide.imageUrl ? (
              <img src={slide.imageUrl} alt="" className="size-12 shrink-0 rounded-xl object-cover" />
            ) : null}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12.5px] font-black text-brand-navy">{slide.title}</span>
              {slide.subtitle ? (
                <span className="mt-0.5 block truncate text-[11px] font-bold text-slate-500">{slide.subtitle}</span>
              ) : null}
              <span className="mt-0.5 inline-block rounded-full bg-amber-500/90 px-1.5 py-0.5 text-[9px] font-black text-white">
                {ADS_FA.adBadge}
              </span>
            </span>
          </button>
        ))}
      </div>
      <p className="mt-1 text-[10px] font-bold text-amber-700/80">
        {toPersianDigits(slides.length)} جایگاه ویژه در این صفحه
      </p>
    </section>
  );
}

/** PRODUCT_GRID_BOOST — بج «پیشنهاد ویژه» برای محصول ارتقایافته (S2) */
export const BOOST_BADGE_LABEL = ADS_FA.specialOffer;
