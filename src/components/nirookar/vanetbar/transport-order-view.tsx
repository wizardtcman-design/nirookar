"use client";

/**
 * فرم سفارش حمل وانت بار — بیلد 027 (S3 سند مادر — نمای مشتری).
 *
 * ورود از کارت «وانت بار می‌خواهم» خانهٔ مشتری و از جستجو با دستهٔ حمل؛
 * این مسیر مستقیماً فرم سفارش حمل را باز می‌کند نه فهرست نصاب‌ها.
 * دو روش قیمت: PROPOSAL (پیش‌فرض از تنظیمات) و CALCULATOR (اگر تنظیمات
 * اجازه دهد) — پیش‌نمایش کرایه با فرمول مشترک vanetbar-core (بدون نقشه و
 * بدون API خارجی) و مبلغ رسمی همیشه روی سرور محاسبه می‌شود.
 */

import { Camera, Loader2, MapPin, Truck } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { toPersianDigits } from "@shared/installer-catalog";
import { TRANSPORT_TIME_WINDOW_FA, computeTransportFare, type TransportCalculatorConfig } from "@shared/vanetbar-core";
import { compressImageTo200KB } from "@shared/image-compressor";

/** اعلان محلی فرم حمل — همان سبک */
function Notice({ message, tone }: { message: string; tone?: "info" | "warning" | "error" }) {
  const toneClass =
    tone === "error"
      ? "border-rose-200 bg-rose-50 text-rose-700"
      : tone === "warning"
        ? "border-amber-200 bg-amber-50 text-amber-700"
        : "border-slate-200 bg-slate-50 text-slate-600";
  return <div className={cn("rounded-2xl border p-3.5 text-[12.5px] font-bold leading-6", toneClass)}>{message}</div>;
}
import { PrimaryButton } from "@/components/nirookar/primary-button";
import { SubPageHeader } from "@/components/nirookar/sub-page-header";
import { navigateToView } from "@/lib/navigation";
import { cn } from "@/lib/utils";

interface VanetbarPublicConfig {
  vanetbar: {
    enabled: boolean;
    defaultPricingMethod: "PROPOSAL" | "CALCULATOR";
    allowCalculator: boolean;
    maxPhotos: number;
    photoMaxKb: number;
    serviceAreas: string[];
    loadTypes: { key: string; labelFa: string; isActive: boolean }[];
    calculator: TransportCalculatorConfig | null;
    bulkyLoadTypes: string[];
  };
}

const MONEY_FA = (n: number) => `${n.toLocaleString("fa-IR")} تومان`;

export function VanetbarOrderView() {
  const [config, setConfig] = useState<VanetbarPublicConfig["vanetbar"] | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/platform/config", { credentials: "same-origin" })
      .then((r) => r.json())
      .then((data) => {
        if (data?.ok && data.vanetbar) setConfig(data.vanetbar);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="mx-auto flex w-full max-w-2xl justify-center py-10 text-slate-400">
        <Loader2 className="size-6 animate-spin" aria-hidden="true" />
      </div>
    );
  }
  if (!config || !config.enabled) {
    return (
      <div className="mx-auto w-full max-w-2xl space-y-4">
        <SubPageHeader title="سفارش حمل بار" />
        <Notice message="خدمت حمل وانت بار در حال حاضر فعال نیست." tone="warning" />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      <SubPageHeader title="سفارش حمل بار با وانت بار" />
      <Notice message="سفارش حمل شما برای وانت بارهای تأییدشدهٔ همان محلهٔ مبدأ ارسال می‌شود؛ پس از انتخاب پیشنهاد و پرداخت امانی، شماره و نشانی طرفین باز می‌شود." />
      <TransportOrderForm config={config} />
    </div>
  );
}

function TransportOrderForm({ config }: { config: VanetbarPublicConfig["vanetbar"] }) {
  const [originArea, setOriginArea] = useState("");
  const [destinationArea, setDestinationArea] = useState("");
  const [loadType, setLoadType] = useState(config.loadTypes[0]?.key ?? "");
  const [loadDescription, setLoadDescription] = useState("");
  const [itemsCount, setItemsCount] = useState("1");
  const [itemsDimensions, setItemsDimensions] = useState("");
  const [originFloor, setOriginFloor] = useState("0");
  const [destinationFloor, setDestinationFloor] = useState("0");
  const [originElevator, setOriginElevator] = useState(false);
  const [destinationElevator, setDestinationElevator] = useState(false);
  const [helperNeeded, setHelperNeeded] = useState(false);
  const [transportDate, setTransportDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [timeWindow, setTimeWindow] = useState<"MORNING" | "AFTERNOON" | "EVENING">("MORNING");
  const [distance, setDistance] = useState("5");
  const [method, setMethod] = useState<"PROPOSAL" | "CALCULATOR">(config.defaultPricingMethod);
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  /* پیش‌نمایش کرایه — فقط پیش‌نمایش؛ مبلغ رسمی روی سرور */
  const farePreview = useMemo(() => {
    if (!config.calculator || method !== "CALCULATOR") return null;
    return computeTransportFare(
      {
        estimatedDistanceKm: Number(distance) || 1,
        originFloor: Number(originFloor) || 0,
        destinationFloor: Number(destinationFloor) || 0,
        originElevator,
        destinationElevator,
        helperNeeded,
        loadType,
        transportDate,
        timeWindow,
      },
      config.calculator,
      config.bulkyLoadTypes,
    );
  }, [config, method, distance, originFloor, destinationFloor, originElevator, destinationElevator, helperNeeded, loadType, transportDate, timeWindow]);

  const onPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    const taken = [...photos];
    for (const file of Array.from(files).slice(0, config.maxPhotos - taken.length)) {
      const compressed = await compressImageTo200KB(file, { targetKb: config.photoMaxKb });
      taken.push(compressed.dataUrl);
    }
    setPhotos(taken);
    if (photoInputRef.current) photoInputRef.current.value = "";
  };

  const submit = async () => {
    if (!originArea || !destinationArea) {
      toast.error("انتخاب محلهٔ مبدأ و مقصد الزامی است.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          serviceKind: "TRANSPORT",
          transport: {
            originArea,
            destinationArea,
            loadType,
            loadDescription,
            itemsCount: Number(itemsCount) || 1,
            itemsDimensions,
            originFloor: Number(originFloor) || 0,
            destinationFloor: Number(destinationFloor) || 0,
            originElevator,
            destinationElevator,
            helperNeeded,
            transportDate: new Date(`${transportDate}T12:00:00`).toISOString(),
            timeWindow,
            estimatedDistanceKm: Number(distance) || 1,
            photos,
            method,
          },
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) {
        toast.error(data.error ?? "ثبت سفارش حمل ناموفق بود.");
        return;
      }
      toast.success(`سفارش حمل ${data.order.orderNumber} ثبت شد — وانت بارهای همان محله اعلان می‌گیرند.`);
      navigateToView("panel-customer");
    } catch {
      toast.error("خطای ارتباط با سرور.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="flex items-center gap-2 text-[14px] font-extrabold text-slate-700">
          <MapPin className="size-4 text-amber-500" aria-hidden="true" />
          مسیر حمل
        </h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-[12px] font-bold text-slate-600">
            محلهٔ مبدأ
            <select value={originArea} onChange={(e) => setOriginArea(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]">
              <option value="">انتخاب کنید</option>
              {config.serviceAreas.map((area) => (
                <option key={area} value={area}>{area}</option>
              ))}
            </select>
          </label>
          <label className="text-[12px] font-bold text-slate-600">
            محلهٔ مقصد
            <select value={destinationArea} onChange={(e) => setDestinationArea(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]">
              <option value="">انتخاب کنید</option>
              {config.serviceAreas.map((area) => (
                <option key={area} value={area}>{area}</option>
              ))}
            </select>
          </label>
          <label className="text-[12px] font-bold text-slate-600">
            فاصلهٔ حدودی (کیلومتر)
            <input
              value={distance}
              onChange={(e) => setDistance(e.target.value.replace(/[^\d]/g, ""))}
              inputMode="numeric"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]"
            />
          </label>
          <label className="text-[12px] font-bold text-slate-600">
            تاریخ پیشنهادی سفر
            <input
              type="date"
              value={transportDate}
              min={new Date().toISOString().slice(0, 10)}
              onChange={(e) => setTransportDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]"
            />
          </label>
        </div>
        <div className="mt-3 flex gap-2">
          {(["MORNING", "AFTERNOON", "EVENING"] as const).map((window) => (
            <button
              key={window}
              type="button"
              onClick={() => setTimeWindow(window)}
              aria-pressed={timeWindow === window}
              className={cn(
                "flex-1 rounded-xl border px-3 py-2 text-[12.5px] font-bold transition-colors",
                timeWindow === window ? "border-amber-500 bg-amber-500 text-white" : "border-slate-200 bg-white text-slate-500",
              )}
            >
              {TRANSPORT_TIME_WINDOW_FA[window]}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="flex items-center gap-2 text-[14px] font-extrabold text-slate-700">
          <Truck className="size-4 text-amber-500" aria-hidden="true" />
          مشخصات بار
        </h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-[12px] font-bold text-slate-600 sm:col-span-2">
            نوع بار
            <select value={loadType} onChange={(e) => setLoadType(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]">
              {config.loadTypes.map((t) => (
                <option key={t.key} value={t.key}>{t.labelFa}</option>
              ))}
            </select>
          </label>
          <label className="text-[12px] font-bold text-slate-600">
            تعداد اقلام
            <input value={itemsCount} onChange={(e) => setItemsCount(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]" />
          </label>
          <label className="text-[12px] font-bold text-slate-600">
            ابعاد تقریبی
            <input value={itemsDimensions} onChange={(e) => setItemsDimensions(e.target.value)} placeholder="مثلاً ۲ کارتن بزرگ" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]" />
          </label>
          <label className="text-[12px] font-bold text-slate-600">
            طبقهٔ مبدأ (۰ = همکف)
            <input value={originFloor} onChange={(e) => setOriginFloor(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]" />
          </label>
          <label className="text-[12px] font-bold text-slate-600">
            طبقهٔ مقصد (۰ = همکف)
            <input value={destinationFloor} onChange={(e) => setDestinationFloor(e.target.value.replace(/[^\d]/g, ""))} inputMode="numeric" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]" />
          </label>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <ToggleChip label="آسانسور مبدأ" active={originElevator} onToggle={() => setOriginElevator((p) => !p)} />
          <ToggleChip label="آسانسور مقصد" active={destinationElevator} onToggle={() => setDestinationElevator((p) => !p)} />
          <ToggleChip label="نیاز به کمک‌کار" active={helperNeeded} onToggle={() => setHelperNeeded((p) => !p)} />
        </div>
        <label className="mt-3 block text-[12px] font-bold text-slate-600">
          توضیح بار
          <textarea value={loadDescription} onChange={(e) => setLoadDescription(e.target.value)} rows={2} maxLength={500} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]" />
        </label>

        <div className="mt-3">
          <button
            type="button"
            onClick={() => photoInputRef.current?.click()}
            className="w-full rounded-xl border border-dashed border-slate-300 px-3 py-3 text-[12.5px] font-bold text-slate-500 hover:border-amber-400 hover:text-amber-600"
          >
            <Camera className="ml-1 inline size-4" aria-hidden="true" />
            عکس‌های بار ({toPersianDigits(photos.length)} از {toPersianDigits(config.maxPhotos)}) — فشرده‌سازی خودکار
          </button>
          <input ref={photoInputRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => void onPhotos(e.target.files)} />
          {photos.length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {photos.map((photo, index) => (
                <img key={index} src={photo} alt={`عکس بار ${index + 1}`} className="size-16 rounded-lg border border-slate-200 object-cover" />
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {/* روش قیمت‌گذاری — PROPOSAL پیش‌فرض؛ CALCULATOR فقط با اجازهٔ تنظیمات */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-[14px] font-extrabold text-slate-700">روش قیمت‌گذاری</h2>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setMethod("PROPOSAL")}
            aria-pressed={method === "PROPOSAL"}
            className={cn(
              "rounded-xl border px-3 py-2 text-[12.5px] font-bold",
              method === "PROPOSAL" ? "border-amber-500 bg-amber-500 text-white" : "border-slate-200 text-slate-500",
            )}
          >
            دریافت پیشنهاد وانت بارها
          </button>
          <button
            type="button"
            onClick={() => config.allowCalculator && setMethod("CALCULATOR")}
            disabled={!config.allowCalculator}
            aria-pressed={method === "CALCULATOR"}
            className={cn(
              "rounded-xl border px-3 py-2 text-[12.5px] font-bold disabled:opacity-40",
              method === "CALCULATOR" ? "border-amber-500 bg-amber-500 text-white" : "border-slate-200 text-slate-500",
            )}
          >
            کرایهٔ محاسبه‌شدهٔ قطعی
          </button>
        </div>
        {method === "PROPOSAL" ? (
          <p className="mt-2 text-[12px] text-slate-500">
            پس از ثبت، وانت بارهای تأییدشدهٔ محلهٔ مبدأ مبلغ و زمان پیشنهاد می‌دهند و شما یکی را انتخاب می‌کنید.
          </p>
        ) : farePreview ? (
          <div className="mt-3 space-y-1 rounded-xl bg-slate-50 p-3 text-[12.5px]">
            {farePreview.lines.map((line) => (
              <div key={line.labelFa} className="flex justify-between text-slate-600">
                <span>{line.labelFa}</span>
                <span>{MONEY_FA(line.amount)}</span>
              </div>
            ))}
            <div className="flex justify-between border-t border-slate-200 pt-2 font-extrabold text-slate-800">
              <span>مبلغ قطعی کرایه</span>
              <span>{MONEY_FA(farePreview.total)}</span>
            </div>
            <p className="text-[11px] text-slate-400">مبلغ رسمی هنگام ثبت سفارش روی سرور محاسبه و snapshot می‌شود.</p>
          </div>
        ) : null}
      </div>

      <PrimaryButton type="button" onClick={() => void submit()} disabled={busy} className="w-full">
        {busy ? "در حال ثبت…" : "ثبت سفارش حمل"}
      </PrimaryButton>
    </div>
  );
}

function ToggleChip({ label, active, onToggle }: { label: string; active: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={active}
      className={cn(
        "rounded-full border px-3 py-2 text-[12px] font-bold transition-colors",
        active ? "border-amber-500 bg-amber-500 text-white" : "border-slate-200 bg-white text-slate-500",
      )}
    >
      {label}
    </button>
  );
}
