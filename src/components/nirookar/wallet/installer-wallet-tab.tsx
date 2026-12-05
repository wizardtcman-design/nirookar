"use client";

/**
 * تب «کیف پول و تسویه» نصاب — بیلد 023 (کیف پول یکپارچه، بخش ۶ دستور مالک).
 *
 * همه داده‌ها از یک فراخوانی fetchUnifiedWallet() می‌آید:
 * سه کارت KPI + شبا (ثبت/ویرایش با تأیید ادمین) + درخواست تسویه واقعی +
 * فهرست درخواست‌های تسویه + دفتر تراکنش Append-Only + یادداشت واحد پول.
 * جایگزین نسخهٔ فقط-مشاهدهٔ بیلد 017 — دکمه تسویه اکنون واقعی است.
 */

import { Landmark, ScrollText, Wallet } from "lucide-react";
import { Loader2, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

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

export function InstallerWalletTab() {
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

  const { wallet, sheba, withdrawal, withdrawals, ledger, currencyNote } = data;

  return (
    <div className="space-y-4">
      {/* نوار ابزار: نقش + بروزرسانی */}
      <div className="flex items-center justify-between gap-2">
        <span className="rounded-full border border-teal-200 bg-teal-50 px-3 py-1.5 text-[11px] font-extrabold text-teal-700">
          کیف پول نصاب — {wallet.roleLabel}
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
          { key: "earned", label: "کل درآمد", value: formatToman(wallet.totalEarned), accent: "teal", icon: Landmark },
        ]}
      />

      <p className="text-[11px] leading-5 text-slate-400">
        آخرین بروزرسانی: {formatJalaliDate(wallet.updatedAt)} — مجموع برداشت‌شده: {formatToman(wallet.totalWithdrawn)} — کمیسیون پرداختی:{" "}
        {formatToman(wallet.totalCommissionPaid)}
      </p>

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
        emptyHint="هنوز تراکنشی ثبت نشده — پس از اولین تسویه امانی سفارش، ردیف‌ها اینجا ظاهر می‌شوند."
      />

      {/* یادداشت واحد پول */}
      <CurrencyNoteBox note={currencyNote} />
    </div>
  );
}
