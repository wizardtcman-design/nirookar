"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { toPersianDigits } from "@shared/installer-catalog";
import type { BannerCard } from "@/types/customer-posts";
import { cn } from "@/lib/utils";

/**
 * اسلایدشو تبلیغات — بیلد 020 (دستور مالک، بخش ۵).
 *
 * - دسکتاپ و موبایل وب: نوار افقی با snap + نقطه‌های نشانگر + auto-play هر
 *   ۵ ثانیه (از تنظیمات ادمین خوانده نمی‌شود — ثابت محصول طبق دستور؛ مکث روی hover)
 * - ترنزیشن نرم scroll-behavior + snap
 * - کلیک بنر: SHOP → پروفایل فروشگاه | INSTALLER → پروفایل نصاب |
 *   POST → جزئیات آگهی | EXTERNAL → لینک خارجی با تأیید
 * - اگر بنر فعالی نبود، والد این بخش را رندر نمی‌کند (بدون placeholder خالی)
 */

const AUTO_PLAY_MS = 5000;

interface BannerSlideshowProps {
  banners: BannerCard[];
  onOpenShop: (shopId: string) => void;
  onOpenInstaller: (installerId: string) => void;
  onOpenPost: (postId: string) => void;
}

export function BannerSlideshow({ banners, onOpenShop, onOpenInstaller, onOpenPost }: BannerSlideshowProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [confirmingExternal, setConfirmingExternal] = useState<BannerCard | null>(null);

  const scrollToIndex = useCallback((index: number) => {
    const track = trackRef.current;
    if (!track) return;
    const clamped = Math.max(0, Math.min(banners.length - 1, index));
    const child = track.children[clamped] as HTMLElement | undefined;
    if (child) {
      track.scrollTo({ left: child.offsetLeft - track.offsetLeft, behavior: "smooth" });
    }
    setActiveIndex(clamped);
  }, [banners.length]);

  /* auto-play هر ۵ ثانیه — مکث روی hover و وقتی مودال تأیید باز است */
  useEffect(() => {
    if (paused || banners.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIndex((current) => {
        const next = (current + 1) % banners.length;
        scrollToIndex(next);
        return next;
      });
    }, AUTO_PLAY_MS);
    return () => window.clearInterval(timer);
  }, [paused, banners.length, scrollToIndex]);

  /* همگام‌سازی نقطه‌ها با اسکرول دستی کاربر */
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const children = Array.from(track.children) as HTMLElement[];
        const center = track.scrollLeft + track.clientWidth / 2;
        let best = 0;
        let bestDistance = Number.POSITIVE_INFINITY;
        children.forEach((child, index) => {
          const childCenter = child.offsetLeft - track.offsetLeft + child.clientWidth / 2;
          const distance = Math.abs(childCenter - center);
          if (distance < bestDistance) {
            bestDistance = distance;
            best = index;
          }
        });
        setActiveIndex(best);
      });
    };
    track.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      track.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, [banners.length]);

  function handleBannerClick(banner: BannerCard) {
    switch (banner.linkType) {
      case "SHOP":
        if (banner.linkTarget) onOpenShop(banner.linkTarget);
        break;
      case "INSTALLER":
        if (banner.linkTarget) onOpenInstaller(banner.linkTarget);
        break;
      case "POST":
        if (banner.linkTarget) onOpenPost(banner.linkTarget);
        break;
      case "EXTERNAL":
        setConfirmingExternal(banner);
        break;
      case "NONE":
      default:
        break;
    }
  }

  function confirmExternal() {
    const banner = confirmingExternal;
    setConfirmingExternal(null);
    if (!banner?.linkTarget) return;
    /* لینک خارجی فقط با تأیید صریح کاربر + باز شدن در تب جدید با rel امن */
    try {
      window.open(banner.linkTarget, "_blank", "noopener,noreferrer");
    } catch {
      toast.error("باز کردن لینک خارجی ممکن نشد.");
    }
  }

  return (
    <>
      <section
        aria-label="اسلایدشو تبلیغات"
        className="relative"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
      >
        <div
          ref={trackRef}
          className="scrollbar-thin flex snap-x snap-mandatory gap-3 overflow-x-auto rounded-3xl pb-1"
          role="group"
        >
          {banners.map((banner, index) => (
            <button
              key={banner.id}
              type="button"
              onClick={() => handleBannerClick(banner)}
              aria-label={`بنر: ${banner.title}`}
              className={cn(
                "relative w-full shrink-0 snap-center overflow-hidden rounded-3xl text-right shadow-sm transition-transform",
                "aspect-[16/9] max-h-56 sm:max-h-64",
                banner.linkType !== "NONE" && "hover:-translate-y-0.5 hover:shadow-md",
              )}
            >
              <img src={banner.imageUrl} alt={banner.title} className="absolute inset-0 size-full object-cover" />
              <span className="absolute inset-0 bg-gradient-to-t from-brand-navy/75 via-brand-navy/10 to-transparent" aria-hidden="true" />
              <span className="absolute bottom-0 right-0 left-0 space-y-0.5 p-4 text-white">
                <span className="block text-[14px] font-black drop-shadow-sm">{banner.title}</span>
                {banner.subtitle ? (
                  <span className="block text-[11.5px] font-bold text-white/85">{banner.subtitle}</span>
                ) : null}
                {banner.linkType === "EXTERNAL" ? (
                  <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-extrabold">
                    <ExternalLink className="size-3" aria-hidden="true" />
                    لینک خارجی
                  </span>
                ) : null}
              </span>
              <span className="absolute left-3 top-3 rounded-full bg-brand-navy/55 px-2 py-0.5 text-[10px] font-extrabold text-white">
                {toPersianDigits(String(index + 1))} / {toPersianDigits(String(banners.length))}
              </span>
            </button>
          ))}
        </div>

        {/* نقطه‌های نشانگر */}
        {banners.length > 1 ? (
          <div className="mt-2 flex items-center justify-center gap-1.5" role="tablist" aria-label="اسلایدهای بنر">
            {banners.map((banner, index) => (
              <button
                key={`dot-${banner.id}`}
                type="button"
                role="tab"
                aria-selected={index === activeIndex}
                aria-label={`اسلاید ${toPersianDigits(String(index + 1))}`}
                onClick={() => scrollToIndex(index)}
                className={cn(
                  "size-2.5 rounded-full transition-colors",
                  index === activeIndex ? "bg-brand-teal" : "bg-slate-300 hover:bg-slate-400",
                )}
              />
            ))}
          </div>
        ) : null}
      </section>

      {/* تأیید باز کردن لینک خارجی — امن‌تر از پرش مستقیم */}
      {confirmingExternal ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="تأیید لینک خارجی"
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-navy/40 p-4 backdrop-blur-sm"
          onClick={() => setConfirmingExternal(null)}
        >
          <div
            className="w-full max-w-sm space-y-3 rounded-3xl bg-white p-5 text-right shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="text-[14px] font-black text-brand-navy">باز کردن لینک خارجی</h2>
            <p className="break-all text-[12px] leading-6 text-slate-600">
              این بنر به سایتی خارج از نیروکار پیوند دارد:
              <span className="mt-1 block font-bold text-brand-teal-dark" dir="ltr">
                {confirmingExternal.linkTarget}
              </span>
            </p>
            <p className="text-[11px] leading-5 text-amber-700">
              نیروکار مسئول محتوای سایت مقصد نیست. ادامه می‌دهید؟
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={confirmExternal}
                className="min-h-[44px] flex-1 rounded-xl bg-gradient-to-l from-brand-teal to-brand-teal-dark text-[12.5px] font-extrabold text-white"
              >
                بله، باز کن
              </button>
              <button
                type="button"
                onClick={() => setConfirmingExternal(null)}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-white text-[12.5px] font-extrabold text-slate-600"
              >
                انصراف
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

/** اسکلتون shimmer اسلایدشو — تا رسیدن داده (بدون اسپینر) */
export function BannerSlideshowSkeleton() {
  return (
    <div className="space-y-2" aria-busy="true" aria-label="در حال بارگذاری بنرها">
      <div className="shimmer aspect-[16/9] max-h-56 w-full rounded-3xl bg-slate-200/80 sm:max-h-64" />
      <div className="flex items-center justify-center gap-1.5">
        <span className="size-2.5 rounded-full bg-slate-200" />
        <span className="size-2.5 rounded-full bg-slate-200" />
        <span className="size-2.5 rounded-full bg-slate-200" />
      </div>
    </div>
  );
}

/** ردیف اسکلتون shimmer عمومی برای سکشن‌های خانه */
export function SectionSkeleton({ rows = 2 }: { rows?: number }) {
  return (
    <div className="space-y-2.5" aria-busy="true">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="shimmer h-20 w-full rounded-2xl bg-slate-200/80" />
      ))}
    </div>
  );
}

/** لودر کوچک داخل دکمه‌ها */
export function InlineLoader({ label }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-slate-500">
      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
      {label}
    </span>
  );
}
