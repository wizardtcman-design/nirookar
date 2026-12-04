"use client";

import { Ban, Eye, History, Inbox, Loader2, PackageOpen, Plus, RefreshCw, Target } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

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
import { OrderWizardModal } from "@/components/nirookar/orders/order-wizard-modal";
import { ordersApi } from "@/services/orders-api";
import type { OrderCardData, OrderDetailData } from "@/types/orders";
import { cn } from "@/lib/utils";

/**
 * تب «سفارش‌های من» پنل مشتری — بیلد 015 (گام ۵، دستور مالک).
 *
 * دو زبانه «فعال» و «تاریخی»؛ هر کارت: شماره سفارش، شغل، نصاب، مبلغ تخمینی،
 * Badge وضعیت و برچسب اقساط؛ دکمه‌های «مشاهده جزئیات» و «لغو سفارش» (فقط تا
 * قبل از پذیرش نصاب). جزئیات شامل پاسخ متناسب با روش قیمت‌گذاری + تایم‌لاین.
 * ورود ثبت سفارش جدید: دکمه «+ سفارش جدید» (ویزارد سه روش) یا از پروفایل عمومی نصاب.
 */

interface CustomerOrdersTabProps {
  /** عدد تغییر یافته برای ری‌لود خودکار پس از ثبت سفارش در ویزارد خارجی */
  refreshSignal?: number;
  /** باز کردن ویزارد از داخل این تب */
  onOpenWizard: () => void;
}

export function CustomerOrdersTab({ refreshSignal = 0, onOpenWizard }: CustomerOrdersTabProps) {
  const [subTab, setSubTab] = useState<"active" | "history">("active");
  const [active, setActive] = useState<OrderCardData[]>([]);
  const [history, setHistory] = useState<OrderCardData[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [detail, setDetail] = useState<OrderDetailData | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [cancelTarget, setCancelTarget] = useState<OrderCardData | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelBusy, setCancelBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await ordersApi.listMine();
      setActive(result.active);
      setHistory(result.history);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "خطا در دریافت سفارش‌ها");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshSignal]);

  async function openDetail(order: OrderCardData) {
    setDetail(null);
    setDetailError(null);
    setDetailLoading(true);
    try {
      setDetail(await ordersApi.getMine(order.id));
    } catch (error) {
      setDetailError(error instanceof Error ? error.message : "خطا در دریافت جزئیات سفارش");
    } finally {
      setDetailLoading(false);
    }
  }

  async function handleCancel() {
    if (!cancelTarget) return;
    setCancelBusy(true);
    try {
      await ordersApi.cancelMine(cancelTarget.id, cancelReason.trim() || "لغو توسط مشتری");
      toast.success(`سفارش ${cancelTarget.orderNumber} لغو شد`);
      setCancelTarget(null);
      setCancelReason("");
      setDetail(null);
      void load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در لغو سفارش");
    } finally {
      setCancelBusy(false);
    }
  }

  const list = subTab === "active" ? active : history;

  return (
    <section aria-label="سفارش‌های من" className="space-y-3">
      {/* هدر با دکمه ثبت سفارش جدید */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="h-6 w-1.5 rounded-full bg-brand-teal" />
          <h2 className="text-lg font-black text-brand-navy">سفارش‌های من</h2>
        </div>
        <button
          type="button"
          onClick={onOpenWizard}
          className="flex min-h-[44px] items-center gap-1.5 rounded-2xl bg-brand-teal px-4 text-[13px] font-black text-white transition-colors hover:bg-brand-teal-dark"
        >
          <Plus className="size-4" aria-hidden="true" />
          سفارش جدید
        </button>
      </div>

      {/* زیرتب فعال/تاریخی */}
      <div role="tablist" aria-label="زبانه‌های سفارش‌ها" className="flex gap-2">
        {([
          { key: "active", label: "فعال", icon: Inbox, count: active.length },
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
                "flex min-h-[40px] items-center gap-1.5 rounded-full border px-4 text-[12.5px] font-extrabold transition-colors",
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

      {/* محتوا */}
      {loading ? (
        <div aria-busy="true" aria-label="در حال دریافت سفارش‌ها" className="flex h-40 items-center justify-center rounded-3xl border border-slate-200/80 bg-white">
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
          <PackageOpen className="mx-auto size-10 text-slate-300" aria-hidden="true" />
          <p className="mt-3 text-sm font-black text-brand-navy">
            {subTab === "active" ? "سفارش فعالی ندارید" : "سفارش تاریخی ندارید"}
          </p>
          <p className="mt-1.5 text-[12px] leading-6 text-slate-500">
            {subTab === "active"
              ? "از پروفایل عمومی نصاب در ویترین یا دکمه «سفارش جدید» با سه روش قیمت‌گذاری سفارش ثبت کنید."
              : "سفارش‌های انجام‌شده یا لغو‌شده اینجا بایگانی می‌شوند."}
          </p>
          {subTab === "active" ? (
            <button
              type="button"
              onClick={onOpenWizard}
              className="mx-auto mt-3 flex min-h-[44px] items-center gap-2 rounded-2xl border border-brand-teal/40 bg-brand-teal-light/60 px-5 text-[13px] font-extrabold text-brand-teal-dark transition-colors hover:bg-brand-teal-light"
            >
              <Plus className="size-4" aria-hidden="true" />
              ثبت سفارش جدید
            </button>
          ) : null}
        </div>
      ) : (
        <div className="space-y-2.5">
          {list.map((order) => (
            <article
              key={order.id}
              className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm transition-colors hover:border-brand-teal/30"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <p className="flex items-center gap-2 text-[13.5px] font-black text-brand-navy">
                    <span dir="ltr" className="text-[12px] text-brand-teal-dark">{order.orderNumber}</span>
                    {order.tradeLabel}
                  </p>
                  <p className="text-[12px] text-slate-500">
                    نصاب: {order.installerName ?? (order.status === "AWAITING_INSTALLER" ? "در انتظار پذیرش نصاب" : "—")}
                  </p>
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
                  {order.estimatedAmount != null ? `تخمین: ${formatToman(order.estimatedAmount)}` : order.depositAmount != null ? `بیعانه: ${formatToman(order.depositAmount)}` : "مبلغ پس از قیمت‌دهی نصاب"}
                </p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void openDetail(order)}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-brand-teal/40 bg-brand-teal-light/60 px-3.5 text-[12px] font-extrabold text-brand-teal-dark transition-colors hover:bg-brand-teal-light"
                  >
                    <Eye className="size-3.5" aria-hidden="true" />
                    مشاهده جزئیات
                  </button>
                  {order.canCancel ? (
                    <button
                      type="button"
                      onClick={() => setCancelTarget(order)}
                      className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3.5 text-[12px] font-extrabold text-rose-600 transition-colors hover:bg-rose-50"
                    >
                      <Ban className="size-3.5" aria-hidden="true" />
                      لغو سفارش
                    </button>
                  ) : null}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* مودال جزئیات سفارش */}
      <Dialog open={detailLoading || detail != null || detailError != null} onOpenChange={(open) => (!open ? (setDetail(null), setDetailError(null)) : undefined)}>
        <DialogContent className="max-h-[88dvh] max-w-lg overflow-y-auto rounded-3xl p-5 sm:p-6" dir="rtl">
          <DialogHeader className="space-y-1 text-right">
            <DialogTitle className="text-lg font-black text-brand-navy">
              جزئیات سفارش <span dir="ltr" className="text-brand-teal-dark">{detail?.orderNumber ?? "…"}</span>
            </DialogTitle>
            <DialogDescription className="text-[12px] text-slate-500">پیگیری زنده وضعیت و جزئیات قیمت‌گذاری</DialogDescription>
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

              <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-brand-slate-light/40 p-3.5 text-[12.5px]">
                <span className="font-bold text-slate-600">شغل</span>
                <span className="text-left font-extrabold text-brand-navy">{detail.tradeLabel}</span>
                <span className="font-bold text-slate-600">نصاب</span>
                <span className="text-left font-extrabold text-brand-navy">{detail.installerName ?? "در انتظار پذیرش"}</span>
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
                  <h3 className="text-[13px] font-black text-brand-navy">جزئیات قیمت‌گذاری</h3>
                  <OrderPayloadDetails payload={detail.payload} />
                </section>
              ) : null}

              <section className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
                <h3 className="text-[13px] font-black text-brand-navy">تاریخچه وضعیت</h3>
                <OrderTimeline events={detail.timeline} />
              </section>

              <p className="rounded-xl bg-slate-50 p-3 text-[11.5px] leading-6 text-slate-500">{detail.paymentPendingNotice}</p>

              {detail.canCancel ? (
                <button
                  type="button"
                  onClick={() => setCancelTarget(detail)}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-white px-4 text-[13px] font-extrabold text-rose-600 transition-colors hover:bg-rose-50"
                >
                  <Ban className="size-4" aria-hidden="true" />
                  لغو سفارش
                </button>
              ) : null}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* مودال لغو سفارش */}
      <Dialog open={cancelTarget != null} onOpenChange={(open) => (!open ? setCancelTarget(null) : undefined)}>
        <DialogContent className="max-w-md rounded-3xl p-5 sm:p-6" dir="rtl">
          <DialogHeader className="space-y-1 text-right">
            <DialogTitle className="text-base font-black text-brand-navy">لغو سفارش</DialogTitle>
            <DialogDescription className="text-[12px] text-slate-500">
              سفارش <span dir="ltr" className="font-extrabold">{cancelTarget?.orderNumber}</span> — لغو فقط تا قبل از پذیرش نصاب ممکن است.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-1 space-y-3">
            <div>
              <Label htmlFor="cancel-reason" className="text-[13px] font-bold text-slate-600">دلیل لغو (اختیاری)</Label>
              <textarea
                id="cancel-reason"
                rows={3}
                value={cancelReason}
                onChange={(event) => setCancelReason(event.target.value.slice(0, 300))}
                placeholder="مثلاً: با تغییر برنامه، زمان دیگری سفارش می‌دهم"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-3.5 text-[13px] outline-none focus:border-brand-teal"
              />
            </div>
            <p className="rounded-xl bg-slate-50 p-3 text-[11.5px] leading-6 text-slate-500">
              پس از پذیرش نصاب، لغو از این مسیر ممکن نیست؛ قواعد لغو با پرداخت امانی در بیلد 016 فعال می‌شود.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="flex min-h-[44px] flex-1 items-center justify-center rounded-2xl border border-slate-200 bg-white text-[13px] font-extrabold text-slate-600"
              >
                بازگشت
              </button>
              <button
                type="button"
                disabled={cancelBusy}
                onClick={() => void handleCancel()}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-rose-500 text-[13px] font-black text-white disabled:opacity-60"
              >
                {cancelBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Ban className="size-4" aria-hidden="true" />}
                تأیید لغو
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}

/** دکمه ورود ویزارد برای استفاده بیرونی — Target آیکون مشترک سفارش */
export function NewOrderHint() {
  return (
    <p className="flex items-center gap-1.5 text-[11.5px] text-slate-400">
      <Target className="size-3.5" aria-hidden="true" />
      ثبت سفارش از پروفایل عمومی نصاب یا دکمه «سفارش جدید» انجام می‌شود.
    </p>
  );
}
