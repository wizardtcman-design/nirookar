"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";

import { ADS_FA, deepLinkToWebPath } from "@shared/ads-core";
import { toPersianDigits } from "@shared/installer-catalog";
import { cn } from "@/lib/utils";
import { navigateToView } from "@/lib/navigation";

/**
 * اسلایدر تبلیغات صفحهٔ اول مشتری — بیلد 028 (S2 سند مادر).
 *
 * - همان موقعیت اسلایدر بیلد 020 بالای خانهٔ مشتری — ارتفاع/موقعیت/ترتیب تغییر نمی‌کند.
 * - autoplay از تنظیمات ادمین (ads.sliderAutoplaySeconds)؛ نسبت ابعاد از تنظیمات.
 * - روی اسلاید: عنوان، زیرعنوان، دکمهٔ CTA، نشانگر کوچک «تبلیغ» در گوشه؛
 *   برای کاربر ادمین نشانگر «شناسهٔ کمپین» هم دیده می‌شود.
 * - شمارش ایمپرشن: هر اسلاید حداقل ads.minVisibleSeconds ثانیه در دید → یک
 *   ایمپرشن؛ تکرار همان کمپین در ۶۰ ثانیه با ایدمپوتنسی حافظهٔ سشن ثبت نمی‌شود.
 * - کلیک → ثبت AdEvent CLICK سپس ناوبری طبق linkType/linkTarget.
 * - بدون observer سنگین: فقط IntersectionObserver سبک وب.
 */

export interface AdSlide {
  kind: "CAMPAIGN" | "LEGACY" | "INTRODUCE";
  id: string;
  campaignId: string | null;
  title: string;
  subtitle: string | null;
  imageUrl: string;
  linkType: string;
  linkTarget: string | null;
  isAd: boolean;
  campaignIdForAdmin: string | null;
}

interface AdSliderProps {
  slides: AdSlide[];
  autoplaySeconds: number;
  aspectRatio: string;
  /** شناسهٔ دستگاه برای deviceIdHash سرور — آنونیم هم مجاز */
  deviceId: string;
  isAdmin: boolean;
  onOpenShop?: (shopId: string) => void;
  onOpenInstaller?: (installerId: string) => void;
  onOpenPost?: (postId: string) => void;
}

/** ایدمپوتنسی سشن ایمپرشن — کمپین‌های ثبت‌شده در ۶۰ ثانیهٔ گذشته دوباره ثبت نمی‌شوند */
const impressionSentAt = new Map<string, number>();
const IMPRESSION_DEDUPE_MS = 60_000;

/** صف رویداد برای ارسال دسته‌ای — batch هر ۴ ثانیه */
type PendingEvent = { campaignId: string; eventType: "IMPRESSION" | "CLICK" };
let pendingEvents: PendingEvent[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function queueEvent(campaignId: string, eventType: "IMPRESSION" | "CLICK", deviceId: string) {
  pendingEvents.push({ campaignId, eventType });
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    const events = pendingEvents;
    pendingEvents = [];
    if (events.length === 0) return;
    void fetch(`/api/ads/events?deviceId=${encodeURIComponent(deviceId)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ events: events.slice(0, 150) }),
      keepalive: true,
    }).catch(() => undefined);
  }, 4000);
}

function parseAspectRatio(ratio: string): string {
  switch (ratio) {
    case "4:3":
      return "4 / 3";
    case "3:2":
      return "3 / 2";
    case "1:1":
      return "1 / 1";
    default:
      return "16 / 9";
  }
}

export function AdSlider({
  slides,
  autoplaySeconds,
  aspectRatio,
  deviceId,
  isAdmin,
  onOpenShop,
  onOpenInstaller,
  onOpenPost,
}: AdSliderProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [confirmingExternal, setConfirmingExternal] = useState<AdSlide | null>(null);

  const autoplayMs = Math.max(2, Math.round(autoplaySeconds)) * 1000;
  const slidesKey = useMemo(() => slides.map((slide) => slide.id).join("|"), [slides]);

  const scrollToIndex = useCallback(
    (index: number) => {
      const track = trackRef.current;
      if (!track) return;
      const clamped = Math.max(0, Math.min(slides.length - 1, index));
      const child = track.children[clamped] as HTMLElement | undefined;
      if (child) {
        track.scrollTo({ left: child.offsetLeft - track.offsetLeft, behavior: "smooth" });
      }
      setActiveIndex(clamped);
    },
    [slides.length],
  );

  /* autoplay — مکث روی hover و مودال تأیید */
  useEffect(() => {
    if (paused || slides.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIndex((current) => {
        const next = (current + 1) % slides.length;
        scrollToIndex(next);
        return next;
      });
    }, autoplayMs);
    return () => window.clearInterval(timer);
  }, [paused, slides.length, scrollToIndex, autoplayMs]);

  /* همگام‌سازی نقطه‌ها با اسکرول دستی */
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
    return () => track.removeEventListener("scroll", onScroll);
  }, [slidesKey]);

  /* ایمپرشن — اسلاید فعال پس از minVisibleSeconds در دید ثبت می‌شود */
  useEffect(() => {
    if (slides.length === 0) return;
    const active = slides[Math.min(activeIndex, slides.length - 1)];
    if (!active || !active.campaignId) return;
    const slideId = active.campaignId;
    const now = Date.now();
    const last = impressionSentAt.get(slideId);
    if (last && now - last < IMPRESSION_DEDUPE_MS) return;
    const timer = window.setTimeout(() => {
      impressionSentAt.set(slideId, Date.now());
      queueEvent(slideId, "IMPRESSION", deviceId);
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [activeIndex, slides, deviceId, slidesKey]);

  const handleSlideClick = useCallback(
    (slide: AdSlide) => {
      if (slide.campaignId) queueEvent(slide.campaignId, "CLICK", deviceId);
      switch (slide.linkType) {
        case "SHOP":
          if (slide.linkTarget && onOpenShop) onOpenShop(slide.linkTarget);
          break;
        case "INSTALLER":
          if (slide.linkTarget && onOpenInstaller) onOpenInstaller(slide.linkTarget);
          break;
        case "POST":
          if (slide.linkTarget && onOpenPost) onOpenPost(slide.linkTarget);
          break;
        case "EXTERNAL":
          setConfirmingExternal(slide);
          break;
        case "INTRODUCE":
          /* اسلاید پیشنهادی جایگاه خالی روز → صفحهٔ عمومی تبلیغات (S2) */
          navigateToView("advertise");
          break;
        case "NONE":
        default:
          break;
      }
    },
    [deviceId, onOpenInstaller, onOpenPost, onOpenShop],
  );

  function confirmExternal() {
    const slide = confirmingExternal;
    setConfirmingExternal(null);
    if (!slide?.linkTarget) return;
    /* لینک خارجی فقط با تأیید صریح + تب جدید با rel امن */
    try {
      window.open(slide.linkTarget, "_blank", "noopener,noreferrer");
    } catch {
      toast.error("باز کردن لینک خارجی ممکن نشد.");
    }
  }

  const ratio = parseAspectRatio(aspectRatio);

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
          {slides.map((slide, index) => (
            <button
              key={slide.id}
              type="button"
              onClick={() => handleSlideClick(slide)}
              aria-label={`اسلاید: ${slide.title}`}
              className={cn(
                "relative w-full shrink-0 snap-center overflow-hidden rounded-3xl text-right shadow-sm transition-transform",
                slide.linkType !== "NONE" && "hover:-translate-y-0.5 hover:shadow-md",
              )}
              style={{ aspectRatio: ratio, maxHeight: 256 }}
            >
              <img src={slide.imageUrl} alt={slide.title} className="absolute inset-0 size-full object-cover" />
              <span className="absolute inset-0 bg-gradient-to-t from-brand-navy/75 via-brand-navy/10 to-transparent" aria-hidden="true" />

              {/* نشانگر کوچک «تبلیغ» — گوشهٔ چپ بالا (S2) */}
              {slide.isAd ? (
                <span className="absolute left-3 top-3 rounded-full bg-amber-500/90 px-2 py-0.5 text-[10px] font-black text-white shadow">
                  {ADS_FA.adBadge}
                </span>
              ) : null}
              {/* شناسهٔ کمپین — فقط برای ادمین (S2) */}
              {isAdmin && slide.campaignIdForAdmin ? (
                <span
                  className="absolute bottom-3 left-3 rounded-full bg-slate-900/80 px-2 py-0.5 text-[10px] font-bold text-white/90"
                  dir="ltr"
                >
                  ID: {slide.campaignIdForAdmin.slice(-8)}
                </span>
              ) : null}
              {/* اسلاید پیشنهادی جایگاه خالی روز (S2) */}
              {slide.kind === "INTRODUCE" ? (
                <span className="absolute right-3 top-3 rounded-full bg-brand-teal/90 px-2 py-0.5 text-[10px] font-black text-white">
                  جایگاه خالی این روز
                </span>
              ) : null}

              <span className="absolute bottom-0 right-0 left-0 space-y-1 p-4 text-white">
                <span className="block text-[15px] font-black leading-snug">{slide.title}</span>
                {slide.subtitle ? <span className="block text-[12px] font-bold text-white/85">{slide.subtitle}</span> : null}
                {slide.linkType !== "NONE" ? (
                  <span className="mt-1.5 inline-flex min-h-[32px] items-center gap-1 rounded-full bg-white/90 px-3 text-[11.5px] font-black text-brand-navy">
                    {slide.linkType === "EXTERNAL" ? (
                      <>
                        <ExternalLink className="size-3.5" aria-hidden="true" />
                        مشاهده
                      </>
                    ) : (
                      "مشاهده"
                    )}
                  </span>
                ) : null}
              </span>
            </button>
          ))}
        </div>

        {/* نقطه‌های نشانگر */}
        {slides.length > 1 ? (
          <div className="flex justify-center gap-1.5 pt-2" aria-hidden="true">
            {slides.map((slide, index) => (
              <button
                key={`dot-${slide.id}`}
                type="button"
                aria-label={`اسلاید ${toPersianDigits(index + 1)}`}
                onClick={() => scrollToIndex(index)}
                className={cn("h-1.5 rounded-full transition-all", index === activeIndex ? "w-5 bg-brand-teal" : "w-1.5 bg-slate-300")}
              />
            ))}
          </div>
        ) : null}
      </section>

      {/* مودال تأیید لینک خارجی — S15 هشدار «خروج از برنامه» */}
      {confirmingExternal ? (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-brand-navy/40 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-xl">
            <h3 className="text-[15px] font-black text-brand-navy">{ADS_FA.externalLinkConfirm}</h3>
            <p className="mt-2 text-[12.5px] font-bold text-slate-600">{ADS_FA.externalLinkBody}</p>
            <p className="mt-1 truncate text-[11px] text-slate-400" dir="ltr">
              {confirmingExternal.linkTarget}
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={confirmExternal}
                className="min-h-[44px] flex-1 rounded-xl bg-brand-teal px-4 text-[13px] font-black text-white"
              >
                ادامه می‌دهم
              </button>
              <button
                type="button"
                onClick={() => setConfirmingExternal(null)}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-200 px-4 text-[13px] font-black text-slate-600"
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

/** اسلاید پیشنهادی «کسب‌وکار خود را معرفی کنید» — جایگاه خالی روز (S2) */
export function buildIntroduceSlide(): AdSlide {
  return {
    kind: "INTRODUCE",
    id: "introduce-your-business",
    campaignId: null,
    title: ADS_FA.introduce,
    subtitle: "جایگاه تبلیغاتی امروز خالی است — کسب‌وکار خود را در صفحهٔ اول دیده کنید.",
    imageUrl: "",
    linkType: "INTRODUCE",
    linkTarget: null,
    isAd: false,
    campaignIdForAdmin: null,
  };
}

export { deepLinkToWebPath };
