"use client";

import { CheckCircle2, CreditCard, Loader2, RefreshCw, ShieldCheck, XCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { ESCROW_DEPOSIT_UNLOCK_FA, ESCROW_TRANSPARENCY_FA } from "@shared/order-core";
import { formatJalaliDate } from "@shared/membership";

import { escrowApi, type PaymentIntentDetailData } from "@/services/escrow-api";
import { getHashSubPath } from "@/lib/navigation";

/**
 * صفحه درگاه پرداخت سندباکس — بیلد 017 (بخش ۲ و ۳ دستور مالک).
 *
 * نمای مستقل با ظاهر درگاه (بدون نوار پایین/هدر اپ): پس از ایجاد نیت پرداخت،
 * مشتری به «#/payments/sandbox/<intentId>» می‌آید؛ مبلغ، شماره سفارش و
 * شفاف‌سازی قانون امانی می‌بیند و تأیید یا رد شبیه‌سازی را انتخاب می‌کند.
 * پاسخ سرور عیناً نمایش داده می‌شود (۴۰۹ = تراکنش قبلاً نهایی شده → رسید واقعی).
 */

type Stage = "loading" | "ready" | "processing" | "receipt" | "failed" | "finalized" | "error";

const SANDBOX_HASH_PREFIX = "#/payments/sandbox/";

export function SandboxPaymentView() {
  const [intentId, setIntentId] = useState<string | null>(null);
  const [intent, setIntent] = useState<PaymentIntentDetailData | null>(null);
  const [stage, setStage] = useState<Stage>("loading");
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ refId: string | null; cardMask: string | null; statusLabel: string } | null>(null);

  const loadIntent = useCallback(async (id: string) => {
    setStage("loading");
    setError(null);
    try {
      const data = await escrowApi.getIntent(id);
      setIntent(data);
      if (data.status === "CAPTURED") {
        setReceipt({ refId: data.refId, cardMask: data.cardMask, statusLabel: data.statusLabel });
        setStage("receipt");
      } else if (data.status === "FAILED" || data.status === "CANCELLED" || data.status === "REFUNDED") {
        setStage("finalized");
      } else {
        setStage("ready");
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "خطا در دریافت تراکنش");
      setStage("error");
    }
  }, []);

  /* خواندن intentId از hash + واکنش به تغییر hash (بازگشت با دکمه مرورگر) */
  useEffect(() => {
    function readHash() {
      const id = getHashSubPath(SANDBOX_HASH_PREFIX);
      setIntentId(id);
      if (id) void loadIntent(id);
    }
    readHash();
    window.addEventListener("hashchange", readHash);
    return () => window.removeEventListener("hashchange", readHash);
  }, [loadIntent]);

  async function handleCallback(success: boolean) {
    if (!intentId) return;
    setStage("processing");
    setError(null);
    try {
      const result = await escrowApi.sendCallback(intentId, success);
      const data = await escrowApi.getIntent(intentId);
      setIntent(data);
      if (success) {
        setReceipt({ refId: result.refId ?? data.refId, cardMask: data.cardMask, statusLabel: data.statusLabel });
        setStage("receipt");
      } else {
        setStage("failed");
      }
    } catch (callbackError) {
      /* ۴۰۹ — تراکنش قبلاً نهایی شده: رسید واقعی را نشان بده (نه خطا) */
      try {
        const data = await escrowApi.getIntent(intentId);
        setIntent(data);
        if (data.status === "CAPTURED") {
          setReceipt({ refId: data.refId, cardMask: data.cardMask, statusLabel: data.statusLabel });
          setStage("receipt");
          return;
        }
        setStage("finalized");
        return;
      } catch {
        /* خواندن رسید هم ناموفق بود — پیام خطای اصلی نشان داده می‌شود */
      }
      setError(callbackError instanceof Error ? callbackError.message : "خطا در ثبت پرداخت");
      setStage("error");
    }
  }

  return (
    <div className="mx-auto w-full max-w-lg space-y-4">
      {/* سربرگ درگاه — ظاهر مستقل از اپ */}
      <header className="rounded-2xl border border-slate-800 bg-gradient-to-l from-brand-navy to-brand-navy-dark p-4 text-white shadow-md">
        <p className="flex items-center gap-2 text-[13.5px] font-black">
          <CreditCard className="size-5" aria-hidden="true" />
          درگاه پرداخت — نیروکار (محیط آزمایشی)
        </p>
        <p className="mt-1 text-[11px] leading-5 text-white/70">
          شبیه‌ساز امن درگاه بانکی — هیچ پول واقعی جابه‌جا نمی‌شود؛ همه مبالغ نمایشی‌اند.
        </p>
      </header>

      {stage === "loading" ? (
        <div aria-busy="true" aria-label="در حال دریافت تراکنش" className="flex h-44 items-center justify-center rounded-2xl border border-slate-200/80 bg-white">
          <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
        </div>
      ) : stage === "error" && !intent ? (
        <div role="alert" className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50 p-5">
          <p className="text-sm font-bold text-rose-800">{error ?? "تراکنش یافت نشد."}</p>
          {intentId ? (
            <button
              type="button"
              onClick={() => void loadIntent(intentId)}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-300 bg-white px-4 text-[12.5px] font-extrabold text-rose-700 hover:bg-rose-100"
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              تلاش دوباره
            </button>
          ) : null}
        </div>
      ) : intent ? (
        <main className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-md sm:p-6">
          {/* خلاصه تراکنش */}
          <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-brand-slate-light/40 p-4 text-[12.5px]">
            <span className="font-bold text-slate-600">مبلغ پرداخت</span>
            <span className="text-left text-[15px] font-black text-brand-navy">{intent.amount.toLocaleString("fa-IR")} تومان</span>
            <span className="font-bold text-slate-600">شماره سفارش</span>
            <span dir="ltr" className="text-left font-extrabold text-brand-teal-dark">{intent.orderNumber}</span>
            <span className="font-bold text-slate-600">نوع پرداخت</span>
            <span className="text-left font-extrabold text-brand-navy">{intent.kindLabel}</span>
            <span className="font-bold text-slate-600">پرداخت‌کننده</span>
            <span className="text-left font-extrabold text-brand-navy">{intent.customerName}</span>
            <span className="font-bold text-slate-600">اعتبار تا</span>
            <span className="text-left font-extrabold text-brand-navy">{formatJalaliDate(intent.expiresAt)}</span>
          </div>

          {/* شفاف‌سازی قانون امانی — عیناً طبق دستور مالک */}
          <p className="flex items-start gap-2 rounded-xl border border-teal-200 bg-teal-50 p-3.5 text-[11.5px] font-bold leading-6 text-teal-800">
            <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {ESCROW_TRANSPARENCY_FA}
          </p>
          {intent.kind === "VISIT_DEPOSIT" ? (
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-[11.5px] font-bold leading-6 text-emerald-800">
              {ESCROW_DEPOSIT_UNLOCK_FA}
            </p>
          ) : null}

          {/* رسیدهای نهایی */}
          {stage === "receipt" ? (
            <div className="space-y-3" role="status">
              <p className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-[13px] font-black text-emerald-800">
                <CheckCircle2 className="size-5 shrink-0" aria-hidden="true" />
                پرداخت موفق — {receipt?.statusLabel ?? "پرداخت موفق"}
              </p>
              <div className="grid grid-cols-2 gap-2 rounded-2xl border border-emerald-200 bg-white p-4 text-[12.5px]">
                <span className="font-bold text-slate-600">شماره پیگیری (refId)</span>
                <span dir="ltr" className="text-left font-extrabold text-brand-navy">{receipt?.refId ?? "—"}</span>
                <span className="font-bold text-slate-600">کارت پرداخت</span>
                <span dir="ltr" className="text-left font-extrabold text-brand-navy">{receipt?.cardMask ?? "—"}</span>
                <span className="font-bold text-slate-600">مبلغ</span>
                <span className="text-left font-extrabold text-brand-navy">{intent.amount.toLocaleString("fa-IR")} تومان</span>
                <span className="font-bold text-slate-600">وضعیت امانی</span>
                <span className="text-left font-extrabold text-emerald-700">🔒 در حساب امانی نیروکار</span>
              </div>
              <p className="rounded-xl bg-slate-50 p-3 text-[11.5px] leading-6 text-slate-500">
                این رسید در «🧾 رسیدهای پرداخت» جزئیات سفارش و «تاریخچه پرداخت‌ها» کیف پول شما هم قابل مشاهده است.
              </p>
              <a
                href="#/panel/customer"
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-brand-teal text-[13.5px] font-black text-white transition-colors hover:bg-brand-teal-dark"
              >
                بازگشت به پنل
              </a>
            </div>
          ) : stage === "failed" ? (
            <div className="space-y-3" role="alert">
              <p className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-[13px] font-black text-rose-800">
                <XCircle className="size-5 shrink-0" aria-hidden="true" />
                پرداخت ناموفق — مبلغی از حساب شما کسر نشد.
              </p>
              <button
                type="button"
                onClick={() => void handleCallback(true)}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-brand-teal/40 bg-brand-teal-light/60 text-[13px] font-extrabold text-brand-teal-dark transition-colors hover:bg-brand-teal-light disabled:opacity-60"
              >
                <RefreshCw className="size-4" aria-hidden="true" />
                تلاش دوباره برای پرداخت
              </button>
              <a
                href="#/panel/customer"
                className="flex min-h-[44px] w-full items-center justify-center rounded-2xl border border-slate-200 bg-white text-[13px] font-extrabold text-slate-600"
              >
                بازگشت به پنل
              </a>
            </div>
          ) : stage === "finalized" ? (
            <div className="space-y-3" role="status">
              <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-[13px] font-black text-amber-800">
                این تراکنش قبلاً نهایی شده است — وضعیت فعلی: «{intent.statusLabel}».
              </p>
              <a
                href="#/panel/customer"
                className="flex min-h-[44px] w-full items-center justify-center rounded-2xl border border-slate-200 bg-white text-[13px] font-extrabold text-slate-600"
              >
                بازگشت به پنل
              </a>
            </div>
          ) : stage === "error" ? (
            <div className="space-y-3" role="alert">
              <p className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-[13px] font-bold text-rose-800">{error}</p>
              <button
                type="button"
                onClick={() => void loadIntent(intentId ?? "")}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-rose-300 bg-white text-[12.5px] font-extrabold text-rose-700 hover:bg-rose-100"
              >
                <RefreshCw className="size-4" aria-hidden="true" />
                تلاش دوباره
              </button>
            </div>
          ) : (
            /* دو دکمه بزرگ شبیه‌سازی — وضعیت ready/processing */
            <div className="space-y-3">
              <button
                type="button"
                disabled={stage === "processing"}
                onClick={() => void handleCallback(true)}
                className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 text-[14.5px] font-black text-white shadow-sm transition-colors hover:bg-emerald-600 disabled:opacity-60"
              >
                {stage === "processing" ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="size-5" aria-hidden="true" />}
                ✅ پرداخت موفق (شبیه‌سازی)
              </button>
              <button
                type="button"
                disabled={stage === "processing"}
                onClick={() => void handleCallback(false)}
                className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl border border-rose-300 bg-white text-[14px] font-black text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-60"
              >
                <XCircle className="size-5" aria-hidden="true" />
                ❌ پرداخت ناموفق
              </button>
              <p className="text-center text-[10.5px] leading-5 text-slate-400">درگاه سندباکس نیروکار — درگاه: {intent.gateway}</p>
            </div>
          )}
        </main>
      ) : (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm font-bold text-rose-800">
          {error ?? "شناسه تراکنش در آدرس یافت نشد."}
        </div>
      )}
    </div>
  );
}
