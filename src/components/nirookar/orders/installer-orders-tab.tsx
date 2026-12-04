"use client";

import { AlertTriangle, Ban, CheckCircle2, ClipboardList, Eye, History, Inbox, Loader2, Lock, MapPin, RefreshCw, Smartphone } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { ORDER_016_PROJECTION_FA } from "@shared/order-core";
import { toPersianDigits } from "@shared/installer-catalog";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  formatToman,
  OrderBnplChip,
  OrderMethodBadge,
  OrderPayloadDetails,
  OrderStatusBadge,
  OrderTimeline,
  formatJalaliDateTime,
} from "@/components/nirookar/orders/order-bits";
import { ordersApi } from "@/services/orders-api";
import type { OrderCardData, OrderDetailData } from "@/types/orders";
import { cn } from "@/lib/utils";

/**
 * کارتابل پایه نصاب — بیلد 015 (گام ۵، دستور مالک).
 *
 * سه زبانه: «در انتظار پذیرش» (سفارش اختصاصی + سفارش عمومی شغل‌های فعال نصاب)،
 * «در جریان» (پذیرفته‌شده و بعدی) و «تاریخی». قبول → INSTALLER_ACCEPTED؛
 * رد → لغو شفاف با دلیل. آدرس و شماره تماس مشتری 🔒 قفل است (سرور اعمال می‌کند)
 * تا پرداخت امانی در بیلد 016. projection صادقانه: قانون ۲ ساعته/پیشنهاد قیمت/تقویم — بیلد 016.
 */

type InboxTab = "awaiting" | "ongoing" | "history";

interface InstallerOrdersTabProps {
  /** لیست شغل‌های فعال نصاب برای فیلتر — از API هم می‌آید */
  myTradesHint?: string[];
}

export function InstallerOrdersTab({ myTradesHint }: InstallerOrdersTabProps) {
  const [subTab, setSubTab] = useState<InboxTab>("awaiting");
  const [awaiting, setAwaiting] = useState<OrderCardData[]>([]);
  const [ongoing, setOngoing] = useState<OrderCardData[]>([]);
  const [history, setHistory] = useState<OrderCardData[]>([]);
  const [myTrades, setMyTrades] = useState<string[]>(myTradesHint ?? []);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [detail, setDetail] = useState<(OrderDetailData & { canAccept: boolean; canReject: boolean }) | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const [rejectTarget, setRejectTarget] = useState<OrderCardData | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectBusy, setRejectBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await ordersApi.listInstaller();
      setAwaiting(result.awaiting);
      setOngoing(result.ongoing);
      setHistory(result.history);
      setMyTrades(result.myTrades);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "خطا در دریافت کارتابل سفارش‌ها");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function openDetail(order: OrderCardData) {
    setDetail(null);
    setDetailError(null);
    setDetailLoading(true);
    try {
      setDetail(await ordersApi.getInstallerOrder(order.id));
    } catch (error) {
      setDetailError(error instanceof Error ? error.message : "خطا در دریافت جزئیات سفارش");
    } finally {
      setDetailLoading(false);
    }
  }

  async function handleAccept(orderId: string, orderNumber: string) {
    setActionBusy(true);
    try {
      await ordersApi.acceptOrder(orderId);
      toast.success(`سفارش ${orderNumber} پذیرفته شد`);
      setDetail(null);
      void load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در پذیرش سفارش");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleReject() {
    if (!rejectTarget) return;
    setRejectBusy(true);
    try {
      await ordersApi.rejectOrder(rejectTarget.id, rejectReason.trim() || "نصاب این سفارش را رد کرد");
      toast.info(`سفارش ${rejectTarget.orderNumber} رد شد`);
      setRejectTarget(null);
      setRejectReason("");
      setDetail(null);
      void load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در رد سفارش");
    } finally {
      setRejectBusy(false);
    }
  }

  const list = subTab === "awaiting" ? awaiting : subTab === "ongoing" ? ongoing : history;

  return (
    <section aria-label="کارتابل سفارش‌ها" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="h-6 w-1.5 rounded-full bg-brand-teal" />
          <h2 className="text-lg font-black text-brand-navy">کارتابل سفارش‌ها</h2>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-[12px] font-extrabold text-slate-600 hover:border-brand-teal/40"
        >
          <RefreshCw className="size-3.5" aria-hidden="true" />
          تازه‌سازی
        </button>
      </div>

      {/* projection صادقانه بیلد 016 */}
      <p className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-[11.5px] font-bold leading-6 text-amber-800">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        این کارتابل پایه است — {ORDER_016_PROJECTION_FA}
      </p>

      {/* زبانه‌ها */}
      <div role="tablist" aria-label="زبانه‌های کارتابل" className="scrollbar-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {([
          { key: "awaiting", label: "در انتظار پذیرش", icon: Inbox, count: awaiting.length },
          { key: "ongoing", label: "در جریان", icon: ClipboardList, count: ongoing.length },
          { key: "history", label: "تاریخی", icon: History, count: history.length },
        ] as const).map((tab) => {
          const isActive = subTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setSubTab(tab.key)}
              className={cn(
                "flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border px-4 text-[12.5px] font-extrabold transition-colors",
                isActive
                  ? "border-brand-teal bg-brand-teal text-white shadow-sm"
                  : "border-slate-200 bg-white text-slate-500 hover:border-brand-teal/40 hover:text-brand-teal-dark",
              )}
            >
              <tab.icon className="size-4" aria-hidden="true" />
              {tab.label} ({toPersianDigits(tab.count)})
            </button>
          );
        })}
      </div>

      {loading ? (
        <div aria-busy="true" aria-label="در حال دریافت کارتابل" className="flex h-40 items-center justify-center rounded-3xl border border-slate-200/80 bg-white">
          <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
        </div>
      ) : loadError ? (
        <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-5">
          <p className="text-sm font-bold text-rose-800">{loadError}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-300 bg-white px-4 text-[12.5px] font-extrabold text-rose-700 hover:bg-rose-100"
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            تلاش دوباره
          </button>
        </div>
      ) : list.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-200 bg-brand-slate-light/50 p-6 text-center">
          <ClipboardList className="mx-auto size-10 text-slate-300" aria-hidden="true" />
          <p className="mt-3 text-sm font-black text-brand-navy">
            {subTab === "awaiting" ? "سفارشی در انتظار پذیرش شما نیست" : subTab === "ongoing" ? "سفارش در جریان ندارید" : "سفارش تاریخی ندارید"}
          </p>
          <p className="mt-1.5 text-[12px] leading-6 text-slate-500">
            {subTab === "awaiting"
              ? `سفارش‌های اختصاصی شما و سفارش‌های عمومی شغل‌های فعال شما (${myTrades.length > 0 ? myTrades.length : "—"} شغل) اینجا ظاهر می‌شوند.`
              : "سفارش‌های پذیرفته‌شده پس از پیشرفت وضعیت اینجا می‌روند."}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {list.map((order) => (
            <article key={order.id} className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm transition-colors hover:border-brand-teal/30">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <p className="flex items-center gap-2 text-[13.5px] font-black text-brand-navy">
                    <span dir="ltr" className="text-[12px] text-brand-teal-dark">{order.orderNumber}</span>
                    {order.tradeLabel}
                  </p>
                  <p className="text-[12px] text-slate-500">مشتری: {order.customerName ?? "—"}</p>
                  <p className="text-[12px] text-slate-500">{formatJalaliDateTime(order.createdAt)}</p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <OrderStatusBadge status={order.status} />
                  <OrderMethodBadge method={order.pricingMethod} />
                  {order.bnplRequested ? <OrderBnplChip /> : null}
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                <p className="text-[12.5px] font-extrabold text-brand-navy">
                  {order.estimatedAmount != null ? `تخمین: ${formatToman(order.estimatedAmount)}` : order.depositAmount != null ? `بیعانه: ${formatToman(order.depositAmount)}` : "مبلغ پس از قیمت‌دهی"}
                </p>
                <button
                  type="button"
                  onClick={() => void openDetail(order)}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-brand-teal/40 bg-brand-teal-light/60 px-3.5 text-[12px] font-extrabold text-brand-teal-dark transition-colors hover:bg-brand-teal-light"
                >
                  <Eye className="size-3.5" aria-hidden="true" />
                  مشاهده جزئیات
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* مودال جزئیات + قبول/رد */}
      <Dialog open={detailLoading || detail != null || detailError != null} onOpenChange={(open) => (!open ? (setDetail(null), setDetailError(null)) : undefined)}>
        <DialogContent className="max-h-[88dvh] max-w-lg overflow-y-auto rounded-3xl p-5 sm:p-6" dir="rtl">
          <DialogHeader className="space-y-1 text-right">
            <DialogTitle className="text-lg font-black text-brand-navy">
              سفارش <span dir="ltr" className="text-brand-teal-dark">{detail?.orderNumber ?? "…"}</span>
            </DialogTitle>
            <DialogDescription className="text-[12px] text-slate-500">جزئیات درخواست مشتری — قفل ضد تبانی فعال</DialogDescription>
          </DialogHeader>

          {detailLoading ? (
            <div aria-busy="true" aria-label="در حال دریافت جزئیات" className="flex h-40 items-center justify-center">
              <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
            </div>
          ) : detailError ? (
            <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-800">{detailError}</div>
          ) : detail ? (
            <div className="mt-1 space-y-4">
              <div className="flex flex-wrap items-center gap-1.5">
                <OrderStatusBadge status={detail.status} />
                <OrderMethodBadge method={detail.pricingMethod} />
                {detail.bnplRequested ? <OrderBnplChip /> : null}
              </div>

              {/* کارت مشتری با قفل آدرس/شماره — بیلد 015 */}
              <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-brand-slate-light/40 p-3.5 text-[12.5px]">
                <span className="font-bold text-slate-600">مشتری</span>
                <span className="text-left font-extrabold text-brand-navy">{detail.customerName ?? "—"}</span>
                <span className="font-bold text-slate-600">شغل</span>
                <span className="text-left font-extrabold text-brand-navy">{detail.tradeLabel}</span>
                <span className="flex items-center gap-1 font-bold text-slate-600">
                  <MapPin className="size-3.5" aria-hidden="true" />
                  آدرس
                </span>
                <span className="flex items-center gap-1 text-left font-extrabold text-amber-700">
                  <Lock className="size-3.5 shrink-0" aria-hidden="true" />
                  پس از پرداخت امانی باز می‌شود
                </span>
                <span className="flex items-center gap-1 font-bold text-slate-600">
                  <Smartphone className="size-3.5" aria-hidden="true" />
                  شماره تماس
                </span>
                <span className="flex items-center gap-1 text-left font-extrabold text-amber-700">
                  <Lock className="size-3.5 shrink-0" aria-hidden="true" />
                  پس از پرداخت امانی باز می‌شود
                </span>
                {detail.estimatedAmount != null ? (
                  <>
                    <span className="font-bold text-slate-600">مبلغ تخمینی</span>
                    <span className="text-left font-extrabold text-brand-teal-dark">{formatToman(detail.estimatedAmount)}</span>
                  </>
                ) : null}
                {detail.depositAmount != null ? (
                  <>
                    <span className="font-bold text-slate-600">بیعانه بازدید</span>
                    <span className="text-left font-extrabold text-brand-teal-dark">{formatToman(detail.depositAmount)}</span>
                  </>
                ) : null}
                <span className="font-bold text-slate-600">تاریخ ثبت</span>
                <span className="text-left font-extrabold text-brand-navy">{formatJalaliDateTime(detail.createdAt)}</span>
              </div>

              {detail.payload ? (
                <section className="space-y-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
                  <h3 className="text-[13px] font-black text-brand-navy">جزئیات درخواست</h3>
                  <OrderPayloadDetails payload={detail.payload} />
                </section>
              ) : null}

              <section className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
                <h3 className="text-[13px] font-black text-brand-navy">تاریخچه وضعیت</h3>
                <OrderTimeline events={detail.timeline} />
              </section>

              <p className="rounded-xl bg-slate-50 p-3 text-[11.5px] leading-6 text-slate-500">{detail.paymentPendingNotice}</p>

              {detail.canAccept || detail.canReject ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleAccept(detail.id, detail.orderNumber)}
                    className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl bg-emerald-500 text-[13.5px] font-black text-white transition-colors hover:bg-emerald-600 disabled:opacity-60"
                  >
                    {actionBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="size-4" aria-hidden="true" />}
                    قبول سفارش
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => setRejectTarget(detail)}
                    className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-white text-[13.5px] font-extrabold text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-60"
                  >
                    <Ban className="size-4" aria-hidden="true" />
                    رد
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* مودال رد سفارش */}
      <Dialog open={rejectTarget != null} onOpenChange={(open) => (!open ? setRejectTarget(null) : undefined)}>
        <DialogContent className="max-w-md rounded-3xl p-5 sm:p-6" dir="rtl">
          <DialogHeader className="space-y-1 text-right">
            <DialogTitle className="text-base font-black text-brand-navy">رد سفارش</DialogTitle>
            <DialogDescription className="text-[12px] text-slate-500">
              سفارش <span dir="ltr" className="font-extrabold">{rejectTarget?.orderNumber}</span> رد شود؟ وضعیت برای مشتری «لغو‌شده با دلیل» دیده می‌شود.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-1 space-y-3">
            <div>
              <Label htmlFor="reject-reason" className="text-[13px] font-bold text-slate-600">دلیل رد (اختیاری)</Label>
              <textarea
                id="reject-reason"
                rows={3}
                value={rejectReason}
                onChange={(event) => setRejectReason(event.target.value.slice(0, 300))}
                placeholder="مثلاً: در آن بازه زمانی توان انجام ندارم"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-3.5 text-[13px] outline-none focus:border-brand-teal"
              />
            </div>
            <p className="rounded-xl bg-slate-50 p-3 text-[11.5px] leading-6 text-slate-500">
              بازگرداندن سفارش به صف سایر نصاب‌ها و «پیشنهاد قیمت جایگزین» در بیلد 016 اضافه می‌شود.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="flex min-h-[44px] flex-1 items-center justify-center rounded-2xl border border-slate-200 bg-white text-[13px] font-extrabold text-slate-600"
              >
                بازگشت
              </button>
              <button
                type="button"
                disabled={rejectBusy}
                onClick={() => void handleReject()}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-rose-500 text-[13px] font-black text-white disabled:opacity-60"
              >
                {rejectBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Ban className="size-4" aria-hidden="true" />}
                تأیید رد
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
