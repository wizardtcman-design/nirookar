"use client";

import {
  Banknote,
  CheckCircle2,
  Clock3,
  CreditCard,
  Filter,
  Landmark,
  Loader2,
  LockKeyhole,
  RefreshCw,
  Share2,
  Store,
  TrendingUp,
  Undo2,
  Wallet,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import type { AdminRole } from "@shared/admin-rbac";
import { roleHasPermission } from "@shared/admin-rbac";
import { toPersianDigits } from "@shared/installer-catalog";
import { WALLET_LEDGER_KINDS, WALLET_LEDGER_KIND_FA, type WalletLedgerKind } from "@shared/order-core";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CommissionConfigTab } from "@/components/admin/sections/commission-config";
import { RentTab } from "@/components/admin/sections/rent";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { DemoBadge, LiveBadge, SectionBanner } from "@/components/admin/parts";
import { formatJalaliDateTime, formatToman } from "@/components/nirookar/orders/order-bits";
import {
  decideAdminSheba,
  decideAdminWithdrawal,
  fetchAdminCommissions,
  fetchAdminFinanceOverview,
  fetchAdminLedger,
  fetchAdminReferralReport,
  fetchAdminShebas,
  fetchAdminWithdrawals,
  markWithdrawalSent,
  type AdminCommissionRow,
  type AdminFinanceOverview,
  type AdminLedgerRow,
  type AdminReferralRow,
  type AdminShebaRow,
  type AdminWithdrawalRow,
} from "@/services/wallet-api";
import { cn } from "@/lib/utils";

/**
 * مدیریت مالی — بیلد 023 (بخش ۵.۴ دستور مالک): بازنویسی کامل با داده واقعی.
 *
 * تب ۱ خلاصه: ۸ کارت KPI از /api/admin/finance/overview + نمودار ستونی کمیسیون ۳۰ روز
 * تب ۲ درخواست‌های تسویه: فیلتر (وضعیت/نقش/بازه) + تأیید، رد با دلیل و ثبت ارسال به بانک
 * تب ۳ تأیید شباها: کارت‌های شبای در انتظار با بررسی Mod-97 + تأیید/رد با دلیل
 * تب ۴ گزارش کمیسیون: EscrowHold به سفارش با Snapshot سهم پلتفرم/معرف/نصاب
 * تب ۵ گزارش معرف: کارت هر فروشگاه معرف با ثبت‌نام‌ها و درآمد معرفی
 * تب ۶ جریان نقدی: دفتر تراکنش Append-Only با فیلتر نوع/نقش/بازه
 *
 * عملیات نوشتن فقط برای نقش‌های دارای مجوز «finance.manage» — کنترل واقعی سمت سرور.
 */

/** برچسب فارسی نقش‌ها — حروف بزرگ دیتابیس + حالت lowercase ردیف‌های پلتفرم */
const WALLET_ROLE_FA: Record<string, string> = {
  CUSTOMER: "مشتری",
  INSTALLER: "نصاب",
  SHOP: "فروشگاه",
  customer: "مشتری",
  installer: "نصاب",
  shop: "فروشگاه",
  platform: "پلتفرم",
};

function walletRoleFa(role: string): string {
  return WALLET_ROLE_FA[role] ?? role;
}

const WITHDRAWAL_STATUS_FA: Record<string, { label: string; classes: string }> = {
  PENDING: { label: "در انتظار بررسی", classes: "border-amber-200 bg-amber-50 text-amber-700" },
  APPROVED: { label: "تأییدشده", classes: "border-brand-teal/30 bg-brand-teal-light text-brand-teal-dark" },
  REJECTED: { label: "ردشده", classes: "border-rose-200 bg-rose-50 text-rose-700" },
  SENT: { label: "ارسال‌شده به بانک", classes: "border-emerald-200 bg-emerald-50 text-emerald-700" },
  FAILED: { label: "ناموفق", classes: "border-rose-200 bg-rose-50 text-rose-700" },
};

const COMMISSION_STATUS_FA: Record<string, { label: string; classes: string }> = {
  HELD: { label: "در امانی", classes: "border-amber-200 bg-amber-50 text-amber-700" },
  RELEASED: { label: "آزادشده", classes: "border-emerald-200 bg-emerald-50 text-emerald-700" },
  REFUNDED: { label: "بازگشتی", classes: "border-slate-200 bg-slate-100 text-slate-600" },
  PARTIALLY_FORFEITED: { label: "سوختِ جزئی", classes: "border-rose-200 bg-rose-50 text-rose-700" },
};

const COMMISSION_STATUS_PILLS: readonly { id: string; label: string }[] = [
  { id: "", label: "همه" },
  { id: "HELD", label: "در امانی" },
  { id: "RELEASED", label: "آزادشده" },
  { id: "REFUNDED", label: "بازگشتی" },
  { id: "PARTIALLY_FORFEITED", label: "سوختِ جزئی" },
];

const LEDGER_ROLE_OPTIONS: readonly { id: string; label: string }[] = [
  { id: "", label: "همه نقش‌ها" },
  { id: "platform", label: "پلتفرم" },
  { id: "CUSTOMER", label: "مشتری" },
  { id: "INSTALLER", label: "نصاب" },
  { id: "SHOP", label: "فروشگاه" },
];

const KPI_TONE: Record<string, string> = {
  navy: "bg-brand-slate-light text-brand-navy",
  teal: "bg-teal-50 text-teal-700",
  emerald: "bg-emerald-50 text-emerald-700",
  amber: "bg-amber-50 text-amber-600",
  slate: "bg-slate-100 text-slate-600",
};

/** تبدیل تاریخ میلادی سری به شمسی کوتاه — برای برچسب محور نمودار */
function formatShamsiDay(isoDate: string): string {
  try {
    return new Intl.DateTimeFormat("fa-IR", { month: "short", day: "numeric" }).format(new Date(`${isoDate}T00:00:00`));
  } catch {
    return isoDate;
  }
}

/** تاریخ امروز به‌صورت yyyy-mm-dd محلی برای input[type=date] */
function todayInput(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

/** تبدیل مقدار input[type=date] به ISO کامل برای سرور */
function dateInputToIso(value: string): string {
  return new Date(`${value}T00:00:00`).toISOString();
}

/** یادداشت «فقط مشاهده» برای نقش‌های بدون مجوز مدیریت مالی */
function ReadOnlyFinanceNote() {
  return (
    <div role="note" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[12px] font-bold leading-6 text-amber-900">
      نقش شما مجوز «مدیریت مالی» (finance.manage) را ندارد — داده‌ها فقط برای مشاهده هستند و دکمه‌های عملیات غیرفعال می‌مانند.
    </div>
  );
}

/* ═══════════════ بخش اصلی — تب‌ها ═══════════════ */

interface FinanceSectionProps {
  role: AdminRole;
}

export function FinanceSection({ role }: FinanceSectionProps) {
  const canManage = roleHasPermission(role, "finance.manage");

  return (
    <div className="space-y-5">
      <SectionBanner
        live
        extra="همه اعداد مالی زنده از دیتابیس واقعی خوانده می‌شوند؛ تأیید تسویه و شبای کاربران فقط برای نقش‌های دارای مجوز «مدیریت مالی» فعال است و در Audit Log ثبت می‌شود."
      />

      <Tabs defaultValue="overview" className="gap-4">
        <TabsList className="grid h-auto w-full grid-cols-3 gap-1.5 rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-sm lg:grid-cols-8">
          {[
            { id: "overview", label: "خلاصه" },
            { id: "withdrawals", label: "درخواست‌های تسویه" },
            { id: "shebas", label: "تأیید شباها" },
            { id: "commissions", label: "گزارش کمیسیون" },
            /* ── بیلد 027 — کمیسیون حرفه‌ها + اجارهٔ غرفه (S9 سند مادر) ── */
            { id: "commission-config", label: "کمیسیون حرفه‌ها" },
            { id: "rent", label: "اجارهٔ غرفه" },
            { id: "referrals", label: "گزارش معرف" },
            { id: "ledger", label: "جریان نقدی" },
          ].map((tab) => (
            <TabsTrigger
              key={tab.id}
              value={tab.id}
              className="h-9 rounded-xl px-2 text-[11.5px] font-extrabold text-slate-600 hover:text-brand-navy data-[state=active]:bg-brand-teal data-[state=active]:text-white data-[state=active]:hover:text-white"
            >
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>

        {/* هر تب کامپوننت مستقل است — با باز شدن تب، داده‌های آن به‌صورت خودکار بارگذاری می‌شود */}
        <TabsContent value="overview" className="space-y-5">
          <OverviewTab />
        </TabsContent>
        <TabsContent value="withdrawals" className="space-y-5">
          <WithdrawalsTab canManage={canManage} />
        </TabsContent>
        <TabsContent value="shebas" className="space-y-5">
          <ShebasTab canManage={canManage} />
        </TabsContent>
        <TabsContent value="commissions" className="space-y-5">
          <CommissionsTab />
        </TabsContent>
        {/* ── بیلد 027 — S6/S9: پیکربندی کمیسیون حرفه‌ها با پیش‌نمایش و Snapshot ── */}
        <TabsContent value="commission-config" className="space-y-5">
          <CommissionConfigTab canManage={canManage} />
        </TabsContent>
        {/* ── بیلد 027 — S7/S9: اجارهٔ غرفه (پلن‌ها/اشتراک‌ها/فاکتورها) ── */}
        <TabsContent value="rent" className="space-y-5">
          <RentTab canManage={canManage} />
        </TabsContent>
        <TabsContent value="referrals" className="space-y-5">
          <ReferralsTab />
        </TabsContent>
        <TabsContent value="ledger" className="space-y-5">
          <LedgerTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/* ═══════════════ تب ۱ — خلاصه مالی ═══════════════ */

/** کارت KPI مالی — با خط توضیحی و حالت هشدار (بدهی) */
function FinanceKpiCard({
  icon: Icon,
  label,
  value,
  sub,
  tone = "navy",
  warning = false,
}: {
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  label: string;
  value: string;
  sub?: string;
  tone?: "navy" | "teal" | "emerald" | "amber" | "slate";
  warning?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border p-4 shadow-sm",
        warning ? "border-amber-300 bg-amber-50/50" : "border-slate-200/80 bg-white",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-500">{label}</p>
          <p className="mt-2.5 truncate text-xl font-black text-brand-navy">{value}</p>
          {sub ? <p className="mt-1 truncate text-[11px] leading-5 text-slate-500">{sub}</p> : null}
        </div>
        <span
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-xl",
            warning ? "bg-amber-100 text-amber-700" : KPI_TONE[tone],
          )}
        >
          <Icon className="size-4.5" strokeWidth={1.9} aria-hidden="true" />
        </span>
      </div>
    </div>
  );
}

/** نمودار ستونی ساده بدون کتابخانه — ارتفاع بر اساس سهم از بیشینه */
function CommissionChart({ data }: { data: { date: string; amount: number }[] }) {
  const max = Math.max(1, ...data.map((point) => point.amount));
  return (
    <div className="flex h-44 items-end gap-1" role="img" aria-label="نمودار ستونی درآمد کمیسیون — ۳۰ روز اخیر">
      {data.map((point, index) => {
        const height = point.amount > 0 ? Math.max(8, Math.round((point.amount / max) * 112)) : 3;
        return (
          <div
            key={point.date}
            className="flex min-w-0 flex-1 flex-col items-center gap-1"
            title={`${formatShamsiDay(point.date)} — ${formatToman(point.amount)}`}
          >
            <div
              className={cn("w-full rounded-t-[4px] transition-all", point.amount > 0 ? "bg-brand-teal/80" : "bg-slate-200")}
              style={{ height: `${height}px` }}
            />
            <span className="h-4 whitespace-nowrap text-[9px] font-bold text-slate-400">
              {index % 5 === 0 || index === data.length - 1 ? formatShamsiDay(point.date) : ""}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function OverviewTab() {
  const [data, setData] = useState<AdminFinanceOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await fetchAdminFinanceOverview());
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "خطا در دریافت خلاصه مالی");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) {
    return (
      <div aria-busy="true" aria-label="در حال بارگذاری خلاصه مالی" className="flex h-52 items-center justify-center rounded-2xl border border-slate-200/80 bg-white">
        <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
      </div>
    );
  }

  if (error && !data) {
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

  const kpi = data?.kpi;
  const isLiveMode = data?.paymentMode === "LIVE";

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpi ? (
          <>
            <FinanceKpiCard
              icon={LockKeyhole}
              tone="teal"
              label="مبلغ امانی فعال"
              value={formatToman(kpi.totalEscrowHeld)}
              sub={`${toPersianDigits(kpi.escrowHeldCount)} سفارش در امانی`}
            />
            <FinanceKpiCard
              icon={Banknote}
              tone="emerald"
              label="آزادشده از امانی"
              value={formatToman(kpi.totalReleased)}
              sub="مجموع مبالغ آزادشده به کاربران"
            />
            <FinanceKpiCard
              icon={Undo2}
              tone="slate"
              label="بازگشتی"
              value={formatToman(kpi.totalRefunded)}
              sub="مجموع مبالغ برگشتی به مشتریان"
            />
            <FinanceKpiCard
              icon={Landmark}
              tone="navy"
              label="درآمد کمیسیون"
              value={formatToman(kpi.platformCommissionTotal)}
              sub="کمیسیون پلتفرم + بیعانه سوخته"
            />
            <FinanceKpiCard
              icon={Share2}
              tone="teal"
              label="پرداختی معرف"
              value={formatToman(kpi.referralPaidTotal)}
              sub="سهم فروشگاه‌های معرف پرداخت‌شده"
            />
            <FinanceKpiCard
              icon={Clock3}
              tone="amber"
              label="درخواست‌های تسویه در انتظار"
              value={`${toPersianDigits(kpi.pendingWithdrawalsCount)} درخواست`}
              sub={formatToman(kpi.pendingWithdrawalsAmount)}
            />
            <FinanceKpiCard
              icon={Wallet}
              tone="amber"
              warning
              label="بدهی کیف پول به کاربران"
              value={formatToman(kpi.totalWalletLiability)}
              sub="مجموع موجودی در دسترس + در انتظار همه کیف‌ها — پولی که به کاربران بدهکاریم"
            />
            <FinanceKpiCard
              icon={TrendingUp}
              tone="emerald"
              label="کمیسیون امروز"
              value={formatToman(kpi.commissionToday)}
              sub="درآمد کمیسیون ثبت‌شده امروز"
            />
          </>
        ) : null}
      </div>

      <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-extrabold text-brand-navy">روند درآمد کمیسیون — ۳۰ روز اخیر</h2>
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-extrabold",
                isLiveMode ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-amber-200 bg-amber-50 text-amber-700",
              )}
              title="حالت درگاه پرداخت پلتفرم"
            >
              {isLiveMode ? "واقعی" : "محیط آزمایشی"}
            </span>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={cn("size-3.5", loading && "animate-spin")} aria-hidden="true" />
              به‌روزرسانی
            </button>
          </div>
        </div>
        {data && data.chart.length > 0 ? (
          <div className="mt-5">
            <CommissionChart data={data.chart} />
          </div>
        ) : (
          <p className="mt-5 rounded-xl bg-slate-50 p-4 text-center text-[12px] font-bold text-slate-500">
            هنوز تراکنش کمیسیونی در ۳۰ روز اخیر ثبت نشده است.
          </p>
        )}
        <p className="mt-3 text-[10.5px] leading-5 text-slate-400">
          ستون‌ها درآمد روزانه از دفتر تراکنش Append-Only (کمیسیون پلتفرم + بیعانه سوخته) خوانده می‌شوند — هیچ عددی دستی وارد نمی‌شود.
        </p>
      </section>
    </div>
  );
}

/* ═══════════════ تب ۲ — درخواست‌های تسویه ═══════════════ */

interface WithdrawalFilters {
  status: string;
  role: string;
  from: string;
  to: string;
}

const EMPTY_WITHDRAWAL_FILTERS: WithdrawalFilters = { status: "", role: "", from: "", to: "" };

function WithdrawalsTab({ canManage }: { canManage: boolean }) {
  const [filters, setFilters] = useState<WithdrawalFilters>(EMPTY_WITHDRAWAL_FILTERS);
  const [applied, setApplied] = useState<WithdrawalFilters>(EMPTY_WITHDRAWAL_FILTERS);
  const [rows, setRows] = useState<AdminWithdrawalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // دیالوگ تأیید
  const [approveTarget, setApproveTarget] = useState<AdminWithdrawalRow | null>(null);
  // دیالوگ رد با دلیل
  const [rejectTarget, setRejectTarget] = useState<AdminWithdrawalRow | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  // دیالوگ ثبت ارسال به بانک
  const [sentTarget, setSentTarget] = useState<AdminWithdrawalRow | null>(null);
  const [bankRefId, setBankRefId] = useState("");
  const [transactionDate, setTransactionDate] = useState(() => todayInput());
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async (current: WithdrawalFilters) => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await fetchAdminWithdrawals({
        status: current.status || undefined,
        role: current.role || undefined,
        from: current.from || undefined,
        to: current.to || undefined,
      });
      setRows(result.withdrawals);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "خطا در دریافت درخواست‌های تسویه");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(applied);
  }, [load, applied]);

  function openApprove(row: AdminWithdrawalRow) {
    setApproveTarget(row);
    setActionError(null);
  }

  function openReject(row: AdminWithdrawalRow) {
    setRejectTarget(row);
    setRejectReason("");
    setActionError(null);
  }

  function openMarkSent(row: AdminWithdrawalRow) {
    setSentTarget(row);
    setBankRefId("");
    setTransactionDate(todayInput());
    setActionError(null);
  }

  async function submitApprove() {
    if (!approveTarget) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const result = await decideAdminWithdrawal(approveTarget.id, "APPROVE");
      toast.success(result.notice);
      setApproveTarget(null);
      await load(applied);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "خطا در تأیید درخواست");
    } finally {
      setActionBusy(false);
    }
  }

  async function submitReject() {
    if (!rejectTarget) return;
    const reason = rejectReason.trim();
    if (reason.length < 5) {
      setActionError("دلیل رد الزامی است (حداقل ۵ کاراکتر) — این متن در اعلان کاربر نمایش داده می‌شود.");
      return;
    }
    setActionBusy(true);
    setActionError(null);
    try {
      const result = await decideAdminWithdrawal(rejectTarget.id, "REJECT", reason);
      toast.success(result.notice);
      setRejectTarget(null);
      await load(applied);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "خطا در رد درخواست");
    } finally {
      setActionBusy(false);
    }
  }

  async function submitMarkSent() {
    if (!sentTarget) return;
    const refId = bankRefId.trim();
    if (refId.length < 4) {
      setActionError("شماره پیگیری بانک الزامی است (حداقل ۴ کاراکتر).");
      return;
    }
    if (!transactionDate) {
      setActionError("تاریخ تراکنش الزامی است.");
      return;
    }
    setActionBusy(true);
    setActionError(null);
    try {
      const result = await markWithdrawalSent(sentTarget.id, refId, dateInputToIso(transactionDate));
      toast.success(result.notice);
      setSentTarget(null);
      await load(applied);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "خطا در ثبت ارسال به بانک");
    } finally {
      setActionBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {!canManage ? <ReadOnlyFinanceNote /> : null}

      {/* فیلترها */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2">
          <Filter className="size-4 text-brand-teal" aria-hidden="true" />
          <h2 className="text-sm font-extrabold text-brand-navy">فیلتر درخواست‌های تسویه</h2>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div>
            <label htmlFor="wd-status" className="text-[11.5px] font-bold text-slate-500">وضعیت</label>
            <select
              id="wd-status"
              value={filters.status}
              onChange={(event) => setFilters((previous) => ({ ...previous, status: event.target.value }))}
              className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[12.5px] outline-none focus:border-brand-teal"
            >
              <option value="">همه وضعیت‌ها</option>
              <option value="PENDING">در انتظار بررسی</option>
              <option value="APPROVED">تأییدشده</option>
              <option value="REJECTED">ردشده</option>
              <option value="SENT">ارسال‌شده به بانک</option>
              <option value="FAILED">ناموفق</option>
            </select>
          </div>
          <div>
            <label htmlFor="wd-role" className="text-[11.5px] font-bold text-slate-500">نقش</label>
            <select
              id="wd-role"
              value={filters.role}
              onChange={(event) => setFilters((previous) => ({ ...previous, role: event.target.value }))}
              className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[12.5px] outline-none focus:border-brand-teal"
            >
              <option value="">همه</option>
              <option value="INSTALLER">نصاب</option>
              <option value="SHOP">فروشگاه</option>
            </select>
          </div>
          <div>
            <label htmlFor="wd-from" className="text-[11.5px] font-bold text-slate-500">از تاریخ (میلادی)</label>
            <input
              id="wd-from"
              type="date"
              value={filters.from}
              onChange={(event) => setFilters((previous) => ({ ...previous, from: event.target.value }))}
              className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[12.5px] outline-none focus:border-brand-teal"
            />
          </div>
          <div>
            <label htmlFor="wd-to" className="text-[11.5px] font-bold text-slate-500">تا تاریخ (میلادی)</label>
            <input
              id="wd-to"
              type="date"
              value={filters.to}
              onChange={(event) => setFilters((previous) => ({ ...previous, to: event.target.value }))}
              className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[12.5px] outline-none focus:border-brand-teal"
            />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            type="button"
            onClick={() => setApplied(filters)}
            className="h-10 gap-1.5 bg-brand-teal px-5 text-[12.5px] font-extrabold text-white hover:bg-brand-teal-dark"
          >
            اعمال فیلتر
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setFilters(EMPTY_WITHDRAWAL_FILTERS);
              setApplied(EMPTY_WITHDRAWAL_FILTERS);
            }}
            className="h-10 gap-1.5 px-4 text-[12.5px]"
          >
            پاک‌سازی
          </Button>
          <Button type="button" variant="ghost" onClick={() => void load(applied)} className="h-10 gap-1.5 px-4 text-[12.5px]">
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} aria-hidden="true" />
            تازه‌سازی
          </Button>
        </div>
      </section>

      {/* جدول درخواست‌ها */}
      <section className="rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 p-4">
          <h2 className="text-sm font-extrabold text-brand-navy">درخواست‌های تسویه ({toPersianDigits(rows.length)})</h2>
          <LiveBadge />
        </div>
        {loading ? (
          <div aria-busy="true" aria-label="در حال دریافت درخواست‌های تسویه" className="flex h-40 items-center justify-center">
            <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
          </div>
        ) : loadError ? (
          <div role="alert" className="p-5 text-sm font-bold text-rose-800">{loadError}</div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-3 p-10 text-center">
            <Wallet className="size-10 text-slate-300" aria-hidden="true" />
            <p className="text-sm font-bold text-slate-500">درخواست تسویه‌ای با این فیلترها یافت نشد.</p>
          </div>
        ) : (
          <div className="scrollbar-thin max-h-96 overflow-y-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>کاربر</TableHead>
                  <TableHead>نقش</TableHead>
                  <TableHead>مبلغ</TableHead>
                  <TableHead>شبا</TableHead>
                  <TableHead>تاریخ درخواست</TableHead>
                  <TableHead>وضعیت</TableHead>
                  <TableHead className="sr-only">عملیات</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => {
                  const statusBadge = WITHDRAWAL_STATUS_FA[row.status];
                  return (
                    <TableRow key={row.id}>
                      <TableCell>
                        <p className="text-[13px] font-extrabold text-brand-navy">{row.userName}</p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          <span dir="ltr">{row.userPhone}</span>
                        </p>
                      </TableCell>
                      <TableCell className="text-[12.5px] font-bold text-slate-600">{walletRoleFa(row.role)}</TableCell>
                      <TableCell className="whitespace-nowrap text-[12.5px] font-black text-brand-teal-dark">
                        {formatToman(row.amount)}
                      </TableCell>
                      <TableCell>
                        <span dir="ltr" className="font-mono text-[11px] text-slate-600">{row.shebaMasked}</span>
                        <p className="mt-0.5 text-[10.5px] text-slate-400">{row.holderName}</p>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-slate-500">
                        {formatJalaliDateTime(row.requestedAt)}
                      </TableCell>
                      <TableCell>
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10.5px] font-extrabold whitespace-nowrap",
                            statusBadge ? statusBadge.classes : "border-slate-200 bg-slate-50 text-slate-600",
                          )}
                        >
                          {statusBadge ? statusBadge.label : row.status}
                        </span>
                        {row.status === "REJECTED" && row.rejectionReason ? (
                          <p className="mt-1 max-w-[14rem] truncate text-[10.5px] text-rose-500" title={row.rejectionReason}>
                            دلیل: {row.rejectionReason}
                          </p>
                        ) : null}
                        {row.status === "SENT" && row.bankRefId ? (
                          <p className="mt-1 text-[10.5px] text-slate-400">
                            پیگیری بانک: <span dir="ltr">{row.bankRefId}</span>
                          </p>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        {row.status === "PENDING" ? (
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={!canManage}
                              onClick={() => openApprove(row)}
                              className="h-8 gap-1 border-emerald-200 px-2.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 disabled:opacity-40"
                              title={canManage ? "تأیید درخواست تسویه" : "بدون مجوز مدیریت مالی"}
                            >
                              تأیید
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={!canManage}
                              onClick={() => openReject(row)}
                              className="h-8 gap-1 border-rose-200 px-2.5 text-xs font-bold text-rose-600 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40"
                              title={canManage ? "رد درخواست با دلیل" : "بدون مجوز مدیریت مالی"}
                            >
                              رد
                            </Button>
                          </div>
                        ) : row.status === "APPROVED" ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={!canManage}
                            onClick={() => openMarkSent(row)}
                            className="h-8 gap-1 border-teal-200 px-2.5 text-xs font-bold text-brand-teal-dark hover:bg-brand-teal-light/60 hover:text-brand-navy disabled:opacity-40"
                            title={canManage ? "ثبت شماره پیگیری بانک پس از واریز" : "بدون مجوز مدیریت مالی"}
                          >
                            🏦 ثبت ارسال به بانک
                          </Button>
                        ) : (
                          <span className="text-xs text-slate-300">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      {/* دیالوگ تأیید — اقدام مالی حساس، پیش از اجرا تأییدیه می‌گیرد */}
      <AlertDialog
        open={approveTarget != null}
        onOpenChange={(open) => {
          if (!open) {
            setApproveTarget(null);
            setActionError(null);
          }
        }}
      >
        <AlertDialogContent dir="rtl" className="max-w-md rounded-3xl">
          <AlertDialogHeader className="space-y-2 text-right">
            <AlertDialogTitle className="text-base font-black text-brand-navy">تأیید درخواست تسویه</AlertDialogTitle>
            <AlertDialogDescription className="text-[12.5px] leading-6">
              مبلغ از موجودی در دسترس کاربر به «در انتظار تسویه» منتقل می‌شود. پس از دستور واریز بانکی، باید «ثبت ارسال به بانک» را
              با شماره پیگیری ثبت کنید. این اقدام در Audit Log ثبت می‌شود.
              {approveTarget ? (
                <span className="mt-2 block font-extrabold text-brand-navy">
                  {approveTarget.userName} — {formatToman(approveTarget.amount)} ({walletRoleFa(approveTarget.role)})
                </span>
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {actionError ? (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[12px] font-bold text-rose-800">
              {actionError}
            </div>
          ) : null}
          <AlertDialogFooter className="flex-row-reverse gap-2">
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                void submitApprove();
              }}
              disabled={actionBusy}
              className="min-h-[40px] flex-1 bg-emerald-600 font-extrabold text-white hover:bg-emerald-700"
            >
              {actionBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              تأیید درخواست
            </AlertDialogAction>
            <AlertDialogCancel className="min-h-[40px] flex-1 font-bold">انصراف</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* دیالوگ رد — دلیل الزامی (حداقل ۵ کاراکتر) */}
      <Dialog
        open={rejectTarget != null}
        onOpenChange={(open) => {
          if (!open) {
            setRejectTarget(null);
            setRejectReason("");
            setActionError(null);
          }
        }}
      >
        <DialogContent dir="rtl" className="max-w-md rounded-3xl">
          <DialogHeader className="space-y-1 text-right">
            <DialogTitle className="text-base font-black text-brand-navy">رد درخواست تسویه</DialogTitle>
            <DialogDescription className="text-[12.5px] leading-6">
              مبلغ به موجودی در دسترس کیف پول کاربر برگشت داده می‌شود و دلیل رد در اعلان کاربر و Audit Log ثبت می‌شود.
              {rejectTarget ? (
                <span className="mt-2 block font-extrabold text-brand-navy">
                  {rejectTarget.userName} — {formatToman(rejectTarget.amount)}
                </span>
              ) : null}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <label htmlFor="wd-reject-reason" className="text-[12px] font-bold text-slate-600">
              دلیل رد (حداقل ۵ کاراکتر — الزامی)
            </label>
            <textarea
              id="wd-reject-reason"
              rows={3}
              value={rejectReason}
              onChange={(event) => setRejectReason(event.target.value)}
              placeholder="مثلاً: مغایرت نام صاحب حساب با شبا ثبت‌شده"
              aria-label="دلیل رد درخواست تسویه"
              className="w-full rounded-xl border border-slate-200 bg-white p-3 text-[12.5px] leading-6 outline-none focus:border-brand-teal"
            />
            <p className="text-[10.5px] text-slate-400">
              {toPersianDigits(rejectReason.trim().length)} کاراکتر — حداقل ۵ کاراکتر لازم است.
            </p>
          </div>
          {actionError ? (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[12px] font-bold text-rose-800">
              {actionError}
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              disabled={actionBusy || rejectReason.trim().length < 5}
              onClick={() => void submitReject()}
              className="h-10 min-w-32 flex-1 gap-1.5 bg-rose-600 text-[12.5px] font-extrabold text-white hover:bg-rose-700"
            >
              {actionBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              ثبت رد درخواست
            </Button>
            <Button type="button" variant="outline" className="h-10 flex-1 text-[12.5px] font-bold" onClick={() => setRejectTarget(null)}>
              انصراف
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* دیالوگ ثبت ارسال به بانک — پس از تأیید و واریز واقعی */}
      <Dialog
        open={sentTarget != null}
        onOpenChange={(open) => {
          if (!open) {
            setSentTarget(null);
            setBankRefId("");
            setActionError(null);
          }
        }}
      >
        <DialogContent dir="rtl" className="max-w-md rounded-3xl">
          <DialogHeader className="space-y-1 text-right">
            <DialogTitle className="text-base font-black text-brand-navy">ثبت ارسال به بانک</DialogTitle>
            <DialogDescription className="text-[12.5px] leading-6">
              پس از واریز واقعی مبلغ از حساب پلتفرم، شماره پیگیری بانک و تاریخ تراکنش را ثبت کنید. مبلغ از «در انتظار تسویه» به
              «برداشت‌شده» منتقل و به کاربر اعلان داده می‌شود.
              {sentTarget ? (
                <span className="mt-2 block font-extrabold text-brand-navy">
                  {sentTarget.userName} — {formatToman(sentTarget.amount)} — <span dir="ltr">{sentTarget.shebaMasked}</span>
                </span>
              ) : null}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <label htmlFor="wd-bank-ref" className="text-[12px] font-bold text-slate-600">
                شماره پیگیری بانک (حداقل ۴ کاراکتر)
              </label>
              <input
                id="wd-bank-ref"
                type="text"
                dir="ltr"
                value={bankRefId}
                onChange={(event) => setBankRefId(event.target.value)}
                placeholder="Bank Reference ID"
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-left font-mono text-[12.5px] outline-none focus:border-brand-teal"
              />
            </div>
            <div>
              <label htmlFor="wd-tx-date" className="text-[12px] font-bold text-slate-600">
                تاریخ تراکنش (میلادی)
              </label>
              <input
                id="wd-tx-date"
                type="date"
                value={transactionDate}
                onChange={(event) => setTransactionDate(event.target.value)}
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[12.5px] outline-none focus:border-brand-teal"
              />
            </div>
          </div>
          {actionError ? (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[12px] font-bold text-rose-800">
              {actionError}
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              disabled={actionBusy}
              onClick={() => void submitMarkSent()}
              className="h-10 min-w-32 flex-1 gap-1.5 bg-brand-teal text-[12.5px] font-extrabold text-white hover:bg-brand-teal-dark"
            >
              {actionBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              ثبت ارسال نهایی
            </Button>
            <Button type="button" variant="outline" className="h-10 flex-1 text-[12.5px] font-bold" onClick={() => setSentTarget(null)}>
              انصراف
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ═══════════════ تب ۳ — تأیید شباها ═══════════════ */

function ShebasTab({ canManage }: { canManage: boolean }) {
  const [rows, setRows] = useState<AdminShebaRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [verifyTarget, setVerifyTarget] = useState<AdminShebaRow | null>(null);
  const [rejectTarget, setRejectTarget] = useState<AdminShebaRow | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchAdminShebas();
      setRows(result.shebas);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "خطا در دریافت شباهای در انتظار تأیید");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function openVerify(row: AdminShebaRow) {
    setVerifyTarget(row);
    setActionError(null);
  }

  function openReject(row: AdminShebaRow) {
    setRejectTarget(row);
    setRejectReason("");
    setActionError(null);
  }

  async function submitVerify() {
    if (!verifyTarget) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const result = await decideAdminSheba(verifyTarget.walletId, "VERIFY");
      toast.success(result.notice ?? "شبا تأیید شد و کاربر می‌تواند درخواست تسویه ثبت کند.");
      setVerifyTarget(null);
      await load();
    } catch (submitError) {
      setActionError(submitError instanceof Error ? submitError.message : "خطا در تأیید شبا");
    } finally {
      setActionBusy(false);
    }
  }

  async function submitReject() {
    if (!rejectTarget) return;
    const reason = rejectReason.trim();
    if (reason.length < 5) {
      setActionError("دلیل رد الزامی است (حداقل ۵ کاراکتر) — این متن در اعلان کاربر نمایش داده می‌شود.");
      return;
    }
    setActionBusy(true);
    setActionError(null);
    try {
      const result = await decideAdminSheba(rejectTarget.walletId, "REJECT", reason);
      toast.success(result.notice ?? "شبا رد شد؛ کاربر باید دوباره ثبت کند.");
      setRejectTarget(null);
      await load();
    } catch (submitError) {
      setActionError(submitError instanceof Error ? submitError.message : "خطا در رد شبا");
    } finally {
      setActionBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 p-4">
          <h2 className="text-sm font-extrabold text-brand-navy">شباهای در انتظار تأیید ({toPersianDigits(rows.length)})</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={cn("size-3.5", loading && "animate-spin")} aria-hidden="true" />
              تازه‌سازی
            </button>
            <LiveBadge />
          </div>
        </div>

        {loading ? (
          <div aria-busy="true" aria-label="در حال دریافت شباهای در انتظار تأیید" className="flex h-40 items-center justify-center">
            <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
          </div>
        ) : error ? (
          <div role="alert" className="p-5 text-sm font-bold text-rose-800">{error}</div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-3 p-10 text-center">
            <CreditCard className="size-10 text-slate-300" aria-hidden="true" />
            <p className="text-sm font-bold text-slate-500">شبای در انتظار تأییدی وجود ندارد.</p>
          </div>
        ) : (
          <div className="p-4">
            {!canManage ? (
              <div className="mb-4">
                <ReadOnlyFinanceNote />
              </div>
            ) : null}
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {rows.map((row) => (
                <div key={row.walletId} className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-extrabold text-brand-navy">{row.userName}</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        <span dir="ltr">{row.userPhone}</span>
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full border border-slate-200 bg-brand-slate-light/60 px-2.5 py-0.5 text-[10.5px] font-extrabold text-slate-600">
                      {walletRoleFa(row.role)}
                    </span>
                  </div>

                  <div className="mt-3 rounded-xl border border-slate-200 bg-brand-slate-light/40 p-3">
                    <p dir="ltr" className="text-left font-mono text-[12.5px] font-bold text-brand-navy">{row.shebaMasked}</p>
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      صاحب حساب: <span className="font-bold text-slate-700">{row.holderName}</span>
                    </p>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-extrabold",
                        row.mod97Valid ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-rose-200 bg-rose-50 text-rose-700",
                      )}
                      title="بررسی الگوریتم Mod-97 شماره شبا"
                    >
                      {row.mod97Valid ? (
                        <CheckCircle2 className="size-3.5" aria-hidden="true" />
                      ) : (
                        <XCircle className="size-3.5" aria-hidden="true" />
                      )}
                      {row.mod97Valid ? "صحت الگوریتم" : "الگوریتم نامعتبر"}
                    </span>
                    <span className="text-slate-400">آخرین ویرایش: {formatJalaliDateTime(row.updatedAt)}</span>
                  </div>

                  <div className="mt-3 flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!canManage || actionBusy}
                      onClick={() => openVerify(row)}
                      className="h-8 flex-1 gap-1 border-emerald-200 text-xs font-bold text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 disabled:opacity-40"
                      title={canManage ? "تأیید شبا" : "بدون مجوز مدیریت مالی"}
                    >
                      تأیید شبا
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!canManage || actionBusy}
                      onClick={() => openReject(row)}
                      className="h-8 flex-1 gap-1 border-rose-200 text-xs font-bold text-rose-600 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40"
                      title={canManage ? "رد شبا با دلیل" : "بدون مجوز مدیریت مالی"}
                    >
                      رد شبا
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* دیالوگ تأیید شبا — صحت Mod-97 سمت سرور دوباره چک می‌شود */}
      <AlertDialog
        open={verifyTarget != null}
        onOpenChange={(open) => {
          if (!open) {
            setVerifyTarget(null);
            setActionError(null);
          }
        }}
      >
        <AlertDialogContent dir="rtl" className="max-w-md rounded-3xl">
          <AlertDialogHeader className="space-y-2 text-right">
            <AlertDialogTitle className="text-base font-black text-brand-navy">تأیید شبای کاربر</AlertDialogTitle>
            <AlertDialogDescription className="text-[12.5px] leading-6">
              پس از تأیید، کاربر می‌تواند درخواست تسویه ثبت کند. صحت Mod-97 پیش از تأیید سمت سرور دوباره بررسی می‌شود و این اقدام در
              Audit Log ثبت می‌شود.
              {verifyTarget ? (
                <span className="mt-2 block font-extrabold text-brand-navy">
                  {verifyTarget.userName} — <span dir="ltr">{verifyTarget.shebaMasked}</span> ({verifyTarget.holderName})
                </span>
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {actionError ? (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[12px] font-bold text-rose-800">
              {actionError}
            </div>
          ) : null}
          <AlertDialogFooter className="flex-row-reverse gap-2">
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                void submitVerify();
              }}
              disabled={actionBusy}
              className="min-h-[40px] flex-1 bg-emerald-600 font-extrabold text-white hover:bg-emerald-700"
            >
              {actionBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              تأیید شبا
            </AlertDialogAction>
            <AlertDialogCancel className="min-h-[40px] flex-1 font-bold">انصراف</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* دیالوگ رد شبا — دلیل الزامی؛ شبای کاربر پاک می‌شود */}
      <Dialog
        open={rejectTarget != null}
        onOpenChange={(open) => {
          if (!open) {
            setRejectTarget(null);
            setRejectReason("");
            setActionError(null);
          }
        }}
      >
        <DialogContent dir="rtl" className="max-w-md rounded-3xl">
          <DialogHeader className="space-y-1 text-right">
            <DialogTitle className="text-base font-black text-brand-navy">رد شبای کاربر</DialogTitle>
            <DialogDescription className="text-[12.5px] leading-6">
              شبای ثبت‌شده پاک می‌شود و کاربر با مشاهده دلیل، باید شبا را اصلاح و دوباره ثبت کند.
              {rejectTarget ? (
                <span className="mt-2 block font-extrabold text-brand-navy">
                  {rejectTarget.userName} — <span dir="ltr">{rejectTarget.shebaMasked}</span>
                </span>
              ) : null}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <label htmlFor="sheba-reject-reason" className="text-[12px] font-bold text-slate-600">
              دلیل رد (حداقل ۵ کاراکتر — الزامی)
            </label>
            <textarea
              id="sheba-reject-reason"
              rows={3}
              value={rejectReason}
              onChange={(event) => setRejectReason(event.target.value)}
              placeholder="مثلاً: نام صاحب حساب با شبا هم‌خوانی ندارد"
              aria-label="دلیل رد شبا"
              className="w-full rounded-xl border border-slate-200 bg-white p-3 text-[12.5px] leading-6 outline-none focus:border-brand-teal"
            />
            <p className="text-[10.5px] text-slate-400">
              {toPersianDigits(rejectReason.trim().length)} کاراکتر — حداقل ۵ کاراکتر لازم است.
            </p>
          </div>
          {actionError ? (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[12px] font-bold text-rose-800">
              {actionError}
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              disabled={actionBusy || rejectReason.trim().length < 5}
              onClick={() => void submitReject()}
              className="h-10 min-w-32 flex-1 gap-1.5 bg-rose-600 text-[12.5px] font-extrabold text-white hover:bg-rose-700"
            >
              {actionBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              ثبت رد شبا
            </Button>
            <Button type="button" variant="outline" className="h-10 flex-1 text-[12.5px] font-bold" onClick={() => setRejectTarget(null)}>
              انصراف
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ═══════════════ تب ۴ — گزارش کمیسیون ═══════════════ */

function CommissionsTab() {
  const [status, setStatus] = useState("");
  const [rows, setRows] = useState<AdminCommissionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (current: string) => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchAdminCommissions(current || undefined);
      setRows(result.commissions);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "خطا در دریافت گزارش کمیسیون");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(status);
  }, [load, status]);

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
        <h2 className="text-sm font-extrabold text-brand-navy">گزارش کمیسیون سفارش‌ها ({toPersianDigits(rows.length)})</h2>
        <div className="flex items-center gap-2">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="فیلتر وضعیت امانی">
            {COMMISSION_STATUS_PILLS.map((pill) => (
              <button
                key={pill.id || "all"}
                type="button"
                onClick={() => setStatus(pill.id)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-bold transition-colors",
                  status === pill.id ? "bg-brand-teal text-white shadow-sm" : "bg-slate-100 text-slate-600 hover:bg-slate-200",
                )}
                aria-pressed={status === pill.id}
              >
                {pill.label}
              </button>
            ))}
          </div>
          <LiveBadge />
        </div>
      </div>
      {loading ? (
        <div aria-busy="true" aria-label="در حال دریافت گزارش کمیسیون" className="flex h-40 items-center justify-center">
          <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
        </div>
      ) : error ? (
        <div role="alert" className="p-5 text-sm font-bold text-rose-800">{error}</div>
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center gap-3 p-10 text-center">
          <Landmark className="size-10 text-slate-300" aria-hidden="true" />
          <p className="text-sm font-bold text-slate-500">ردیفی برای این وضعیت یافت نشد — هنوز سفارش امانی ثبت نشده یا فیلتر را باز کنید.</p>
        </div>
      ) : (
        <div className="scrollbar-thin max-h-96 overflow-y-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>سفارش</TableHead>
                <TableHead>وضعیت</TableHead>
                <TableHead>مبلغ امانی</TableHead>
                <TableHead>کمیسیون پلتفرم</TableHead>
                <TableHead>سهم معرف</TableHead>
                <TableHead>سهم نصاب</TableHead>
                <TableHead>تاریخ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                const statusBadge = COMMISSION_STATUS_FA[row.status];
                return (
                  <TableRow key={row.id}>
                    <TableCell>
                      <span dir="ltr" className="text-xs font-bold text-brand-teal-dark">{row.orderNumber}</span>
                      <p className="mt-1">
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-extrabold",
                            row.orderType === "PRODUCT" ? "border-violet-200 bg-violet-50 text-violet-700" : "border-teal-200 bg-teal-50 text-teal-700",
                          )}
                        >
                          {row.orderType === "PRODUCT" ? "🛒 محصول" : "🔧 خدمت"}
                        </span>
                      </p>
                    </TableCell>
                    <TableCell>
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10.5px] font-extrabold whitespace-nowrap",
                          statusBadge ? statusBadge.classes : "border-slate-200 bg-slate-50 text-slate-600",
                        )}
                      >
                        {statusBadge ? statusBadge.label : row.status}
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-[12.5px] font-black text-brand-navy">
                      {formatToman(row.amountCaptured)}
                      {row.amountReleased > 0 ? (
                        <p className="mt-0.5 text-[10.5px] font-bold text-emerald-700">آزادشده: {formatToman(row.amountReleased)}</p>
                      ) : null}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-[12.5px]">
                      <span className="font-black text-brand-teal-dark">{formatToman(row.platformShareAmount)}</span>
                      <p className="mt-0.5 text-[10.5px] text-slate-400">نرخ: {toPersianDigits(row.commissionPercentSnapshot)}٪</p>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-[12px] text-slate-600">{formatToman(row.shopShareAmount)}</TableCell>
                    <TableCell className="whitespace-nowrap text-[12px] text-slate-600">{formatToman(row.installerShareAmount)}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-slate-500">
                      ثبت: {formatJalaliDateTime(row.createdAt)}
                      {row.releasedAt ? (
                        <p className="mt-0.5 text-[10.5px] text-emerald-700">آزادسازی: {formatJalaliDateTime(row.releasedAt)}</p>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}

/* ═══════════════ تب ۵ — گزارش معرف ═══════════════ */

function ReferralsTab() {
  const [rows, setRows] = useState<AdminReferralRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchAdminReferralReport();
      setRows(result.referrals);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "خطا در دریافت گزارش معرف");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 p-4">
        <h2 className="text-sm font-extrabold text-brand-navy">
          فروشگاه‌های معرف ({toPersianDigits(rows.length)}) — مرتب بر اساس درآمد معرفی
        </h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} aria-hidden="true" />
            تازه‌سازی
          </button>
          <LiveBadge />
        </div>
      </div>
      {loading ? (
        <div aria-busy="true" aria-label="در حال دریافت گزارش معرف" className="flex h-40 items-center justify-center">
          <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
        </div>
      ) : error ? (
        <div role="alert" className="p-5 text-sm font-bold text-rose-800">{error}</div>
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center gap-3 p-10 text-center">
          <Store className="size-10 text-slate-300" aria-hidden="true" />
          <p className="text-sm font-bold text-slate-500">هنوز فروشگاهی با کد معرف ثبت نشده است.</p>
        </div>
      ) : (
        <div className="scrollbar-thin max-h-96 overflow-y-auto p-4">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((row) => (
              <div key={row.shopId} className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-extrabold text-brand-navy">🏪 {row.shopName}</p>
                    {row.code ? (
                      <span
                        dir="ltr"
                        className="mt-1 inline-block rounded-full border border-slate-200 bg-brand-slate-light/60 px-2 py-0.5 font-mono text-[10.5px] font-bold text-slate-600"
                      >
                        {row.code}
                      </span>
                    ) : null}
                  </div>
                  <div className="shrink-0 rounded-xl bg-brand-teal-light/50 px-3 py-2 text-center">
                    <p className="text-[12.5px] font-black text-brand-teal-dark">{formatToman(row.totalCommissionShared)}</p>
                    <p className="mt-0.5 text-[9.5px] font-bold text-slate-500">درآمد معرفی</p>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-slate-50 p-2.5">
                    <p className="text-lg font-black text-brand-navy">{toPersianDigits(row.registrations)}</p>
                    <p className="mt-0.5 text-[9.5px] font-bold text-slate-500">ثبت‌نام</p>
                  </div>
                  <div className="rounded-xl bg-emerald-50 p-2.5">
                    <p className="text-lg font-black text-emerald-700">{toPersianDigits(row.activeRegistrations)}</p>
                    <p className="mt-0.5 text-[9.5px] font-bold text-slate-500">فعال</p>
                  </div>
                  <div className="rounded-xl bg-rose-50 p-2.5">
                    <p className="text-lg font-black text-rose-700">{toPersianDigits(row.expiredRegistrations)}</p>
                    <p className="mt-0.5 text-[9.5px] font-bold text-slate-500">منقضی</p>
                  </div>
                </div>

                <div className="mt-2.5 flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5">
                  <span className="text-[11.5px] font-bold text-slate-600">سفارش‌ها از مسیر معرفی</span>
                  <span className="text-[12.5px] font-black text-brand-navy">{toPersianDigits(row.ordersFromReferral)} سفارش</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/* ═══════════════ تب ۶ — جریان نقدی (دفتر Append-Only) ═══════════════ */

interface LedgerFilters {
  kind: string;
  role: string;
  from: string;
  to: string;
}

const EMPTY_LEDGER_FILTERS: LedgerFilters = { kind: "", role: "", from: "", to: "" };

function LedgerTab() {
  const [filters, setFilters] = useState<LedgerFilters>(EMPTY_LEDGER_FILTERS);
  const [applied, setApplied] = useState<LedgerFilters>(EMPTY_LEDGER_FILTERS);
  const [rows, setRows] = useState<AdminLedgerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async (current: LedgerFilters) => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await fetchAdminLedger({
        kind: current.kind || undefined,
        role: current.role || undefined,
        from: current.from || undefined,
        to: current.to || undefined,
      });
      setRows(result.entries);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "خطا در دریافت دفتر جریان نقدی");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(applied);
  }, [load, applied]);

  return (
    <div className="space-y-5">
      {/* فیلترها */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2">
          <Filter className="size-4 text-brand-teal" aria-hidden="true" />
          <h2 className="text-sm font-extrabold text-brand-navy">فیلتر دفتر تراکنش</h2>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div>
            <label htmlFor="lg-kind" className="text-[11.5px] font-bold text-slate-500">نوع تراکنش</label>
            <select
              id="lg-kind"
              value={filters.kind}
              onChange={(event) => setFilters((previous) => ({ ...previous, kind: event.target.value }))}
              className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[12.5px] outline-none focus:border-brand-teal"
            >
              <option value="">همه انواع</option>
              {WALLET_LEDGER_KINDS.map((kind) => (
                <option key={kind} value={kind}>{WALLET_LEDGER_KIND_FA[kind]}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="lg-role" className="text-[11.5px] font-bold text-slate-500">نقش</label>
            <select
              id="lg-role"
              value={filters.role}
              onChange={(event) => setFilters((previous) => ({ ...previous, role: event.target.value }))}
              className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[12.5px] outline-none focus:border-brand-teal"
            >
              {LEDGER_ROLE_OPTIONS.map((option) => (
                <option key={option.id || "all"} value={option.id}>{option.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="lg-from" className="text-[11.5px] font-bold text-slate-500">از تاریخ (میلادی)</label>
            <input
              id="lg-from"
              type="date"
              value={filters.from}
              onChange={(event) => setFilters((previous) => ({ ...previous, from: event.target.value }))}
              className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[12.5px] outline-none focus:border-brand-teal"
            />
          </div>
          <div>
            <label htmlFor="lg-to" className="text-[11.5px] font-bold text-slate-500">تا تاریخ (میلادی)</label>
            <input
              id="lg-to"
              type="date"
              value={filters.to}
              onChange={(event) => setFilters((previous) => ({ ...previous, to: event.target.value }))}
              className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[12.5px] outline-none focus:border-brand-teal"
            />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            type="button"
            onClick={() => setApplied(filters)}
            className="h-10 gap-1.5 bg-brand-teal px-5 text-[12.5px] font-extrabold text-white hover:bg-brand-teal-dark"
          >
            اعمال فیلتر
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setFilters(EMPTY_LEDGER_FILTERS);
              setApplied(EMPTY_LEDGER_FILTERS);
            }}
            className="h-10 gap-1.5 px-4 text-[12.5px]"
          >
            پاک‌سازی
          </Button>
          <Button type="button" variant="ghost" onClick={() => void load(applied)} className="h-10 gap-1.5 px-4 text-[12.5px]">
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} aria-hidden="true" />
            تازه‌سازی
          </Button>
        </div>
      </section>

      {/* جدول دفتر تراکنش */}
      <section className="rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 p-4">
          <h2 className="text-sm font-extrabold text-brand-navy">جریان نقدی — دفتر تراکنش ({toPersianDigits(rows.length)} ردیف)</h2>
          <LiveBadge />
        </div>
        <p className="flex items-center gap-1.5 border-b border-slate-100 px-4 py-2.5 text-[11px] text-slate-400">
          <DemoBadge label="Append-Only" />
          این دفتر فقط-الحاقی است — هیچ ردیفی ویرایش یا حذف نمی‌شود و مانده پس از هر تراکنش ثبت می‌ماند.
        </p>
        {loading ? (
          <div aria-busy="true" aria-label="در حال دریافت دفتر جریان نقدی" className="flex h-40 items-center justify-center">
            <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
          </div>
        ) : loadError ? (
          <div role="alert" className="p-5 text-sm font-bold text-rose-800">{loadError}</div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-3 p-10 text-center">
            <Wallet className="size-10 text-slate-300" aria-hidden="true" />
            <p className="text-sm font-bold text-slate-500">تراکنشی با این فیلترها ثبت نشده است.</p>
          </div>
        ) : (
          <div className="scrollbar-thin max-h-[500px] overflow-y-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>نوع</TableHead>
                  <TableHead>جهت</TableHead>
                  <TableHead>نقش</TableHead>
                  <TableHead>کاربر</TableHead>
                  <TableHead>مبلغ</TableHead>
                  <TableHead>توضیح</TableHead>
                  <TableHead>مانده پس از تراکنش</TableHead>
                  <TableHead>تاریخ</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => {
                  const isCredit = row.direction === "CREDIT";
                  const kindLabel = WALLET_LEDGER_KIND_FA[row.kind as WalletLedgerKind] ?? row.kind;
                  return (
                    <TableRow key={row.id}>
                      <TableCell className="text-[12.5px] font-bold text-slate-700">{kindLabel}</TableCell>
                      <TableCell>
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-extrabold",
                            isCredit ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-rose-200 bg-rose-50 text-rose-700",
                          )}
                        >
                          {isCredit ? "واریز +" : "برداشت −"}
                        </span>
                      </TableCell>
                      <TableCell className="text-[12px] font-bold text-slate-600">{walletRoleFa(row.role)}</TableCell>
                      <TableCell className="text-[12.5px] text-slate-600">{row.userName}</TableCell>
                      <TableCell
                        className={cn(
                          "whitespace-nowrap text-[12.5px] font-black",
                          isCredit ? "text-emerald-700" : "text-rose-600",
                        )}
                      >
                        {isCredit ? "+" : "−"}
                        {formatToman(row.amount)}
                      </TableCell>
                      <TableCell className="max-w-[16rem]">
                        <p className="truncate text-[11.5px] text-slate-500" title={row.description}>{row.description}</p>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-[12px] font-bold text-brand-navy">
                        {formatToman(row.balanceAfter)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-slate-500">
                        {formatJalaliDateTime(row.createdAt)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </div>
  );
}
