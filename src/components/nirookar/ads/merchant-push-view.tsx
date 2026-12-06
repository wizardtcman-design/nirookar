"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Send } from "lucide-react";
import { toast } from "sonner";

import { QUIET_HOURS_NOTICE_FA } from "@shared/push-core";
import { toPersianDigits } from "@shared/installer-catalog";
import { SubPageHeader } from "@/components/nirookar/sub-page-header";
import { cn } from "@/lib/utils";

/**
 * ارسال پیام مستقیم بازرگان به مشتریان خودش — بیلد 028 (S11 سند مادر).
 *
 * فرم سه مرحله‌ای: (۱) محتوا، (۲) مخاطب، (۳) پیش‌نمایش و تأیید.
 * گیرنده = کاربرانی که حداقل یک سفارش COMPLETED با این کسب‌وکار دارند؛
 * سرور فقط شمارش می‌دهد — شماره/آدرس گیرندگان هرگز دیده نمی‌شود.
 * سقف روز/هفته/گیرنده و ساعات آرام همه از تنظیمات ادمین.
 */

interface ProductOption {
  id: string;
  title: string;
}

interface PreviewResult {
  recipients: number;
  requiresApproval: boolean;
  limits: { maxPerDay: number; maxPerWeek: number; maxRecipients: number };
}

const STEPS_FA = ["محتوا", "مخاطب", "پیش‌نمایش"];

export function MerchantPushView() {
  const [step, setStep] = useState(0);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState<"ALL" | "PRODUCT" | "RANGE">("ALL");
  const [productId, setProductId] = useState("");
  const [fromIso, setFromIso] = useState("");
  const [toIso, setToIso] = useState("");
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ recipients: number; message: string } | null>(null);

  const isShop = useMemo(() => {
    if (typeof window === "undefined") return false;
    return window.location.hash.includes("merchant-push") && !window.location.hash.includes("installer");
  }, []);

  /* محصولات فروشگاه برای مخاطب «خریداران محصول خاص» */
  useEffect(() => {
    void (async () => {
      try {
        const response = await fetch("/api/shop/products?limit=50", { credentials: "same-origin" });
        const data = (await response.json()) as { ok?: boolean; products?: Array<{ id: string; title: string }> };
        setProducts((data.products ?? []).map((product) => ({ id: product.id, title: product.title })));
      } catch {
        /* فهرست محصول اختیاری است */
      }
    })();
  }, []);

  const loadPreview = useCallback(async () => {
    setBusy(true);
    try {
      const response = await fetch("/api/push/merchant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          action: "PREVIEW",
          audience,
          productId: audience === "PRODUCT" ? productId : undefined,
          fromIso: audience === "RANGE" ? fromIso || undefined : undefined,
          toIso: audience === "RANGE" ? toIso || undefined : undefined,
        }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string } & PreviewResult;
      if (!response.ok || !data.ok) {
        toast.error(data.error ?? "برآورد گیرندگان ناموفق بود.");
        return false;
      }
      setPreview({ recipients: data.recipients, requiresApproval: data.requiresApproval, limits: data.limits });
      return true;
    } catch {
      toast.error("خطای شبکه.");
      return false;
    } finally {
      setBusy(false);
    }
  }, [audience, productId, fromIso, toIso]);

  async function handleSend() {
    setBusy(true);
    try {
      const response = await fetch("/api/push/merchant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          action: "SEND",
          audience,
          productId: audience === "PRODUCT" ? productId : undefined,
          fromIso: audience === "RANGE" ? fromIso || undefined : undefined,
          toIso: audience === "RANGE" ? toIso || undefined : undefined,
          title,
          body,
        }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string; recipients?: number; message?: string };
      if (!response.ok || !data.ok) {
        toast.error(data.error ?? "ارسال ناموفق بود.");
        return;
      }
      setSent({ recipients: data.recipients ?? 0, message: data.message ?? "ارسال شد." });
    } catch {
      toast.error("خطای شبکه در ارسال.");
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="fade-slide-in space-y-4">
        <SubPageHeader title="ارسال پیام مستقیم" />
        <div className="rounded-3xl border border-emerald-200 bg-emerald-50 p-6 text-center">
          <Check className="mx-auto size-10 text-emerald-600" aria-hidden="true" />
          <h2 className="mt-2 text-[15px] font-black text-emerald-900">درخواست ارسال ثبت شد</h2>
          <p className="mt-1 text-[12.5px] font-bold text-emerald-700">{sent.message}</p>
          <p className="mt-1 text-[12.5px] font-bold text-emerald-700">
            تعداد گیرندگان: {toPersianDigits(sent.recipients)}
          </p>
          <button
            type="button"
            onClick={() => {
              setSent(null);
              setStep(0);
              setTitle("");
              setBody("");
              setPreview(null);
            }}
            className="mt-4 min-h-[44px] rounded-xl bg-emerald-600 px-4 text-[13px] font-black text-white"
          >
            پیام جدید
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fade-slide-in space-y-4">
      <SubPageHeader title="ارسال پیام مستقیم" />

      {/* نوار پیشرفت سه مرحله‌ای */}
      <div className="flex items-center gap-1">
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
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <label className="block text-[12.5px] font-bold text-slate-700">
            عنوان پیام
            <input
              type="text"
              value={title}
              maxLength={60}
              onChange={(event) => setTitle(event.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-[13px] font-bold"
              aria-label="عنوان پیام مستقیم"
            />
          </label>
          <label className="block text-[12.5px] font-bold text-slate-700">
            متن پیام
            <textarea
              value={body}
              maxLength={200}
              rows={4}
              onChange={(event) => setBody(event.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-[13px] font-bold"
              aria-label="متن پیام مستقیم"
            />
          </label>
          <p className="rounded-xl bg-slate-50 p-3 text-[11px] font-bold text-slate-500">
            متن پوش کوتاه و ملایم می‌ماند — شماره، آدرس و محتوای حساس در پیام پوش ارسال نمی‌شود.
          </p>
          <button
            type="button"
            disabled={title.trim().length < 3 || body.trim().length < 3}
            onClick={() => setStep(1)}
            className="flex min-h-[44px] w-full items-center justify-center gap-1 rounded-xl bg-brand-teal text-[13px] font-black text-white disabled:opacity-50"
          >
            مرحلهٔ بعد
            <ChevronLeft className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {step === 1 ? (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <label className="block text-[12.5px] font-bold text-slate-700">
            مخاطب
            <select
              value={audience}
              onChange={(event) => setAudience(event.target.value as typeof audience)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-[13px] font-bold"
            >
              <option value="ALL">همهٔ مشتریان (سفارش تکمیل‌شده)</option>
              {isShop ? <option value="PRODUCT">خریداران محصول خاص</option> : null}
              <option value="RANGE">خریداران بازهٔ زمانی</option>
            </select>
          </label>
          {audience === "PRODUCT" ? (
            <label className="block text-[12.5px] font-bold text-slate-700">
              محصول
              <select
                value={productId}
                onChange={(event) => setProductId(event.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-[13px] font-bold"
              >
                <option value="">انتخاب کنید…</option>
                {products.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.title}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {audience === "RANGE" ? (
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-[12.5px] font-bold text-slate-700">
                از تاریخ
                <input
                  type="date"
                  value={fromIso}
                  onChange={(event) => setFromIso(event.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-[13px] font-bold"
                />
              </label>
              <label className="block text-[12.5px] font-bold text-slate-700">
                تا تاریخ
                <input
                  type="date"
                  value={toIso}
                  onChange={(event) => setToIso(event.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-[13px] font-bold"
                />
              </label>
            </div>
          ) : null}
          <p className="rounded-xl bg-amber-50 p-3 text-[11px] font-bold text-amber-800">{QUIET_HOURS_NOTICE_FA}</p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setStep(0)}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white text-[13px] font-black text-slate-600"
            >
              <ChevronRight className="size-4" aria-hidden="true" />
              بازگشت
            </button>
            <button
              type="button"
              disabled={busy || (audience === "PRODUCT" && !productId) || (audience === "RANGE" && (!fromIso || !toIso))}
              onClick={() => void (async () => {
                const ok = await loadPreview();
                if (ok) setStep(2);
              })()}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-xl bg-brand-teal text-[13px] font-black text-white disabled:opacity-50"
            >
              برآورد گیرندگان
              <ChevronLeft className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      {step === 2 && preview ? (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <h3 className="text-[14px] font-black text-brand-navy">پیش‌نمایش و تأیید</h3>
          <div className="rounded-2xl bg-slate-50 p-4">
            <p className="text-[13.5px] font-black text-brand-navy">{title}</p>
            <p className="mt-1 text-[12.5px] font-bold text-slate-600">{body}</p>
          </div>
          <dl className="space-y-2 text-[12.5px] font-bold text-slate-700">
            <div className="flex justify-between">
              <dt>تعداد گیرندگان</dt>
              <dd>{toPersianDigits(preview.recipients)}</dd>
            </div>
            <div className="flex justify-between text-[11px] text-slate-400">
              <dt>سقف روز / هفته / گیرنده</dt>
              <dd dir="ltr">
                {toPersianDigits(preview.limits.maxPerDay)} / {toPersianDigits(preview.limits.maxPerWeek)} /{" "}
                {toPersianDigits(preview.limits.maxRecipients)}
              </dd>
            </div>
            {preview.requiresApproval ? (
              <p className="rounded-xl bg-amber-50 p-3 text-[11.5px] font-bold text-amber-800">
                تعداد گیرندگان بالای سقف تأیید است — ارسال پس از تأیید مدیریت انجام می‌شود.
              </p>
            ) : null}
          </dl>
          <p className="text-[10.5px] font-bold text-slate-400">
            شماره و آدرس گیرندگان دیده نمی‌شود — فقط شمارش. گیرنده فقط مشتری‌هایی است که با شما سفارش تکمیل‌شده داشته‌اند.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white text-[13px] font-black text-slate-600"
            >
              <ChevronRight className="size-4" aria-hidden="true" />
              بازگشت
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSend()}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-xl bg-brand-teal text-[13px] font-black text-white disabled:opacity-60"
            >
              <Send className="size-4" aria-hidden="true" />
              {busy ? "در حال ارسال…" : "تأیید و ارسال"}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
