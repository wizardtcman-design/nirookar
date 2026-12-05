"use client";

import { CalendarCheck2, ClipboardList, HardHat, Inbox, Mailbox, PackageCheck, Search, ShieldCheck, Store, Timer, TrendingUp, TriangleAlert, UsersRound, Wallet, XCircle, Zap } from "lucide-react";
import { useEffect, useState } from "react";

import { toPersianDigits } from "@shared/installer-catalog";

import { DemoBadge, LiveBadge, StatCard } from "@/components/admin/parts";
import { formatToman } from "@/components/nirookar/orders/order-bits";
import {
  fetchAdminOverview,
  type AdminOverview as AdminOverviewData,
} from "@/services/admin-api";

const AUDIT_ACTION_FA: Record<string, string> = {
  USER_REGISTERED: "ثبت‌نام کاربر جدید",
  USER_LOGIN: "ورود کاربر",
  USER_LOGOUT: "خروج کاربر",
  INSTALLER_CONTRACT_VERIFIED: "تأیید قرارداد و سفته نصاب",
  SHOP_CONTRACT_VERIFIED: "تأیید فروشگاه",
  DUPLICATE_NATIONAL_ID_ATTEMPT: "⚠️ تلاش برای ثبت کد ملی تکراری",
  SETTINGS_UPDATED: "به‌روزرسانی تنظیمات پلتفرم",
  DEMO_ADMIN_LOGIN: "ورود نمایشی مدیر",
  ORDER_CREATED: "ثبت سفارش جدید",
  ORDER_CANCELLED: "لغو سفارش",
  ORDER_ACCEPTED: "پذیرش سفارش توسط نصاب",
  ORDER_REJECTED: "رد سفارش توسط نصاب",
};

function formatAuditTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("fa-IR", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/** داشبورد — آمار واقعی زنده از دیتابیس + جریان واقعی Audit Log */
export function OverviewSection() {
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAdminOverview()
      .then(setData)
      .catch((loadError: Error) => setError(loadError.message));
  }, []);

  if (error) {
    return (
      <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm font-bold text-rose-800">
        {error}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-busy="true" aria-label="در حال بارگذاری آمار">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-24 animate-pulse rounded-2xl border border-slate-200/80 bg-white" />
        ))}
      </div>
    );
  }

  const { stats, recentAudit } = data;

  const LIVE_STATS = [
    { id: "users", label: "کاربران ثبت‌نام‌شده", value: String(stats.users), icon: UsersRound },
    { id: "installers-active", label: "نصاب‌های فعال", value: String(stats.installersActive), icon: HardHat },
    { id: "shops-active", label: "فروشگاه‌های فعال", value: String(stats.shopsActive), icon: Store },
    { id: "orders", label: "کل سفارش‌ها", value: toPersianDigits(stats.orders), icon: ClipboardList },
  ];

  const PENDING_ALERTS = [
    { label: "نصاب در انتظار تأیید حضوری (قرارداد و سفته)", value: stats.installersPending },
    { label: "نصاب ناقص (مدارک ارسال نشده)", value: stats.installersIncomplete },
    { label: "فروشگاه در انتظار تأیید", value: stats.shopsPending },
    { label: "فروشگاه ناقص (مدارک ارسال نشده)", value: stats.shopsIncomplete },
    { label: "مشتری ثبت‌نام‌شده", value: stats.customers },
  ];

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {LIVE_STATS.map((stat) => (
          <StatCard key={stat.id} icon={stat.icon} label={stat.label} value={stat.value} />
        ))}
      </div>

      {/* بیلد 017 — وضعیت پرداخت امانی از دیتابیس واقعی */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-extrabold text-brand-navy">وضعیت حساب امانی (پرداخت امانی — بیلد 017)</h2>
          <LiveBadge />
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-teal-200/80 bg-teal-50/60 p-4">
            <p className="flex items-center gap-2 text-xl font-black text-brand-navy">
              <Wallet className="size-4.5 text-teal-600" aria-hidden="true" />
              {formatToman(stats.escrowTotalHeld)}
            </p>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">💰 مبلغ کل در حساب امانی</p>
          </div>
          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-4">
            <p className="flex items-center gap-2 text-xl font-black text-brand-navy">
              <ShieldCheck className="size-4.5 text-emerald-600" aria-hidden="true" />
              {formatToman(stats.escrowSettledToday)}
            </p>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">✅ تسویه‌شده امروز</p>
          </div>
          <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 p-4">
            <p className="flex items-center gap-2 text-xl font-black text-brand-navy">
              <TriangleAlert className="size-4.5 text-amber-600" aria-hidden="true" />
              {toPersianDigits(stats.escrowOpenObjections)}
            </p>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">⚠️ اعتراضات باز — تسویه متوقف تا داوری</p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
            <p className="flex items-center gap-2 text-xl font-black text-brand-navy">
              <PackageCheck className="size-4.5 text-slate-500" aria-hidden="true" />
              {formatToman(stats.escrowReleasedTotal)}
            </p>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">مجموع تسویه‌شده تا امروز (انتشار امانی)</p>
          </div>
        </div>
      </section>

      {/* بیلد 019 — آمار جستجو و کشف (دستور مالک، بخش ۷) */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-extrabold text-brand-navy">جستجو و کشف (موتور FTS5 — بیلد 019)</h2>
          <LiveBadge />
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-teal-200/80 bg-teal-50/60 p-4">
            <p className="flex items-center gap-2 text-xl font-black text-brand-navy">
              <Search className="size-4.5 text-teal-600" aria-hidden="true" />
              {toPersianDigits(stats.search.last24hCount)}
            </p>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">جستجو در ۲۴ ساعت گذشته</p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
            <p className="flex items-center gap-2 text-xl font-black text-brand-navy">
              <TrendingUp className="size-4.5 text-slate-500" aria-hidden="true" />
              {toPersianDigits(stats.search.totalLogs)}
            </p>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">کل رکوردهای لاگ جستجو (پاک‌سازی خودکار ۹۰ روزه)</p>
          </div>
          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-4 sm:col-span-2 lg:col-span-2">
            <p className="flex items-center gap-1.5 text-[12px] font-black text-emerald-800">
              🔥 ۵ عبارت پرجستجو در ۲۴ ساعت گذشته
            </p>
            {stats.search.topQueries.length === 0 ? (
              <p className="mt-2 text-[11.5px] leading-5 text-emerald-700">
                هنوز جستجویی در ۲۴ ساعت گذشته ثبت نشده است.
              </p>
            ) : (
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {stats.search.topQueries.map((top, index) => (
                  <li
                    key={`${top.query}-${index}`}
                    className="rounded-full border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-700"
                  >
                    {top.query} <span className="text-emerald-400">×{toPersianDigits(top.count)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* بیلد 015 — وضعیت زنده موتور سفارش از دیتابیس واقعی */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-extrabold text-brand-navy">وضعیت سفارش‌ها (موتور سفارش بیلد 015)</h2>
          <LiveBadge />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 p-4">
            <p className="flex items-center gap-2 text-xl font-black text-brand-navy">
              <Inbox className="size-4.5 text-amber-600" aria-hidden="true" />
              {toPersianDigits(stats.ordersAwaiting)}
            </p>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">در انتظار پذیرش نصاب (AWAITING_INSTALLER)</p>
          </div>
          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-4">
            <p className="flex items-center gap-2 text-xl font-black text-brand-navy">
              <ClipboardList className="size-4.5 text-emerald-600" aria-hidden="true" />
              {toPersianDigits(stats.ordersAccepted)}
            </p>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">پذیرفته‌شده توسط نصاب (ACCEPTED)</p>
          </div>
          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-4">
            <p className="flex items-center gap-2 text-xl font-black text-brand-navy">
              <PackageCheck className="size-4.5 text-emerald-600" aria-hidden="true" />
              {toPersianDigits(stats.ordersCompleted)}
            </p>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">انجام‌شده (COMPLETED)</p>
          </div>
          <div className="rounded-xl border border-rose-200/80 bg-rose-50/60 p-4">
            <p className="flex items-center gap-2 text-xl font-black text-brand-navy">
              <XCircle className="size-4.5 text-rose-500" aria-hidden="true" />
              {toPersianDigits(stats.ordersCancelled)}
            </p>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">لغو شده (CANCELLED)</p>
          </div>
          {/* بیلد 016 — قانون ۲ ساعته اولویت فروشگاه و پیشنهاد قیمت */}
          <div className="rounded-xl border border-teal-200/80 bg-teal-50/60 p-4">
            <p className="flex items-center gap-2 text-xl font-black text-brand-navy">
              <Timer className="size-4.5 text-teal-600" aria-hidden="true" />
              {toPersianDigits(stats.ordersPriorityActive)}
            </p>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">سفارش در اولویت فروشگاه (پنجره ۲ ساعته)</p>
          </div>
          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-4">
            <p className="flex items-center gap-2 text-xl font-black text-brand-navy">
              <Zap className="size-4.5 text-emerald-600" aria-hidden="true" />
              {toPersianDigits(stats.ordersPriorityReleased24h)}
            </p>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">آزادشده از اولویت فروشگاه (۲۴ ساعت اخیر)</p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
            <p className="flex items-center gap-2 text-xl font-black text-brand-navy">
              <Mailbox className="size-4.5 text-slate-500" aria-hidden="true" />
              {toPersianDigits(stats.proposalsLast24h)}
            </p>
            <p className="mt-1 text-[11px] leading-5 text-slate-500">پیشنهاد قیمت ارسالی (۲۴ ساعت اخیر)</p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-extrabold text-brand-navy">وضعیت پرونده‌ها</h2>
          <LiveBadge />
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {PENDING_ALERTS.map((alert) => (
            <div key={alert.label} className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
              <p className="text-xl font-black text-brand-navy">{String(alert.value)}</p>
              <p className="mt-1 text-[11px] leading-5 text-slate-500">{alert.label}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-extrabold text-brand-navy">آخرین رویدادهای واقعی سیستم (Audit Log)</h2>
          <LiveBadge />
        </div>
        {recentAudit.length === 0 ? (
          <p className="mt-4 rounded-xl bg-slate-50 p-4 text-[13px] text-slate-500">
            هنوز رویدادی ثبت نشده است. با اولین ورود یا ثبت‌نام، رویدادها اینجا زنده نمایش داده می‌شوند.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {recentAudit.map((entry) => (
              <li key={entry.id} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-[13px] font-bold text-slate-700">
                    {AUDIT_ACTION_FA[entry.action] ?? entry.action}
                    {entry.actorName ? (
                      <span className="font-normal text-slate-500"> — {entry.actorName}</span>
                    ) : null}
                  </p>
                  {entry.details && typeof entry.details.note === "string" ? (
                    <p className="mt-0.5 text-[11px] text-slate-400">{entry.details.note}</p>
                  ) : null}
                </div>
                <span className="shrink-0 text-[11px] text-slate-400">{formatAuditTime(entry.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-400">
          <DemoBadge label="Append-Only" />
          سوابق حساس فقط افزودنی هستند؛ هیچ مسیر ویرایش یا حذفی برای آن‌ها وجود ندارد.
        </p>
      </section>
    </div>
  );
}
