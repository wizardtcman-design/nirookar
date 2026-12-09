"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, MessageSquare, RefreshCw, Send, UserCog } from "lucide-react";
import { toast } from "sonner";

import { COMPLAINT_PRIORITY_FA, COMPLAINT_STATUS_FA, COMPLAINT_TYPE_FA, COMPLAINT_RESOLUTION_TYPE_FA, formatSlaRemainingFa, type ComplaintPriority, type ComplaintStatus, type ComplaintType } from "@shared/complaint-core";
import { toPersianDigits } from "@shared/installer-catalog";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { LiveBadge, SectionBanner } from "@/components/admin/parts";
import { CensoredMessagesCard } from "@/components/admin/sections/censored-messages";
import { cn } from "@/lib/utils";
import {
  adminAddInternalNote,
  adminAssignComplaint,
  adminChangeComplaintStatus,
  adminResolveComplaint,
  fetchAdminComplaints,
  fetchComplaintDetail,
  type AdminComplaintRow,
  type ComplaintDetailData,
} from "@/services/complaints-api";
import { useAuth } from "@/hooks/use-auth";

/**
 * شکایات و تخلفات — بیلد 025: سیستم عملیاتی واقعی رسیدگی (بدون داده نمایشی).
 *  - صف با اولویت و SLA (شمارش باقی‌مانده/تأخیر) + فیلتر نوع/وضعیت/اولویت
 *  - صفحه پرونده: گفتگو + یادداشت داخلی (فقط ادمین) + پنل اقدام مالی + تایم‌لاین
 *  - اقدام مالی: REJECTED / REFUND / PARTIAL / PENALTY — داخل تراکنش + دفتر کیف پول؛
 *    مبالغ بالای سقف نیاز به تأیید دوم مدیر ارشد دارد (SUPR_ADMIN).
 *  - پایش چت (پیام‌های سانسورشده) از بیلد ۰۱۸ حفظ شده است.
 */

const OPEN_STATUSES = "OPEN,UNDER_REVIEW,NEED_INFO,ESCALATED";

const STATUS_TONE_CLASS: Record<string, string> = {
  OPEN: "border-amber-200 bg-amber-50 text-amber-700",
  UNDER_REVIEW: "border-sky-200 bg-sky-50 text-sky-700",
  NEED_INFO: "border-amber-200 bg-amber-50 text-amber-700",
  RESOLVED_REJECTED: "border-slate-200 bg-slate-100 text-slate-600",
  RESOLVED_REFUND: "border-emerald-200 bg-emerald-50 text-emerald-700",
  RESOLVED_PARTIAL: "border-emerald-200 bg-emerald-50 text-emerald-700",
  RESOLVED_PENALTY: "border-red-200 bg-red-50 text-red-700",
  CLOSED: "border-slate-200 bg-slate-100 text-slate-600",
};

export function ViolationsSection() {
  const { user, adminRole } = useAuth();
  const [rows, setRows] = useState<AdminComplaintRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState(OPEN_STATUSES);
  const [typeFilter, setTypeFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchAdminComplaints({
        status: statusFilter || undefined,
        type: typeFilter || undefined,
        priority: priorityFilter || undefined,
      });
      setRows(result.complaints);
      setTotal(result.total);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در دریافت شکایات");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, typeFilter, priorityFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-5">
      <SectionBanner extra="سیستم عملیاتی رسیدگی به شکایت — اقدام مالی در تراکنش + دفتر کیف پول؛ مبالغ بالای سقف نیاز به تأیید دوم مدیر ارشد دارند." />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-[15px] font-black text-brand-navy">صف شکایات ({toPersianDigits(total)})</h2>
          <LiveBadge />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            aria-label="فیلتر وضعیت"
            className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs outline-none focus:border-brand-teal"
          >
            <option value={OPEN_STATUSES}>بازها</option>
            <option value="">همه</option>
            <option value="RESOLVED_REFUND,RESOLVED_PARTIAL,RESOLVED_PENALTY,RESOLVED_REJECTED,CLOSED">حل‌شده‌ها</option>
          </select>
          <select
            value={typeFilter}
            onChange={(event) => setTypeFilter(event.target.value)}
            aria-label="فیلتر نوع"
            className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs outline-none focus:border-brand-teal"
          >
            <option value="">همه انواع</option>
            {(Object.entries(COMPLAINT_TYPE_FA) as Array<[ComplaintType, string]>).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <select
            value={priorityFilter}
            onChange={(event) => setPriorityFilter(event.target.value)}
            aria-label="فیلتر اولویت"
            className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs outline-none focus:border-brand-teal"
          >
            <option value="">همه اولویت‌ها</option>
            {(Object.entries(COMPLAINT_PRIORITY_FA) as Array<[ComplaintPriority, string]>).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className="size-3.5" aria-hidden="true" />
            به‌روزرسانی
          </Button>
        </div>
      </div>

      {loading ? (
        <div aria-busy="true" className="flex h-32 items-center justify-center rounded-2xl border border-slate-200/80 bg-white">
          <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
        </div>
      ) : rows.length === 0 ? (
        <p className="rounded-2xl border border-slate-200/80 bg-white p-6 text-center text-xs text-slate-500">
          پرونده‌ای با این فیلترها یافت نشد.
        </p>
      ) : (
        <ul className="space-y-2">
          {rows.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                onClick={() => setOpenId(row.id)}
                className="w-full rounded-2xl border border-slate-200/80 bg-white p-4 text-right transition-colors hover:bg-slate-50"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-bold", COMPLAINT_PRIORITY_FA[row.priority as ComplaintPriority] ? STATUS_TONE_CLASS[row.status] : STATUS_TONE_CLASS.OPEN)}>
                      {COMPLAINT_PRIORITY_FA[row.priority as ComplaintPriority] ?? row.priority}
                    </span>
                    <span className="text-xs font-black text-brand-navy">{row.subject}</span>
                    <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-bold", row.slaOverdue ? "border-red-200 bg-red-50 text-red-700" : "border-emerald-200 bg-emerald-50 text-emerald-700")}>
                      {row.slaOverdue ? "عبور از SLA" : formatSlaRemainingFa(row.slaDueAt ? new Date(row.slaDueAt) : null, new Date())}
                    </span>
                  </div>
                  <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-bold", STATUS_TONE_CLASS[row.status] ?? STATUS_TONE_CLASS.CLOSED)}>
                    {row.statusFa}
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  سفارش {row.orderNumber} — {row.typeFa} — شاکی: {row.customerName ?? "—"} / خوانده: {row.againstName ?? "—"}
                </p>
                <p className="mt-1 text-[10.5px] text-slate-400">
                  {new Date(row.createdAt).toLocaleString("fa-IR")}
                  {row.assignedAdminName ? ` — اختصاص به ${row.assignedAdminName}` : ""}
                  {row.messageCount > 0 ? ` — ${toPersianDigits(row.messageCount)} پیام` : ""}
                  {row.escalatedAt ? " — ⚠️ اسکیلیت (عبور SLA)" : ""}
                </p>
              </button>
            </li>
          ))}
        </ul>
      )}

      {openId ? <ComplaintCaseDialog complaintId={openId} currentUserId={user?.id ?? null} isAdminSuper={adminRole === "super_admin"} onClose={() => setOpenId(null)} onUpdated={() => void load()} /> : null}

      {/* بیلد ۰۱۸ — پایش واقعی تخلف چت (پیام‌های سانسورشده) */}
      <CensoredMessagesCard />
    </div>
  );
}

/* ─────────── صفحه پرونده شکایت ─────────── */

function ComplaintCaseDialog({
  complaintId,
  currentUserId,
  isAdminSuper,
  onClose,
  onUpdated,
}: {
  complaintId: string;
  currentUserId: string | null;
  isAdminSuper: boolean;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const [data, setData] = useState<ComplaintDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [note, setNote] = useState("");
  const [sendingNote, setSendingNote] = useState(false);
  const [resolveOpen, setResolveOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await fetchComplaintDetail(complaintId));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در دریافت پرونده");
    } finally {
      setLoading(false);
    }
  }, [complaintId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSendNote() {
    if (note.trim().length < 2) return;
    setSendingNote(true);
    try {
      await adminAddInternalNote(complaintId, note.trim());
      setNote("");
      toast.success("یادداشت داخلی ثبت شد");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در ثبت یادداشت");
    } finally {
      setSendingNote(false);
    }
  }

  async function handleAssignToMe() {
    try {
      await adminAssignComplaint(complaintId, currentUserId);
      toast.success("پرونده به شما اختصاص یافت");
      await load();
      onUpdated();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در اختصاص");
    }
  }

  async function handleStatus(status: string) {
    try {
      await adminChangeComplaintStatus(complaintId, status);
      toast.success("وضعیت تغییر کرد");
      await load();
      onUpdated();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در تغییر وضعیت");
    }
  }

  if (loading || !data) {
    return (
      <Dialog open onOpenChange={(value) => (!value ? onClose() : undefined)}>
        <DialogContent dir="rtl" className="max-w-lg">
          <div aria-busy="true" className="flex h-40 items-center justify-center">
            <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  const { complaint } = data;

  return (
    <Dialog open onOpenChange={(value) => (!value ? onClose() : undefined)}>
      <DialogContent dir="rtl" className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between text-right text-[15px] font-black text-brand-navy">
            <span>{complaint.subject}</span>
            <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-bold", STATUS_TONE_CLASS[complaint.status] ?? STATUS_TONE_CLASS.CLOSED)}>
              {COMPLAINT_STATUS_FA[complaint.status as ComplaintStatus] ?? complaint.status}
            </span>
          </DialogTitle>
          <DialogDescription className="text-right text-[11.5px]">
            سفارش {complaint.orderNumber} — {COMPLAINT_TYPE_FA[complaint.type as ComplaintType] ?? complaint.type} — اولویت{" "}
            {COMPLAINT_PRIORITY_FA[complaint.priority as ComplaintPriority] ?? complaint.priority}
            {complaint.slaDueAt ? ` — SLA: ${formatSlaRemainingFa(new Date(complaint.slaDueAt), new Date())}` : ""}
          </DialogDescription>
        </DialogHeader>

        {/* شرح + اقدامات سریع */}
        <div className="rounded-xl bg-slate-50 p-3 text-[11.5px] leading-5 text-slate-600">{complaint.description}</div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => void handleAssignToMe()}>
            <UserCog className="size-3.5" aria-hidden="true" />
            اختصاص به من
          </Button>
          {["OPEN", "UNDER_REVIEW", "NEED_INFO"].includes(complaint.status) ? (
            <>
              <Button variant="outline" size="sm" onClick={() => void handleStatus("UNDER_REVIEW")}>
                در حال بررسی
              </Button>
              <Button variant="outline" size="sm" onClick={() => void handleStatus("NEED_INFO")}>
                نیاز به اطلاعات
              </Button>
            </>
          ) : null}
          {!["RESOLVED_REJECTED", "RESOLVED_REFUND", "RESOLVED_PARTIAL", "RESOLVED_PENALTY", "CLOSED"].includes(complaint.status) ? (
            <Button size="sm" className="bg-brand-teal text-white hover:bg-brand-teal-dark" onClick={() => setResolveOpen(true)}>
              حل پرونده و اقدام مالی
            </Button>
          ) : complaint.status !== "CLOSED" ? (
            <Button variant="outline" size="sm" onClick={() => void handleStatus("CLOSED")}>
              بستن پرونده
            </Button>
          ) : null}
        </div>

        {/* گفتگو */}
        <div className="max-h-64 space-y-2 overflow-y-auto rounded-xl border border-slate-100 p-2">
          {data.messages.map((msg) => (
            <div key={msg.id} className={cn("rounded-xl p-2.5 text-[11px] leading-5", msg.isInternal ? "border border-dashed border-amber-300 bg-amber-50" : "bg-slate-100")}>
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span className="font-bold text-slate-500">
                  {msg.senderName ?? "کاربر"} {msg.isInternal ? "— 🔒 یادداشت داخلی" : ""}
                </span>
                <span dir="ltr">{new Date(msg.createdAt).toLocaleString("fa-IR")}</span>
              </div>
              <p className="mt-1 text-slate-600">{msg.body}</p>
              {msg.attachmentUrl ? (
                <img src={msg.attachmentUrl} alt="پیوست پرونده" className="mt-1.5 max-h-36 rounded-lg" />
              ) : null}
            </div>
          ))}
        </div>

        {/* یادداشت داخلی */}
        <div className="space-y-1.5">
          <Label htmlFor="internal-note" className="text-xs text-slate-500">
            یادداشت داخلی (هرگز به کاربر نمایش داده نمی‌شود)
          </Label>
          <div className="flex gap-2">
            <Textarea
              id="internal-note"
              value={note}
              onChange={(event) => setNote(event.target.value.slice(0, 2000))}
              rows={2}
              className="resize-none text-xs"
            />
            <Button size="sm" disabled={sendingNote || note.trim().length < 2} onClick={() => void handleSendNote()} aria-label="ثبت یادداشت">
              {sendingNote ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <MessageSquare className="size-4" aria-hidden="true" />}
            </Button>
          </div>
        </div>

        {/* نتیجه حل */}
        {complaint.resolutionType ? (
          <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[11px] leading-5 text-emerald-800">
            نتیجه: {COMPLAINT_RESOLUTION_TYPE_FA[complaint.resolutionType as keyof typeof COMPLAINT_RESOLUTION_TYPE_FA] ?? complaint.resolutionType}
            {complaint.refundAmount ? ` — برگشت ${complaint.refundAmount.toLocaleString("fa-IR")} تومان` : ""}
            {complaint.penaltyAmount ? ` — جریمه ${complaint.penaltyAmount.toLocaleString("fa-IR")} تومان` : ""}
            {complaint.penaltyPoints ? ` — ${toPersianDigits(complaint.penaltyPoints)} امتیاز جریمه` : ""}
          </p>
        ) : null}

        {/* پیش‌نویس در انتظار تأیید دوم */}
        {complaint.pendingResolution ? (
          <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] leading-5 text-amber-800">
            پیش‌نویس اقدام مالی «{COMPLAINT_RESOLUTION_TYPE_FA[complaint.pendingResolution.resolutionType as keyof typeof COMPLAINT_RESOLUTION_TYPE_FA] ?? complaint.pendingResolution.resolutionType}» توسط {complaint.pendingResolution.submittedByAdminName} ثبت شده و در انتظار تأیید دوم مدیر ارشد است.
            {isAdminSuper ? " با نقش SUPER_ADMIN دکمه «حل پرونده و اقدام مالی» را با تأیید دوم بزنید." : ""}
          </p>
        ) : null}

        {/* تایم‌لاین */}
        {data.timeline.length > 0 ? (
          <details className="rounded-xl border border-slate-100 p-3">
            <summary className="cursor-pointer text-[11px] font-bold text-slate-500">تایم‌لاین پرونده (Audit)</summary>
            <ol className="mt-2 space-y-1.5 pr-4 text-[10px] leading-4 text-slate-500">
              {data.timeline.map((event) => (
                <li key={event.id} className="list-disc">
                  {event.action} — {event.actorName ?? "سیستم"} ({new Date(event.createdAt).toLocaleString("fa-IR")})
                </li>
              ))}
            </ol>
          </details>
        ) : null}

        <ResolvePanel
          complaintId={complaintId}
          open={resolveOpen}
          isAdminSuper={isAdminSuper}
          requiresSecond={Boolean(complaint.pendingResolution)}
          onClose={() => setResolveOpen(false)}
          onResolved={async () => {
            setResolveOpen(false);
            await load();
            onUpdated();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

/* ─────────── پنل اقدام مالی ─────────── */

function ResolvePanel({
  complaintId,
  open,
  isAdminSuper,
  requiresSecond,
  onClose,
  onResolved,
}: {
  complaintId: string;
  open: boolean;
  isAdminSuper: boolean;
  requiresSecond: boolean;
  onClose: () => void;
  onResolved: () => Promise<void>;
}) {
  const [resolutionType, setResolutionType] = useState<"REJECTED" | "REFUND" | "PARTIAL" | "PENALTY">("REJECTED");
  const [refundAmount, setRefundAmount] = useState("");
  const [penaltyAmount, setPenaltyAmount] = useState("");
  const [penaltyPoints, setPenaltyPoints] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(approveSecond?: boolean) {
    setBusy(true);
    try {
      const result = await adminResolveComplaint(complaintId, {
        resolutionType,
        refundAmount: Number(refundAmount) || 0,
        penaltyAmount: Number(penaltyAmount) || 0,
        penaltyPoints: Number(penaltyPoints) || 0,
        resolutionNotes: notes.trim(),
        approveSecond,
      });
      if (result.requiresSecondApproval) {
        toast.info("اقدام مالی بالای سقف است — پیش‌نویس ثبت شد؛ تأیید دوم مدیر ارشد لازم است.");
        await onResolved();
        return;
      }
      const financial = result.financial;
      toast.success(
        `پرونده حل شد — برگشت به مشتری: ${financial?.refundedToCustomer.toLocaleString("fa-IR") ?? 0} تومان (از امانی: ${financial?.fromEscrow.toLocaleString("fa-IR") ?? 0}) — جریمه: ${financial?.penaltyCharged.toLocaleString("fa-IR") ?? 0} تومان`,
      );
      await onResolved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در حل پرونده");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(value) => (!value ? onClose() : undefined)}>
      <DialogContent dir="rtl" className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-right text-[14.5px] font-black text-brand-navy">حل پرونده و اقدام مالی</DialogTitle>
          <DialogDescription className="text-right text-[11.5px] leading-5">
            دلیل حل الزامی است؛ همه اقدامات مالی در تراکنش + دفتر کیف پول ثبت می‌شوند.
            {requiresSecond && isAdminSuper ? " این اقدام بالای سقف است — با تأیید دوم اجرا می‌شود." : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs text-slate-500">نوع حل</Label>
            <select
              value={resolutionType}
              onChange={(event) => setResolutionType(event.target.value as typeof resolutionType)}
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs outline-none focus:border-brand-teal"
            >
              <option value="REJECTED">رد شکایت (بدون اقدام مالی)</option>
              <option value="REFUND">برگشت کامل وجه به مشتری</option>
              <option value="PARTIAL">برگشت جزئی وجه</option>
              <option value="PENALTY">جریمه طرف مقابل</option>
            </select>
          </div>
          {resolutionType === "REFUND" || resolutionType === "PARTIAL" ? (
            <div className="space-y-1.5">
              <Label htmlFor="refund-amount" className="text-xs text-slate-500">
                مبلغ برگشتی (تومان)
              </Label>
              <Input id="refund-amount" dir="ltr" value={refundAmount} onChange={(event) => setRefundAmount(event.target.value.replace(/[^\d]/g, ""))} className="text-xs" />
            </div>
          ) : null}
          {resolutionType === "PENALTY" ? (
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="penalty-amount" className="text-xs text-slate-500">
                  مبلغ جریمه (تومان)
                </Label>
                <Input id="penalty-amount" dir="ltr" value={penaltyAmount} onChange={(event) => setPenaltyAmount(event.target.value.replace(/[^\d]/g, ""))} className="text-xs" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="penalty-points" className="text-xs text-slate-500">
                  امتیاز جریمه اعتباری
                </Label>
                <Input id="penalty-points" dir="ltr" value={penaltyPoints} onChange={(event) => setPenaltyPoints(event.target.value.replace(/[^\d]/g, ""))} className="text-xs" />
              </div>
            </div>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="resolve-notes" className="text-xs text-slate-500">
              دلیل و توضیح حل (الزامی)
            </Label>
            <Textarea id="resolve-notes" value={notes} onChange={(event) => setNotes(event.target.value.slice(0, 1000))} rows={3} className="resize-none text-xs" />
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={onClose}>
              انصراف
            </Button>
            {requiresSecond && isAdminSuper ? (
              <Button disabled={busy || notes.trim().length < 5} onClick={() => void handleSubmit(true)} className="bg-amber-600 text-white hover:bg-amber-700">
                {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-3.5" aria-hidden="true" />}
                اجرا با تأیید دوم
              </Button>
            ) : (
              <Button disabled={busy || notes.trim().length < 5} onClick={() => void handleSubmit()} className="bg-brand-teal text-white hover:bg-brand-teal-dark">
                {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
                ثبت حل پرونده
              </Button>
            )}
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ابزار استفاده‌نشده را صادقانه حذف کنیم — ArrowRight فقط برای RTL بودن نشانگر بازگشت */
