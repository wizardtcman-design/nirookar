"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  ClipboardList,
  Clock3,
  HardHat,
  Lock,
  MessageSquare,
  Package,
  PackageOpen,
  RefreshCw,
  Rocket,
  ShoppingBag,
  Store,
  TrendingDown,
  TrendingUp,
  UsersRound,
  Wallet,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip as ReTooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { AdminRole } from "@shared/admin-rbac";
import { roleHasPermission } from "@shared/admin-rbac";
import { toPersianDigits } from "@shared/installer-catalog";

import { PackageX, Warehouse, TimerReset } from "lucide-react";
import { LiveBadge, StatusChip } from "@/components/admin/parts";
import { formatToman } from "@/components/nirookar/orders/order-bits";
import {
  fetchAnalyticsOverview,
  fetchAnalyticsTimeseries,
  type AdminAnalyticsOverview,
  type AnalyticsRangeId,
  type AnalyticsSeriesPoint,
} from "@/services/admin-api";
import { fetchAdminFinanceOverview, type AdminFinanceOverview } from "@/services/wallet-api";
import type { AdminInventoryOverviewData } from "@/services/admin-api";
import { cn } from "@/lib/utils";

/**
 * داشبورد مدیریت — بازسازی کامل بیلد 021 (بخش ۲.۳ دستور مالک).
 *
 *  - KPI Cards ردیف اول: نصب کل / کاربران کل / فعال امروز (DAU) / درآمد کل (سندباکس) با growth
 *  - ردیف دوم: سفارش‌های فعال / گفتگوهای امروز / آگهی‌های باز
 *  - ردیف سوم (بیلد 022): محصول فعال / سفارش محصول ۲۴ ساعت / فروشگاه دارای محصول
 *  - ردیف چهارم: نمودار خطی روند (metric انتخابی) + نمودار ستونی ترکیب نقش‌ها
 *  - ردیف پنجم: جدول ۱۰ رویداد آخر از Telemetry
 *  - انتخاب بازه زمانی + auto-refresh هر ۶۰ ثانیه با toggle
 *  - صادقانه: هر عددی که داده ندارد 0 نشان داده می‌شود با tooltip «داده‌ای برای این بازه ثبت نشده»
 */

const RANGE_OPTIONS: { id: AnalyticsRangeId; label: string }[] = [
  { id: "today", label: "امروز" },
  { id: "7d", label: "۷ روز" },
  { id: "30d", label: "۳۰ روز" },
  { id: "90d", label: "۹۰ روز" },
  { id: "all", label: "کل" },
];

const TREND_METRICS: { id: string; label: string }[] = [
  { id: "users", label: "کاربران جدید" },
  { id: "orders", label: "سفارش‌ها" },
  { id: "revenue", label: "درآمد" },
  { id: "installs", label: "نصب‌ها" },
  { id: "dau", label: "کاربران فعال روزانه" },
  { id: "posts", label: "آگهی‌ها" },
];

/** تبدیل تاریخ میلادی سری به شمسی کوتاه */
function formatShamsiDay(isoDate: string): string {
  try {
    return new Intl.DateTimeFormat("fa-IR", { month: "short", day: "numeric" }).format(new Date(`${isoDate}T00:00:00`));
  } catch {
    return isoDate;
  }
}

function formatTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("fa-IR", { dateStyle: "short", timeStyle: "short" }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/** growth badge — صادقانه: null یعنی دوره قبل داده نداشته */
function GrowthBadge({ growth }: { growth: number | null }) {
  if (growth === null) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400" title="داده دوره قبل برای مقایسه ثبت نشده">
        —
      </span>
    );
  }
  const up = growth >= 0;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-black",
        up ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700",
      )}
      title="نسبت به دوره قبل"
    >
      {up ? <TrendingUp className="size-3" aria-hidden="true" /> : <TrendingDown className="size-3" aria-hidden="true" />}
      {toPersianDigits(Math.abs(growth))}٪
    </span>
  );
}

/** کارت KPI با growth و tooltip صادقانه */
function KpiCard({
  icon: Icon,
  label,
  value,
  growth,
  tooltip,
  tone = "navy",
}: {
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  label: string;
  value: string;
  growth: number | null;
  tooltip?: string;
  tone?: "navy" | "teal" | "amber" | "emerald";
}) {
  const toneClasses: Record<string, string> = {
    navy: "bg-slate-100 text-brand-navy",
    teal: "bg-teal-50 text-teal-700",
    amber: "bg-amber-50 text-amber-600",
    emerald: "bg-emerald-50 text-emerald-700",
  };
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm transition-shadow hover:shadow-md" title={tooltip}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-500">{label}</p>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="truncate text-2xl font-black text-brand-navy">{value}</span>
            <GrowthBadge growth={growth} />
          </div>
        </div>
        <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", toneClasses[tone])}>
          <Icon className="size-5" strokeWidth={1.9} aria-hidden="true" />
        </span>
      </div>
    </div>
  );
}

interface OverviewSectionProps {
  role: AdminRole;
}

/** کارت KPI مالی داشبورد — بدون growth، با خط توضیحی */
function FinanceKpiCard({
  icon: Icon,
  label,
  value,
  sub,
  tone = "navy",
}: {
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  label: string;
  value: string;
  sub?: string;
  tone?: "navy" | "teal" | "amber" | "emerald";
}) {
  const toneClasses: Record<string, string> = {
    navy: "bg-slate-100 text-brand-navy",
    teal: "bg-teal-50 text-teal-700",
    amber: "bg-amber-50 text-amber-600",
    emerald: "bg-emerald-50 text-emerald-700",
  };
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm transition-shadow hover:shadow-md">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-500">{label}</p>
          <p className="mt-2 truncate text-xl font-black text-brand-navy">{value}</p>
          {sub ? <p className="mt-1 truncate text-[11px] text-slate-500">{sub}</p> : null}
        </div>
        <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", toneClasses[tone])}>
          <Icon className="size-5" strokeWidth={1.9} aria-hidden="true" />
        </span>
      </div>
    </div>
  );
}

export function OverviewSection({ role }: OverviewSectionProps) {
  const [data, setData] = useState<AdminAnalyticsOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [range, setRange] = useState<AnalyticsRangeId>("7d");
  const [loading, setLoading] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [trendMetric, setTrendMetric] = useState("users");
  const [series, setSeries] = useState<AnalyticsSeriesPoint[]>([]);
  const [seriesLoading, setSeriesLoading] = useState(false);
  const refreshTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  /* بیلد 023 — کارت‌های مالی داشبورد؛ فقط با مجوز finance.view و بدون بنر خطا (بی‌صدا) */
  const canViewFinance = roleHasPermission(role, "finance.view");
  const [finance, setFinance] = useState<AdminFinanceOverview | null>(null);

  useEffect(() => {
    if (!canViewFinance) return;
    let cancelled = false;
    fetchAdminFinanceOverview()
      .then((result) => {
        if (!cancelled) setFinance(result);
      })
      .catch(() => {
        if (!cancelled) setFinance(null);
      });
    return () => {
      cancelled = true;
    };
  }, [canViewFinance]);

  /* بیلد 024 — کارت‌های انبار داشبورد ادمین؛ فقط با مجوز shops.view (بی‌صدا) */
  const canViewShops = roleHasPermission(role, "shops.view");
  const [inventoryOverview, setInventoryOverview] = useState<AdminInventoryOverviewData | null>(null);
  useEffect(() => {
    if (!canViewShops) return;
    let cancelled = false;
    import("@/services/admin-api").then(({ fetchAdminInventoryOverview }) => {
      fetchAdminInventoryOverview()
        .then((result) => {
          if (!cancelled) setInventoryOverview(result);
        })
        .catch(() => {
          if (!cancelled) setInventoryOverview(null);
        });
    });
    return () => {
      cancelled = true;
    };
  }, [canViewShops]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchAnalyticsOverview(range);
      setData(result);
    } catch (loadError) {
      setError((loadError as Error).message);
    } finally {
      setLoading(false);
    }
  }, [range]);

  const loadSeries = useCallback(async () => {
    setSeriesLoading(true);
    try {
      const result = await fetchAnalyticsTimeseries(trendMetric, "7d");
      setSeries(result.series);
    } catch {
      setSeries([]);
    } finally {
      setSeriesLoading(false);
    }
  }, [trendMetric]);

  useEffect(() => {
    void load();
    void loadSeries();
  }, [load, loadSeries]);

  // auto-refresh — هر ۶۰ ثانیه اگر toggle فعال است
  useEffect(() => {
    if (!autoRefresh) {
      if (refreshTimerRef.current) clearInterval(refreshTimerRef.current);
      refreshTimerRef.current = null;
      return;
    }
    refreshTimerRef.current = setInterval(() => {
      void load();
      void loadSeries();
    }, 60_000);
    return () => {
      if (refreshTimerRef.current) clearInterval(refreshTimerRef.current);
    };
  }, [autoRefresh, load, loadSeries]);

  const chartData = useMemo(
    () => series.map((point) => ({ label: formatShamsiDay(point.date), value: point.value })),
    [series],
  );

  if (error) {
    return (
      <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm font-bold text-rose-800">
        {error}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="در حال بارگذاری داشبورد">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-24 animate-pulse rounded-2xl border border-slate-200/80 bg-white" />
          ))}
        </div>
        <div className="h-64 animate-pulse rounded-2xl border border-slate-200/80 bg-white" />
      </div>
    );
  }

  const { stats, recentEvents } = data;
  const activeOrders = stats.engagement.totalOrders - stats.engagement.ordersCompleted - stats.engagement.ordersCancelled;

  return (
    <div className="space-y-5">
      {/* نوار بالای صفحه — انتخاب بازه + به‌روزرسانی + auto-refresh */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="بازه زمانی آمار">
          {RANGE_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => setRange(option.id)}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-bold transition-colors",
                range === option.id ? "bg-brand-teal text-white shadow-sm" : "bg-slate-100 text-slate-600 hover:bg-slate-200",
              )}
              aria-pressed={range === option.id}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50"
            disabled={loading}
          >
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} aria-hidden="true" />
            {loading ? "در حال به‌روزرسانی..." : "به‌روزرسانی"}
          </button>
          <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-bold text-slate-600">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(event) => setAutoRefresh(event.target.checked)}
              className="size-3.5 accent-teal-600"
            />
            به‌روزرسانی خودکار (۶۰ ثانیه)
          </label>
        </div>
      </div>

      {/* ردیف اول — KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          icon={Rocket}
          label="نصب کل (دستگاه‌های یکتا)"
          value={toPersianDigits(stats.installs.total)}
          growth={stats.installs.growth}
          tooltip={stats.installs.total === 0 ? "داده‌ای برای این بازه ثبت نشده" : undefined}
          tone="navy"
        />
        <KpiCard
          icon={UsersRound}
          label="کاربران کل"
          value={toPersianDigits(stats.users.total)}
          growth={stats.users.growth}
          tooltip={stats.users.total === 0 ? "داده‌ای برای این بازه ثبت نشده" : undefined}
          tone="teal"
        />
        <KpiCard
          icon={HardHat}
          label="فعال امروز (DAU)"
          value={toPersianDigits(stats.active.dau)}
          growth={stats.active.dauGrowth}
          tooltip={stats.active.dau === 0 ? "داده‌ای برای این بازه ثبت نشده" : `WAU: ${toPersianDigits(stats.active.wau)} — MAU: ${toPersianDigits(stats.active.mau)}`}
          tone="amber"
        />
        <KpiCard
          icon={Wallet}
          label="درآمد کل (سندباکس)"
          value={formatToman(stats.engagement.revenuePlatform)}
          growth={stats.engagement.revenueGrowth}
          tooltip={stats.engagement.revenuePlatform === 0 ? "داده‌ای برای این بازه ثبت نشده" : undefined}
          tone="emerald"
        />
      </div>

      {/* ردیف دوم — سفارش‌های فعال / گفتگوهای امروز / آگهی‌های باز */}
      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard icon={ClipboardList} label="سفارش‌های فعال" value={toPersianDigits(Math.max(0, activeOrders))} growth={stats.engagement.ordersGrowth} tone="navy" />
        <KpiCard icon={MessageSquare} label="گفتگوهای امروز" value={toPersianDigits(stats.engagement.chatsToday)} growth={null} tooltip={`کل گفتگوها: ${toPersianDigits(stats.engagement.totalChats)}`} tone="teal" />
        <KpiCard icon={PackageOpen} label="آگهی‌های باز مشتریان" value={toPersianDigits(stats.engagement.openPosts)} growth={null} tooltip={`کل آگهی‌ها: ${toPersianDigits(stats.engagement.totalPosts)}`} tone="amber" />
      </div>

      {/* ردیف سوم — بیلد 022: بازار محصولات (market از همان endpoint آمار داشبورد) */}
      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard
          icon={Package}
          label="محصول فعال در پلتفرم"
          value={toPersianDigits(data.market.activeProducts)}
          growth={null}
          tooltip="محصولات غیرحذف‌شده با وضعیت فعال — همه فروشگاه‌ها"
          tone="teal"
        />
        <KpiCard
          icon={ShoppingBag}
          label="سفارش محصول در ۲۴ ساعت"
          value={toPersianDigits(data.market.productOrders24h)}
          growth={null}
          tooltip="سفارش‌های orderType=PRODUCT در ۲۴ ساعت گذشته"
          tone="emerald"
        />
        <KpiCard
          icon={Store}
          label="فروشگاه دارای محصول"
          value={toPersianDigits(data.market.shopsWithProducts)}
          growth={null}
          tooltip="فروشگاه‌هایی که حداقل یک محصول فعال دارند"
          tone="navy"
        />
      </div>

      {/* ردیف سوم — نمودار روند + ترکیب نقش‌ها */}
      <div className="grid gap-4 lg:grid-cols-5">
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm lg:col-span-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-brand-navy">
              <TrendingUp className="size-4 text-teal-600" aria-hidden="true" />
              روند ۷ روز اخیر
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {TREND_METRICS.map((metric) => (
                <button
                  key={metric.id}
                  type="button"
                  onClick={() => setTrendMetric(metric.id)}
                  className={cn(
                    "rounded-full px-2.5 py-1 text-[10px] font-bold transition-colors",
                    trendMetric === metric.id ? "bg-brand-navy text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200",
                  )}
                >
                  {metric.label}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-4 h-56 w-full" dir="ltr">
            {seriesLoading ? (
              <div className="h-full animate-pulse rounded-xl bg-slate-50" />
            ) : chartData.every((point) => point.value === 0) ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-slate-400">
                <BarChart3 className="size-8" aria-hidden="true" />
                <p className="text-xs font-bold">داده‌ای برای این بازه ثبت نشده</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fontFamily: "inherit" }} stroke="#94a3b8" />
                  <YAxis tick={{ fontSize: 10 }} stroke="#94a3b8" allowDecimals={false} width={36} />
                  <ReTooltip
                    contentStyle={{ fontSize: 12, borderRadius: 12, direction: "rtl", fontFamily: "inherit" }}
                    formatter={(value) => [toPersianDigits(Number(value)), "مقدار"]}
                  />
                  <Line type="monotone" dataKey="value" stroke="#14b8a6" strokeWidth={2.5} dot={{ r: 3, fill: "#14b8a6" }} activeDot={{ r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm lg:col-span-2">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-brand-navy">
            <UsersRound className="size-4 text-teal-600" aria-hidden="true" />
            ترکیب کاربران بر اساس نقش
          </h2>
          <div className="mt-4 space-y-3">
            {[
              { label: "مشتری", value: stats.users.byRole.customer, color: "bg-brand-teal", tone: "teal" },
              { label: "نصاب", value: stats.users.byRole.installer, color: "bg-amber-500", tone: "amber" },
              { label: "فروشگاه", value: stats.users.byRole.shop, color: "bg-brand-navy", tone: "navy" },
            ].map((row) => {
              const total = Math.max(1, stats.users.byRole.customer + stats.users.byRole.installer + stats.users.byRole.shop);
              const percent = Math.round((row.value / total) * 100);
              return (
                <div key={row.label}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-700">{row.label}</span>
                    <span className="font-black text-brand-navy">
                      {toPersianDigits(row.value)}
                      <span className="mr-1 text-[10px] font-semibold text-slate-400">({toPersianDigits(percent)}٪)</span>
                    </span>
                  </div>
                  <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-slate-100">
                    <div className={cn("h-full rounded-full transition-all", row.color)} style={{ width: `${percent}%` }} />
                  </div>
                </div>
              );
            })}
            <p className="pt-1 text-[10px] leading-5 text-slate-400">
              مجموع کاربران بدون مدیران: {toPersianDigits(stats.users.byRole.customer + stats.users.byRole.installer + stats.users.byRole.shop)}
            </p>
          </div>
        </section>
      </div>

      {/* ردیف چهارم — آخرین رویدادهای Telemetry */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold text-brand-navy">آخرین رویدادهای پلتفرم (Telemetry)</h2>
          <LiveBadge />
        </div>
        {recentEvents.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-8 text-slate-400">
            <Boxes className="size-8" aria-hidden="true" />
            <p className="text-xs font-bold">هنوز رویدادی ثبت نشده است</p>
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {recentEvents.map((event) => (
              <li key={event.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="text-lg" aria-hidden="true">
                    {event.eventEmoji}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-extrabold text-brand-navy">{event.eventLabel}</p>
                    <p className="truncate text-[10px] text-slate-500">
                      {event.userName}
                      {event.path ? ` — ${event.path}` : ""}
                      {event.platform ? ` — ${event.platform === "ANDROID" ? "اندروید" : event.platform === "IOS" ? "iOS" : "وب"}` : ""}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 text-[10px] text-slate-400">{formatTime(event.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ردیف پنجم — خلاصه تبدیل و هشدارها */}
      <div className="grid gap-4 sm:grid-cols-2">
        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-extrabold text-brand-navy">نرخ تبدیل</h2>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-teal-200/70 bg-teal-50/60 p-3.5">
              <p className="text-xl font-black text-brand-navy">
                {stats.conversion.registerToOrderRate === null ? "—" : `${toPersianDigits(stats.conversion.registerToOrderRate)}٪`}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">مشتریانی که سفارش داده‌اند</p>
            </div>
            <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/60 p-3.5">
              <p className="text-xl font-black text-brand-navy">
                {stats.conversion.orderCompletionRate === null ? "—" : `${toPersianDigits(stats.conversion.orderCompletionRate)}٪`}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">نرخ تکمیل سفارش‌ها</p>
            </div>
          </div>
          <p className="mt-3 text-[10px] leading-5 text-slate-400">
            مجموع سفارش‌ها: {toPersianDigits(stats.engagement.totalOrders)} — تکمیل‌شده: {toPersianDigits(stats.engagement.ordersCompleted)} — لغوشده:{" "}
            {toPersianDigits(stats.engagement.ordersCancelled)} — امانی بلوکه‌شده: {formatToman(stats.engagement.escrowHeldTotal)}
          </p>
        </section>

        <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-brand-navy">
            <AlertTriangle className="size-4 text-amber-500" aria-hidden="true" />
            نیاز به رسیدگی
          </h2>
          <div className="mt-3 space-y-2.5">
            <div className="flex items-center justify-between rounded-xl bg-amber-50/70 p-3">
              <span className="text-xs font-bold text-slate-700">نصاب در انتظار تأیید قرارداد و سفته</span>
              <StatusChip tone={stats.users.pendingVerification > 0 ? "amber" : "green"}>
                {toPersianDigits(stats.users.pendingVerification)}
              </StatusChip>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-slate-50 p-3">
              <span className="text-xs font-bold text-slate-700">آگهی‌های باز در انتظار نصاب</span>
              <StatusChip tone={stats.engagement.openPosts > 0 ? "amber" : "green"}>{toPersianDigits(stats.engagement.openPosts)}</StatusChip>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-slate-50 p-3">
              <span className="text-xs font-bold text-slate-700">نمونه‌کارهای ثبت‌شده</span>
              <StatusChip tone="green">{toPersianDigits(stats.engagement.totalPortfolios)}</StatusChip>
            </div>
          </div>
        </section>
      </div>

      {/* بیلد 023 — گروه مالی: ۳ کارت KPI واقعی از سرویس کیف پول (فقط با مجوز finance.view) */}
      {finance ? (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-brand-navy">
              <Wallet className="size-4 text-teal-600" aria-hidden="true" />
              مالی
            </h2>
            <a
              href="#/admin/finance"
              className="text-[11px] font-bold text-brand-teal-dark transition-colors hover:text-brand-navy hover:underline"
            >
              رفتن به بخش مالی
            </a>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <FinanceKpiCard
              icon={Lock}
              tone="teal"
              label="مبلغ امانی فعال"
              value={formatToman(finance.kpi.totalEscrowHeld)}
              sub={`${toPersianDigits(finance.kpi.escrowHeldCount)} سفارش در امانی`}
            />
            <FinanceKpiCard
              icon={TrendingUp}
              tone="emerald"
              label="درآمد کمیسیون امروز"
              value={formatToman(finance.kpi.commissionToday)}
              sub="کمیسیون پلتفرم ثبت‌شده امروز"
            />
            <FinanceKpiCard
              icon={Clock3}
              tone="amber"
              label="درخواست‌های تسویه در انتظار"
              value={`${toPersianDigits(finance.kpi.pendingWithdrawalsCount)} درخواست`}
              sub={formatToman(finance.kpi.pendingWithdrawalsAmount)}
            />
          </div>
        </section>
      ) : null}

      {/* بیلد 024 — گروه انبار: ۴ کارت KPI واقعی (فقط با مجوز shops.view) */}
      {inventoryOverview ? (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-brand-navy">
              <Warehouse className="size-4 text-teal-600" aria-hidden="true" />
              انبار و موجودی (اختیاری فروشگاه‌ها)
            </h2>
            <a
              href="/api/admin/inventory/export"
              className="text-[11px] font-bold text-brand-teal-dark transition-colors hover:text-brand-navy hover:underline"
            >
              گزارش CSV کم‌موجود/ناموجود
            </a>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <FinanceKpiCard
              icon={Boxes}
              tone="teal"
              label="SKU انباردار"
              value={toPersianDigits(inventoryOverview.kpi.trackedSkus)}
              sub={`${toPersianDigits(inventoryOverview.kpi.inventoryEnabledShops)} فروشگاه انباردار`}
            />
            <FinanceKpiCard
              icon={PackageX}
              tone="amber"
              label="کم‌موجود"
              value={toPersianDigits(inventoryOverview.kpi.lowStock)}
              sub="زیر آستانه هشدار"
            />
            <FinanceKpiCard
              icon={PackageX}
              tone="amber"
              label="ناموجود"
              value={toPersianDigits(inventoryOverview.kpi.outOfStock)}
              sub="قابل فروش صفر"
            />
            <FinanceKpiCard
              icon={TimerReset}
              tone="emerald"
              label="رزرو فعال"
              value={toPersianDigits(inventoryOverview.kpi.activeReservations)}
              sub="در انتظار پرداخت"
            />
          </div>
        </section>
      ) : null}
    </div>
  );
}
