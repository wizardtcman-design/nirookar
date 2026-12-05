"use client";

/**
 * تب «کیف پول و تسویه» فروشگاه — بیلد 023 (کیف پول یکپارچه، بخش ۶ دستور مالک).
 *
 * همان ساختار تب نصاب (سه کارت KPI + شبا + درخواست تسویه + دفتر تراکنش) با
 * اجزای مشترک wallet-shared + کارت اضافه «درآمد از معرف» (ثبت‌نام‌های لینک معرف
 * و درآمد سهم معرفی) با لینک به تب معرف.
 */

import { Landmark, ScrollText, Store, Users } from "lucide-react";
import { Loader2, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { toPersianDigits } from "@shared/installer-catalog";
import { formatJalaliDate } from "@shared/membership";

import {
  CurrencyNoteBox,
  LedgerList,
  ShebaCard,
  WalletErrorState,
  WalletKpiCards,
  WalletLoading,
  WithdrawalSection,
  WithdrawalsList,
} from "@/components/nirookar/wallet/wallet-shared";
import { formatToman } from "@/components/nirookar/orders/order-bits";
import { fetchUnifiedWallet, type UnifiedWalletResponse } from "@/services/wallet-api";

export function ShopWalletTab() {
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

  const { wallet, sheba, referral, withdrawal, withdrawals, ledger, currencyNote } = data;

  return (
    <div className="space-y-4">
      {/* نوار ابزار: نقش + بروزرسانی */}
      <div className="flex items-center justify-between gap-2">
        <span className="rounded-full border border-teal-200 bg-teal-50 px-3 py-1.5 text-[11px] font-extrabold text-teal-700">
          کیف پول فروشگاه — {wallet.roleLabel}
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
          { key: "available", label: "موجودی قابل برداشت", value: formatToman(wallet.availableBalance), accent: "emerald", icon: Store },
          { key: "pending", label: "در انتظار تأیید", value: formatToman(wallet.pendingBalance), accent: "amber", icon: ScrollText },
          { key: "earned", label: "کل درآمد", value: formatToman(wallet.totalEarned), accent: "teal", icon: Landmark },
        ]}
      />

      <p className="text-[11px] leading-5 text-slate-400">
        آخرین بروزرسانی: {formatJalaliDate(wallet.updatedAt)} — مجموع برداشت‌شده: {formatToman(wallet.totalWithdrawn)} — کمیسیون پرداختی:{" "}
        {formatToman(wallet.totalCommissionPaid)}
      </p>

      {/* کارت ویژه فروشگاه — درآمد از معرف */}
      {referral ? (
        <section
          className="space-y-3 rounded-3xl border border-violet-200 bg-violet-50/70 p-4 shadow-sm sm:p-5"
          aria-label="درآمد از معرف"
        >
          <div className="flex items-center gap-2">
            <Users className="size-4 text-violet-600" aria-hidden="true" />
            <h2 className="text-[14px] font-black text-brand-navy">درآمد از معرف</h2>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-2xl border border-violet-200 bg-white px-4 py-3">
              <p className="text-[11px] font-bold text-slate-500">ثبت‌نام از لینک معرف</p>
              <p className="mt-1 text-[15px] font-black text-brand-navy">{toPersianDigits(referral.registrations)} نفر</p>
            </div>
            <div className="rounded-2xl border border-violet-200 bg-white px-4 py-3">
              <p className="text-[11px] font-bold text-slate-500">درآمد سهم معرفی</p>
              <p className="mt-1 text-[14px] font-black text-emerald-700">{formatToman(referral.totalEarned)}</p>
            </div>
          </div>
          {!referral.hasLink ? (
            <p className="text-[11px] font-bold leading-5 text-slate-500">
              هنوز لینک معرف نساخته‌اید — از تب معرف می‌توانید لینک اختصاصی خود را بسازید.
            </p>
          ) : null}
          <a
            href="#/panel/referral"
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-violet-300 bg-white px-4 text-[12.5px] font-extrabold text-violet-700 shadow-sm transition-colors hover:bg-violet-100"
          >
            لینک معرف من
          </a>
        </section>
      ) : null}

      {/* کارت شبا */}
      <ShebaCard sheba={sheba} onChanged={load} />

      {/* بخش درخواست تسویه */}
      {withdrawal ? (
        <WithdrawalSection
          rules={withdrawal}
          availableBalance={wallet.availableBalance}
          shebaVerified={sheba?.verified ?? false}
          onReload={load}
        />
      ) : null}

      {/* فهرست درخواست‌های تسویه */}
      <WithdrawalsList withdrawals={withdrawals} />

      {/* دفتر تراکنش — Append-Only */}
      <LedgerList
        entries={ledger}
        emptyHint="هنوز تراکنشی ثبت نشده — پس از اولین فروش تسویه‌شده یا درآمد معرفی، ردیف‌ها اینجا ظاهر می‌شوند."
      />

      {/* یادداشت واحد پول */}
      <CurrencyNoteBox note={currencyNote} />
    </div>
  );
}
