"use client";

import { Ban, Eye, History, Inbox, Loader2, PackageOpen, Plus, RefreshCw, UserRound } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { toPersianDigits } from "@shared/installer-catalog";
import {
  PRICE_PROPOSAL_STATUS_BADGE_CLASS,
  PRICE_PROPOSAL_STATUS_FA,
  PROPOSAL_ACCEPT_NEXT_STEP_FA,
  shopPriorityCustomerHintFA,
  type PriceProposalStatus,
} from "@shared/order-core";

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
import type { CustomerOrderCardData, CustomerProposalData, OrderCardData, OrderDetailData } from "@/types/orders";
import { cn } from "@/lib/utils";

/**
 * تب «سفارش‌های من» پنل مشتری — بیلد 015 + بیلد 016 (گام ۶، دستور مالک).
 *
 * دو زبانه «فعال» و «تاریخی»؛ هر کارت: شماره سفارش، شغل، نصاب، مبلغ، Badge وضعیت،
 * برچسب اقساط و Badge «📬 X پیشنهاد».
 *
 * جزئیات سفارش (بیلد ۰۱۶):
 *  - «📬 پیشنهادهای دریافتی» با شاخص‌های اعتبار نصاب (ستاره/روزشمار عضویت/
 *    خوش‌قولی/رضایت/کیفیت + برچسب «🏪 نصاب منتخب فروشگاه») و انتخاب/رد پیشنهاد؛
 *  - خط راهنمای قانون ۲ ساعته فروشگاه معرف؛
 *  - تایم‌لاین زنده از OrderEvent.
 */

interface CustomerOrdersTabProps {
  refreshSignal?: number;
  onOpenWizard: () => void;
}

export function CustomerOrdersTab({ refreshSignal = 0, onOpenWizard }: CustomerOrdersTabProps) {
  const [subTab, setSubTab] = useState<"active" | "history">("active");
  const [active, setActive] = useState<CustomerOrderCardData[]>([]);
  const [history, setHistory] = useState<OrderCardData[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [detail, setDetail] = useState<(OrderDetailData & { proposals: CustomerProposalData[]; proposalsActiveCount: number }) | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [cancelTarget, setCancelTarget] = useState<OrderCardData | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelBusy, setCancelBusy] = useState(false);
  const [proposalBusyId, setProposalBusyId] = useState<string | null>(null);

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

  async function reloadDetail(orderId: string) {
    try {
      setDetail(await ordersApi.getMine(orderId));
    } catch {
      /* جزئیات قبلی نمایش داده می‌شود */
    }
  }

  async function handleAcceptProposal(proposal: CustomerProposalData) {
    setProposalBusyId(proposal.id);
    try {
      const message = await ordersApi.acceptProposal(proposal.id);
      toast.success(message || `پیشنهاد ${proposal.installerName ?? ""} پذیرفته شد. ${PROPOSAL_ACCEPT_NEXT_STEP_FA}`);
      await reloadDetail(proposal.orderId);
      void load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در پذیرش پیشنهاد");
    } finally {
      setProposalBusyId(null);
    }
  }

  async function handleRejectProposal(proposal: CustomerProposalData) {
    setProposalBusyId(proposal.id);
    try {
      await ordersApi.rejectProposal(proposal.id);
      toast.info("پیشنهاد رد شد — سایر پیشنهادها پابرجا هستند.");
      await reloadDetail(proposal.orderId);
      void load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در رد پیشنهاد");
    } finally {
      setProposalBusyId(null);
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
                    نصاب: {order.installerName ?? (order.status === "AWAITING_INSTALLER" ? "در انتظار پیشنهاد نصاب‌ها" : "—")}
                  </p>
                  <p className="text-[12px] text-slate-500">{formatJalaliDateTime(order.createdAt)}</p>
                  {order.scheduledSlotLabel ? (
                    <p className="text-[11.5px] font-bold text-teal-700">📅 شیفت: {order.scheduledSlotLabel}</p>
                  ) : null}
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <OrderStatusBadge status={order.status} />
                  <OrderMethodBadge method={order.pricingMethod} />
                  {order.bnplRequested ? <OrderBnplChip /> : null}
                  {subTab === "active" && (order as CustomerOrderCardData).pendingProposalCount > 0 ? (
                    <span className="inline-flex items-center rounded-full border border-brand-teal/40 bg-brand-teal-light px-2.5 py-1 text-[11px] font-extrabold text-brand-teal-dark">
                      📬 {toPersianDigits((order as CustomerOrderCardData).pendingProposalCount)} پیشنهاد
                    </span>
                  ) : null}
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
            <DialogDescription className="text-[12px] text-slate-500">پیگیری زنده وضعیت، پیشنهادها و جزئیات قیمت‌گذاری</DialogDescription>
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

              {/* خط راهنمای قانون ۲ ساعته — بیلد 016 */}
              {detail.status === "AWAITING_INSTALLER" ? (
                <p className="flex items-start gap-2 rounded-2xl border border-teal-200 bg-teal-50 p-3.5 text-[11.5px] font-bold leading-6 text-teal-800">
                  ⏱️ {shopPriorityCustomerHintFA(detail.referredShopName, 120)}
                </p>
              ) : null}

              <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-brand-slate-light/40 p-3.5 text-[12.5px]">
                <span className="font-bold text-slate-600">شغل</span>
                <span className="text-left font-extrabold text-brand-navy">{detail.tradeLabel}</span>
                <span className="font-bold text-slate-600">نصاب</span>
                <span className="text-left font-extrabold text-brand-navy">{detail.installerName ?? "در انتظار انتخاب"}</span>
                {detail.referredShopName ? (
                  <>
                    <span className="font-bold text-slate-600">فروشگاه مرتبط</span>
                    <span className="text-left font-extrabold text-teal-700">🏪 {detail.referredShopName}</span>
                  </>
                ) : null}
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
                {detail.scheduledSlotLabel ? (
                  <>
                    <span className="font-bold text-slate-600">شیفت زمان‌بندی</span>
                    <span className="text-left font-extrabold text-brand-navy">📅 {detail.scheduledSlotLabel}</span>
                  </>
                ) : null}
                <span className="font-bold text-slate-600">تاریخ ثبت</span>
                <span className="text-left font-extrabold text-brand-navy">{formatJalaliDateTime(detail.createdAt)}</span>
              </div>

              {/* ── 📬 پیشنهادهای دریافتی — بیلد 016 ── */}
              {detail.proposals.length > 0 ? (
                <section className="space-y-2.5" aria-label="پیشنهادهای دریافتی">
                  <h3 className="flex items-center gap-2 text-[13px] font-black text-brand-navy">
                    <span className="flex items-center gap-1.5">
                      📬 پیشنهادهای دریافتی ({toPersianDigits(detail.proposalsActiveCount)} فعال از {toPersianDigits(detail.proposals.length)})
                    </span>
                  </h3>
                  {detail.proposals.map((proposal) => (
                    <ProposalCard
                      key={proposal.id}
                      proposal={proposal}
                      isAccepted={proposal.status === "ACCEPTED"}
                      canDecide={proposal.status === "PENDING" && detail.status === "AWAITING_INSTALLER"}
                      busy={proposalBusyId === proposal.id}
                      onAccept={() => void handleAcceptProposal(proposal)}
                      onReject={() => void handleRejectProposal(proposal)}
                      onViewProfile={proposal.installerProfileId ? () => {
                        setDetail(null);
                        window.location.hash = `#/installer/${proposal.installerProfileId}`;
                      } : undefined}
                    />
                  ))}
                </section>
              ) : detail.pricingMethod === "PHOTO_VISIT" && detail.status === "AWAITING_INSTALLER" ? (
                <p className="rounded-2xl border border-dashed border-slate-300 bg-brand-slate-light/40 p-4 text-center text-[12px] leading-6 text-slate-500">
                  هنوز پیشنهادی دریافت نکرده‌اید — نصاب‌های شغل موردنظر پس از دیدن عکس‌های شما قیمت می‌دهند.
                </p>
              ) : null}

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
              پس از پذیرش نصاب، لغو از این مسیر ممکن نیست؛ قواعد لغو با پرداخت امانی در بیلد 017 فعال می‌شود.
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

/** کارت پیشنهاد قیمت مشتری — با شاخص‌های اعتبار نصاب (بدون داده تماسی) */
function ProposalCard({
  proposal,
  isAccepted,
  canDecide,
  busy,
  onAccept,
  onReject,
  onViewProfile,
}: {
  proposal: CustomerProposalData;
  isAccepted: boolean;
  canDecide: boolean;
  busy: boolean;
  onAccept: () => void;
  onReject: () => void;
  onViewProfile?: () => void;
}) {
  const statusKey = (proposal.status as PriceProposalStatus) ?? "PENDING";
  return (
    <article
      className={cn(
        "space-y-2.5 rounded-2xl border p-4 shadow-sm",
        isAccepted ? "border-emerald-300 bg-emerald-50/60" : "border-slate-200/80 bg-white",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <p className="flex flex-wrap items-center gap-1.5 text-[13px] font-black text-brand-navy">
            <UserRound className="size-3.5 text-brand-teal" aria-hidden="true" />
            {proposal.installerName ?? "نصاب"}
            {proposal.affiliatedShopName ? (
              <span className="inline-flex items-center rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-[10px] font-extrabold text-teal-700">
                🏪 نصاب منتخب {proposal.affiliatedShopName}
              </span>
            ) : null}
          </p>
          <p className="text-[11.5px] text-slate-500">
            ⭐ {proposal.rating != null ? toPersianDigits(proposal.rating.toFixed(1)) : "—"}
            {proposal.ratingCount != null ? ` (${toPersianDigits(proposal.ratingCount)} نظر)` : ""}
            {proposal.membershipDays != null ? ` — عضو نیروکار از ${toPersianDigits(proposal.membershipDays)} روز پیش` : ""}
          </p>
        </div>
        <span className={cn("inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-extrabold", PRICE_PROPOSAL_STATUS_BADGE_CLASS[statusKey])}>
          {PRICE_PROPOSAL_STATUS_FA[statusKey] ?? proposal.status}
        </span>
      </div>

      {/* شاخص‌های خوش‌قولی/رضایت/کیفیت — بیلد 013 */}
      <div className="flex flex-wrap gap-1.5">
        {proposal.punctualityScore != null ? <TrustChip label="خوش‌قولی" value={proposal.punctualityScore} /> : null}
        {proposal.satisfactionScore != null ? <TrustChip label="رضایت" value={proposal.satisfactionScore} /> : null}
        {proposal.qualityScore != null ? <TrustChip label="کیفیت" value={proposal.qualityScore} /> : null}
        {proposal.completedJobs != null && proposal.completedJobs > 0 ? (
          <span className="inline-flex items-center rounded-full border border-slate-200 bg-brand-slate-light/50 px-2.5 py-1 text-[10.5px] font-extrabold text-slate-600">
            {toPersianDigits(proposal.completedJobs)} کار موفق
          </span>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-100 bg-brand-slate-light/30 p-3 text-[12.5px]">
        <span className="font-bold text-slate-600">مبلغ پیشنهادی</span>
        <span className="text-left font-black text-brand-teal-dark">{formatToman(proposal.amount)}</span>
        {proposal.estimatedDurationMinutes != null ? (
          <>
            <span className="font-bold text-slate-600">مدت تخمینی</span>
            <span className="text-left font-extrabold text-brand-navy">حدود {toPersianDigits(Math.round(proposal.estimatedDurationMinutes / 60))} ساعت</span>
          </>
        ) : null}
        {proposal.slotLabel ? (
          <>
            <span className="font-bold text-slate-600">شیفت پیشنهادی</span>
            <span className="text-left font-extrabold text-brand-navy">📅 {proposal.slotLabel}</span>
          </>
        ) : null}
        <span className="font-bold text-slate-600">اعتبار تا</span>
        <span className="text-left font-extrabold text-brand-navy">{formatJalaliDateTime(proposal.expiresAt)}</span>
      </div>

      {proposal.introMessage ? (
        <p className="rounded-xl bg-slate-50 p-3 text-[12px] leading-6 text-slate-600">{proposal.introMessage}</p>
      ) : null}

      {isAccepted ? (
        <p className="rounded-xl bg-emerald-100 p-3 text-[12px] font-bold leading-6 text-emerald-800">
          ✅ این پیشنهاد پذیرفته شد. {PROPOSAL_ACCEPT_NEXT_STEP_FA}
        </p>
      ) : canDecide ? (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onAccept}
            className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-emerald-500 text-[13px] font-black text-white transition-colors hover:bg-emerald-600 disabled:opacity-60"
          >
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <span aria-hidden="true">✅</span>}
            انتخاب این پیشنهاد
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onReject}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-rose-200 bg-white px-3.5 text-[12.5px] font-extrabold text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-60"
          >
            <Ban className="size-3.5" aria-hidden="true" />
            رد کردن
          </button>
          {onViewProfile ? (
            <button
              type="button"
              onClick={onViewProfile}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-brand-teal/40 bg-brand-teal-light/60 px-3.5 text-[12.5px] font-extrabold text-brand-teal-dark transition-colors hover:bg-brand-teal-light"
            >
              <Eye className="size-3.5" aria-hidden="true" />
              مشاهده پروفایل کامل
            </button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

/** چیپ شاخص اعتبار — رنگ بر اساس آستانه‌های موتور رتبه‌بندی */
function TrustChip({ label, value }: { label: string; value: number }) {
  const tone =
    value >= 85
      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
      : value >= 70
        ? "border-teal-200 bg-teal-50 text-teal-700"
        : value >= 50
          ? "border-amber-200 bg-amber-50 text-amber-700"
          : "border-rose-200 bg-rose-50 text-rose-700";
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2.5 py-1 text-[10.5px] font-extrabold", tone)}>
      {label}: {toPersianDigits(value)}٪
    </span>
  );
}

/** دکمه ورود ویزارد برای استفاده بیرونی */
export function NewOrderHint() {
  return (
    <p className="flex items-center gap-1.5 text-[11.5px] text-slate-400">
      <Plus className="size-3.5" aria-hidden="true" />
      ثبت سفارش از پروفایل عمومی نصاب یا دکمه «سفارش جدید» انجام می‌شود.
    </p>
  );
}
