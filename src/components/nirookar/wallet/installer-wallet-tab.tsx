"use client";

import { Loader2, RefreshCw, ScrollText, Wallet } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { toPersianDigits } from "@shared/installer-catalog";
import { formatJalaliDate } from "@shared/membership";
import { WALLET_LEDGER_KIND_FA, WALLET_PAYOUT_LOCKED_FA, type WalletLedgerKind } from "@shared/order-core";

import { formatToman } from "@/components/nirookar/orders/order-bits";
import { fetchInstallerWallet, type InstallerWalletResponse } from "@/services/escrow-api";
import { cn } from "@/lib/utils";

/**
 * تب «کیف پول و تسویه» نصاب — بیلد 017 (بخش ۱۱ دستور مالک، فقط مشاهده).
 *
 * سه کارت بالایی: موجودی قابل برداشت / در انتظار تأیید / درآمد کل؛
 * دفتر تراکنش Append-Only با تایم‌استمپ و مانده پس از هر رویداد.
 * تسویه شبا رزرو صادقانه بیلد 019 است — دکمه غیرفعال با پیام صادقانه.
 */
export function InstallerWalletTab() {
  const [data, setData] = useState<InstallerWalletResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setData(await fetchInstallerWallet());
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "خطا در دریافت کیف پول");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div aria-busy="true" aria-label="در حال بارگذاری کیف پول" className="flex h-44 items-center justify-center rounded-3xl border border-slate-200/80 bg-white">
        <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
      </div>
    );
  }

  if (loadError || !data) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 rounded-3xl border border-rose-200 bg-rose-50 p-5">
        <p className="text-sm font-bold text-rose-800">{loadError ?? "کیف پول یافت نشد."}</p>
        <button
          type="button"
          onClick={() => void load()}
          className="flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-300 bg-white px-4 text-[12.5px] font-extrabold text-rose-700 hover:bg-rose-100"
        >
          <RefreshCw className="size-4" aria-hidden="true" />
          تلاش دوباره
        </button>
      </div>
    );
  }

  const { wallet, ledger, payoutLockedNotice, currencyNote } = data;

  const cards: { key: string; label: string; value: string; icon: typeof Wallet; tone: string }[] = [
    { key: "available", label: "موجودی قابل برداشت", value: formatToman(wallet.availableBalance), icon: Wallet, tone: "border-emerald-200/80 bg-emerald-50/60 text-emerald-700" },
    { key: "pending", label: "در انتظار تأیید", value: formatToman(wallet.pendingBalance), icon: ScrollText, tone: "border-amber-200/80 bg-amber-50/60 text-amber-700" },
    { key: "earned", label: "درآمد کل", value: formatToman(wallet.totalEarned), icon: ScrollText, tone: "border-teal-200/80 bg-teal-50/60 text-teal-700" },
  ];

  return (
    <div className="space-y-4">
      {/* سه کارت بالایی */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {cards.map((card) => (
          <div key={card.key} className={cn("rounded-2xl border p-4 shadow-sm", card.tone.split(" text-")[0])}>
            <p className="text-[11.5px] font-bold text-slate-500">{card.label}</p>
            <p className="mt-1.5 text-[17px] font-black text-brand-navy">{card.value}</p>
          </div>
        ))}
      </div>

      <p className="text-[11px] text-slate-400">
        آخرین بروزرسانی: {formatJalaliDate(wallet.updatedAt)} — مجموع برداشت‌شده: {formatToman(wallet.totalWithdrawn)}
      </p>

      {/* یادداشت صادقانه تسویه — بیلد 019 */}
      <div className="space-y-2 rounded-2xl border border-dashed border-slate-300 bg-brand-slate-light/50 p-4 text-center">
        <p className="text-[12px] font-bold leading-6 text-slate-600">{payoutLockedNotice || WALLET_PAYOUT_LOCKED_FA}</p>
        <button
          type="button"
          disabled
          aria-disabled="true"
          className="flex min-h-[44px] w-full cursor-not-allowed items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-100 text-[13px] font-extrabold text-slate-400"
        >
          💳 درخواست تسویه به شبا
        </button>
        <p className="text-[10.5px] leading-5 text-slate-400">
          پس از فعال شدن تسویه واقعی (بیلد 019)، مبلغ به شبا تأییدشده پروفایل شما واریز می‌شود.
        </p>
        {currencyNote ? (
          <p className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] font-bold leading-5 text-amber-800">{currencyNote}</p>
        ) : null}
      </div>

      {/* بیلد ۰۱۸ — فراخوانی صادقانه کیف پول یکپارچه (دستور مالک، بخش ۴) */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-violet-200 bg-violet-50 px-4 py-3 text-[12px] font-bold leading-6 text-violet-700">
        <span aria-hidden="true" className="text-base">💰</span>
        در بیلد ۰۲۱: کیف پول یکپارچه هر ۳ نقش (مشتری، نصاب، فروشگاه) + تسویه شبا + لینک معرف ۳۰ روزه
      </div>

      {/* دفتر تراکنش — Append-Only */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5" aria-label="دفتر تراکنش">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-[14px] font-black text-brand-navy">📜 دفتر تراکنش ({toPersianDigits(ledger.length)} ردیف)</h2>
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700">Append-Only</span>
        </div>
        {ledger.length === 0 ? (
          <p className="rounded-xl bg-slate-50 p-4 text-[12px] leading-6 text-slate-500">
            هنوز تراکنشی ثبت نشده — پس از اولین تسویه امانی سفارش، ردیف‌ها اینجا ظاهر می‌شوند.
          </p>
        ) : (
          <ul className="scrollbar-thin max-h-96 space-y-2 overflow-y-auto">
            {ledger.map((entry) => {
              const isCredit = entry.amount >= 0;
              return (
                <li key={entry.id} className="rounded-xl border border-slate-100 bg-brand-slate-light/30 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12px] font-black text-brand-navy">
                      {WALLET_LEDGER_KIND_FA[entry.kind as WalletLedgerKind] ?? entry.kindLabel}
                    </span>
                    <span className={cn("text-[13px] font-black", isCredit ? "text-emerald-700" : "text-rose-600")} dir="ltr">
                      {isCredit ? "+" : "−"}{Math.abs(entry.amount).toLocaleString("fa-IR")}
                    </span>
                  </div>
                  {entry.description ? (
                    <p className="mt-1 text-[11.5px] leading-5 text-slate-600">{entry.description}</p>
                  ) : null}
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10.5px] text-slate-400">
                    <span>مانده پس از تراکنش: <span className="font-bold text-brand-navy">{entry.balanceAfter.toLocaleString("fa-IR")}</span></span>
                    <span>{formatJalaliDate(entry.createdAt)}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
