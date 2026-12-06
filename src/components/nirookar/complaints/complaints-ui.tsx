"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, MessageSquareWarning, Send } from "lucide-react";
import { toast } from "sonner";

import { COMPLAINT_PRIORITY_FA, COMPLAINT_STATUS_FA, COMPLAINT_STATUS_TONE, COMPLAINT_TYPE_FA, type ComplaintPriority, type ComplaintStatus, type ComplaintType } from "@shared/complaint-core";
import { toPersianDigits } from "@shared/installer-catalog";
import { compressImageTo200KB } from "@shared/image-compressor";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  fetchComplaintDetail,
  fetchMyComplaints,
  openComplaint,
  sendComplaintAttachment,
  sendComplaintMessage,
  type ComplaintDetailData,
  type MyComplaintItem,
} from "@/services/complaints-api";

/**
 * کامپوننت‌های شکایت — بیلد 025.
 * دکمه «ثبت شکایت» در صفحه سفارش + گفتگوی ثبت + بخش «پشتیبانی و شکایات»
 * در پروفایل با لیست، وضعیت رنگی، گفتگو، پیوست و تایم‌لاین.
 */

const STATUS_TONE_CLASS: Record<string, string> = {
  amber: "border-amber-200 bg-amber-50 text-amber-700",
  blue: "border-sky-200 bg-sky-50 text-sky-700",
  red: "border-red-200 bg-red-50 text-red-700",
  green: "border-emerald-200 bg-emerald-50 text-emerald-700",
  slate: "border-slate-200 bg-slate-100 text-slate-600",
};

export function ComplaintStatusChip({ status, className }: { status: string; className?: string }) {
  const statusFa = COMPLAINT_STATUS_FA[status as ComplaintStatus] ?? status;
  const tone = COMPLAINT_STATUS_TONE[status as ComplaintStatus] ?? "slate";
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold", STATUS_TONE_CLASS[tone], className)}>
      {statusFa}
    </span>
  );
}

/** دکمه ثبت شکایت روی سفارش + دیالوگ — هر طرف سفارش */
export function ComplaintButton({
  orderId,
  orderNumber,
  orderType,
  onDone,
  className,
}: {
  orderId: string;
  orderNumber: string;
  orderType: "SERVICE" | "PRODUCT";
  onDone?: () => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<ComplaintType>(orderType === "PRODUCT" ? "PRODUCT_RETURN" : "SERVICE_QUALITY");
  const [priority, setPriority] = useState<ComplaintPriority>("NORMAL");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);

  const typeOptions: ComplaintType[] =
    orderType === "PRODUCT"
      ? ["PRODUCT_RETURN", "PAYMENT", "CANCELLATION", "OTHER"]
      : ["SERVICE_QUALITY", "SUPPLEMENTARY_REJECTED", "CUSTOMER_OBJECTION", "PAYMENT", "CANCELLATION", "OTHER"];

  async function handleSubmit() {
    if (subject.trim().length < 3) {
      toast.error("موضوع شکایت را وارد کنید.");
      return;
    }
    if (description.trim().length < 10) {
      toast.error("شرح شکایت باید حداقل ۱۰ کاراکتر باشد.");
      return;
    }
    setBusy(true);
    try {
      await openComplaint({ orderId, type, priority, subject: subject.trim(), description: description.trim() });
      toast.success("شکایت ثبت شد — کارشناسان نیروکار رسیدگی می‌کنند");
      setOpen(false);
      setSubject("");
      setDescription("");
      onDone?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در ثبت شکایت");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "w-full rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 transition-colors hover:bg-red-100",
          className,
        )}
      >
        <MessageSquareWarning className="ml-1 inline size-3.5" aria-hidden="true" />
        ثبت شکایت
      </button>

      {open ? (
        <Dialog open onOpenChange={(value) => (!value ? setOpen(false) : undefined)}>
          <DialogContent dir="rtl" className="max-h-[88vh] max-w-md overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-right text-[15px] font-black text-brand-navy">ثبت شکایت</DialogTitle>
              <DialogDescription className="text-right text-[11.5px]">
                سفارش {orderNumber} — رسیدگی توسط تیم داوری نیروکار
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label className="text-xs text-slate-500">نوع شکایت</Label>
                <Select value={type} onValueChange={(value) => setType(value as ComplaintType)}>
                  <SelectTrigger dir="rtl" className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent dir="rtl">
                    {typeOptions.map((option) => (
                      <SelectItem key={option} value={option} className="text-xs">
                        {COMPLAINT_TYPE_FA[option]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-slate-500">اولویت</Label>
                <Select value={priority} onValueChange={(value) => setPriority(value as ComplaintPriority)}>
                  <SelectTrigger dir="rtl" className="text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent dir="rtl">
                    {(Object.entries(COMPLAINT_PRIORITY_FA) as Array<[ComplaintPriority, string]>).map(([value, label]) => (
                      <SelectItem key={value} value={value} className="text-xs">
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="complaint-subject" className="text-xs text-slate-500">
                  موضوع
                </Label>
                <Input
                  id="complaint-subject"
                  value={subject}
                  onChange={(event) => setSubject(event.target.value.slice(0, 120))}
                  placeholder="خلاصه موضوع را بنویسید"
                  className="text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="complaint-description" className="text-xs text-slate-500">
                  شرح کامل
                </Label>
                <Textarea
                  id="complaint-description"
                  value={description}
                  onChange={(event) => setDescription(event.target.value.slice(0, 2000))}
                  placeholder="شرح کامل مشکل را بنویسید (حداقل ۱۰ کاراکتر)"
                  rows={4}
                  className="resize-none text-xs"
                />
              </div>
              <Button
                onClick={() => void handleSubmit()}
                disabled={busy}
                className="w-full bg-red-600 text-white hover:bg-red-700"
              >
                {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : "ثبت شکایت"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}

/** گفتگوی پرونده — پیام، پیوست، تایم‌لاین */
export function ComplaintConversationDialog({ complaintId, onClose, onUpdated }: { complaintId: string; onClose: () => void; onUpdated?: () => void }) {
  const [data, setData] = useState<ComplaintDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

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

  async function handleSend() {
    if (message.trim().length < 1) return;
    setSending(true);
    try {
      await sendComplaintMessage(complaintId, message.trim());
      setMessage("");
      await load();
      onUpdated?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در ارسال پیام");
    } finally {
      setSending(false);
    }
  }

  async function handleFile(file: File) {
    setUploading(true);
    try {
      const compressed = await compressImageTo200KB(file);
      await sendComplaintAttachment(complaintId, compressed.dataUrl);
      toast.success("پیوست ارسال شد");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در ارسال پیوست");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  if (loading || !data) {
    return (
      <Dialog open onOpenChange={(value) => (!value ? onClose() : undefined)}>
        <DialogContent dir="rtl" className="max-w-md">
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
      <DialogContent dir="rtl" className="max-h-[88vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between text-right text-[15px] font-black text-brand-navy">
            <span>{complaint.subject}</span>
            <ComplaintStatusChip status={complaint.status} />
          </DialogTitle>
          <DialogDescription className="text-right text-[11.5px]">
            سفارش {complaint.orderNumber} — {COMPLAINT_TYPE_FA[complaint.type as ComplaintType] ?? complaint.type}
            {complaint.slaOverdue ? <span className="text-red-600"> — از مهلت رسیدگی گذشته است</span> : null}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {/* شرح شکایت */}
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-[11px] leading-5 text-slate-600">{complaint.description}</p>
            <p className="mt-1.5 text-[10px] text-slate-400">
              اولویت: {COMPLAINT_PRIORITY_FA[complaint.priority as ComplaintPriority] ?? complaint.priority}
              {complaint.resolutionType ? ` — نتیجه: ${complaint.resolutionType}` : ""}
            </p>
          </div>

          {/* گفتگو */}
          <div className="max-h-64 space-y-2 overflow-y-auto rounded-xl border border-slate-100 p-2">
            {data.messages.length === 0 ? <p className="p-3 text-center text-[11px] text-slate-400">هنوز پیامی رد و بدل نشده است.</p> : null}
            {data.messages.map((msg) => (
              <div
                key={msg.id}
                className={cn("rounded-xl p-2.5 text-[11px] leading-5", msg.senderRole === "customer" ? "bg-brand-teal/10" : "bg-slate-100")}
              >
                <div className="flex items-center justify-between text-[10px] text-slate-400">
                  <span className="font-bold text-slate-500">{msg.senderName ?? "کاربر"}</span>
                  <span dir="ltr">{new Date(msg.createdAt).toLocaleString("fa-IR")}</span>
                </div>
                <p className="mt-1 text-slate-600">{msg.body}</p>
                {msg.attachmentUrl ? (
                  <img src={msg.attachmentUrl} alt="پیوست پرونده" className="mt-1.5 max-h-40 rounded-lg" />
                ) : null}
              </div>
            ))}
          </div>

          {/* ارسال پیام + پیوست */}
          <div className="flex items-end gap-2">
            <Textarea
              value={message}
              onChange={(event) => setMessage(event.target.value.slice(0, 2000))}
              placeholder="پیام خود را بنویسید..."
              rows={2}
              className="resize-none text-xs"
            />
            <div className="flex flex-col gap-1">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void handleFile(file);
                }}
              />
              <Button variant="outline" size="sm" disabled={uploading} onClick={() => fileRef.current?.click()} aria-label="افزودن پیوست">
                {uploading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : "📎"}
              </Button>
              <Button size="sm" disabled={sending || !message.trim()} onClick={() => void handleSend()} aria-label="ارسال پیام">
                {sending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}
              </Button>
            </div>
          </div>

          {/* تایم‌لاین */}
          {data.timeline.length > 0 ? (
            <details className="rounded-xl border border-slate-100 p-3">
              <summary className="cursor-pointer text-[11px] font-bold text-slate-500">تایم‌لاین پرونده</summary>
              <ol className="mt-2 space-y-1.5 pr-4 text-[10px] leading-4 text-slate-500">
                {data.timeline.map((event) => (
                  <li key={event.id} className="list-disc">
                    {event.action} — {event.actorName ?? "سیستم"} ({new Date(event.createdAt).toLocaleString("fa-IR")})
                  </li>
                ))}
              </ol>
            </details>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** بخش «پشتیبانی و شکایات» در پروفایل — لیست پرونده‌ها با وضعیت رنگی */
export function ComplaintsSection({ className }: { className?: string }) {
  const [items, setItems] = useState<MyComplaintItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchMyComplaints();
      setItems(result.complaints);
      setEnabled(result.complaintsEnabled);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div aria-busy="true" className={cn("flex h-24 items-center justify-center rounded-2xl border border-slate-200/80 bg-white", className)}>
        <Loader2 className="size-5 animate-spin text-brand-teal" aria-hidden="true" />
      </div>
    );
  }

  return (
    <section className={cn("space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4", className)} aria-label="پشتیبانی و شکایات">
      <h2 className="text-sm font-extrabold text-brand-navy">پشتیبانی و شکایات</h2>
      {!enabled ? (
        <p className="text-[11px] text-slate-500">ثبت شکایت در حال حاضر غیرفعال است — پرونده‌های قبلی در این بخش قابل پیگیری‌اند.</p>
      ) : null}
      {items.length === 0 ? (
        <p className="rounded-xl bg-slate-50 p-4 text-center text-[11px] text-slate-500">
          پرونده‌ای برای شما ثبت نشده است.
        </p>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => setOpenId(item.id)}
                className="w-full rounded-xl border border-slate-100 p-3 text-right transition-colors hover:bg-slate-50"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-brand-navy">{item.subject}</span>
                  <span className="flex items-center gap-1.5">
                    {item.slaOverdue ? (
                      <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-600">
                        تأخیر در رسیدگی
                      </span>
                    ) : null}
                    <ComplaintStatusChip status={item.status} />
                  </span>
                </div>
                <p className="mt-1 text-[10px] text-slate-400">
                  سفارش {item.orderNumber} — {item.typeFa} — اولویت {item.priorityFa} — {new Date(item.createdAt).toLocaleDateString("fa-IR")}
                </p>
                {item.resolutionType ? (
                  <p className="mt-1 text-[10px] text-emerald-700">
                    نتیجه: {item.resolutionNote ?? item.resolutionType}
                    {item.refundAmount ? ` — ${toPersianDigits(item.refundAmount.toLocaleString("fa-IR"))} تومان برگشتی` : ""}
                  </p>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      )}
      {openId ? (
        <ComplaintConversationDialog
          complaintId={openId}
          onClose={() => setOpenId(null)}
          onUpdated={() => void load()}
        />
      ) : null}
    </section>
  );
}
