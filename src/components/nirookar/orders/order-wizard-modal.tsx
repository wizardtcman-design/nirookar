"use client";

import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Camera,
  CheckCircle2,
  CreditCard,
  Loader2,
  Trash2,
  Users,
  Video,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import {
  CALCULATOR_UNIT_FA,
  ORDER_PRICING_METHOD_FA,
  calculateOrderEstimate,
  inPersonDepositNotice,
  installmentAmount,
  isBnplEligible,
  type OrderPricingMethod,
} from "@shared/order-core";
import { AVAILABLE_TRADES } from "@shared/trades";
import { toPersianDigits } from "@shared/installer-catalog";
import { compressImageTo200KB, dataUrlSizeKb, type CompressionResult } from "@shared/image-compressor";

import { AppTextField } from "@/components/nirookar/app-text-field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { showcaseApi } from "@/services/showcase-api";
import { fetchOrdersPublicConfig, ordersApi } from "@/services/orders-api";
import type { OrdersPublicConfig } from "@/types/orders";
import type { ShowcaseInstallerCard } from "@/types/showcase";
import { cn } from "@/lib/utils";
import { formatToman } from "@/components/nirookar/orders/order-bits";

/**
 * ویزارد ثبت سفارش مشتری — بیلد 015 (گام ۵، دستور مالک).
 *
 * مراحل: انتخاب روش قیمت‌گذاری → فرم همان روش → انتخاب نصاب از ویترین →
 * مرور و تأیید (+ toggle اقساط BNPL در صورت واجد شرایط بودن) → ثبت روی API واقعی.
 *
 * صادقانه رزرو شده: پرداخت امانی حضوری (بیلد 016) و تسویه واقعی اقساط (گام ۹) —
 * پیام‌های شفاف در مراحل مربوطه نمایش داده می‌شود.
 */

type WizardStep = "method" | "form" | "installer" | "review";

export interface OrderWizardPreset {
  installerId: string;
  installerName: string;
  /** شغل‌های قابل سفارش برای این نصاب (شغل اصلی + فرعی) */
  trades: string[];
}

interface OrderWizardModalProps {
  /** null یعنی ویزارد بسته است */
  open: boolean;
  onClose: () => void;
  /** اگر از پروفایل عمومی نصاب باز شده باشد، نصاب از قبل انتخاب است */
  presetInstaller?: OrderWizardPreset | null;
  /** بیلد ۰۱۸ — پیش‌انتخاب شغل (مثلاً وانت بار از کارت ویژه خانه) */
  presetTrade?: string | null;
  /** پس از ثبت موفق سفارش (برای تازه‌سازی لیست سفارش‌ها) */
  onCreated?: (orderNumber: string) => void;
}

interface PhotoDraft {
  dataUrl: string;
  originalKb: number;
  compressedKb: number;
}

interface VideoDraft {
  dataUrl: string;
  seconds: number;
  kb: number;
}

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("خواندن فایل ناموفق بود"));
    reader.onload = () => resolve(reader.result as string);
    reader.readAsDataURL(file);
  });
}

function readVideoDuration(src: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => resolve(Number.isFinite(video.duration) ? video.duration : 0);
    video.onerror = () => reject(new Error("فایل ویدئو معتبر نیست"));
    video.src = src;
  });
}

export function OrderWizardModal({ open, onClose, presetInstaller, presetTrade, onCreated }: OrderWizardModalProps) {
  const [step, setStep] = useState<WizardStep>("method");
  const [config, setConfig] = useState<OrdersPublicConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);

  const [method, setMethod] = useState<OrderPricingMethod | null>(null);
  const [tradeCode, setTradeCode] = useState<string | null>(null);

  // ماشین‌حساب
  const [quantityText, setQuantityText] = useState("");
  const [selectedExtras, setSelectedExtras] = useState<string[]>([]);

  // بازدید تصویری
  const [description, setDescription] = useState("");
  const [photos, setPhotos] = useState<PhotoDraft[]>([]);
  const [video, setVideo] = useState<VideoDraft | null>(null);
  const [mediaBusy, setMediaBusy] = useState(false);

  // بازدید حضوری
  const [address, setAddress] = useState("");
  const [timeWindow, setTimeWindow] = useState("");
  const [visitDescription, setVisitDescription] = useState("");

  // انتخاب نصاب
  const [installerPick, setInstallerPick] = useState<{ id: string; name: string } | "pool" | null>(null);
  const [installers, setInstallers] = useState<ShowcaseInstallerCard[]>([]);
  const [installersLoading, setInstallersLoading] = useState(false);

  // مرور و ثبت
  const [bnpl, setBnpl] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState<string | null>(null);

  const availableTrades = useMemo(() => {
    if (presetInstaller) {
      return AVAILABLE_TRADES.filter((trade) => presetInstaller.trades.includes(trade.key));
    }
    if (presetTrade) {
      return AVAILABLE_TRADES.filter((trade) => trade.key === presetTrade);
    }
    return AVAILABLE_TRADES;
  }, [presetInstaller, presetTrade]);

  /* پیکربندی عمومی — هر بار باز شدن از سرور تازه خوانده می‌شود */
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setConfigError(null);
    fetchOrdersPublicConfig()
      .then((data) => {
        if (!cancelled) setConfig(data);
      })
      .catch((error: unknown) => {
        if (!cancelled) setConfigError(error instanceof Error ? error.message : "خطا در دریافت تنظیمات قیمت‌گذاری");
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  /* ریست کامل هنگام بسته شدن */
  useEffect(() => {
    if (!open) {
      setStep("method");
      setMethod(null);
      setTradeCode(null);
      setQuantityText("");
      setSelectedExtras([]);
      setDescription("");
      setPhotos([]);
      setVideo(null);
      setAddress("");
      setTimeWindow("");
      setVisitDescription("");
      setInstallerPick(null);
      setInstallers([]);
      setBnpl(false);
      setSubmitting(false);
      setCreated(null);
    } else if (presetTrade) {
      /* بیلد ۰۱۸ — کارت ویژه وانت بار: شغل از قبل انتخاب است؛ مشتری فقط روش قیمت‌گذاری را انتخاب می‌کند */
      setTradeCode(presetTrade);
    }
  }, [open, presetTrade]);

  const tradeConfig = config && tradeCode ? (config.pricing.calculator[tradeCode] ?? null) : null;

  const estimate = useMemo(() => {
    if (!tradeConfig || !method || method !== "CALCULATOR") return null;
    const quantity = Math.floor(Number(quantityText.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))) || 0);
    if (quantity <= 0) return null;
    return calculateOrderEstimate(tradeConfig, quantity, selectedExtras);
  }, [tradeConfig, method, quantityText, selectedExtras]);

  const bnplEligible = config ? isBnplEligible(estimate?.total ?? null, config.bnpl) : false;

  const loadInstallers = useCallback(async (trade: string) => {
    setInstallersLoading(true);
    try {
      const result = await showcaseApi.list(trade);
      setInstallers(result.installers);
    } catch {
      setInstallers([]);
      toast.error("خطا در دریافت ویترین نصاب‌ها — دوباره تلاش کنید.");
    } finally {
      setInstallersLoading(false);
    }
  }, []);

  async function handlePickPhotos(files: FileList | null) {
    if (!files || !config) return;
    const remaining = config.pricing.photoVisit.maxPhotos - photos.length;
    if (remaining <= 0) {
      toast.error(`حداکثر ${toPersianDigits(config.pricing.photoVisit.maxPhotos)} عکس مجاز است.`);
      return;
    }
    setMediaBusy(true);
    try {
      const picked: PhotoDraft[] = [];
      for (const file of Array.from(files).slice(0, remaining)) {
        if (!file.type.startsWith("image/")) continue;
        const compressed: CompressionResult = await compressImageTo200KB(file);
        picked.push({ dataUrl: compressed.dataUrl, originalKb: compressed.originalKb, compressedKb: compressed.compressedKb });
      }
      setPhotos((previous) => [...previous, ...picked]);
      if (picked.length > 0) {
        toast.success(`${toPersianDigits(picked.length)} عکس با فشرده‌ساز ۲۰۰KB آماده شد`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در پردازش عکس‌ها");
    } finally {
      setMediaBusy(false);
    }
  }

  async function handlePickVideo(file: File | null) {
    if (!file || !config) return;
    if (!file.type.startsWith("video/")) return;
    setMediaBusy(true);
    try {
      const dataUrl = await readAsDataUrl(file);
      const seconds = await readVideoDuration(dataUrl);
      if (seconds > config.pricing.photoVisit.maxVideoSeconds) {
        toast.error(`ویدئو باید حداکثر ${toPersianDigits(config.pricing.photoVisit.maxVideoSeconds)} ثانیه باشد — این ویدئو ${toPersianDigits(Math.round(seconds))} ثانیه است.`);
        return;
      }
      setVideo({ dataUrl, seconds: Math.round(seconds), kb: dataUrlSizeKb(dataUrl) });
      toast.success("ویدئوی کوتاه آماده شد");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در پردازش ویدئو");
    } finally {
      setMediaBusy(false);
    }
  }

  /* ── اعتبارسنجی هر مرحله (سرور مرجع نهایی است) ── */
  const formValid = useMemo(() => {
    if (!method || !tradeCode) return false;
    if (method === "CALCULATOR") {
      return Boolean(estimate && estimate.total > 0);
    }
    if (method === "PHOTO_VISIT") {
      return description.trim().length >= 10 && description.trim().length <= 500 && photos.length > 0;
    }
    return address.trim().length >= 10 && timeWindow.trim().length > 0;
  }, [method, tradeCode, estimate, description, photos.length, address, timeWindow]);

  const canGoInstaller = formValid;
  const installerRequired = method === "CALCULATOR";
  const installerChosen = installerRequired ? Boolean(installerPick && installerPick !== "pool") : Boolean(installerPick);

  function handleCreate() {
    if (!method || !tradeCode || !config) return;
    if (installerRequired && (!installerPick || installerPick === "pool")) {
      toast.error("برای ثبت سفارش با ماشین‌حساب، انتخاب نصاب از ویترین الزامی است.");
      return;
    }
    setSubmitting(true);
    const installerId = installerPick && installerPick !== "pool" ? installerPick.id : null;
    ordersApi
      .create({
        installerId,
        tradeCode,
        pricingMethod: method,
        calculator: method === "CALCULATOR" && estimate ? { quantity: estimate.quantity, extras: estimate.extras.map((extra) => extra.label) } : undefined,
        photoVisit: method === "PHOTO_VISIT" ? { description: description.trim(), photos: photos.map((photo) => photo.dataUrl), videoUrl: video?.dataUrl ?? null } : undefined,
        inPersonVisit: method === "IN_PERSON_VISIT" ? { address: address.trim(), timeWindow: timeWindow.trim(), description: visitDescription.trim() } : undefined,
        bnplRequested: bnpl,
      })
      .then((result) => {
        setCreated(result.orderNumber);
        onCreated?.(result.orderNumber);
      })
      .catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : "خطا در ثبت سفارش");
      })
      .finally(() => {
        setSubmitting(false);
      });
  }

  if (!open) return null;

  const stepsLabel: Record<WizardStep, string> = {
    method: "۱. روش قیمت‌گذاری",
    form: "۲. جزئیات درخواست",
    installer: "۳. انتخاب نصاب",
    review: "۴. مرور و ثبت",
  };
  const stepOrder: WizardStep[] = ["method", "form", "installer", "review"];
  const currentLabel = created ? "ثبت شد ✅" : stepsLabel[step];

  return (
    <Dialog open={open} onOpenChange={(isOpen) => (!isOpen ? onClose() : undefined)}>
      <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto rounded-3xl p-5 sm:p-6" dir="rtl">
        <DialogHeader className="space-y-1 text-right">
          <DialogTitle className="text-lg font-black text-brand-navy">ثبت سفارش جدید</DialogTitle>
          <DialogDescription className="text-[12px] text-slate-500">
            {created ? "سفارش شما با موفقیت ثبت شد" : currentLabel}
          </DialogDescription>
        </DialogHeader>

        {configError ? (
          <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-800">
            {configError}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-2 flex min-h-[40px] items-center gap-2 rounded-xl border border-rose-300 bg-white px-3 text-[12px] font-extrabold text-rose-700"
            >
              تلاش دوباره
            </button>
          </div>
        ) : !config ? (
          <div aria-busy="true" aria-label="در حال دریافت تنظیمات قیمت‌گذاری" className="flex h-40 items-center justify-center">
            <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
          </div>
        ) : created ? (
          /* ── صفحه موفقیت ── */
          <div className="space-y-4 py-4 text-center">
            <CheckCircle2 className="mx-auto size-14 text-emerald-500" aria-hidden="true" />
            <p className="text-[15px] font-black text-brand-navy">سفارش شما ثبت شد</p>
            <p className="text-[13px] text-slate-600">
              شماره سفارش: <span dir="ltr" className="font-black text-brand-teal-dark">{created}</span>
            </p>
            <p className="mx-auto max-w-sm text-[12px] leading-6 text-slate-500">
              سفارش شما در کارتابل نصاب قرار گرفت. پیشرفت وضعیت را از تب «سفارش‌های من» دنبال کنید.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mx-auto flex min-h-[44px] items-center gap-2 rounded-2xl bg-brand-teal px-6 text-[13.5px] font-black text-white hover:bg-brand-teal-dark"
            >
              <CheckCircle2 className="size-4" aria-hidden="true" />
              متوجه شدم
            </button>
          </div>
        ) : (
          <div className="mt-1 space-y-4">
            {/* ── مرحله ۱: انتخاب روش قیمت‌گذاری ── */}
            {step === "method" ? (
              <section className="space-y-2.5">
                {(Object.keys(ORDER_PRICING_METHOD_FA) as OrderPricingMethod[]).map((key) => {
                  const enabled =
                    key === "CALCULATOR"
                      ? config.pricingMethodsEnabled.SMART_CALCULATOR
                      : key === "PHOTO_VISIT"
                        ? config.pricingMethodsEnabled.PHOTO_VIDEO_VISIT && config.pricing.photoVisit.enabled
                        : config.pricingMethodsEnabled.ON_SITE_DEPOSIT && config.pricing.inPersonVisit.enabled;
                  const info = ORDER_PRICING_METHOD_FA[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={!enabled}
                      onClick={() => {
                        setMethod(key);
                        setStep("form");
                      }}
                      className={cn(
                        "flex w-full items-start gap-3 rounded-2xl border p-4 text-right transition-colors",
                        enabled
                          ? "border-slate-200 bg-white hover:border-brand-teal/50 hover:bg-brand-teal-light/40"
                          : "border-slate-200 bg-slate-50 opacity-60",
                      )}
                      aria-disabled={!enabled}
                    >
                      <span className="text-2xl" aria-hidden="true">{info.emoji}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14px] font-black text-brand-navy">{info.title}</span>
                        <span className="mt-1 block text-[12px] leading-6 text-slate-500">{info.description}</span>
                        {!enabled ? (
                          <span className="mt-1 block text-[11px] font-bold text-rose-500">در حال حاضر توسط مدیریت پلتفرم غیرفعال است</span>
                        ) : null}
                        {key === "IN_PERSON_VISIT" && enabled ? (
                          <span className="mt-1 block text-[11px] font-bold text-amber-600">
                            بیعانه {formatToman(config.pricing.inPersonVisit.depositDefault)} — پرداخت واقعی در بیلد 016
                          </span>
                        ) : null}
                      </span>
                      <ArrowLeft className="mt-1 size-4 shrink-0 text-slate-400" aria-hidden="true" />
                    </button>
                  );
                })}
              </section>
            ) : null}

            {/* ── مرحله ۲: فرم هر روش ── */}
            {step === "form" && method ? (
              <section className="space-y-4">
                {/* انتخاب شغل */}
                <div>
                  <Label htmlFor="order-trade" className="text-[13px] font-black text-brand-navy">شغل مورد نیاز</Label>
                  <select
                    id="order-trade"
                    value={tradeCode ?? ""}
                    onChange={(event) => {
                      setTradeCode(event.target.value || null);
                      setSelectedExtras([]);
                    }}
                    className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13.5px] outline-none focus:border-brand-teal"
                  >
                    <option value="">انتخاب کنید…</option>
                    {availableTrades.map((trade) => (
                      <option key={trade.key} value={trade.key}>
                        {trade.emoji} {trade.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* روش ۱: ماشین‌حساب هوشمند — بیلد ۰۱۸: حالت perKm برای وانت بار */}
                {method === "CALCULATOR" ? (
                  tradeConfig ? (
                    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
                      <div>
                        <Label htmlFor="order-quantity" className="text-[13px] font-black text-brand-navy">
                          {CALCULATOR_UNIT_FA[tradeConfig.unitType]} را وارد کنید
                        </Label>
                        <input
                          id="order-quantity"
                          type="number"
                          min={1}
                          inputMode="numeric"
                          value={quantityText}
                          onChange={(event) => setQuantityText(event.target.value)}
                          placeholder={`مثلاً ${tradeConfig.unitType === "count" ? "۲" : tradeConfig.unitType === "km" ? "۱۲" : "۲۰"}`}
                          className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-[14px] outline-none focus:border-brand-teal"
                        />
                      </div>
                      {tradeConfig.extras.length > 0 ? (
                        <div className="space-y-2">
                          <p className="text-[12.5px] font-black text-brand-navy">
                            گزینه‌های اضافه {tradeConfig.perKmPrice ? "(مبلغ ثابت)" : "(به‌ازای هر واحد)"}
                          </p>
                          {tradeConfig.extras.map((extra) => (
                            <label
                              key={extra.label}
                              className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-200 px-3.5 py-2 transition-colors hover:border-brand-teal/40"
                            >
                              <span className="flex items-center gap-2 text-[12.5px] font-bold text-slate-600">
                                <input
                                  type="checkbox"
                                  className="size-4 accent-[var(--brand-teal,#0f766e)]"
                                  checked={selectedExtras.includes(extra.label)}
                                  onChange={(event) =>
                                    setSelectedExtras((previous) =>
                                      event.target.checked
                                        ? [...previous, extra.label]
                                        : previous.filter((label) => label !== extra.label),
                                    )
                                  }
                                />
                                {extra.label}
                              </span>
                              <span className="text-[12px] font-extrabold text-brand-teal-dark" dir="auto">
                                +{formatToman(extra.priceDelta)}
                              </span>
                            </label>
                          ))}
                        </div>
                      ) : null}

                      {/* گرید قیمت لحظه‌ای — وانت بار: پایه شروع + هر کیلومتر */}
                      {estimate ? (
                        <div className="space-y-1.5 rounded-2xl bg-brand-teal-light/50 p-3.5 text-[12.5px]" aria-live="polite">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-slate-600">
                              {tradeConfig.perKmPrice ? "قیمت پایه شروع (سرویس)" : "قیمت پایه هر واحد"}
                            </span>
                            <span className="font-extrabold text-brand-navy">{formatToman(tradeConfig.basePrice)}</span>
                          </div>
                          {tradeConfig.perKmPrice ? (
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-slate-600">هر کیلومتر مسافت</span>
                              <span className="font-extrabold text-brand-navy">
                                {formatToman(tradeConfig.perKmPrice)} × {toPersianDigits(estimate.quantity)} کیلومتر
                              </span>
                            </div>
                          ) : null}
                          {estimate.extras.length > 0 ? (
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-slate-600">
                                گزینه‌های انتخابی {tradeConfig.perKmPrice ? "" : "(هر واحد)"}
                              </span>
                              <span className="font-extrabold text-brand-navy">
                                {formatToman(estimate.extras.reduce((sum, extra) => sum + extra.priceDelta, 0))}
                              </span>
                            </div>
                          ) : null}
                          <div className="flex items-center justify-between border-t border-brand-teal/20 pt-1.5">
                            <span className="font-black text-brand-navy">
                              تخمین کل {tradeConfig.perKmPrice ? "" : `(${toPersianDigits(estimate.quantity)} ×)`}
                            </span>
                            <span className="font-black text-brand-teal-dark">{formatToman(estimate.total)}</span>
                          </div>
                        </div>
                      ) : null}
                      <p className="text-[11px] leading-5 text-slate-400">
                        نرخ‌ها لحظه‌ای از تنظیمات پلتفرم خوانده می‌شود و مبلغ رسمی روی سرور ثبت می‌گردد.
                      </p>
                    </div>
                  ) : tradeCode ? (
                    <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-[12.5px] font-bold text-amber-800">
                      قیمت‌گذاری این شغل هنوز در تنظیمات پلتفرم ثبت نشده است — از مدیریت بخواهید در «مدل قیمت‌گذاری» ثبتش کند.
                    </p>
                  ) : null
                ) : null}

                {/* روش ۲: بازدید تصویری */}
                {method === "PHOTO_VISIT" ? (
                  <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
                    <div>
                      <Label htmlFor="order-desc" className="text-[13px] font-black text-brand-navy">
                        توضیح کوتاه کار
                      </Label>
                      <textarea
                        id="order-desc"
                        rows={4}
                        value={description}
                        onChange={(event) => setDescription(event.target.value.slice(0, 500))}
                        placeholder="مثلاً: پذیرایی ۲۵ متری، دو دیوار کاغذدیواری می‌خواهد، سقف سالم است…"
                        className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-3.5 text-[13px] outline-none focus:border-brand-teal"
                      />
                      <p className={cn("mt-1 text-[11px]", description.length > 480 ? "text-amber-600" : "text-slate-400")}>
                        {toPersianDigits(description.length)} / ۵۰۰ کاراکتر
                      </p>
                    </div>

                    <div className="space-y-2">
                      <Label className="text-[13px] font-black text-brand-navy">
                        عکس‌های محل کار (حداکثر {toPersianDigits(config.pricing.photoVisit.maxPhotos)} عکس — فشرده‌سازی ۲۰۰KB)
                      </Label>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        disabled={mediaBusy || photos.length >= config.pricing.photoVisit.maxPhotos}
                        onChange={(event) => void handlePickPhotos(event.target.files)}
                        className="w-full rounded-xl border border-dashed border-slate-300 bg-white p-3 text-[12px] file:ml-2 file:rounded-lg file:border-0 file:bg-brand-teal-light file:px-3 file:py-1.5 file:text-[12px] file:font-bold file:text-brand-teal-dark"
                      />
                      {photos.length > 0 ? (
                        <div className="grid grid-cols-3 gap-2">
                          {photos.map((photo, index) => (
                            <div key={index} className="relative">
                              <img src={photo.dataUrl} alt={`عکس ${toPersianDigits(index + 1)}`} className="h-20 w-full rounded-xl border border-slate-200 object-cover" />
                              <button
                                type="button"
                                onClick={() => setPhotos((previous) => previous.filter((_, i) => i !== index))}
                                aria-label={`حذف عکس ${toPersianDigits(index + 1)}`}
                                className="absolute -left-1.5 -top-1.5 flex size-7 items-center justify-center rounded-full border border-rose-200 bg-white text-rose-500 shadow"
                              >
                                <Trash2 className="size-3.5" aria-hidden="true" />
                              </button>
                              <p className="mt-0.5 text-center text-[9.5px] font-bold text-emerald-600">
                                {toPersianDigits(photo.originalKb)}KB ← {toPersianDigits(photo.compressedKb)}KB ✅
                              </p>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>

                    <div className="space-y-2">
                      <Label className="flex items-center gap-1.5 text-[13px] font-black text-brand-navy">
                        <Video className="size-4 text-brand-teal" aria-hidden="true" />
                        ویدئوی کوتاه (اختیاری — حداکثر {toPersianDigits(config.pricing.photoVisit.maxVideoSeconds)} ثانیه)
                      </Label>
                      {video ? (
                        <div className="space-y-1.5">
                          <video controls src={video.dataUrl} className="w-full rounded-xl border border-slate-200" aria-label="پیش‌نمایش ویدئو" />
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-bold text-emerald-600">
                              {toPersianDigits(video.seconds)} ثانیه — {toPersianDigits(video.kb)}KB
                            </span>
                            <button
                              type="button"
                              onClick={() => setVideo(null)}
                              className="flex items-center gap-1 font-extrabold text-rose-500"
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                              حذف ویدئو
                            </button>
                          </div>
                        </div>
                      ) : (
                        <input
                          type="file"
                          accept="video/*"
                          disabled={mediaBusy}
                          onChange={(event) => void handlePickVideo(event.target.files?.[0] ?? null)}
                          className="w-full rounded-xl border border-dashed border-slate-300 bg-white p-3 text-[12px] file:ml-2 file:rounded-lg file:border-0 file:bg-brand-teal-light file:px-3 file:py-1.5 file:text-[12px] file:font-bold file:text-brand-teal-dark"
                        />
                      )}
                    </div>
                    {mediaBusy ? (
                      <p className="flex items-center gap-2 text-[11.5px] font-bold text-brand-teal">
                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                        در حال پردازش فایل…
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {/* روش ۳: بازدید حضوری */}
                {method === "IN_PERSON_VISIT" ? (
                  <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
                    <AppTextField
                      id="order-address"
                      name="order-address"
                      label="آدرس دقیق محل کار *"
                      value={address}
                      onChange={(value: string) => setAddress(value)}
                      error={address.length > 0 && address.trim().length < 10 ? "آدرس حداقل ۱۰ کاراکتر باشد" : undefined}
                      placeholder="شهر، خیابان، کوچه، پلاک، واحد"
                    />
                    <AppTextField
                      id="order-time-window"
                      name="order-time-window"
                      label="بازه زمانی پیشنهادی بازدید *"
                      value={timeWindow}
                      onChange={(value: string) => setTimeWindow(value.slice(0, 200))}
                      placeholder="مثلاً: عصرها بین ۴ تا ۸"
                    />
                    <div>
                      <Label htmlFor="order-visit-desc" className="text-[13px] font-bold text-slate-600">
                        توضیحات (اختیاری)
                      </Label>
                      <textarea
                        id="order-visit-desc"
                        rows={3}
                        value={visitDescription}
                        onChange={(event) => setVisitDescription(event.target.value.slice(0, 500))}
                        className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-3.5 text-[13px] outline-none focus:border-brand-teal"
                      />
                    </div>
                    <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4">
                      <p className="text-[11.5px] font-bold leading-6 text-amber-800">
                        {inPersonDepositNotice(config.pricing.inPersonVisit.depositDefault, config.pricing.inPersonVisit.depositSplitOnForfeit)}
                      </p>
                    </div>
                  </div>
                ) : null}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setStep("method");
                      setMethod(null);
                    }}
                    className="flex min-h-[44px] items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 text-[12.5px] font-extrabold text-slate-600"
                  >
                    <ArrowRight className="size-4" aria-hidden="true" />
                    مرحله قبل
                  </button>
                  <button
                    type="button"
                    disabled={!canGoInstaller}
                    onClick={() => {
                      setStep("installer");
                      if (tradeCode && !presetInstaller) void loadInstallers(tradeCode);
                    }}
                    className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-brand-teal px-4 text-[13.5px] font-black text-white disabled:opacity-50"
                  >
                    {presetInstaller ? "مرحله بعد" : "ادامه و انتخاب نصاب از ویترین"}
                    <ArrowLeft className="size-4" aria-hidden="true" />
                  </button>
                </div>
              </section>
            ) : null}

            {/* ── مرحله ۳: انتخاب نصاب از ویترین ── */}
            {step === "installer" ? (
              <section className="space-y-3">
                {presetInstaller ? (
                  <div className="flex items-center gap-3 rounded-2xl border border-brand-teal/30 bg-brand-teal-light/40 p-4">
                    <BadgeCheck className="size-6 shrink-0 text-brand-teal" aria-hidden="true" />
                    <div>
                      <p className="text-[13.5px] font-black text-brand-navy">{presetInstaller.installerName}</p>
                      <p className="text-[11.5px] text-slate-500">نصاب انتخابی شما از پروفایل عمومی</p>
                    </div>
                  </div>
                ) : (
                  <>
                    {!installerRequired ? (
                      <button
                        type="button"
                        onClick={() => setInstallerPick("pool")}
                        className={cn(
                          "flex min-h-[56px] w-full items-center gap-3 rounded-2xl border p-4 text-right transition-colors",
                          installerPick === "pool" ? "border-brand-teal bg-brand-teal-light/50" : "border-slate-200 bg-white hover:border-brand-teal/40",
                        )}
                      >
                        <Users className="size-5 shrink-0 text-brand-teal" aria-hidden="true" />
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-black text-brand-navy">ارسال عمومی به نصاب‌های این شغل</span>
                          <span className="block text-[11.5px] text-slate-500">هر نصاب فعالِ همان شغل در کارتابل خود می‌بیند و می‌پذیرد</span>
                        </span>
                        {installerPick === "pool" ? <CheckCircle2 className="size-5 shrink-0 text-emerald-500" aria-hidden="true" /> : null}
                      </button>
                    ) : null}

                    {installersLoading ? (
                      <div aria-busy="true" className="flex h-24 items-center justify-center">
                        <Loader2 className="size-5 animate-spin text-brand-teal" aria-hidden="true" />
                      </div>
                    ) : installers.length === 0 ? (
                      <p className="rounded-2xl border border-dashed border-slate-200 bg-brand-slate-light/50 p-4 text-center text-[12.5px] font-bold text-slate-500">
                        فعلاً نصابی برای این شغل در ویترین نیست — گزینه «ارسال عمومی» یا شغل دیگری را امتحان کنید.
                      </p>
                    ) : (
                      <div className="scrollbar-thin max-h-72 space-y-2 overflow-y-auto pl-1">
                        {installers.map((installer) => (
                          <button
                            key={installer.id}
                            type="button"
                            onClick={() => setInstallerPick({ id: installer.id, name: installer.fullName })}
                            className={cn(
                              "flex min-h-[56px] w-full items-center gap-3 rounded-2xl border p-3.5 text-right transition-colors",
                              installerPick !== "pool" && installerPick?.id === installer.id
                                ? "border-brand-teal bg-brand-teal-light/50"
                                : "border-slate-200 bg-white hover:border-brand-teal/40",
                            )}
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block text-[13px] font-black text-brand-navy">{installer.fullName}</span>
                              <span className="block text-[11px] text-slate-500">
                                ⭐ {toPersianDigits(installer.rating.toFixed(1))} — {installer.trustLabel} — {toPersianDigits(installer.completedJobs)} نصب موفق
                              </span>
                            </span>
                            {installerPick !== "pool" && installerPick?.id === installer.id ? (
                              <CheckCircle2 className="size-5 shrink-0 text-emerald-500" aria-hidden="true" />
                            ) : null}
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStep("form")}
                    className="flex min-h-[44px] items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 text-[12.5px] font-extrabold text-slate-600"
                  >
                    <ArrowRight className="size-4" aria-hidden="true" />
                    مرحله قبل
                  </button>
                  <button
                    type="button"
                    disabled={!installerChosen}
                    onClick={() => setStep("review")}
                    className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-brand-teal px-4 text-[13.5px] font-black text-white disabled:opacity-50"
                  >
                    مرحله بعد — مرور و ثبت
                    <ArrowLeft className="size-4" aria-hidden="true" />
                  </button>
                </div>
              </section>
            ) : null}

            {/* ── مرحله ۴: مرور و ثبت ── */}
            {step === "review" && method ? (
              <section className="space-y-3">
                <div className="space-y-1.5 rounded-2xl border border-slate-200 bg-white p-4 text-[12.5px]">
                  <p className="flex justify-between"><span className="font-bold text-slate-500">روش قیمت‌گذاری</span><span className="font-extrabold text-brand-navy">{ORDER_PRICING_METHOD_FA[method].title}</span></p>
                  <p className="flex justify-between"><span className="font-bold text-slate-500">شغل</span><span className="font-extrabold text-brand-navy">{AVAILABLE_TRADES.find((trade) => trade.key === tradeCode)?.label ?? "—"}</span></p>
                  <p className="flex justify-between"><span className="font-bold text-slate-500">نصاب</span><span className="font-extrabold text-brand-navy">{installerPick === "pool" ? "ارسال عمومی به نصاب‌های شغل" : (installerPick?.name ?? "—")}</span></p>
                  {estimate ? (
                    <p className="flex justify-between"><span className="font-bold text-slate-500">مبلغ تخمینی</span><span className="font-extrabold text-brand-teal-dark">{formatToman(estimate.total)}</span></p>
                  ) : null}
                  {method === "IN_PERSON_VISIT" && config ? (
                    <p className="flex justify-between"><span className="font-bold text-slate-500">بیعانه بازدید</span><span className="font-extrabold text-brand-teal-dark">{formatToman(config.pricing.inPersonVisit.depositDefault)}</span></p>
                  ) : null}
                </div>

                {/* toggle اقساط BNPL — فقط وقتی واجد شرایط */}
                {bnplEligible && config ? (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 text-[13px] font-black text-emerald-800">
                          <CreditCard className="size-4" aria-hidden="true" />
                          خرید اقساطی {toPersianDigits(config.bnpl.installmentsCount)} قسط بدون چک و ضامن
                        </p>
                        <p className="mt-1 text-[11.5px] leading-5 text-emerald-700">
                          {config.bnpl.label} — هر قسط حدوداً {formatToman(installmentAmount(estimate?.total ?? 0, config.bnpl.installmentsCount))} — با اتصال به تارا، اسنپ‌پی، دیجی‌پی (فعال‌سازی پرداخت واقعی در گام ۹)
                        </p>
                      </div>
                      <Switch
                        checked={bnpl}
                        onCheckedChange={setBnpl}
                        aria-label="سوئیچ خرید اقساطی بدون ضامن"
                      />
                    </div>
                  </div>
                ) : null}

                {method === "IN_PERSON_VISIT" ? (
                  <p className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-[11.5px] font-bold leading-6 text-amber-800">
                    {inPersonDepositNotice(config.pricing.inPersonVisit.depositDefault, config.pricing.inPersonVisit.depositSplitOnForfeit)}
                  </p>
                ) : null}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStep(presetInstaller ? "form" : "installer")}
                    className="flex min-h-[44px] items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 text-[12.5px] font-extrabold text-slate-600"
                  >
                    <ArrowRight className="size-4" aria-hidden="true" />
                    مرحله قبل
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleCreate}
                    className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl bg-brand-teal px-4 text-[14px] font-black text-white disabled:opacity-60"
                  >
                    {submitting ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
                    ثبت سفارش
                    <Camera className="size-4" aria-hidden="true" />
                  </button>
                </div>
              </section>
            ) : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
