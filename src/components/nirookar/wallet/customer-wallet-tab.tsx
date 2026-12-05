"use client";

/**
 * تب «کیف پول» مشتری — بیلد 023 (کیف پول یکپارچه، بخش ۶ دستور مالک).
 *
 * سه کارت KPI (قابل برداشت / در انتظار تأیید / مجموع بازگشتی) + پنل اعتبار
 * اقساطی (BNPL) + دفتر تراکنش Append-Only.
 * مشتری برداشت نقدی ندارد — بدون شبا و بدون بخش تسویه؛ این محدودیت صادقانه
 * در خود تب توضیح داده می‌شود.
 */

import { CircleDollarSign, HandCoins, ScrollText, Wallet } from "lucide-react";
import { Loader2, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { formatJalaliDate } from "@shared/membership";

import {
  CurrencyNoteBox,
  LedgerList,
  WalletErrorState,
  WalletKpiCards,
  WalletLoading,
} from "@/components/nirookar/wallet/wallet-shared";
import { formatToman } from "@/components/nirookar/orders/order-bits";
import { fetchUnifiedWallet, type UnifiedWalletResponse } from "@/services/wallet-api";

export function CustomerWalletTab() {
  const [data, setData] = useState<UnifiedWalletResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setData(await fetchUnifiedWallet());
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "خطا در دریافت کیف پول");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) {
    return <WalletLoading />;
  }

  if (loadError || !data) {
    return <WalletErrorState message={loadError ?? "کیف پول یافت نشد."} onRetry={() => void load()} />;
  }

  const { wallet, bnpl, ledger, currencyNote } = data;
  const bnplEnabled = Boolean(bnpl?.enabled);
  const bnplApproved = Boolean(bnpl?.approved);

  return (
    <div className="space-y-4">
      {/* نوار ابزار: نقش + بروزرسانی */}
      <div className="flex items-center justify-between gap-2">
        <span className="rounded-full border border-teal-200 bg-teal-50 px-3 py-1.5 text-[11px] font-extrabold text-teal-700">
          کیف پول مشتری — {wallet.roleLabel}
        </span>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          aria-label="بروزرسانی کیف پول"
          className="flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-[12.5px] font-extrabold text-brand-navy transition-colors hover:border-brand-teal/50 hover:bg-brand-slate-light/60 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? <Loader2 className="size-4 animate-spin text-brand-teal" aria-hidden="true" /> : <RefreshCw className="size-4 text-brand-teal" aria-hidden="true" />}
          بروزرسانی
        </button>
      </div>

      {/* سه کارت بالایی */}
      <WalletKpiCards
        items={[
          { key: "available", label: "موجودی قابل برداشت", value: formatToman(wallet.availableBalance), accent: "emerald", icon: Wallet },
          { key: "pending", label: "در انتظار تأیید", value: formatToman(wallet.pendingBalance), accent: "amber", icon: ScrollText },
          { key: "refunded", label: "مجموع بازگشتی", value: formatToman(wallet.totalRefunded), accent: "teal", icon: HandCoins },
        ]}
      />

      <p className="text-[11px] leading-5 text-slate-400">آخرین بروزرسانی: {formatJalaliDate(wallet.updatedAt)}</p>

      {/* پنل اعتبار اقساطی (BNPL) */}
      {bnpl && bnplEnabled ? (
        bnplApproved ? (
          <section
            className="space-y-2 rounded-3xl border border-violet-200 bg-violet-50/70 p-4 shadow-sm sm:p-5"
            aria-label="اعتبار اقساطی"
          >
            <div className="flex items-center gap-2">
              <CircleDollarSign className="size-4 text-violet-600" aria-hidden="true" />
              <h2 className="text-[14px] font-black text-brand-navy">اعتبار اقساطی (BNPL)</h2>
            </div>
            <p className="text-[15px] font-black text-emerald-700">اعتبار اقساطی شما: {formatToman(bnpl.limit)}</p>
            {bnpl.label ? <p className="text-[11.5px] font-bold leading-5 text-slate-500">{bnpl.label}</p> : null}
            <p className="text-[11px] leading-5 text-slate-400">
              تسویه اقساطی پس از فعال‌سازی کامل درگام‌های بعدی محاسبه می‌شود.
            </p>
          </section>
        ) : (
          <section
            className="space-y-3 rounded-3xl border border-dashed border-slate-300 bg-brand-slate-light/50 p-4 text-center shadow-sm sm:p-5"
            aria-label="اعتبار اقساطی"
          >
            <p className="text-[12.5px] font-bold leading-6 text-slate-600">
              اعتبار اقساطی برای حساب شما فعال نیست — درخواست اعتبار پس از تأیید ادمین فعال می‌شود.
            </p>
            <button
              type="button"
              disabled
              aria-disabled="true"
              className="flex min-h-[44px] w-full cursor-not-allowed items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-100 px-4 text-[13px] font-extrabold text-slate-400"
            >
              درخواست اعتبار اقساطی
            </button>
            <p className="text-[10.5px] leading-5 text-slate-400">
              پس از تأیید ادمین، سقف اعتبار شما اینجا نمایش داده می‌شود.
            </p>
          </section>
        )
      ) : null}

      {/* محدودیت صادقانه مشتری */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12px] font-bold leading-6 text-amber-800">
        <span aria-hidden="true" className="text-base">🚫</span>
        مشتری برداشت نقدی ندارد — مبالغ فقط به‌صورت بازگشت وجه یا اعتبار اقساطی استفاده می‌شود.
      </div>

      {/* دفتر تراکنش — Append-Only */}
      <LedgerList
        entries={ledger}
        emptyHint="هنوز تراکنشی ثبت نشده — پس از اولین پرداخت یا بازگشت وجه، ردیف‌ها اینجا ظاهر می‌شوند."
      />

      {/* یادداشت واحد پول */}
      <CurrencyNoteBox note={currencyNote} />
    </div>
  );
}
