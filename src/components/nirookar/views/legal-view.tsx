"use client";

/**
 * بیلد 026 — صفحه قانونی عمومی (#/legal/{slug}) — وب و موبایل همگام.
 * محتوا از /api/legal/{slug} (فقط منتشرشده)؛ متن پاراگرافی بدون HTML خام؛
 * شمسی بودن تاریخ به‌روزرسانی با ابزار مشترک هسته.
 */

import { useEffect, useState } from "react";
import { Loader2, ScrollText } from "lucide-react";

import { SubPageHeader } from "@/components/nirookar/sub-page-header";
import { toPersianDigits } from "@shared/installer-catalog";
import { goBackOrHome } from "@/lib/navigation";

const SLUG_BY_VIEW: Record<string, string> = {
  "legal-terms": "terms",
  "legal-privacy": "privacy",
  "legal-returns": "returns",
  "legal-about": "about",
  "legal-faq": "faq",
};

interface LegalPageData {
  slug: string;
  title: string;
  body: string;
  version: string;
  updatedAt: string;
}

/** تاریخ شمسی به‌روزرسانی — بدون وابستگی جدید (Intl فارسی) */
function formatShamsi(iso: string): string {
  try {
    return new Intl.DateTimeFormat("fa-IR", {
      year: "numeric",
      month: "long",
      day: "numeric",
      timeZone: "Asia/Tehran",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

export function LegalView({ view }: { view: string }) {
  const slug = SLUG_BY_VIEW[view] ?? "terms";
  const [page, setPage] = useState<LegalPageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/legal/${slug}`)
      .then((response) => response.json())
      .then((data: { ok: boolean; page?: LegalPageData | null; message?: string }) => {
        if (cancelled) return;
        if (data.ok) {
          setPage(data.page ?? null);
          if (!data.page) setMessage(data.message ?? "این صفحه هنوز منتشر نشده است.");
        } else {
          setMessage("صفحه مورد نظر یافت نشد.");
        }
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setMessage("خطای ارتباط با سرور");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  return (
    <section className="mx-auto w-full max-w-lg sm:max-w-2xl">
      <SubPageHeader title={page?.title ?? "صفحات قانونی"} />

      {loading ? (
        <div aria-busy="true" aria-label="در حال بارگذاری" className="flex h-40 items-center justify-center">
          <Loader2 className="size-7 animate-spin text-brand-teal" aria-hidden="true" />
        </div>
      ) : message ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <ScrollText className="mx-auto size-8 text-slate-300" aria-hidden="true" />
          <p className="mt-3 text-[13px] font-bold text-slate-500">{message}</p>
        </div>
      ) : page ? (
        <article className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-black text-brand-navy">{page.title}</h2>
          <p className="mt-1 text-[11px] text-slate-400">
            نسخه {toPersianDigits(page.version)} — آخرین به‌روزرسانی: {formatShamsi(page.updatedAt)}
          </p>
          <div className="mt-4 space-y-3">
            {page.body
              .split("\n")
              .filter((paragraph) => paragraph.trim())
              .map((paragraph, index) => (
                <p key={index} className="text-[13.5px] leading-7 text-slate-700">
                  {paragraph}
                </p>
              ))}
          </div>
        </article>
      ) : null}

      <button
        type="button"
        onClick={() => goBackOrHome()}
        className="mt-4 w-full rounded-xl border border-slate-200 bg-white py-2.5 text-[12.5px] font-extrabold text-brand-navy shadow-sm transition-colors hover:bg-slate-50"
      >
        بازگشت
      </button>
    </section>
  );
}
