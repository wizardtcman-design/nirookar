"use client";

import { Check, Handshake, HardHat, Loader2, Store, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { toPersianDigits } from "@shared/installer-catalog";
import { formatJalaliDate } from "@shared/membership";

import { LiveBadge, SectionBanner, StatusChip } from "@/components/admin/parts";
import { Button } from "@/components/ui/button";
import {
  decideAffiliation,
  fetchAdminAffiliations,
  type AdminAffiliationRequestRow,
} from "@/services/admin-api";
import { cn } from "@/lib/utils";

/**
 * بخش «درخواست‌های اتصال نصاب‌ها» — بیلد 013 (دستور مالک).
 *
 * ادمین درخواست‌های اتصال نصاب به فروشگاه را می‌بیند و تأیید/رد می‌کند؛
 * با تأیید، برچسب «نصاب منتخب [فروشگاه]» در ویترین و پروفایل عمومی نصاب
 * می‌نشیند. هر تصمیم در Audit Log ثبت می‌شود.
 * (تأیید توسط خودِ فروشگاه در بیلد 014/015 اضافه می‌شود.)
 */

const STATUS_LABEL: Record<AdminAffiliationRequestRow["status"], string> = {
  PENDING: "در انتظار بررسی",
  APPROVED: "تأیید شده",
  REJECTED: "رد شده",
};

export function AffiliationsSection() {
  const [requests, setRequests] = useState<AdminAffiliationRequestRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  function reload() {
    fetchAdminAffiliations()
      .then((data) => setRequests(data.requests))
      .catch((loadError: Error) => setError(loadError.message));
  }

  useEffect(() => {
    reload();
  }, []);

  async function handleDecide(id: string, decision: "APPROVED" | "REJECTED") {
    setBusyId(id);
    try {
      await decideAffiliation(id, decision);
      toast.success(
        decision === "APPROVED"
          ? "اتصال تأیید شد؛ برچسب فروشگاه وابسته در ویترین نصاب می‌نشیند و در Audit Log ثبت گردید."
          : "درخواست رد شد و در Audit Log ثبت گردید.",
      );
      reload();
    } catch (decideError) {
      toast.error(decideError instanceof Error ? decideError.message : "خطای نامشخص");
    } finally {
      setBusyId(null);
    }
  }

  if (error) {
    return (
      <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm font-bold text-rose-800">
        {error}
      </div>
    );
  }

  if (!requests) {
    return <div aria-busy="true" aria-label="در حال بارگذاری درخواست‌های اتصال" className="h-48 animate-pulse rounded-2xl border border-slate-200/80 bg-white" />;
  }

  const pending = requests.filter((request) => request.status === "PENDING");
  const decided = requests.filter((request) => request.status !== "PENDING");

  return (
    <div className="space-y-5">
      <SectionBanner live extra="تأیید اتصال نصاب به فروشگاه فقط با مجوز «مدیریت نصاب‌ها» سمت سرور انجام می‌شود؛ تأیید توسط خودِ فروشگاه در بیلدهای بعدی اضافه می‌شود." />

      <div className="grid gap-3 sm:grid-cols-3">
        <SummaryCard label="در انتظار بررسی" value={pending.length} tone="amber" />
        <SummaryCard label="تأییدشده" value={requests.filter((request) => request.status === "APPROVED").length} tone="green" />
        <SummaryCard label="ردشده" value={requests.filter((request) => request.status === "REJECTED").length} tone="slate" />
      </div>

      {pending.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center shadow-sm">
          <Handshake className="mx-auto size-10 text-slate-300" aria-hidden="true" />
          <p className="mt-3 text-sm font-extrabold text-brand-navy">درخواست اتصال جدیدی نیست</p>
          <p className="mt-1.5 text-[12px] leading-6 text-slate-500">
            به‌محض ارسال درخواست از پنل نصاب («فروشگاه وابسته»)، درخواست به‌صورت زنده در همین بخش ظاهر می‌شود.
          </p>
        </div>
      ) : (
        <section className="space-y-3">
          {pending.map((request) => (
            <article key={request.id} className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                    <HardHat className="size-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-extrabold text-brand-navy">{request.installerName}</p>
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
                      <Store className="size-3.5" aria-hidden="true" />
                      درخواست اتصال به: <span className="font-bold">{request.shopName}</span>
                    </p>
                    <p className="mt-0.5 text-[10.5px] text-slate-400">
                      ارسال: {formatJalaliDate(request.createdAt)} — وضعیت پرونده نصاب: {request.installerStatus === "ACTIVE" ? "فعال" : request.installerStatus === "INCOMPLETE" ? "ناقص" : "در انتظار تأیید"}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={busyId === request.id}
                    onClick={() => void handleDecide(request.id, "APPROVED")}
                  >
                    {busyId === request.id ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Check className="size-4" aria-hidden="true" />}
                    تأیید اتصال
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busyId === request.id}
                    onClick={() => void handleDecide(request.id, "REJECTED")}
                  >
                    <X className="size-4" aria-hidden="true" />
                    رد
                  </Button>
                </div>
              </div>
            </article>
          ))}
        </section>
      )}

      {decided.length > 0 ? (
        <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center gap-2">
            <LiveBadge />
            <h2 className="text-[13px] font-extrabold text-brand-navy">تاریخچه تصمیم‌ها</h2>
          </div>
          <ul className="space-y-2">
            {decided.map((request) => (
              <li key={request.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 text-[12px]">
                <span className="min-w-0 font-bold text-brand-navy">
                  {request.installerName} → {request.shopName}
                </span>
                <span className="flex items-center gap-2">
                  <span className="text-[10.5px] text-slate-400">
                    {request.decidedAt ? formatJalaliDate(request.decidedAt) : "—"}
                    {request.decidedByName ? ` — توسط ${request.decidedByName}` : ""}
                  </span>
                  <StatusChip tone={request.status === "APPROVED" ? "green" : "red"}>
                    {STATUS_LABEL[request.status]}
                  </StatusChip>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function SummaryCard({ label, value, tone }: { label: string; value: number; tone: "amber" | "green" | "slate" }) {
  return (
    <div className={cn("rounded-2xl border p-4 shadow-sm", tone === "amber" ? "border-amber-200 bg-amber-50" : tone === "green" ? "border-emerald-200 bg-emerald-50" : "border-slate-200 bg-white")}>
      <p className="text-[11.5px] font-bold text-slate-600">{label}</p>
      <p className={cn("mt-1 text-2xl font-black", tone === "amber" ? "text-amber-700" : tone === "green" ? "text-emerald-700" : "text-slate-700")}>
        {toPersianDigits(value)}
      </p>
    </div>
  );
}
