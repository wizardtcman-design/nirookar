"use client";

import { CheckCircle2, CreditCard, Loader2, ShieldCheck, XCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { formatJalaliDate } from "@shared/membership";

import { getHashSubPath } from "@/lib/navigation";

/**
 * درگاه پرداخت سندباکس تبلیغ — بیلد 028 (S3 مرحلهٔ ۵).
 *
 * نمای مستقل با ظاهر درگاه (بدون هدر/نوار پایین اپ): نیت پرداخت AdPaymentIntent
 * را از GET /api/ads/payments/intents/<id> می‌خواند؛ تأیید/رد شبیه‌سازی با
 * POST /api/ads/payments/callback ثبت می‌شود و پاسخ سرور عیناً نمایش داده می‌شود
 * (۴۰۹ = تراکنش قبلاً نهایی شده → رسید واقعی). برای درگاه واقعی، مسیر GET
 * callback پس از تأیید به همین نما (#/ads/payments/sandbox/<id>) برمی‌گردد.
 */

type Stage = "loading" | "ready" | "processing" | "receipt" | "failed" | "error";

const ADS_HASH_PREFIX = "#/ads/payments/sandbox/";

interface AdIntentDetail {
  id: string;
  campaignId: string;
  campaignTitle: string;
  amount: number;
  gateway: string;
  status: string;
  refId: string | null;
  cardMask: string | null;
  createdAt: string;
}

function faAmount(value: number): string {
  return `${value.toLocaleString("fa-IR")} تومان`;
}

export function AdsGatewayPayView() {
  const [intentId, setIntentId] = useState<string | null>(null);
  const [intent, setIntent] = useState<AdIntentDetail | null>(null);
  const [stage, setStage] = useState<Stage>("loading");
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ refId: string | null; cardMask: string | null } | null>(null);

  const loadIntent = useCallback(async (id: string | null) => {
    if (!id) return;
    try {
      const response = await fetch(`/api/ads/payments/intents/${encodeURIComponent(id)}`, { credentials: "same-origin" });
      const data = (await response.json()) as { ok?: boolean; intent?: AdIntentDetail; error?: string };
      if (!response.ok || !data.ok || !data.intent) {
        setError(data.error ?? "تراکنش یافت نشد.");
        setStage("error");
        return;
      }
      setIntent(data.intent);
      if (data.intent.status === "CAPTURED") {
        setReceipt({ refId: data.intent.refId, cardMask: data.intent.cardMask });
        setStage("receipt");
      } else if (data.intent.status === "FAILED" || data.intent.status === "CANCELLED") {
        setStage("failed");
      } else {
        setStage("ready");
      }
    } catch {
      setError("خطای ارتباط با سرور.");
      setStage("error");
    }
  }, []);

  useEffect(() => {
    function readHash() {
      const id = getHashSubPath(ADS_HASH_PREFIX);
      setIntentId(id);
      setStage("loading");
      setError(null);
      if (!id) {
        setError("شناسه تراکنش نامعتبر است.");
        setStage("error");
        return;
      }
      void loadIntent(id);
    }
    readHash();
  }, [loadIntent]);

  async function decide(success: boolean): Promise<void> {
    if (!intentId) return;
    setStage("processing");
    try {
      const response = await fetch("/api/ads/payments/callback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ intentId, success }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string; refId?: string | null; cardMask?: string | null };
      if (!response.ok || !data.ok) {
        setError(data.error ?? "پرداخت ناموفق بود.");
        setStage("failed");
        if (intent) await loadIntent(intentId);
        return;
      }
      setReceipt({ refId: data.refId ?? null, cardMask: data.cardMask ?? null });
      setStage("receipt");
    } catch {
      setError("خطای شبکه در پرداخت.");
      setStage("failed");
    }
  }

  return (
    <div className="min-h-screen bg-slate-100" dir="rtl">
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center p-4">
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm" aria-label="درگاه پرداخت تبلیغ">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-4">
            <span className="flex size-9 items-center justify-center rounded-2xl bg-teal-600/10 text-teal-700">
              <CreditCard className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-[15px] font-black text-brand-navy">درگاه پرداخت</h1>
              <p className="text-[10px] text-slate-400">نیروکار — پرداخت کمپین تبلیغ (محیط سندباکس)</p>
            </div>
          </div>

          {stage === "loading" ? (
            <div className="flex flex-col items-center gap-3 py-10">
              <Loader2 className="size-7 animate-spin text-teal-600" aria-hidden="true" />
              <p className="text-[12.5px] font-bold text-slate-500">در حال بارگذاری تراکنش…</p>
            </div>
          ) : null}

          {stage === "error" ? (
            <div className="py-8 text-center">
              <XCircle className="mx-auto size-10 text-rose-500" aria-hidden="true" />
              <p className="mt-3 text-[13px] font-black text-rose-600">{error}</p>
            </div>
          ) : null}

          {intent && (stage === "ready" || stage === "processing") ? (
            <div className="space-y-4 py-5">
              <div className="rounded-2xl bg-slate-50 p-4">
                <p className="text-[11px] font-bold text-slate-500">کمپین تبلیغ</p>
                <p className="mt-1 text-[14px] font-black text-brand-navy">{intent.campaignTitle}</p>
                <div className="mt-3 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-500">مبلغ قابل پرداخت</span>
                  <span className="text-[15px] font-black text-brand-navy">{faAmount(intent.amount)}</span>
                </div>
                <div className="mt-1 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-500">درگاه</span>
                  <span className="text-[11px] font-black text-slate-600">{intent.gateway}</span>
                </div>
                <div className="mt-1 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-500">تاریخ</span>
                  <span className="text-[11px] font-bold text-slate-600">{formatJalaliDate(new Date(intent.createdAt))}</span>
                </div>
              </div>

              <p className="rounded-2xl bg-amber-50 p-3 text-[11px] font-bold leading-5 text-amber-800">
                این یک درگاه آزمایشی (سندباکس) است؛ هیچ پول واقعی جابه‌جا نمی‌شود. پس از تأیید، کمپین تبلیغ شما فعال می‌شود.
              </p>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={stage === "processing"}
                  onClick={() => void decide(true)}
                  className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-600 text-[13px] font-black text-white disabled:opacity-60"
                >
                  {stage === "processing" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <ShieldCheck className="size-4" aria-hidden="true" />}
                  تأیید پرداخت (موفق)
                </button>
                <button
                  type="button"
                  disabled={stage === "processing"}
                  onClick={() => void decide(false)}
                  className="min-h-[44px] rounded-xl border border-slate-200 bg-white text-[13px] font-black text-slate-600 disabled:opacity-60"
                >
                  انصراف (ناموفق)
                </button>
              </div>
            </div>
          ) : null}

          {stage === "receipt" && intent ? (
            <div className="py-8 text-center">
              <CheckCircle2 className="mx-auto size-12 text-emerald-600" aria-hidden="true" />
              <h2 className="mt-3 text-[15px] font-black text-brand-navy">پرداخت با موفقیت انجام شد</h2>
              <p className="mt-1 text-[12px] font-bold text-slate-500">کمپین «{intent.campaignTitle}» فعال شد.</p>
              <dl className="mx-auto mt-4 max-w-60 space-y-2 rounded-2xl bg-slate-50 p-4 text-right">
                <div className="flex justify-between">
                  <dt className="text-[11px] font-bold text-slate-500">مبلغ</dt>
                  <dd className="text-[11px] font-black text-brand-navy">{faAmount(intent.amount)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[11px] font-bold text-slate-500">شماره پیگیری</dt>
                  <dd className="text-[11px] font-black text-brand-navy">{receipt?.refId ?? "—"}</dd>
                </div>
                {receipt?.cardMask ? (
                  <div className="flex justify-between">
                    <dt className="text-[11px] font-bold text-slate-500">کارت</dt>
                    <dd className="text-[11px] font-black text-brand-navy">{receipt.cardMask}</dd>
                  </div>
                ) : null}
              </dl>
            </div>
          ) : null}

          {stage === "failed" ? (
            <div className="py-8 text-center">
              <XCircle className="mx-auto size-12 text-rose-500" aria-hidden="true" />
              <h2 className="mt-3 text-[15px] font-black text-brand-navy">پرداخت انجام نشد</h2>
              <p className="mt-1 text-[12px] font-bold text-slate-500">{error ?? "مبلغی از حساب شما کسر نشده است."}</p>
              <button
                type="button"
                onClick={() => intentId && void loadIntent(intentId)}
                className="mt-4 min-h-[44px] rounded-xl bg-brand-teal px-6 text-[13px] font-black text-white"
              >
                بازگشت به کمپین‌ها
              </button>
            </div>
          ) : null}
        </section>
      </main>
    </div>
  );
}
