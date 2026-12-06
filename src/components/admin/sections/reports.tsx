"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { REPORT_CATEGORY_FA, REPORT_CATEGORIES, REPORT_RANGE_FA, REPORT_RANGES, type ReportCategory, type ReportRange } from "@shared/report-core";
import { toPersianDigits } from "@shared/installer-catalog";

import { Button } from "@/components/ui/button";
import { LiveBadge, SectionBanner } from "@/components/admin/parts";
import { cn } from "@/lib/utils";

/**
 * گزارش‌ها — بیلد 025: هفت زبانه با بازه انتخابی، کارت‌های KPI، نمودار
 * سبک SVG/CSS (بدون کتابخانه)، جدول قابل مرتب‌سازی و خروجی CSV فارسی با BOM.
 * همه اعداد زنده از endpointهای /api/admin/reports/* (هیچ گزارش نمایشی جعلی).
 * گزارش‌های سنگین (نصاب‌ها/فروشگاه‌ها) فقط با انتخاب زبانه lazy-load می‌شوند.
 */

interface KpiItem {
  labelFa: string;
  value: number | string;
  format: "number" | "toman" | "percent";
}

function formatKpiValue(kpi: KpiItem): string {
  if (typeof kpi.value === "string") return kpi.value;
  if (kpi.format === "percent") return `${kpi.value.toLocaleString("fa-IR")}٪`;
  if (kpi.format === "toman") return `${kpi.value.toLocaleString("fa-IR")} تومان`;
  return kpi.value.toLocaleString("fa-IR");
}

/** نمودار میله‌ای سبک CSS — بدون کتابخانه */
function SimpleBarChart({ data, valueFormatter }: { data: Array<{ label: string; value: number }>; valueFormatter?: (value: number) => string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  if (data.length === 0) {
    return <p className="rounded-xl bg-slate-50 p-4 text-center text-[11px] text-slate-400">داده‌ای برای نمایش وجود ندارد.</p>;
  }
  return (
    <div className="space-y-1.5" role="img" aria-label="نمودار میله‌ای گزارش">
      {data.map((item) => (
        <div key={item.label} className="flex items-center gap-2 text-[10px]">
          <span className="w-28 shrink-0 truncate text-slate-500" dir="auto">
            {item.label}
          </span>
          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-brand-teal" style={{ width: `${(item.value / max) * 100}%` }} />
          </div>
          <span className="w-16 text-left text-slate-500" dir="ltr">
            {valueFormatter ? valueFormatter(item.value) : item.value.toLocaleString("fa-IR")}
          </span>
        </div>
      ))}
    </div>
  );
}

export function ReportsSection() {
  const [tab, setTab] = useState<ReportCategory>("summary");
  const [range, setRange] = useState<ReportRange>("30d");
  const [loading, setLoading] = useState(true);
  const [raw, setRaw] = useState<Record<string, unknown> | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`/api/admin/reports/${tab}?range=${range}`, { credentials: "same-origin" });
      const data = (await response.json()) as Record<string, unknown> & { ok?: boolean; error?: string };
      if (!response.ok || data.ok === false) {
        throw new Error(typeof data.error === "string" ? data.error : "خطا در دریافت گزارش");
      }
      setRaw(data);
    } catch (error) {
      setRaw(null);
      toast.error(error instanceof Error ? error.message : "خطا در دریافت گزارش");
    } finally {
      setLoading(false);
    }
  }, [tab, range]);

  useEffect(() => {
    void load();
  }, [load]);

  function downloadCsv() {
    window.open(`/api/admin/reports/${tab}?range=${range}&format=csv`, "_blank");
  }

  const kpis = (raw?.kpis as KpiItem[] | undefined) ?? null;
  const emptyNotice = typeof raw?.emptyNotice === "string" ? raw.emptyNotice : null;

  return (
    <div className="space-y-4">
      <SectionBanner extra="هفت گزارش جامع با بازه انتخابی و خروجی CSV فارسی (UTF-8 BOM) — همه اعداد زنده از دیتابیس؛ محدودیت سطر از تنظیمات." />

      {/* زبانه‌ها */}
      <div role="tablist" aria-label="دسته گزارش" className="flex flex-wrap gap-1.5">
        {REPORT_CATEGORIES.map((category) => (
          <button
            key={category}
            type="button"
            role="tab"
            aria-selected={tab === category}
            onClick={() => setTab(category)}
            className={cn(
              "rounded-xl px-3 py-1.5 text-[11.5px] font-bold transition-colors",
              tab === category ? "bg-brand-teal text-white" : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50",
            )}
          >
            {REPORT_CATEGORY_FA[category]}
          </button>
        ))}
      </div>

      {/* بازه + اکشن‌ها */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {REPORT_RANGES.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setRange(option)}
              aria-pressed={range === option}
              className={cn(
                "rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors",
                range === option ? "bg-brand-navy text-white" : "border border-slate-200 bg-white text-slate-500 hover:bg-slate-50",
              )}
            >
              {REPORT_RANGE_FA[option]}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-slate-400">
            <LiveBadge />
          </span>
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className="size-3.5" aria-hidden="true" />
            به‌روزرسانی
          </Button>
          <Button variant="outline" size="sm" onClick={downloadCsv}>
            <Download className="size-3.5" aria-hidden="true" />
            خروجی CSV
          </Button>
        </div>
      </div>

      {loading ? (
        <div aria-busy="true" className="flex h-40 items-center justify-center rounded-2xl border border-slate-200/80 bg-white">
          <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
        </div>
      ) : (
        <ReportBody tab={tab} raw={raw} emptyNotice={emptyNotice} />
      )}
    </div>
  );
}

/* ─────────── بدنه گزارش بر اساس زبانه ─────────── */

function ReportBody({ tab, raw, emptyNotice }: { tab: ReportCategory; raw: Record<string, unknown> | null; emptyNotice: string | null }) {
  if (!raw) {
    return <p className="rounded-2xl border border-slate-200/80 bg-white p-6 text-center text-xs text-slate-500">گزارش دریافت نشد — دوباره تلاش کنید.</p>;
  }

  /* ۱ — خلاصه کلیدی: کارت‌های KPI */
  const kpis = raw.kpis as KpiItem[] | undefined;
  if (tab === "summary" && kpis) {
    return (
      <div className="space-y-3">
        {emptyNotice ? <p className="rounded-xl bg-slate-50 p-3 text-center text-[11px] text-slate-500">{emptyNotice}</p> : null}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {kpis.map((kpi) => (
            <div key={kpi.labelFa} className="rounded-2xl border border-slate-200/80 bg-white p-4 text-center shadow-sm">
              <p className="text-[10.5px] text-slate-500">{kpi.labelFa}</p>
              <p className="mt-1 text-lg font-black text-brand-navy">{formatKpiValue(kpi)}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  /* ۲ — سفارش‌ها: نمودار وضعیت/نوع/روش + روند روزانه */
  if (tab === "orders") {
    const byStatus = (raw.byStatus as Record<string, number> | undefined) ?? {};
    const byType = (raw.byType as Record<string, number> | undefined) ?? {};
    const byPricing = (raw.byPricing as Record<string, number> | undefined) ?? {};
    const trend = (raw.trend as Array<{ day: string; count: number }> | undefined) ?? [];
    return (
      <div className="grid gap-3 lg:grid-cols-3">
        <ChartCard title="بر اساس وضعیت" data={Object.entries(byStatus)} />
        <ChartCard title="بر اساس نوع" data={Object.entries(byType)} />
        <ChartCard title="بر اساس روش قیمت‌گذاری" data={Object.entries(byPricing)} />
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 lg:col-span-3">
          <h3 className="mb-2 text-xs font-black text-brand-navy">روند روزانه</h3>
          <SimpleBarChart data={trend.slice(-14).map((t) => ({ label: t.day, value: t.count }))} />
        </div>
      </div>
    );
  }

  /* ۳ — مالی: نمودار مقادیر + بدهی‌ها */
  if (tab === "finance") {
    const escrowByStatus = (raw.escrowByStatus as Array<{ status: string; captured: number; released: number }> | undefined) ?? [];
    const wallets = (raw.wallets as Array<{ role: string; available: number; pending: number }> | undefined) ?? [];
    const withdrawals = (raw.withdrawals as Array<{ status: string; count: number; amount: number }> | undefined) ?? [];
    const debts = (raw.debts as Array<{ userId: string; role: string; availableBalance: number }> | undefined) ?? [];
    const commissionTotal = Number(raw.commissionTotal ?? 0);
    const referralTotal = Number(raw.referralTotal ?? 0);
    return (
      <div className="grid gap-3 lg:grid-cols-2">
        <KpiCard label="کمیسیون پلتفرم" value={`${commissionTotal.toLocaleString("fa-IR")} تومان`} />
        <KpiCard label="سهم معرف" value={`${referralTotal.toLocaleString("fa-IR")} تومان`} />
        <ChartCard title="امانی بر اساس وضعیت" data={escrowByStatus.map((e) => [`امانی ${e.status}`, e.captured] as [string, number])} valueFormatter={(v) => `${v.toLocaleString("fa-IR")} تومان`} />
        <ChartCard title="کیف پول‌ها (قابل برداشت)" data={wallets.map((w) => [`کیف ${w.role}`, w.available] as [string, number])} valueFormatter={(v) => `${v.toLocaleString("fa-IR")} تومان`} />
        <ChartCard title="تسویه‌ها بر اساس وضعیت" data={withdrawals.map((w) => [`تسویه ${w.status}`, w.amount] as [string, number])} valueFormatter={(v) => `${v.toLocaleString("fa-IR")} تومان`} />
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
          <h3 className="mb-2 text-xs font-black text-brand-navy">بدهی‌ها (کیف پول منفی)</h3>
          {debts.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-3 text-center text-[11px] text-slate-400">بدهی‌ای ثبت نشده است.</p>
          ) : (
            <ul className="space-y-1 text-[11px]">
              {debts.map((debt) => (
                <li key={debt.userId} className="flex justify-between">
                  <span className="text-slate-500">کیف {debt.role}</span>
                  <span className="font-bold text-rose-600" dir="ltr">{debt.availableBalance.toLocaleString("fa-IR")} تومان</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  }

  /* ۴ — کاربران */
  if (tab === "users") {
    const byRole = (raw.byRole as Record<string, number> | undefined) ?? {};
    const conversionRate = Number(raw.conversionRate ?? 0);
    const active = raw.active as { dailySessions: number; weekly: boolean; monthly: boolean } | undefined;
    return (
      <div className="grid gap-3 lg:grid-cols-2">
        <ChartCard title="ثبت‌نام به تفکیک نقش" data={Object.entries(byRole)} />
        <div className="space-y-3">
          <KpiCard label="نسبت تبدیل (نصاب+فروشگاه به مشتری)" value={`${conversionRate.toLocaleString("fa-IR")}٪`} />
          <KpiCard label="نشست فعال ۲۴ ساعت" value={toPersianDigits(active?.dailySessions ?? 0)} />
          <KpiCard label="فعالیت هفتگی / ماهانه" value={`${active?.weekly ? "✅" : "—"} / ${active?.monthly ? "✅" : "—"}`} />
        </div>
      </div>
    );
  }

  /* ۵ و ۶ — نصاب‌ها / فروشگاه‌ها: جدول قابل مرتب‌سازی */
  if (tab === "installers" || tab === "shops") {
    const rows = (raw[tab] as Array<Record<string, unknown>> | undefined) ?? [];
    return <SortableTable rows={rows} emptyNotice={emptyNotice} />;
  }

  /* ۷ — شکایات و ۸ — امتیازها */
  if (tab === "complaints" || tab === "ratings") {
    const byType = (raw.byType as Record<string, number> | undefined) ?? null;
    const byStatus = (raw.byStatus as Record<string, number> | undefined) ?? null;
    const distribution = (raw.distribution as Record<string, number> | undefined) ?? null;
    const criteriaAverages = (raw.criteriaAverages as Record<string, number | null> | undefined) ?? null;
    const total = Number(raw.total ?? 0);
    return (
      <div className="grid gap-3 lg:grid-cols-2">
        <KpiCard label={tab === "complaints" ? "تعداد شکایت در بازه" : "تعداد امتیاز در بازه"} value={toPersianDigits(total)} />
        {byType ? <ChartCard title="بر اساس نوع" data={Object.entries(byType)} /> : null}
        {byStatus ? <ChartCard title="بر اساس وضعیت" data={Object.entries(byStatus)} /> : null}
        {distribution ? <ChartCard title="توزیع ستاره‌ها" data={Object.entries(distribution).map(([star, count]) => [`${star} ستاره`, count] as [string, number])} /> : null}
        {criteriaAverages ? <ChartCard title="میانگین معیارها" data={Object.entries(criteriaAverages).map(([code, value]) => [code, value ?? 0] as [string, number])} /> : null}
        {raw.avgResponseHours != null ? <KpiCard label="میانگین زمان اولین پاسخ (ساعت)" value={toPersianDigits(Number(raw.avgResponseHours))} /> : null}
        {raw.avgResolutionHours != null ? <KpiCard label="میانگین زمان حل (ساعت)" value={toPersianDigits(Number(raw.avgResolutionHours))} /> : null}
        {raw.customerFavorRate != null ? <KpiCard label="نرخ حل به نفع مشتری" value={`${toPersianDigits(Number(raw.customerFavorRate))}٪`} /> : null}
        {raw.average != null ? <KpiCard label="میانگین کل امتیاز" value={Number(raw.average).toLocaleString("fa-IR")} /> : null}
        {raw.satisfactionPercent != null ? <KpiCard label="رضایت (۴+ ستاره)" value={`${toPersianDigits(Number(raw.satisfactionPercent))}٪`} /> : null}
      </div>
    );
  }

  return <p className="rounded-2xl border border-slate-200/80 bg-white p-6 text-center text-xs text-slate-500">این زبانه در این بازه داده‌ای ندارد.</p>;
}

function KpiCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 text-center shadow-sm">
      <p className="text-[10.5px] text-slate-500">{label}</p>
      <p className="mt-1 text-lg font-black text-brand-navy">{value}</p>
    </div>
  );
}

function ChartCard({ title, data, valueFormatter }: { title: string; data: Array<[string, number]>; valueFormatter?: (value: number) => string }) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
      <h3 className="mb-2 text-xs font-black text-brand-navy">{title}</h3>
      <SimpleBarChart data={data.map(([label, value]) => ({ label, value }))} valueFormatter={valueFormatter} />
    </div>
  );
}

/** جدول قابل مرتب‌سازی — کلیک روی سرستون‌ها */
function SortableTable({ rows, emptyNotice }: { rows: Array<Record<string, unknown>>; emptyNotice: string | null }) {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  if (rows.length === 0) {
    return <p className="rounded-2xl border border-slate-200/80 bg-white p-6 text-center text-xs text-slate-500">{emptyNotice ?? "داده‌ای در این بازه ثبت نشده است."}</p>;
  }

  const columns = Object.keys(rows[0]).filter((key) => key !== "installerId" && key !== "shopId");
  const sorted = sortKey
    ? [...rows].sort((a, b) => {
        const av = a[sortKey];
        const bv = b[sortKey];
        if (typeof av === "number" && typeof bv === "number") return sortDir === "asc" ? av - bv : bv - av;
        const as = String(av ?? "");
        const bs = String(bv ?? "");
        return sortDir === "asc" ? as.localeCompare(bs, "fa") : bs.localeCompare(as, "fa");
      })
    : rows;

  function toggleSort(key: string) {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  }

  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white">
      <table className="w-full text-right text-[11px]">
        <thead className="bg-slate-50">
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col" className="p-2.5">
                <button type="button" onClick={() => toggleSort(column)} className="font-black text-slate-600 hover:text-brand-teal">
                  {COLUMN_FA[column] ?? column}
                  {sortKey === column ? (sortDir === "asc" ? " ▲" : " ▼") : ""}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row, index) => (
            <tr key={String(row.installerId ?? row.shopId ?? index)} className="border-t border-slate-100">
              {columns.map((column) => (
                <td key={column} className="p-2.5 text-slate-600" dir={typeof row[column] === "number" ? "ltr" : undefined}>
                  {typeof row[column] === "number" ? (row[column] as number).toLocaleString("fa-IR") : String(row[column] ?? "—")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const COLUMN_FA: Record<string, string> = {
  name: "نام",
  orders: "سفارش‌ها",
  completed: "تکمیل‌شده",
  complaints: "شکایات",
  avgRating: "میانگین امتیاز",
  ratingCount: "تعداد امتیاز",
  products: "محصولات",
  completedSales: "فروش تکمیل‌شده",
  revenue: "درآمد",
  discounts: "تخفیف‌ها",
  returns: "مرجوعی‌ها",
  lowStock: "موجودی کم",
};
