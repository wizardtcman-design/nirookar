"use client";

import { Check, Copy, Loader2, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { toPersianDigits } from "@shared/installer-catalog";

import { getHashSubPath } from "@/lib/navigation";

/**
 * گواهی گارانتی نصب — بیلد 017 (بخش ۸.۲ دستور مالک).
 *
 * صفحه عمومی بدون لاگین: مشتری/نماینده با لینک «#/warranty/<serial>» اعتبار
 * گارانتی را می‌بیند. کارت تمیز و قابل چاپ؛ هیچ داده تماسی در پاسخ API نیست.
 */

interface WarrantyCertificateData {
  serial: string;
  months: number;
  issuedAt: string;
  issuedAtJalali: string;
  expiresAtJalali: string;
  customerName: string;
  installerName: string;
  affiliatedShopName: string | null;
  tradeCode: string;
  tradeLabel: string;
  orderNumber: string;
  completedAt: string | null;
  footerMessage: string;
}

const WARRANTY_HASH_PREFIX = "#/warranty/";

export function WarrantyCertificateView() {
  const [serial, setSerial] = useState<string | null>(null);
  const [certificate, setCertificate] = useState<WarrantyCertificateData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadCertificate = useCallback(async (value: string) => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/warranty/${encodeURIComponent(value)}`, { credentials: "same-origin" });
      const data = (await response.json().catch(() => null)) as
        | (Partial<{ certificate: WarrantyCertificateData }> & { ok?: boolean; error?: string })
        | null;
      if (!response.ok || !data || data.ok === false || !data.certificate) {
        throw new Error(data && typeof data.error === "string" ? data.error : "گواهی گارانتی یافت نشد.");
      }
      setCertificate(data.certificate);
    } catch (loadError) {
      setCertificate(null);
      setError(loadError instanceof Error ? loadError.message : "گواهی گارانتی یافت نشد.");
    } finally {
      setLoading(false);
    }
  }, []);

  /* خواندن سریال از hash + واکنش به تغییر hash */
  useEffect(() => {
    function readHash() {
      const value = getHashSubPath(WARRANTY_HASH_PREFIX);
      setSerial(value);
      if (value) void loadCertificate(value);
      else setLoading(false);
    }
    readHash();
    window.addEventListener("hashchange", readHash);
    return () => window.removeEventListener("hashchange", readHash);
  }, [loadCertificate]);

  async function handleCopyLink() {
    if (typeof window === "undefined") return;
    const link = window.location.href;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link);
      } else {
        /* فالبک مرورگرهای قدیمی */
        const helper = document.createElement("textarea");
        helper.value = link;
        document.body.appendChild(helper);
        helper.select();
        document.execCommand("copy");
        helper.remove();
      }
      setCopied(true);
      toast.success("لینک گواهی کپی شد — برای نماینده فروشگاه ارسال کنید.");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("کپی لینک ممکن نشد — آدرس را از نوار مرورگر کپی کنید.");
    }
  }

  return (
    <div className="mx-auto w-full max-w-lg space-y-4">
      {loading ? (
        <div aria-busy="true" aria-label="در حال دریافت گواهی" className="flex h-44 items-center justify-center rounded-2xl border border-slate-200/80 bg-white">
          <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
        </div>
      ) : !serial || (!certificate && error) ? (
        <div role="alert" className="space-y-2 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-center">
          <p className="text-sm font-bold text-rose-800">{error ?? "سریال گواهی در آدرس یافت نشد."}</p>
          <p className="text-[11.5px] leading-6 text-rose-700">
            گواهی گارانتی فقط برای سفارش‌های «تأییدشده توسط مشتری» که گارانتی برای شغل‌شان فعال است صادر می‌شود — سریال روی کارت سفارش در پنل شما هست.
          </p>
        </div>
      ) : certificate ? (
        <article
          aria-label="گواهی گارانتی نصب"
          className="overflow-hidden rounded-3xl border-2 border-emerald-200 bg-white shadow-lg print:shadow-none"
        >
          {/* سربرگ گواهی */}
          <header className="border-b border-emerald-100 bg-gradient-to-l from-emerald-50 to-white p-5 text-center">
            <p className="text-lg font-black tracking-tight text-brand-navy">نیروکار</p>
            <p className="mt-1.5 flex items-center justify-center gap-2 text-[15px] font-black text-emerald-700">
              <ShieldCheck className="size-5" aria-hidden="true" />
              🛡️ گواهی گارانتی نصب
            </p>
          </header>

          {/* بدنه گواهی */}
          <div className="space-y-3 p-5 text-[13px]">
            <div className="grid grid-cols-2 gap-2.5">
              <span className="font-bold text-slate-500">مشتری</span>
              <span className="text-left font-extrabold text-brand-navy">{certificate.customerName}</span>
              <span className="font-bold text-slate-500">نصاب</span>
              <span className="text-left font-extrabold text-brand-navy">
                {certificate.installerName}
                {certificate.affiliatedShopName ? (
                  <span className="mt-0.5 block text-[11px] font-bold text-teal-700">🏪 فروشگاه وابسته: {certificate.affiliatedShopName}</span>
                ) : null}
              </span>
              <span className="font-bold text-slate-500">شغل نصب</span>
              <span className="text-left font-extrabold text-brand-navy">{certificate.tradeLabel}</span>
              <span className="font-bold text-slate-500">تاریخ صدور</span>
              <span className="text-left font-extrabold text-brand-navy">{certificate.issuedAtJalali}</span>
              <span className="font-bold text-slate-500">مدت گارانتی</span>
              <span className="text-left font-extrabold text-emerald-700">{toPersianDigits(certificate.months)} ماه</span>
              <span className="font-bold text-slate-500">اعتبار تا</span>
              <span className="text-left font-extrabold text-emerald-700">{certificate.expiresAtJalali}</span>
              <span className="font-bold text-slate-500">شماره سفارش</span>
              <span dir="ltr" className="text-left font-extrabold text-brand-teal-dark">{certificate.orderNumber}</span>
            </div>

            <div className="rounded-xl border border-slate-200 bg-brand-slate-light/50 p-3.5 text-center">
              <p className="text-[11px] font-bold text-slate-500">سریال گواهی</p>
              <p dir="ltr" className="mt-1 font-mono text-[14px] font-black tracking-wider text-brand-navy">
                {certificate.serial}
              </p>
            </div>

            <p className="rounded-xl bg-slate-50 p-3 text-[11px] leading-6 text-slate-500">{certificate.footerMessage}</p>

            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 text-[13px] font-extrabold text-emerald-700 transition-colors hover:bg-emerald-100"
            >
              {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
              📋 کپی لینک گواهی
            </button>
          </div>
        </article>
      ) : (
        <div role="status" className="rounded-2xl border border-slate-200 bg-white p-5 text-center text-sm text-slate-500">
          گواهی یافت نشد.
        </div>
      )}

      {/* حالت بدون سریال — راهنمای صادقانه */}
      {!loading && !serial ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-center text-[12px] leading-6 text-slate-500">
          برای مشاهده گواهی، آدرس باید سریال داشته باشد: <span dir="ltr" className="font-bold">#/warranty/«سریال»</span>
        </p>
      ) : null}
    </div>
  );
}
