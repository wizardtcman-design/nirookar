"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, ShieldAlert } from "lucide-react";

import { toPersianDigits } from "@shared/installer-catalog";
import { formatJalaliDateTime } from "@/components/nirookar/orders/order-bits";

/**
 * بخش «پیام‌های سانسور شده» پنل ادمین — بیلد ۰۱۸ (دستور مالک، بخش ۱.۴).
 * لیست پیام‌های censorStatus != CLEAN با پیش‌نمایش متن اصلی (فقط ادمین —
 * برای پایش تخلف) و کاربر + الگوهای خورده‌شده. Append-Only — هیچ ویرایش/حذف.
 */

interface CensoredMessageItem {
  id: string;
  threadId: string;
  senderId: string;
  senderName: string;
  senderPhone: string | null;
  senderRole: string | null;
  peerName: string;
  orderId: string | null;
  censoredBody: string | null;
  originalPreview: string;
  matchedPatterns: string[];
  status: string;
  statusLabel: string;
  createdAt: string;
}

const PATTERN_FA: Record<string, string> = {
  mobile_number: "شماره موبایل",
  social_link: "لینک شبکه اجتماعی",
  at_handle: "آیدی @",
  brand_handle: "برند + آیدی",
  email: "ایمیل",
  my_handle_word: "واژه مالکیتی (تلگرامم/آیدیم/...)",
  address: "آدرس فیزیکی",
};

export function CensoredMessagesCard() {
  const [items, setItems] = useState<CensoredMessageItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/chat/censored?limit=50", { credentials: "same-origin" });
      const data = (await response.json()) as { ok?: boolean; items?: CensoredMessageItem[]; totalCensored?: number; error?: string } | null;
      if (!response.ok || !data?.ok) {
        throw new Error(data?.error ?? "خطا در دریافت پیام‌های سانسورشده");
      }
      setItems(data.items ?? []);
      setTotal(data.totalCensored ?? 0);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "خطا در دریافت پیام‌های سانسورشده");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm" aria-label="پیام‌های سانسور شده">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldAlert className="size-4 text-brand-teal" aria-hidden="true" />
          <h2 className="text-sm font-extrabold text-brand-navy">پیام‌های سانسور شده — پلیس چت امن (بیلد ۰۱۸)</h2>
          <span className="rounded-full bg-brand-teal-light px-2.5 py-1 text-[11px] font-extrabold text-brand-teal-dark">
            {toPersianDigits(total)} پیام
          </span>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-[12px] font-extrabold text-slate-600 hover:bg-slate-100"
        >
          <RefreshCw className="size-3.5" aria-hidden="true" />
          به‌روزرسانی
        </button>
      </div>
      <p className="text-[11.5px] leading-5 text-slate-500">
        پیش‌نمایش متن اصلی فقط برای پایش تخلف ادمین است و هرگز به کاربران نمایش داده نمی‌شود. متن ذخیره‌شده در گفتگو همیشه نسخه پس از سانسور است.
      </p>

      {loading ? (
        <div className="flex h-24 items-center justify-center" aria-busy="true">
          <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
        </div>
      ) : error ? (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-800">
          {error}
        </div>
      ) : items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-[12px] text-slate-500">
          هنوز پیام سانسورشده‌ای ثبت نشده — پلیس چت امن فعال و آماده است.
        </p>
      ) : (
        <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
          {items.map((item) => (
            <article key={item.id} className="rounded-2xl border border-slate-200 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[12.5px] font-black text-brand-navy">
                  {item.senderName}
                  {item.senderPhone ? <span dir="ltr" className="text-[11px] font-bold text-slate-400"> — {item.senderPhone}</span> : null}
                </span>
                <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10.5px] font-extrabold text-amber-700">
                  {item.statusLabel}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-400">
                گفتگو با {item.peerName} — {formatJalaliDateTime(item.createdAt)}
              </p>
              {item.originalPreview ? (
                <p className="mt-2 rounded-xl bg-rose-50 p-2.5 text-[11.5px] leading-6 text-rose-700" title="پیش‌نمایش اصلی — فقط ادمین">
                  <span className="font-black">متن اصلی (پیش‌نمایش ادمین):</span> {item.originalPreview}
                </p>
              ) : null}
              <p className="mt-1.5 rounded-xl bg-emerald-50 p-2.5 text-[11.5px] leading-6 text-emerald-700">
                <span className="font-black">آنچه طرف مقابل دید:</span> {item.censoredBody ?? "📷 عکس"}
              </p>
              {item.matchedPatterns.length > 0 ? (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {item.matchedPatterns.map((pattern) => (
                    <li key={pattern} className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-500">
                      {PATTERN_FA[pattern] ?? pattern}
                    </li>
                  ))}
                </ul>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
