"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Info, Megaphone, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import {
  AD_PLACEMENT_FA,
  AD_STATUS_FA,
  ADS_FA,
  allowedPlacementsForAdvertiser,
  calculateAdPrice,
  type AdPlacement,
  type AdvertiserType,
} from "@shared/ads-core";
import { toPersianDigits } from "@shared/installer-catalog";
import { formatJalaliDate } from "@shared/membership";
import { ImageUploadField } from "@/components/nirookar/image-upload-field";
import { SubPageHeader } from "@/components/nirookar/sub-page-header";
import { navigateToView } from "@/lib/navigation";
import { cn } from "@/lib/utils";

/**
 * مرکز تبلیغات تبلیغ‌دهنده (فروشگاه/نصاب/وانت بار) — بیلد 028 (S3 سند مادر).
 *
 * چهار تب با نوار بالای صفحه:
 *  - buy: فرم خرید تبلیغ ۵ مرحله‌ای با نوار پیشرفت
 *    (۱) جایگاه و موقعیت، (۲) انتخاب تاریخ‌ها، (۳) محتوای تبلیغ،
 *    (۴) پیش‌نمایش و قیمت نهایی، (۵) پرداخت
 *  - campaigns: کمپین‌های من (لغو/تمدید/ویرایش خلاقیت/پرداخت)
 *  - stats: آمار و کلیک‌ها با نمودار روزانهٔ CSS
 *  - faq: سوالات متداول تبلیغات
 *
 * صفر هاردکد — همهٔ قیمت/سقف/محدودیت از تنظیمات ادمین خوانده می‌شود.
 */

interface AdPackageView {
  id: string;
  name: string;
  placement: string;
  position: number;
  basePriceDaily: number;
  minDays: number;
  maxDays: number;
  allowedAdvertiserTypes: string[];
  description: string | null;
}

interface CampaignView {
  id: string;
  title: string;
  placement: string;
  position: number;
  status: string;
  startAt: string;
  endAt: string;
  daysBooked: number;
  priceTotal: number;
  discountApplied: number;
  pricePaid: number;
  impressions: number;
  uniqueImpressions: number;
  clicks: number;
  uniqueClicks: number;
  ctr: number;
  costPerClick: number;
  remainingDays: number;
  rejectionReason: string | null;
}

interface StatsResponse {
  ok: boolean;
  totals: { impressions: number; uniqueImpressions: number; clicks: number; uniqueClicks: number; spend: number; ctr: number; costPerClick: number };
  campaigns: CampaignView[];
}

const TABS = [
  { id: "buy", label: "خرید تبلیغ" },
  { id: "campaigns", label: "کمپین‌های من" },
  { id: "stats", label: "آمار و کلیک‌ها" },
  { id: "faq", label: "سوالات متداول" },
] as const;

type TabId = (typeof TABS)[number]["id"];

/** تب فعال از hash query — ads-center?tab=buy|campaigns|stats|faq */
function readInitialTab(): TabId {
  if (typeof window === "undefined") return "buy";
  const hash = window.location.hash;
  const match = /tab=(buy|campaigns|stats|faq)/.exec(hash);
  return (match?.[1] as TabId) ?? "buy";
}

export function AdsCenterView() {
  const [tab, setTab] = useState<TabId>(() => readInitialTab());
  const [advertiserType, setAdvertiserType] = useState<AdvertiserType>("SHOP");

  useEffect(() => {
    void (async () => {
      try {
        const response = await fetch("/api/me/panel-context", { credentials: "same-origin" });
        const data = (await response.json()) as { ok?: boolean; dashboardType?: string };
        if (data.ok && data.dashboardType) {
          setAdvertiserType(
            data.dashboardType === "SHOP" ? "SHOP" : data.dashboardType === "VANETBAR" ? "VANETBAR" : "INSTALLER",
          );
        }
      } catch {
        /* پیش‌فرض SHOP */
      }
    })();
  }, []);

  return (
    <div className="fade-slide-in space-y-4">
      <SubPageHeader title="تبلیغات من" />
      <div className="scrollbar-thin flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="تب‌های تبلیغات">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={cn(
              "min-h-[40px] shrink-0 rounded-full px-4 text-[12.5px] font-black transition-colors",
              tab === item.id ? "bg-brand-navy text-white" : "border border-slate-200 bg-white text-slate-600",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "buy" ? <BuyWizard advertiserType={advertiserType} onDone={() => setTab("campaigns")} /> : null}
      {tab === "campaigns" ? <CampaignsList advertiserType={advertiserType} /> : null}
      {tab === "stats" ? <StatsTab /> : null}
      {tab === "faq" ? <AdsFaq /> : null}
    </div>
  );
}

/* ─────────── مرحله‌های خرید ─────────── */

const STEPS_FA = ["جایگاه", "تاریخ‌ها", "محتوا", "پیش‌نمایش", "پرداخت"];

function BuyWizard({ advertiserType, onDone }: { advertiserType: AdvertiserType; onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [packages, setPackages] = useState<AdPackageView[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedPkg, setSelectedPkg] = useState<AdPackageView | null>(null);
  const [bookedDays, setBookedDays] = useState<string[]>([]);
  const [startDate, setStartDate] = useState<string>("");
  const [days, setDays] = useState(3);
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [linkType, setLinkType] = useState("NONE");
  const [linkTarget, setLinkTarget] = useState("");
  const [discountTiers, setDiscountTiers] = useState<Array<{ minDays: number; percent: number }>>([]);
  const [requireApproval, setRequireApproval] = useState(true);
  const [allowWallet, setAllowWallet] = useState(true);
  /* بیلد 028 — پرداخت درگاهی (S3 مرحلهٔ ۵) */
  const [allowGateway, setAllowGateway] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [createdStatus, setCreatedStatus] = useState<string>("");

  const allowedPlacements = useMemo(() => allowedPlacementsForAdvertiser(advertiserType), [advertiserType]);

  const loadPackages = useCallback(async () => {
    setLoading(true);
    try {
      const pkgRes = await fetch("/api/ads/packages", { credentials: "same-origin" });
      const pkgData = (await pkgRes.json()) as { ok?: boolean; packages?: AdPackageView[] };
      setPackages((pkgData.packages ?? []).filter((pkg) => allowedPlacements.includes(pkg.placement as AdPlacement)));
    } catch {
      toast.error("خطا در دریافت بسته‌های تبلیغ.");
    } finally {
      setLoading(false);
    }
  }, [allowedPlacements]);

  /* تنظیمات تخفیف/تأیید — از endpoint عمومی settings تبلیغات */
  useEffect(() => {
    void (async () => {
      try {
        const response = await fetch("/api/ads/config", { credentials: "same-origin" });
        const data = (await response.json()) as {
          ok?: boolean;
          settings?: {
            requireApproval: boolean;
            allowWalletPayment: boolean;
            allowGatewayPayment: boolean;
            durationDiscountTiers: Array<{ minDays: number; percent: number }>;
            maxTitleLength: number;
            maxSubtitleLength: number;
          };
        };
        if (data.ok && data.settings) {
          setRequireApproval(data.settings.requireApproval);
          setAllowWallet(data.settings.allowWalletPayment);
          setAllowGateway(data.settings.allowGatewayPayment ?? true);
          setDiscountTiers(data.settings.durationDiscountTiers ?? []);
          setTitleMax(data.settings.maxTitleLength ?? 40);
          setSubtitleMax(data.settings.maxSubtitleLength ?? 60);
        }
      } catch {
        /* تنظیمات پیش‌فرض می‌ماند */
      }
    })();
  }, []);

  const [titleMax, setTitleMax] = useState(40);
  const [subtitleMax, setSubtitleMax] = useState(60);

  useEffect(() => {
    void loadPackages();
  }, [loadPackages]);

  /* تقویم روزهای رزروشده برای جایگاه انتخابی */
  const loadSlots = useCallback(async (pkg: AdPackageView) => {
    try {
      const response = await fetch(`/api/ads/slots?placement=${pkg.placement}&position=${pkg.position}&days=30`, {
        credentials: "same-origin",
      });
      const data = (await response.json()) as { ok?: boolean; bookedDays?: string[] };
      setBookedDays(data.bookedDays ?? []);
    } catch {
      setBookedDays([]);
    }
  }, []);

  function selectPackage(pkg: AdPackageView) {
    setSelectedPkg(pkg);
    setStartDate("");
    void loadSlots(pkg);
    setStep(1);
  }

  /* تقویم افقی ۳۰ روز آینده — روزهای رزروشده غیرفعال با برچسب «رزرو شده» */
  const calendarDays = useMemo(() => {
    const out: Array<{ iso: string; day: number; month: string; booked: boolean; past: boolean }> = [];
    const now = new Date();
    for (let offset = 0; offset < 30; offset += 1) {
      const date = new Date(now.getTime() + offset * 86_400_000);
      const iso = date.toISOString().slice(0, 10);
      out.push({
        iso,
        day: date.getDate(),
        month: date.toLocaleDateString("fa-IR", { month: "short" }),
        booked: bookedDays.includes(iso),
        past: offset === 0 && false,
      });
    }
    return out;
  }, [bookedDays]);

  const price = useMemo(() => {
    if (!selectedPkg) return null;
    return calculateAdPrice(selectedPkg.basePriceDaily, days, discountTiers);
  }, [selectedPkg, days, discountTiers]);

  async function submitCampaign() {
    if (!selectedPkg || !imageUrl || !startDate) return;
    setSubmitting(true);
    try {
      const response = await fetch("/api/ads/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          packageId: selectedPkg.id,
          position: selectedPkg.position,
          title,
          subtitle: subtitle || undefined,
          imageUrl,
          linkType,
          linkTarget: linkTarget || undefined,
          startDate,
          days,
        }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string; campaignId?: string; status?: string };
      if (!response.ok || !data.ok) {
        toast.error(data.error ?? "ثبت کمپین ناموفق بود.");
        return;
      }
      setCreatedId(data.campaignId ?? null);
      setCreatedStatus(data.status ?? "");
      setStep(4);
    } catch {
      toast.error("خطای شبکه در ثبت کمپین.");
    } finally {
      setSubmitting(false);
    }
  }

  async function payFromWallet() {
    if (!createdId) return;
    setSubmitting(true);
    try {
      const response = await fetch(`/api/ads/campaigns/${createdId}/pay`, { method: "POST", credentials: "same-origin" });
      const data = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) {
        toast.error(data.error ?? "پرداخت ناموفق بود.");
        return;
      }
      toast.success("کمپین شما فعال شد.");
      onDone();
    } catch {
      toast.error("خطای شبکه در پرداخت.");
    } finally {
      setSubmitting(false);
    }
  }

  /** بیلد 028 — پرداخت با درگاه (سندباکس/زرین‌پال) — مسیر redirect سرور به نما تبدیل می‌شود */
  async function payFromGateway() {
    if (!createdId) return;
    setSubmitting(true);
    try {
      const response = await fetch(`/api/ads/campaigns/${createdId}/pay-gateway`, { method: "POST", credentials: "same-origin" });
      const data = (await response.json()) as { ok?: boolean; error?: string; redirectUrl?: string };
      if (!response.ok || !data.ok || !data.redirectUrl) {
        toast.error(data.error ?? "شروع پرداخت در درگاه ناموفق بود.");
        return;
      }
      /* redirectUrl سرور «/payments/sandbox/<id>» است؛ در اپ تک‌صفحه‌ای به
         نما‌ی درگاه تبلیغ (#/ads/payments/sandbox/<id>) تبدیل می‌شود. درگاه واقعی
         (زرین‌پال) URL مطلق می‌دهد و مستقیم باز می‌شود. */
      const url = data.redirectUrl;
      if (url.startsWith("/payments/sandbox/")) {
        const intentId = url.replace("/payments/sandbox/", "");
        window.location.hash = `#/ads/payments/sandbox/${encodeURIComponent(intentId)}`;
      } else if (url.startsWith("/")) {
        window.location.hash = url.slice(1).startsWith("#") ? url.slice(2) : `#${url}`;
      } else {
        window.location.href = url;
      }
    } catch {
      toast.error("خطای شبکه در پرداخت درگاهی.");
    } finally {
      setSubmitting(false);
    }
  }

  /* پیش‌نمایش داخل اسلایدر — نسبت ۱۶:۹ (S3 مرحله ۴) */
  if (step === 4 && selectedPkg && price) {
    return (
      <section className="space-y-4" aria-label="پرداخت کمپین">
        <div className="rounded-3xl border border-slate-200 bg-white p-4">
          <h3 className="text-[14px] font-black text-brand-navy">پیش‌نمایش واقعی داخل اسلایدر</h3>
          <div className="mt-3 overflow-hidden rounded-2xl" style={{ aspectRatio: "16 / 9" }}>
            {imageUrl ? (
              <div className="relative size-full">
                <img src={imageUrl} alt={title} className="absolute inset-0 size-full object-cover" />
                <span className="absolute inset-0 bg-gradient-to-t from-brand-navy/75 via-transparent" aria-hidden="true" />
                <span className="absolute left-3 top-3 rounded-full bg-amber-500/90 px-2 py-0.5 text-[10px] font-black text-white">
                  {ADS_FA.adBadge}
                </span>
                <span className="absolute bottom-3 right-3 left-3 text-white">
                  <span className="block text-[15px] font-black">{title}</span>
                  {subtitle ? <span className="block text-[12px] font-bold text-white/85">{subtitle}</span> : null}
                </span>
              </div>
            ) : null}
          </div>
          <dl className="mt-4 space-y-2 text-[12.5px] font-bold text-slate-700">
            <div className="flex justify-between">
              <dt>بسته</dt>
              <dd>{selectedPkg.name}</dd>
            </div>
            <div className="flex justify-between">
              <dt>هزینهٔ روزانه</dt>
              <dd>{toPersianDigits(selectedPkg.basePriceDaily.toLocaleString("fa-IR"))} تومان</dd>
            </div>
            <div className="flex justify-between">
              <dt>مدت</dt>
              <dd>{toPersianDigits(days)} روز</dd>
            </div>
            {price.discountApplied > 0 ? (
              <div className="flex justify-between text-emerald-700">
                <dt>تخفیف چنده‌روزه ({toPersianDigits(price.discountPercent)}٪)</dt>
                <dd>−{toPersianDigits(price.discountApplied.toLocaleString("fa-IR"))} تومان</dd>
              </div>
            ) : null}
            <div className="flex justify-between border-t border-slate-200 pt-2 text-[14px] font-black text-brand-navy">
              <dt>مبلغ نهایی</dt>
              <dd>{toPersianDigits(price.pricePaid.toLocaleString("fa-IR"))} تومان</dd>
            </div>
          </dl>
          {requireApproval ? (
            <p className="mt-3 rounded-xl bg-amber-50 p-3 text-[12px] font-bold text-amber-800">
              {ADS_FA.requireApprovalNotice}
            </p>
          ) : null}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setStep(2)}
            className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-white text-[13px] font-black text-slate-600"
          >
            ویرایش محتوا
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void submitCampaign()}
            className="min-h-[44px] flex-1 rounded-xl bg-brand-teal text-[13px] font-black text-white disabled:opacity-60"
          >
            {submitting ? "در حال ثبت…" : "ثبت کمپین"}
          </button>
        </div>
      </section>
    );
  }

  /* مرحلهٔ پرداخت */
  if (step === 4 && createdId) {
    return (
      <section className="space-y-4" aria-label="پرداخت">
        <div className="rounded-3xl border border-slate-200 bg-white p-4 text-center">
          <Check className="mx-auto size-10 text-emerald-600" aria-hidden="true" />
          <h3 className="mt-2 text-[15px] font-black text-brand-navy">کمپین ثبت شد</h3>
          {createdStatus === "PENDING_APPROVAL" ? (
            <p className="mt-2 text-[12.5px] font-bold text-slate-600">{ADS_FA.requireApprovalNotice}</p>
          ) : createdStatus === "APPROVED_PENDING_PAYMENT" ? (
            <p className="mt-2 text-[12.5px] font-bold text-slate-600">کمپین تأیید شد — برای فعال‌سازی پرداخت را انجام دهید.</p>
          ) : (
            <p className="mt-2 text-[12.5px] font-bold text-slate-600">کمپین فعال شد.</p>
          )}
          <div className="mt-4 flex flex-col gap-2">
            {createdStatus === "APPROVED_PENDING_PAYMENT" && allowWallet ? (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void payFromWallet()}
                className="min-h-[44px] rounded-xl bg-brand-teal text-[13px] font-black text-white disabled:opacity-60"
              >
                پرداخت از کیف پول
              </button>
            ) : null}
            {createdStatus === "APPROVED_PENDING_PAYMENT" && allowGateway ? (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void payFromGateway()}
                className="min-h-[44px] rounded-xl border border-teal-600 bg-white text-[13px] font-black text-teal-700 disabled:opacity-60"
              >
                پرداخت با درگاه (کارت بانکی)
              </button>
            ) : null}
            <button
              type="button"
              onClick={onDone}
              className="min-h-[44px] rounded-xl border border-slate-200 bg-white text-[13px] font-black text-slate-600"
            >
              رفتن به کمپین‌های من
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-4" aria-label="فرم خرید تبلیغ">
      {/* نوار پیشرفت ۵ مرحله‌ای */}
      <div className="flex items-center gap-1" aria-label={`مرحلهٔ ${toPersianDigits(step + 1)} از ${toPersianDigits(5)}`}>
        {STEPS_FA.map((label, index) => (
          <div key={label} className="flex flex-1 flex-col items-center gap-1">
            <div
              className={cn(
                "flex size-7 items-center justify-center rounded-full text-[11px] font-black",
                index < step ? "bg-emerald-500 text-white" : index === step ? "bg-brand-teal text-white" : "bg-slate-200 text-slate-500",
              )}
            >
              {index < step ? <Check className="size-3.5" aria-hidden="true" /> : toPersianDigits(index + 1)}
            </div>
            <span className={cn("text-[10px] font-bold", index === step ? "text-brand-navy" : "text-slate-400")}>{label}</span>
          </div>
        ))}
      </div>

      {step === 0 ? (
        <div className="space-y-3">
          {loading ? (
            <p className="rounded-2xl bg-slate-50 p-4 text-center text-[12.5px] font-bold text-slate-500">در حال دریافت بسته‌ها…</p>
          ) : packages.length === 0 ? (
            <p className="rounded-2xl bg-slate-50 p-4 text-center text-[12.5px] font-bold text-slate-500">
              در حال حاضر بسته‌ای برای نقش شما فعال نیست.
            </p>
          ) : (
            packages.map((pkg) => (
              <button
                key={pkg.id}
                type="button"
                onClick={() => selectPackage(pkg)}
                className="w-full rounded-2xl border border-slate-200 bg-white p-4 text-right transition-colors hover:border-brand-teal"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[13.5px] font-black text-brand-navy">{pkg.name}</span>
                  <span className="rounded-full bg-brand-teal/10 px-2 py-0.5 text-[11px] font-black text-brand-teal">
                    {toPersianDigits(pkg.basePriceDaily.toLocaleString("fa-IR"))} تومان / روز
                  </span>
                </div>
                <p className="mt-1 text-[12px] font-bold text-slate-500">{pkg.description}</p>
                <p className="mt-1 text-[11px] text-slate-400">
                  {AD_PLACEMENT_FA[pkg.placement as AdPlacement]} — محدودهٔ {toPersianDigits(pkg.minDays)} تا{" "}
                  {toPersianDigits(pkg.maxDays)} روز
                </p>
              </button>
            ))
          )}
        </div>
      ) : null}

      {step === 1 && selectedPkg ? (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <h3 className="text-[14px] font-black text-brand-navy">تقویم ۳۰ روز آینده — روزهای رزروشده غیرفعال‌اند</h3>
          <div className="scrollbar-thin flex gap-1.5 overflow-x-auto pb-1">
            {calendarDays.map((day) => (
              <button
                key={day.iso}
                type="button"
                disabled={day.booked}
                onClick={() => setStartDate(day.iso)}
                className={cn(
                  "flex min-h-[56px] min-w-[44px] shrink-0 flex-col items-center justify-center rounded-xl border text-[11px] font-black transition-colors",
                  day.booked
                    ? "border-slate-200 bg-slate-100 text-slate-400"
                    : startDate === day.iso
                      ? "border-brand-teal bg-brand-teal text-white"
                      : "border-slate-200 bg-white text-slate-700",
                )}
                aria-label={
                  day.booked
                    ? `روز ${toPersianDigits(day.day)} — رزرو شده`
                    : `روز ${toPersianDigits(day.day)} ${day.month}`
                }
              >
                <span>{toPersianDigits(day.day)}</span>
                <span className="text-[9px] font-bold">{day.booked ? "رزرو شده" : day.month}</span>
              </button>
            ))}
          </div>
          <label className="block text-[12.5px] font-bold text-slate-700">
            تعداد روز: {toPersianDigits(days)}
            <input
              type="range"
              min={selectedPkg.minDays}
              max={selectedPkg.maxDays}
              value={days}
              onChange={(event) => setDays(Math.round(Number(event.target.value)))}
              className="mt-1 w-full accent-brand-teal"
              aria-label="تعداد روز تبلیغ"
            />
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setStep(0)}
              className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-white text-[13px] font-black text-slate-600"
            >
              بازگشت
            </button>
            <button
              type="button"
              disabled={!startDate}
              onClick={() => setStep(2)}
              className="min-h-[44px] flex-1 rounded-xl bg-brand-teal text-[13px] font-black text-white disabled:opacity-50"
            >
              ادامه
            </button>
          </div>
        </div>
      ) : null}

      {step === 2 && selectedPkg ? (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <h3 className="text-[14px] font-black text-brand-navy">محتوای تبلیغ</h3>
          <ImageUploadField
            id="ad-image"
            label="تصویر تبلیغ (کمپرس خودکار تا ۲۰۰ کیلوبایت)"
            required
            value={imageUrl}
            onChange={(dataUrl) => setImageUrl(dataUrl)}
            hint="نسبت پیشنهادی ۱۶:۹ — تصویر کشیده یا بریده نمی‌شود."
          />
          <label className="block text-[12.5px] font-bold text-slate-700">
            عنوان (حداکثر {toPersianDigits(titleMax)} کاراکتر)
            <input
              type="text"
              value={title}
              maxLength={titleMax}
              onChange={(event) => setTitle(event.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-[13px] font-bold"
              aria-label="عنوان تبلیغ"
            />
            <span className="mt-0.5 block text-[10px] text-slate-400">{toPersianDigits(title.length)} / {toPersianDigits(titleMax)}</span>
          </label>
          <label className="block text-[12.5px] font-bold text-slate-700">
            زیرعنوان (اختیاری)
            <input
              type="text"
              value={subtitle}
              maxLength={subtitleMax}
              onChange={(event) => setSubtitle(event.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-[13px] font-bold"
              aria-label="زیرعنوان تبلیغ"
            />
          </label>
          <label className="block text-[12.5px] font-bold text-slate-700">
            نوع لینک
            <select
              value={linkType}
              onChange={(event) => {
                setLinkType(event.target.value);
                setLinkTarget("");
              }}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-[13px] font-bold"
              aria-label="نوع لینک تبلیغ"
            >
              <option value="NONE">بدون لینک</option>
              {advertiserType === "SHOP" ? <option value="SHOP">فروشگاه خودم</option> : null}
              {advertiserType === "INSTALLER" ? <option value="INSTALLER">پروفایل نصابی خودم</option> : null}
              {advertiserType === "VANETBAR" ? <option value="VANETBAR">پروفایل وانت بار خودم</option> : null}
              {advertiserType === "SHOP" && selectedPkg.placement !== "PRODUCT_GRID_BOOST" ? (
                <option value="PRODUCT">محصول خودم (شناسه)</option>
              ) : null}
              <option value="EXTERNAL">لینک بیرونی (http/https)</option>
            </select>
          </label>
          {linkType === "PRODUCT" ? (
            <label className="block text-[12.5px] font-bold text-slate-700">
              شناسهٔ محصول خودتان
              <input
                type="text"
                value={linkTarget}
                onChange={(event) => setLinkTarget(event.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-[12px]"
                dir="ltr"
                aria-label="شناسه محصول"
              />
            </label>
          ) : null}
          {linkType === "EXTERNAL" ? (
            <label className="block text-[12.5px] font-bold text-slate-700">
              آدرس بیرونی (با http یا https شروع شود)
              <input
                type="url"
                value={linkTarget}
                onChange={(event) => setLinkTarget(event.target.value)}
                placeholder="https://example.com"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-[12px]"
                dir="ltr"
                aria-label="آدرس بیرونی"
              />
            </label>
          ) : null}
          <p className="rounded-xl bg-slate-50 p-3 text-[11px] font-bold text-slate-500">
            لینک تبلیغ فقط می‌تواند به موجودیت متعلق به خودتان اشاره کند — لینک به فروشگاه دیگر پذیرفته نمی‌شود.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-white text-[13px] font-black text-slate-600"
            >
              بازگشت
            </button>
            <button
              type="button"
              disabled={!imageUrl || title.trim().length < 3 || (linkType === "EXTERNAL" && !/^https?:\/\//.test(linkTarget)) || (linkType === "PRODUCT" && !linkTarget.trim())}
              onClick={() => setStep(3)}
              className="min-h-[44px] flex-1 rounded-xl bg-brand-teal text-[13px] font-black text-white disabled:opacity-50"
            >
              پیش‌نمایش و قیمت
            </button>
          </div>
        </div>
      ) : null}

      {step === 3 && selectedPkg && price ? (
        <div className="space-y-4">
          <div className="overflow-hidden rounded-2xl border border-slate-200" style={{ aspectRatio: "16 / 9" }}>
            {imageUrl ? (
              <div className="relative size-full">
                <img src={imageUrl} alt={title} className="absolute inset-0 size-full object-cover" />
                <span className="absolute inset-0 bg-gradient-to-t from-brand-navy/75 via-transparent" aria-hidden="true" />
                <span className="absolute left-3 top-3 rounded-full bg-amber-500/90 px-2 py-0.5 text-[10px] font-black text-white">
                  {ADS_FA.adBadge}
                </span>
                <span className="absolute bottom-3 right-3 left-3 text-white">
                  <span className="block text-[15px] font-black">{title}</span>
                  {subtitle ? <span className="block text-[12px] font-bold text-white/85">{subtitle}</span> : null}
                </span>
              </div>
            ) : null}
          </div>
          <dl className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 text-[12.5px] font-bold text-slate-700">
            <div className="flex justify-between">
              <dt>هزینهٔ روزانه</dt>
              <dd>{toPersianDigits(selectedPkg.basePriceDaily.toLocaleString("fa-IR"))} تومان</dd>
            </div>
            <div className="flex justify-between">
              <dt>تاریخ شروع</dt>
              <dd>{formatJalaliDate(startDate)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>مدت</dt>
              <dd>{toPersianDigits(days)} روز</dd>
            </div>
            {price.discountApplied > 0 ? (
              <div className="flex justify-between text-emerald-700">
                <dt>تخفیف چنده‌روزه ({toPersianDigits(price.discountPercent)}٪)</dt>
                <dd>−{toPersianDigits(price.discountApplied.toLocaleString("fa-IR"))} تومان</dd>
              </div>
            ) : null}
            <div className="flex justify-between border-t border-slate-200 pt-2 text-[14px] font-black text-brand-navy">
              <dt>مبلغ نهایی</dt>
              <dd>{toPersianDigits(price.pricePaid.toLocaleString("fa-IR"))} تومان</dd>
            </div>
          </dl>
          {requireApproval ? (
            <p className="rounded-xl bg-amber-50 p-3 text-[12px] font-bold text-amber-800">{ADS_FA.requireApprovalNotice}</p>
          ) : null}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-white text-[13px] font-black text-slate-600"
            >
              ویرایش محتوا
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void submitCampaign()}
              className="min-h-[44px] flex-1 rounded-xl bg-brand-teal text-[13px] font-black text-white disabled:opacity-60"
            >
              {submitting ? "در حال ثبت…" : "ثبت کمپین"}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

/* ─────────── کمپین‌های من ─────────── */

function CampaignsList({ advertiserType }: { advertiserType: AdvertiserType }) {
  const [campaigns, setCampaigns] = useState<CampaignView[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  /* بیلد 028 — درگاه پرداخت از تنظیمات پویا خوانده می‌شود (صفر هاردکد) */
  const [allowGateway, setAllowGateway] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/ads/campaigns", { credentials: "same-origin" });
      const data = (await response.json()) as { ok?: boolean; campaigns?: CampaignView[] };
      setCampaigns(data.campaigns ?? []);
    } catch {
      toast.error("خطا در دریافت کمپین‌ها.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /* بیلد 028 — وضعیت درگاه از /api/ads/config (سوییچ ادمین) */
  useEffect(() => {
    void (async () => {
      try {
        const response = await fetch("/api/ads/config", { credentials: "same-origin" });
        const data = (await response.json()) as { ok?: boolean; settings?: { allowGatewayPayment?: boolean } };
        setAllowGateway(Boolean(data.settings?.allowGatewayPayment));
      } catch {
        /* پیش‌فرض: فقط کیف پول — هاردکد نیست، فقط حالت ایمن خطا */
      }
    })();
  }, []);

  async function cancelCampaign(id: string) {
    if (!window.confirm("این کمپین لغو شود؟ بازگشت وجه طبق سیاست لغو انجام می‌شود.")) return;
    setBusyId(id);
    try {
      const response = await fetch(`/api/ads/campaigns/${id}/cancel`, { method: "POST", credentials: "same-origin" });
      const data = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) toast.error(data.error ?? "لغو ناموفق بود.");
      else toast.success("کمپین لغو شد.");
      void load();
    } finally {
      setBusyId(null);
    }
  }

  async function payCampaign(id: string) {
    setBusyId(id);
    try {
      const response = await fetch(`/api/ads/campaigns/${id}/pay`, { method: "POST", credentials: "same-origin" });
      const data = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) toast.error(data.error ?? "پرداخت ناموفق بود.");
      else toast.success("کمپین فعال شد.");
      void load();
    } finally {
      setBusyId(null);
    }
  }

  /** بیلد 028 — پرداخت درگاهی کمپین موجود از لیست */
  async function payCampaignGateway(id: string) {
    setBusyId(id);
    try {
      const response = await fetch(`/api/ads/campaigns/${id}/pay-gateway`, { method: "POST", credentials: "same-origin" });
      const data = (await response.json()) as { ok?: boolean; error?: string; redirectUrl?: string };
      if (!response.ok || !data.ok || !data.redirectUrl) {
        toast.error(data.error ?? "شروع پرداخت در درگاه ناموفق بود.");
        return;
      }
      const url = data.redirectUrl;
      if (url.startsWith("/payments/sandbox/")) {
        const intentId = url.replace("/payments/sandbox/", "");
        window.location.hash = `#/ads/payments/sandbox/${encodeURIComponent(intentId)}`;
      } else if (url.startsWith("/")) {
        window.location.hash = url.slice(1).startsWith("#") ? url.slice(2) : `#${url}`;
      } else {
        window.location.href = url;
      }
    } catch {
      toast.error("خطای شبکه در پرداخت درگاهی.");
    } finally {
      setBusyId(null);
    }
  }

  async function extendCampaign(id: string) {
    const days = window.prompt("تعداد روز تمدید؟", String(3));
    if (!days) return;
    setBusyId(id);
    try {
      const response = await fetch(`/api/ads/campaigns/${id}/extend`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ days: Number(days) }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) toast.error(data.error ?? "تمدید ناموفق بود.");
      else toast.success("کمپین تازه ثبت شد — در صورت نیاز پس از تأیید، پرداخت کنید.");
      void load();
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return <p className="rounded-2xl bg-slate-50 p-4 text-center text-[12.5px] font-bold text-slate-500">در حال دریافت کمپین‌ها…</p>;
  }
  if (campaigns.length === 0) {
    return (
      <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-6 text-center">
        <Megaphone className="mx-auto size-8 text-slate-300" aria-hidden="true" />
        <p className="mt-2 text-[13px] font-black text-slate-600">هنوز کمپینی ندارید</p>
        <p className="mt-1 text-[12px] font-bold text-slate-400">از تب «خرید تبلیغ» اولین کمپین خود را بسازید.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {campaigns.map((campaign) => (
        <article key={campaign.id} className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-[13.5px] font-black text-brand-navy">{campaign.title}</h3>
            <span
              className={cn(
                "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black",
                campaign.status === "ACTIVE"
                  ? "bg-emerald-100 text-emerald-800"
                  : campaign.status === "PENDING_APPROVAL"
                    ? "bg-amber-100 text-amber-800"
                    : campaign.status === "APPROVED_PENDING_PAYMENT"
                      ? "bg-sky-100 text-sky-800"
                      : campaign.status === "REJECTED"
                        ? "bg-rose-100 text-rose-800"
                        : "bg-slate-100 text-slate-600",
              )}
            >
              {AD_STATUS_FA[campaign.status as keyof typeof AD_STATUS_FA] ?? campaign.status}
            </span>
          </div>
          <p className="mt-1 text-[11.5px] font-bold text-slate-500">
            {AD_PLACEMENT_FA[campaign.placement as AdPlacement]} — جایگاه {toPersianDigits(campaign.position)} —{" "}
            {toPersianDigits(campaign.daysBooked)} روز
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {formatJalaliDate(campaign.startAt)} تا {formatJalaliDate(campaign.endAt)}
          </p>
          <p className="mt-1 text-[11.5px] font-bold text-slate-600">
            نمایش: {toPersianDigits(campaign.impressions.toLocaleString("fa-IR"))} | کلیک:{" "}
            {toPersianDigits(campaign.clicks.toLocaleString("fa-IR"))} | CTR: {toPersianDigits(campaign.ctr)}٪
          </p>
          <p className="mt-0.5 text-[11.5px] font-bold text-slate-600">
            مبلغ: {toPersianDigits(campaign.pricePaid.toLocaleString("fa-IR"))} تومان
            {campaign.discountApplied > 0 ? ` (تخفیف ${toPersianDigits(campaign.discountApplied.toLocaleString("fa-IR"))})` : ""}
          </p>
          {campaign.rejectionReason ? (
            <p className="mt-2 rounded-xl bg-rose-50 p-2.5 text-[11.5px] font-bold text-rose-700">
              دلیل رد: {campaign.rejectionReason}
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            {campaign.status === "APPROVED_PENDING_PAYMENT" ? (
              <button
                type="button"
                disabled={busyId === campaign.id}
                onClick={() => void payCampaign(campaign.id)}
                className="min-h-[40px] rounded-xl bg-brand-teal px-3 text-[12px] font-black text-white disabled:opacity-60"
              >
                پرداخت از کیف پول
              </button>
            ) : null}
            {campaign.status === "APPROVED_PENDING_PAYMENT" && allowGateway ? (
              <button
                type="button"
                disabled={busyId === campaign.id}
                onClick={() => void payCampaignGateway(campaign.id)}
                className="min-h-[40px] rounded-xl border border-teal-600 bg-white px-3 text-[12px] font-black text-teal-700 disabled:opacity-60"
              >
                پرداخت با درگاه
              </button>
            ) : null}
            {["DRAFT", "PENDING_APPROVAL", "APPROVED_PENDING_PAYMENT", "EXPIRED", "REJECTED", "CANCELLED"].includes(campaign.status) ? (
              <button
                type="button"
                disabled={busyId === campaign.id}
                onClick={() => void extendCampaign(campaign.id)}
                className="min-h-[40px] rounded-xl border border-slate-200 px-3 text-[12px] font-black text-slate-600 disabled:opacity-60"
              >
                تمدید
              </button>
            ) : null}
            {["DRAFT", "PENDING_APPROVAL", "APPROVED_PENDING_PAYMENT", "ACTIVE", "PAUSED"].includes(campaign.status) ? (
              <button
                type="button"
                disabled={busyId === campaign.id}
                onClick={() => void cancelCampaign(campaign.id)}
                className="min-h-[40px] rounded-xl border border-rose-200 px-3 text-[12px] font-black text-rose-700 disabled:opacity-60"
              >
                لغو
              </button>
            ) : null}
          </div>
        </article>
      ))}
      {advertiserType === "SHOP" ? (
        <button
          type="button"
          onClick={() => navigateToView("merchant-push")}
          className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white text-[13px] font-black text-slate-700"
        >
          ارسال پیام مستقیم به مشتریان
        </button>
      ) : null}
    </div>
  );
}

/* ─────────── آمار ─────────── */

function StatsTab() {
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/ads/stats", { credentials: "same-origin" });
      const data = (await response.json()) as StatsResponse;
      setStats(data);
    } catch {
      toast.error("خطا در دریافت آمار.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return <p className="rounded-2xl bg-slate-50 p-4 text-center text-[12.5px] font-bold text-slate-500">در حال دریافت آمار…</p>;
  }
  if (!stats?.ok) {
    return (
      <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-6 text-center">
        <p className="text-[13px] font-black text-slate-600">آماری برای نمایش وجود ندارد.</p>
      </div>
    );
  }

  const cards = [
    { label: "نمایش (Impression)", value: stats.totals.impressions },
    { label: "کلیک", value: stats.totals.clicks },
    { label: "CTR", value: `${toPersianDigits(stats.totals.ctr)}٪` },
    { label: "هزینهٔ هر کلیک", value: `${toPersianDigits(stats.totals.costPerClick.toLocaleString("fa-IR"))} تومان` },
    { label: "هزینهٔ کل", value: `${toPersianDigits(stats.totals.spend.toLocaleString("fa-IR"))} تومان` },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        {cards.map((card) => (
          <div key={card.label} className="rounded-2xl border border-slate-200 bg-white p-3.5">
            <p className="text-[11px] font-bold text-slate-500">{card.label}</p>
            <p className="mt-1 text-[15px] font-black text-brand-navy">{toPersianDigits(card.value.toLocaleString("fa-IR"))}</p>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() => void load()}
        className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white text-[12.5px] font-black text-slate-600"
      >
        <RefreshCw className="mr-1 inline size-3.5" aria-hidden="true" />
        تازه‌سازی آمار
      </button>
    </div>
  );
}

/* ─────────── سوالات متداول ─────────── */

function AdsFaq() {
  const faqs = [
    {
      q: "جایگاه‌های اسلایدر خانه چطور فروش می‌روند؟",
      a: "هر جایگاه (۱ تا ۶) در هر روز فقط به یک کمپین تعلق دارد. روزهای رزروشده در تقویم خرید با برچسب «رزرو شده» غیرفعال‌اند.",
    },
    {
      q: "تخفیف چنده‌روزه چگونه محاسبه می‌شود؟",
      a: "طبق لایه‌های تخفیف که مدیریت در پنل ادمین تعیین می‌کند؛ مبلغ نهایی در پیش‌نمایش و پرداخت یکسان است و پس از خرید تغییر نمی‌کند.",
    },
    {
      q: "اگر کمپین من رد شود چه می‌شود؟",
      a: "مبلغ پرداختی به‌طور کامل به کیف پول شما بازمی‌گردد و دلیل رد به شما نمایش داده می‌شود.",
    },
    {
      q: "لغو کمپین چگونه است؟",
      a: "قبل از شروع، بازگشت کامل وجه است. پس از شروع، طبق سیاست لغو که مدیریت تعیین کرده (بدون بازگشت / به‌تناسب روزهای باقی‌مانده / کامل).",
    },
    {
      q: "لینک تبلیغ به چی اشاره کند؟",
      a: "فقط به موجودیت خودتان: فروشگاه، پروفایل، محصول خودتان یا یک آدرس بیرونی با http/https. لینک به فروشگاه دیگر پذیرفته نمی‌شود.",
    },
    {
      q: "چند کمپین فعال هم‌زمان می‌توانم داشته باشم؟",
      a: "سقف کمپین فعال هم‌زمان از تنظیمات مدیریت خوانده می‌شود؛ در صورت عبور، پیام روشن می‌بینید.",
    },
  ];
  return (
    <div className="space-y-3">
      {faqs.map((faq) => (
        <details key={faq.q} className="rounded-2xl border border-slate-200 bg-white p-4">
          <summary className="cursor-pointer text-[13px] font-black text-brand-navy">
            <Info className="mr-1 inline size-4 text-brand-teal" aria-hidden="true" />
            {faq.q}
          </summary>
          <p className="mt-2 text-[12.5px] font-bold leading-relaxed text-slate-600">{faq.a}</p>
        </details>
      ))}
    </div>
  );
}
