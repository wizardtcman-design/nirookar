"use client";

import { CalendarCheck2, CalendarX2, FileText, Loader2, Mailbox, RefreshCw, Timer, Zap } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { toPersianDigits } from "@shared/installer-catalog";
import { getTradeLabel } from "@shared/trades";
import { formatToman } from "@/components/nirookar/orders/order-bits";

import { DemoBadge, LiveBadge, SectionBanner } from "@/components/admin/parts";
import {
  fetchAdminAvailabilityOverview,
  fetchAdminInstallerCalendar,
  fetchBuild016Reports,
  type AdminAvailabilityOverview,
  type AdminBuild016Reports,
  type AdminInstallerCalendar,
} from "@/services/admin-api";
import {
  AVAILABILITY_SLOT_STATUS_BADGE_CLASS,
  AVAILABILITY_SLOT_STATUS_FA,
  slotDateJalaliFA,
  slotDateWeekdayFA,
  type AvailabilitySlotStatus,
} from "@shared/order-core";
import { cn } from "@/lib/utils";

/**
 * گزارش‌ها — بیلد 016: همه اعداد زنده از دیتابیس (هیچ گزارش نمایشی جعلی).
 *
 *  ۱) تعداد پیشنهادهای ارسالی در ۲۴ ساعت + پذیرفته‌شده‌ها؛
 *  ۲) میانگین قیمت پیشنهادی برای هر شغل؛
 *  ۳) تعداد سفارش‌های آزادشده از اولویت فروشگاه (کل و ۲۴ ساعت)؛
 *  ۴) آمار تقویم ظرفیت: «X نصاب فعال این هفته شیفت دارند، Y بدون شیفت هستند» +
 *     مشاهده تقویم هر نصاب (view only).
 */

export function ReportsSection() {
  const [reports, setReports] = useState<AdminBuild016Reports | null>(null);
  const [overview, setOverview] = useState<AdminAvailabilityOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  /* مشاهده تقویم نصاب */
  const [calendar, setCalendar] = useState<AdminInstallerCalendar | null>(null);
  const [calendarLoading, setCalendarLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [reportsResult, overviewResult] = await Promise.all([
        fetchBuild016Reports(),
        fetchAdminAvailabilityOverview(),
      ]);
      setReports(reportsResult);
      setOverview(overviewResult);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "خطا در دریافت گزارش‌ها");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function openCalendar(installerUserId: string) {
    setCalendarLoading(true);
    setCalendar(null);
    try {
      setCalendar(await fetchAdminInstallerCalendar(installerUserId));
    } catch (loadError) {
      toast.error(loadError instanceof Error ? loadError.message : "خطا در دریافت تقویم نصاب");
    } finally {
      setCalendarLoading(false);
    }
  }

  if (loading) {
    return (
      <div aria-busy="true" aria-label="در حال بارگذاری گزارش‌ها" className="flex h-52 items-center justify-center rounded-2xl border border-slate-200/80 bg-white">
        <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-5">
        <p className="text-sm font-bold text-rose-800">{error}</p>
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

  const reportsData = reports?.reports;
  const stats = overview?.stats;

  return (
    <div className="space-y-5">
      <SectionBanner live extra="همه گزارش‌های این بخش زنده از دیتابیس خوانده می‌شوند — هیچ عدد نمایشی جعلی وجود ندارد." />

      {/* ── گزارش پیشنهادهای قیمت — بیلد 016 ── */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-brand-navy">
            <Mailbox className="size-4 text-brand-teal" aria-hidden="true" />
            پیشنهادهای قیمت (بازدید تصویری)
          </h2>
          <LiveBadge />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
            <p className="text-xl font-black text-brand-navy">{toPersianDigits(reportsData?.proposalsLast24h ?? 0)}</p>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">پیشنهاد ارسالی در ۲۴ ساعت گذشته</p>
          </div>
          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-4">
            <p className="text-xl font-black text-brand-navy">{toPersianDigits(reportsData?.acceptedProposalsLast24h ?? 0)}</p>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">پیشنهاد پذیرفته‌شده در ۲۴ ساعت</p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
            <p className="text-xl font-black text-brand-navy">{toPersianDigits(reportsData?.ordersTotal ?? 0)}</p>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">کل سفارش‌های پلتفرم</p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
            <p className="text-xl font-black text-brand-navy">
              {reportsData ? new Intl.DateTimeFormat("fa-IR", { dateStyle: "short", timeStyle: "short" }).format(new Date(reportsData.generatedAt)) : "—"}
            </p>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">زمان تولید گزارش</p>
          </div>
        </div>

        {/* میانگین قیمت پیشنهادی هر شغل */}
        <h3 className="mt-5 text-[12.5px] font-black text-brand-navy">میانگین قیمت پیشنهادی برای هر شغل (۲۴ ساعت اخیر)</h3>
        {!reportsData || reportsData.averageProposalByTrade.length === 0 ? (
          <p className="mt-2 rounded-xl bg-slate-50 p-3.5 text-[12px] text-slate-500">
            در ۲۴ ساعت گذشته پیشنهاد قیمتی ثبت نشده است — با اولین پیشنهاد، میانگین هر شغل اینجا زنده محاسبه می‌شود.
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200/80">
            {reportsData.averageProposalByTrade.map((row) => (
              <li key={row.tradeCode} className="flex items-center justify-between gap-3 p-3.5">
                <span className="text-[13px] font-extrabold text-brand-navy">{getTradeLabel(row.tradeCode)}</span>
                <span className="text-[12.5px] font-bold text-brand-teal-dark">
                  میانگین {formatToman(row.averageAmount)} — {toPersianDigits(row.count)} پیشنهاد
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ── گزارش فاکتورهای متمم — بیلد 017 ── */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-brand-navy">
            <FileText className="size-4 text-brand-teal" aria-hidden="true" />
            فاکتورهای متمم (بیلد 017)
          </h2>
          <LiveBadge />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-teal-200/80 bg-teal-50/60 p-4">
            <p className="text-xl font-black text-brand-navy">{toPersianDigits(reportsData?.supplementaryReports?.totalIssued ?? 0)}</p>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">تعداد فاکتورهای متمم صادرشده</p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
            <p className="text-xl font-black text-brand-navy">{formatToman(reportsData?.supplementaryReports?.averageAmount ?? 0)}</p>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">میانگین مبلغ متمم</p>
          </div>
        </div>
      </section>

      {/* ── گزارش قانون ۲ ساعته اولویت فروشگاه — بیلد 016 ── */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-brand-navy">
            <Timer className="size-4 text-brand-teal" aria-hidden="true" />
            قانون ۲ ساعته اولویت فروشگاه
          </h2>
          <LiveBadge />
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-teal-200/80 bg-teal-50/60 p-4">
            <p className="flex items-center gap-2 text-xl font-black text-brand-navy">
              <Timer className="size-4.5 text-teal-600" aria-hidden="true" />
              {toPersianDigits(reportsData?.priority.activeShopPriority ?? 0)}
            </p>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">سفارش در اولویت فروشگاه (پنجره فعال)</p>
          </div>
          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-4">
            <p className="flex items-center gap-2 text-xl font-black text-brand-navy">
              <Zap className="size-4.5 text-emerald-600" aria-hidden="true" />
              {toPersianDigits(reportsData?.priority.releasedLast24h ?? 0)}
            </p>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">آزادشده در ۲۴ ساعت گذشته</p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
            <p className="text-xl font-black text-brand-navy">{toPersianDigits(reportsData?.priority.releasedTotal ?? 0)}</p>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">مجموع سفارش‌های آزادشده</p>
          </div>
        </div>
      </section>

      {/* ── تقویم ظرفیت نصاب‌ها — بیلد 016 ── */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-brand-navy">
            <CalendarCheck2 className="size-4 text-brand-teal" aria-hidden="true" />
            تقویم ظرفیت نصاب‌ها (هفته جاری)
          </h2>
          <LiveBadge />
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
            <p className="text-xl font-black text-brand-navy">{toPersianDigits(stats?.activeInstallers ?? 0)}</p>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">نصاب فعال</p>
          </div>
          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-4">
            <p className="flex items-center gap-2 text-xl font-black text-brand-navy">
              <CalendarCheck2 className="size-4.5 text-emerald-600" aria-hidden="true" />
              {toPersianDigits(stats?.withSlotsThisWeek ?? 0)}
            </p>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">نصاب فعال این هفته شیفت دارد</p>
          </div>
          <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 p-4">
            <p className="flex items-center gap-2 text-xl font-black text-brand-navy">
              <CalendarX2 className="size-4.5 text-amber-600" aria-hidden="true" />
              {toPersianDigits(stats?.withoutSlotsThisWeek ?? 0)}
            </p>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">نصاب بدون شیفت این هفته</p>
          </div>
        </div>
        {stats && stats.withoutSlotsNames.length > 0 ? (
          <p className="mt-3 rounded-xl bg-amber-50 p-3 text-[11.5px] leading-6 text-amber-800">
            نصاب‌های بدون شیفت: {stats.withoutSlotsNames.join("، ")}
          </p>
        ) : null}

        {/* مشاهده تقویم نصاب — view only */}
        <div className="mt-4 rounded-xl border border-slate-200 p-4">
          <p className="text-[12.5px] font-extrabold text-slate-600">مشاهده تقویم یک نصاب (فقط خواندنی)</p>
          <CalendarLoader loading={calendarLoading} calendar={calendar} onOpen={openCalendar} />
        </div>
      </section>

      <p className="flex items-center gap-1.5 text-[11px] text-slate-400">
        <DemoBadge label="Append-Only" />
        رویدادهای قانون ۲ ساعته و پیشنهادها در تایم‌لاین سفارش (OrderEvent) برای همیشه ثبت می‌مانند.
      </p>
    </div>
  );
}

/** انتخاب نصاب و نمایش تقویم او — بدون داده تماسی */
function CalendarLoader({
  loading,
  calendar,
  onOpen,
}: {
  loading: boolean;
  calendar: AdminInstallerCalendar | null;
  onOpen: (installerUserId: string) => void;
}) {
  const [installerId, setInstallerId] = useState("");

  /* لیست نصاب‌های فعال — از آمار کلی نمی‌آید؛ از مسیر ادمین نصاب‌ها */
  const [installers, setInstallers] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/installers", { credentials: "same-origin" })
      .then((response) => response.json())
      .then((data: { ok?: boolean; installers?: { userId: string; fullName: string; status: string }[] }) => {
        if (cancelled) return;
        const rows = (data.installers ?? [])
          .map((row) => ({ id: row.userId, name: row.fullName }))
          .filter((row) => row.id && row.name);
        setInstallers(rows);
      })
      .catch(() => setInstallers([]));
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="mt-3 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={installerId}
          onChange={(event) => setInstallerId(event.target.value)}
          aria-label="انتخاب نصاب برای مشاهده تقویم"
          className="h-10 w-full max-w-xs rounded-xl border border-slate-200 bg-white px-2.5 text-[12.5px] outline-none focus:border-brand-teal"
        >
          <option value="">— نصاب را انتخاب کنید —</option>
          {installers.map((installer) => (
            <option key={installer.id} value={installer.id}>{installer.name}</option>
          ))}
        </select>
        <button
          type="button"
          disabled={!installerId || loading}
          onClick={() => onOpen(installerId)}
          className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-brand-teal/40 bg-brand-teal-light/60 px-4 text-[12px] font-extrabold text-brand-teal-dark hover:bg-brand-teal-light disabled:opacity-50"
        >
          نمایش تقویم
        </button>
      </div>

      {loading ? <Loader2 className="size-5 animate-spin text-brand-teal" aria-hidden="true" /> : null}

      {calendar ? (
        <div className="space-y-2">
          <p className="text-[12px] font-bold text-slate-600">
            تقویم «{calendar.installer.fullName}» — {calendar.installer.city} ({toPersianDigits(calendar.slots.length)} شیفت از امروز)
          </p>
          {calendar.slots.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-3.5 text-[12px] text-slate-500">این نصاب هنوز هیچ شیفت ثبت نکرده است.</p>
          ) : (
            <ul className="scrollbar-thin grid max-h-56 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
              {calendar.slots.map((slot) => (
                <li key={slot.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11.5px]">
                  <span className="font-extrabold text-brand-navy">
                    {slotDateWeekdayFA(slot.date)} {slotDateJalaliFA(slot.date)}
                  </span>
                  <span className="text-slate-500" dir="ltr">
                    {slot.startTime} تا {slot.endTime}
                  </span>
                  <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-extrabold", AVAILABILITY_SLOT_STATUS_BADGE_CLASS[(slot.status as AvailabilitySlotStatus) ?? "AVAILABLE"])}>
                    {AVAILABILITY_SLOT_STATUS_FA[(slot.status as AvailabilitySlotStatus) ?? "AVAILABLE"]}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
