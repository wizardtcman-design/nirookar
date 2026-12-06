"use client";

import { Ban, Eye, History, Inbox, Loader2, PackageOpen, Plus, RefreshCw, Smartphone, UserRound } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { formatJalaliDate } from "@shared/membership";
import { toPersianDigits } from "@shared/installer-catalog";
import {
  ESCROW_CONTACT_LOCK_CUSTOMER_FA,
  ESCROW_DEPOSIT_UNLOCK_FA,
  ESCROW_TRANSPARENCY_FA,
  formatApprovalCountdownFA,
  PAYMENT_KIND_FA,
  PRICE_PROPOSAL_STATUS_BADGE_CLASS,
  PRICE_PROPOSAL_STATUS_FA,
  PROPOSAL_ACCEPT_NEXT_STEP_FA,
  shopPriorityCustomerHintFA,
  type PaymentIntentKind,
  type PriceProposalStatus,
} from "@shared/order-core";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  formatToman,
  OrderBnplChip,
  OrderEscrowBadge,
  OrderMethodBadge,
  OrderPayloadDetails,
  OrderStatusBadge,
  OrderTimeline,
  PaymentStatusBadge,
  formatJalaliDateTime,
} from "@/components/nirookar/orders/order-bits";
import { OrderWizardModal } from "@/components/nirookar/orders/order-wizard-modal";
import { PostCompletionActions } from "@/components/nirookar/ratings/post-completion-actions";
import { escrowApi } from "@/services/escrow-api";
import { ordersApi } from "@/services/orders-api";
import { navigateToSandboxPayment, navigateToWarranty, sandboxRedirectToHash } from "@/lib/navigation";
import type {
  CancelPreviewData,
  CustomerOrderCardData,
  CustomerOrderDetailData,
  CustomerProposalData,
  OrderCardData,
  SupplementaryInvoiceData,
} from "@/types/orders";
import { cn } from "@/lib/utils";

/**
 * تب «سفارش‌های من» پنل مشتری — بیلد 015 + 016 + بیلد 017 (پرداخت امانی).
 *
 * دو زبانه «فعال» و «تاریخی»؛ هر کارت: شماره سفارش، شغل، نصاب، مبلغ، Badge وضعیت،
 * Badge امانی، برچسب اقساط و Badge «📬 X پیشنهاد» + دکمه «💰 پرداخت امانی»
 * روی سفارش پذیرفته‌شده بدون پرداخت.
 *
 * جزئیات سفارش (بیلد ۰۱۷):
 *  - کارت تماس نصاب: قفل تا پرداخت امانی، شماره سبز پس از آن؛
 *  - مرحله تأیید با شمارش معکوس زنده، تأیید مشتری و فرم اعتراض؛
 *  - گالری عکس قبل/بعد + کارت گارانتی با لینک گواهی عمومی؛
 *  - فاکتورهای متمم (تأیید/رد) + «🧾 رسیدهای پرداخت» سندباکس؛
 *  - لغو با پیش‌نمایش شفاف تسویه امانی (پیام دقیق سرور).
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

  const [detail, setDetail] = useState<CustomerOrderDetailData | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [cancelTarget, setCancelTarget] = useState<OrderCardData | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelPreview, setCancelPreview] = useState<CancelPreviewData | null>(null);
  const [proposalBusyId, setProposalBusyId] = useState<string | null>(null);

  /* ── بیلد 017 — پرداخت امانی ── */
  const [payTarget, setPayTarget] = useState<OrderCardData | null>(null);
  const [payAmount, setPayAmount] = useState<number | null>(null);
  const [payResolving, setPayResolving] = useState(false);
  const [payBusy, setPayBusy] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  /* ── بیلد 017 — تأیید/اعتراض ── */
  const [approveBusy, setApproveBusy] = useState(false);
  const [objectionFormOpen, setObjectionFormOpen] = useState(false);
  const [objectionReason, setObjectionReason] = useState("");
  const [objectionBusy, setObjectionBusy] = useState(false);
  const [decideInvoiceBusyId, setDecideInvoiceBusyId] = useState<string | null>(null);

  /* تیک ثانیه‌ای برای شمارش معکوس تأیید زنده */
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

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

  /* ── بیلد 017 — پرداخت امانی: تعیین مبلغ با روش قیمت‌گذاری ── */
  async function openEscrowPay(order: OrderCardData) {
    setPayTarget(order);
    setPayError(null);
    setPayAmount(null);
    if (order.pricingMethod === "IN_PERSON_VISIT") {
      setPayAmount(order.depositAmount);
      return;
    }
    if (order.pricingMethod === "CALCULATOR") {
      setPayAmount(order.estimatedAmount);
      return;
    }
    /* PHOTO_VISIT — مبلغ از پیشنهاد پذیرفته‌شده جزئیات سفارش می‌آید */
    setPayResolving(true);
    try {
      const detailData = await ordersApi.getMine(order.id);
      const accepted = detailData.proposals.find((proposal) => proposal.status === "ACCEPTED");
      setPayAmount(accepted?.amount ?? order.estimatedAmount ?? null);
    } catch (error) {
      setPayError(error instanceof Error ? error.message : "خطا در خواندن مبلغ پیشنهاد پذیرفته‌شده");
    } finally {
      setPayResolving(false);
    }
  }

  /** تأیید پرداخت امانی → ایجاد نیت پرداخت → ناوبری به درگاه سندباکس */
  async function handleEscrowPay() {
    if (!payTarget) return;
    setPayBusy(true);
    setPayError(null);
    try {
      const result = await escrowApi.createIntent(payTarget.id);
      toast.success(`تراکنش برای سفارش ${result.orderNumber} ایجاد شد — در حال انتقال به درگاه…`);
      setPayTarget(null);
      /* redirectUrl سرور «/payments/sandbox/<id>» است — به hash اپ تبدیل می‌شود */
      const target = sandboxRedirectToHash(result.intent.redirectUrl);
      if (target.startsWith("#/payments/sandbox/")) {
        window.location.hash = target;
      } else {
        navigateToSandboxPayment(result.intent.id);
      }
    } catch (error) {
      setPayError(error instanceof Error ? error.message : "خطا در ایجاد تراکنش");
    } finally {
      setPayBusy(false);
    }
  }

  /* ── بیلد 017 — تأیید کار و اعتراض ── */
  async function handleApprove() {
    if (!detail) return;
    setApproveBusy(true);
    try {
      await escrowApi.approveOrder(detail.id);
      toast.success("✅ کار تأیید شد — تسویه امانی انجام شد و گارانتی صادر می‌شود.");
      await reloadDetail(detail.id);
      void load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در تأیید کار");
    } finally {
      setApproveBusy(false);
    }
  }

  async function handleObjection() {
    if (!detail) return;
    if (objectionReason.trim().length < 10) {
      toast.error("شرح اعتراض باید حداقل ۱۰ کاراکتر باشد.");
      return;
    }
    setObjectionBusy(true);
    try {
      await escrowApi.objectToOrder(detail.id, objectionReason.trim());
      toast.warning("⚠️ اعتراض شما ثبت شد — تا داوری ادمین تسویه متوقف است.");
      setObjectionFormOpen(false);
      setObjectionReason("");
      await reloadDetail(detail.id);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در ثبت اعتراض");
    } finally {
      setObjectionBusy(false);
    }
  }

  /* ── بیلد 017 — پاسخ به فاکتور متمم ── */
  async function handleDecideInvoice(invoice: SupplementaryInvoiceData, decision: "APPROVE" | "REJECT") {
    setDecideInvoiceBusyId(invoice.id);
    try {
      const result = await escrowApi.decideSupplementaryInvoice(invoice.id, decision);
      if (decision === "APPROVE" && result.paymentIntent) {
        toast.info("فاکتور تأیید شد — در حال انتقال به درگاه پرداخت متمم…");
        window.location.hash = sandboxRedirectToHash(result.paymentIntent.redirectUrl);
        return;
      }
      toast.success(decision === "APPROVE" ? "فاکتور متمم تأیید شد" : "فاکتور متمم رد شد — داوری ادمین در بیلد 024");
      if (detail) await reloadDetail(detail.id);
      void load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در پاسخ به فاکتور متمم");
    } finally {
      setDecideInvoiceBusyId(null);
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

  /* ── بیلد 017 — لغو با پیش‌نمایش شفاف تسویه امانی ── */
  function openCancel(order: OrderCardData) {
    setCancelTarget(order);
    setCancelPreview(null);
    setCancelReason("");
    /* پیش‌نمایش فقط وقتی امانی ممکن است گرفته شده باشد (پس از پذیرش نصاب) */
    if (order.status !== "AWAITING_INSTALLER") {
      escrowApi
        .cancelPreview(order.id)
        .then((result) => setCancelPreview(result.preview))
        .catch(() => setCancelPreview(null));
    }
  }

  async function handleCancel() {
    if (!cancelTarget) return;
    setCancelBusy(true);
    try {
      await ordersApi.cancelMine(cancelTarget.id, cancelReason.trim() || "لغو توسط مشتری");
      const settlementText = cancelPreview
        ? cancelPreview.settlement === "FULL_REFUND"
          ? `مبلغ ${formatToman(cancelPreview.refundToCustomer)} به‌طور کامل به کیف پول شما بازگشت.`
          : cancelPreview.settlement === "PARTIALLY_FORFEITED"
            ? `مبلغ ${formatToman(cancelPreview.refundToCustomer)} بازگشت و ${formatToman(cancelPreview.platformShare + cancelPreview.installerShare)} بین پلتفرم و نصاب تقسیم شد.`
            : "تسویه امانی انجام شد."
        : "تسویه امانی انجام شد.";
      toast.success(`سفارش ${cancelTarget.orderNumber} لغو شد — ${settlementText}`);
      setCancelTarget(null);
      setCancelReason("");
      setCancelPreview(null);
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
                    {order.serviceKind === "TRANSPORT" ? "🚚 سفر حمل وانت بار" : order.tradeLabel}
                  </p>
                  <p className="text-[12px] text-slate-500">
                    {order.serviceKind === "TRANSPORT"
                      ? `وانت بار: ${order.installerName ?? (order.status === "AWAITING_INSTALLER" ? "در انتظار پیشنهاد وانت بارها" : "—")}`
                      : `نصاب: ${order.installerName ?? (order.status === "AWAITING_INSTALLER" ? "در انتظار پیشنهاد نصاب‌ها" : "—")}`}
                  </p>
                  <p className="text-[12px] text-slate-500">{formatJalaliDateTime(order.createdAt)}</p>
                  {order.scheduledSlotLabel ? (
                    <p className="text-[11.5px] font-bold text-teal-700">📅 شیفت: {order.scheduledSlotLabel}</p>
                  ) : null}
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <OrderStatusBadge status={order.status} />
                  <OrderEscrowBadge status={order.escrowStatus} />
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
                  {/* بیلد 027 — رسید قابل چاپ سفارش حمل/خدمت (S8) */}
                  {order.escrowStatus === "HELD" || order.escrowStatus === "RELEASED" ? (
                    <a
                      href={`/receipt/order/${order.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[12px] font-extrabold text-slate-600 transition-colors hover:border-slate-300"
                    >
                      🧾 رسید
                    </a>
                  ) : null}
                  {/* بیلد 017 — دکمه برجسته پرداخت امانی روی سفارش پذیرفته‌شده */}
                  {order.status === "INSTALLER_ACCEPTED" && order.escrowStatus === "NONE" ? (
                    <button
                      type="button"
                      onClick={() => void openEscrowPay(order)}
                      className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-[12px] font-black text-white transition-colors hover:bg-emerald-600"
                    >
                      💰 پرداخت امانی
                    </button>
                  ) : null}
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
                      onClick={() => openCancel(order)}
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
                <OrderEscrowBadge status={detail.escrowStatus} />
                <OrderMethodBadge method={detail.pricingMethod} />
                {detail.bnplRequested ? <OrderBnplChip /> : null}
              </div>

              {/* خط راهنمای قانون ۲ ساعته — بیلد 016 */}
              {detail.status === "AWAITING_INSTALLER" ? (
                <p className="flex items-start gap-2 rounded-2xl border border-teal-200 bg-teal-50 p-3.5 text-[11.5px] font-bold leading-6 text-teal-800">
                  ⏱️ {shopPriorityCustomerHintFA(detail.referredShopName, 120)}
                </p>
              ) : null}

              {/* ── دکمه پرداخت امانی در جزئیات — بیلد 017 ── */}
              {detail.status === "INSTALLER_ACCEPTED" && detail.escrowStatus === "NONE" ? (
                <div className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
                  <p className="text-[12.5px] font-black text-emerald-800">
                    🔒 پرداخت امانی این سفارش هنوز انجام نشده — آدرس و شماره تماس نصاب پس از پرداخت باز می‌شود و کار شروع می‌شود.
                  </p>
                  <button
                    type="button"
                    onClick={() => void openEscrowPay(detail)}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 text-[13.5px] font-black text-white transition-colors hover:bg-emerald-600"
                  >
                    💰 پرداخت امانی
                  </button>
                </div>
              ) : null}

              {/* ── کارت تماس نصاب — قفل/باز بر اساس پرداخت امانی (بیلد 017) ── */}
              {detail.installerName ? (
                detail.escrowUnlocked && detail.installerPhone && /^[0-9+۰-۹]/.test(detail.installerPhone) ? (
                  <div className="space-y-1.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                    <p className="flex items-center gap-2 text-[13px] font-black text-emerald-800">
                      <Smartphone className="size-4" aria-hidden="true" />
                      شماره تماس نصاب
                    </p>
                    <p dir="ltr" className="text-right text-[15px] font-black text-brand-navy">{detail.installerPhone}</p>
                    <p className="text-[11px] leading-5 text-emerald-700">
                      هماهنگی زمان و جزئیات کار مستقیماً با نصاب است — برای سفارش‌های بازدید حضوری، آدرس شما در جزئیات درخواست ثبت شده است.
                    </p>
                  </div>
                ) : (
                  <p className="flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-[11.5px] font-bold leading-6 text-amber-800">
                    {ESCROW_CONTACT_LOCK_CUSTOMER_FA} — با پرداخت امانی باز می‌شود.
                  </p>
                )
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
                  <OrderPayloadDetails payload={detail.payload} escrowUnlocked={detail.escrowUnlocked} />
                </section>
              ) : null}

              {/* ── مرحله تأیید مشتری با شمارش معکوس زنده — بیلد 017 ── */}
              <CustomerApprovalSection
                detail={detail}
                nowTick={nowTick}
                approveBusy={approveBusy}
                objectionFormOpen={objectionFormOpen}
                objectionReason={objectionReason}
                objectionBusy={objectionBusy}
                onApprove={() => void handleApprove()}
                onOpenObjection={() => setObjectionFormOpen(true)}
                onCloseObjection={() => setObjectionFormOpen(false)}
                onObjectionReasonChange={setObjectionReason}
                onSubmitObjection={() => void handleObjection()}
              />

              {/* ── امتیاز و شکایت پس از تکمیل — بیلد 025 ── */}
              {detail.status === "COMPLETED" && detail.escrowStatus === "RELEASED" ? (
                <PostCompletionActions
                  orderId={detail.id}
                  orderNumber={detail.orderNumber}
                  orderType="SERVICE"
                  onChanged={() => void load()}
                />
              ) : null}

              {/* ── گالری عکس قبل/بعد — بیلد 017 ── */}
              <PhotosGallery extras={detail.escrowExtras} />

              {/* ── کارت گارانتی نصب — بیلد 017 ── */}
              {detail.escrowExtras.warranty ? (
                <WarrantyCard
                  warranty={detail.escrowExtras.warranty}
                />
              ) : null}

              {/* ── فاکتورهای متمم — بیلد 017 ── */}
              {detail.supplementaryInvoices.length > 0 ? (
                <section className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm" aria-label="فاکتورهای متمم">
                  <h3 className="text-[13px] font-black text-brand-navy">📝 فاکتورهای متمم نصاب</h3>
                  {detail.supplementaryInvoices.map((invoice) => (
                    <SupplementaryInvoiceRow
                      key={invoice.id}
                      invoice={invoice}
                      busy={decideInvoiceBusyId === invoice.id}
                      onDecide={(decision) => void handleDecideInvoice(invoice, decision)}
                    />
                  ))}
                </section>
              ) : null}

              {/* ── 🧾 رسیدهای پرداخت سندباکس — بیلد 017 ── */}
              <section className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm" aria-label="رسیدهای پرداخت">
                <h3 className="text-[13px] font-black text-brand-navy">🧾 رسیدهای پرداخت</h3>
                {detail.payments.length === 0 ? (
                  <p className="rounded-xl bg-slate-50 p-3 text-[11.5px] leading-6 text-slate-500">
                    هنوز پرداختی برای این سفارش ثبت نشده است — پس از پرداخت امانی، رسید سندباکس اینجا نمایش داده می‌شود.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {detail.payments.map((payment) => (
                      <li key={payment.id} className="rounded-xl border border-slate-100 bg-brand-slate-light/30 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[12px] font-black text-brand-navy">
                            {PAYMENT_KIND_FA[payment.kind as PaymentIntentKind] ?? payment.kindLabel ?? payment.kind}
                          </span>
                          <PaymentStatusBadge status={payment.status} />
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                          <span className="font-extrabold text-brand-navy">{payment.amount.toLocaleString("fa-IR")} تومان</span>
                          {payment.refId ? (
                            <span>refId: <span dir="ltr" className="font-bold text-brand-navy">{payment.refId}</span></span>
                          ) : null}
                          {payment.cardMask ? <span dir="ltr">{payment.cardMask}</span> : null}
                          <span>{formatJalaliDateTime(payment.capturedAt ?? payment.createdAt)}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
                <h3 className="text-[13px] font-black text-brand-navy">تاریخچه وضعیت</h3>
                <OrderTimeline events={detail.timeline} />
              </section>

              <p className="rounded-xl bg-slate-50 p-3 text-[11.5px] leading-6 text-slate-500">{detail.paymentPendingNotice}</p>

              {detail.canCancel ? (
                <button
                  type="button"
                  onClick={() => openCancel(detail)}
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

      {/* مودال لغو سفارش — با پیش‌نمایش شفاف تسویه امانی (بیلد 017) */}
      <Dialog open={cancelTarget != null} onOpenChange={(open) => (!open ? setCancelTarget(null) : undefined)}>
        <DialogContent className="max-w-md rounded-3xl p-5 sm:p-6" dir="rtl">
          <DialogHeader className="space-y-1 text-right">
            <DialogTitle className="text-base font-black text-brand-navy">لغو سفارش</DialogTitle>
            <DialogDescription className="text-[12px] text-slate-500">
              سفارش <span dir="ltr" className="font-extrabold">{cancelTarget?.orderNumber}</span> — لغو تا قبل از شروع کار ممکن است؛ تسویه امانی خودکار انجام می‌شود.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-1 space-y-3">
            {/* پیش‌نمایش شفاف — پیام دقیق سرور + تقسیم مبلغ */}
            {cancelTarget?.status !== "AWAITING_INSTALLER" ? (
              cancelPreview ? (
                <div className="space-y-2 rounded-2xl border border-teal-200 bg-teal-50 p-3.5">
                  <p className="text-[12px] font-bold leading-6 text-teal-900">{cancelPreview.message}</p>
                  {cancelPreview.amountCaptured > 0 ? (
                    <div className="grid grid-cols-2 gap-1.5 text-[11.5px]">
                      <span className="font-bold text-teal-800">مبلغ در امانی</span>
                      <span className="text-left font-extrabold text-brand-navy">{formatToman(cancelPreview.amountCaptured)}</span>
                      <span className="font-bold text-teal-800">بازگشت به شما</span>
                      <span className="text-left font-extrabold text-emerald-700">{formatToman(cancelPreview.refundToCustomer)}</span>
                      <span className="font-bold text-teal-800">سهم پلتفرم</span>
                      <span className="text-left font-extrabold text-slate-600">{formatToman(cancelPreview.platformShare)}</span>
                      <span className="font-bold text-teal-800">سهم نصاب</span>
                      <span className="text-left font-extrabold text-slate-600">{formatToman(cancelPreview.installerShare)}</span>
                    </div>
                  ) : null}
                </div>
              ) : (
                <p className="rounded-xl bg-slate-50 p-3 text-[11.5px] text-slate-500">در حال محاسبه پیش‌نمایش تسویه…</p>
              )
            ) : (
              <p className="rounded-xl bg-slate-50 p-3 text-[11.5px] leading-6 text-slate-500">
                این سفارش هنوز پرداخت امانی ندارد — بدون هزینه لغو می‌شود.
              </p>
            )}
            <div>
              <Label htmlFor="cancel-reason" className="text-[13px] font-bold text-slate-600">دلیل لغو</Label>
              <textarea
                id="cancel-reason"
                rows={3}
                value={cancelReason}
                onChange={(event) => setCancelReason(event.target.value.slice(0, 300))}
                placeholder="مثلاً: با تغییر برنامه، زمان دیگری سفارش می‌دهم"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-3.5 text-[13px] outline-none focus:border-brand-teal"
              />
            </div>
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

      {/* ── مودال تأیید پرداخت امانی — بیلد 017 (شفافیت قبل از ورود به درگاه) ── */}
      <Dialog open={payTarget != null} onOpenChange={(open) => (!open ? setPayTarget(null) : undefined)}>
        <DialogContent className="max-w-md rounded-3xl p-5 sm:p-6" dir="rtl">
          <DialogHeader className="space-y-1 text-right">
            <DialogTitle className="text-base font-black text-brand-navy">💰 پرداخت امانی</DialogTitle>
            <DialogDescription className="text-[12px] text-slate-500">
              سفارش <span dir="ltr" className="font-extrabold">{payTarget?.orderNumber}</span> — مبلغ به حساب امانی نیروکار واریز می‌شود.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-1 space-y-3">
            {payResolving ? (
              <p className="flex items-center justify-center gap-2 rounded-xl bg-slate-50 p-4 text-[12px] text-slate-500">
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                در حال تعیین مبلغ از پیشنهاد پذیرفته‌شده…
              </p>
            ) : (
              <div className="flex items-center justify-between rounded-2xl bg-brand-slate-light/60 px-4 py-3">
                <span className="text-[12.5px] font-bold text-slate-600">مبلغ پرداخت امانی</span>
                <span className="text-[15px] font-black text-brand-navy">{payAmount != null ? formatToman(payAmount) : "—"}</span>
              </div>
            )}
            <p className="flex items-start gap-2 rounded-xl border border-teal-200 bg-teal-50 p-3.5 text-[11.5px] font-bold leading-6 text-teal-800">
              {ESCROW_TRANSPARENCY_FA}
            </p>
            {payTarget?.pricingMethod === "IN_PERSON_VISIT" ? (
              <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-[11.5px] font-bold leading-6 text-emerald-800">
                {ESCROW_DEPOSIT_UNLOCK_FA}
              </p>
            ) : null}
            {payError ? (
              <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[12px] font-bold text-rose-800">{payError}</p>
            ) : null}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="flex min-h-[44px] flex-1 items-center justify-center rounded-2xl border border-slate-200 bg-white text-[13px] font-extrabold text-slate-600"
              >
                بازگشت
              </button>
              <button
                type="button"
                disabled={payBusy || payResolving || payAmount == null}
                onClick={() => void handleEscrowPay()}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-emerald-500 text-[13px] font-black text-white disabled:opacity-60"
              >
                {payBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <span aria-hidden="true">💳</span>}
                رفتن به درگاه پرداخت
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

/* ═══════════ بیلد 017 — اجزای پرداخت امانی پنل مشتری ═══════════ */

/** مرحله تأیید مشتری — شمارش معکوس زنده، تأیید/اعتراض و چیپ اعتراض باز */
function CustomerApprovalSection({
  detail,
  nowTick,
  approveBusy,
  objectionFormOpen,
  objectionReason,
  objectionBusy,
  onApprove,
  onOpenObjection,
  onCloseObjection,
  onObjectionReasonChange,
  onSubmitObjection,
}: {
  detail: CustomerOrderDetailData;
  nowTick: number;
  approveBusy: boolean;
  objectionFormOpen: boolean;
  objectionReason: string;
  objectionBusy: boolean;
  onApprove: () => void;
  onOpenObjection: () => void;
  onCloseObjection: () => void;
  onObjectionReasonChange: (value: string) => void;
  onSubmitObjection: () => void;
}) {
  const extras = detail.escrowExtras;
  const hasOpenObjection = detail.objections.some((objection) => objection.status === "OPEN");
  const countdown = formatApprovalCountdownFA(extras.customerApprovalDeadline, nowTick);
  const isAwaiting = detail.status === "AWAITING_CUSTOMER_APPROVAL" && Boolean(extras.customerApprovalDeadline);
  const approved = Boolean(extras.customerApprovedAt || extras.autoApprovedAt);

  if (!isAwaiting && !approved && !hasOpenObjection) return null;

  return (
    <section
      className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm"
      aria-label="مرحله تأیید کار"
    >
      <h3 className="text-[13px] font-black text-brand-navy">✅ تأیید کار و تسویه امانی</h3>

      {/* تأییدشده */}
      {approved ? (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-[12.5px] font-black text-emerald-800">
          ✅ تأیید شد
          {extras.autoApprovedAt && !extras.customerApprovedAt
            ? ` — تأیید خودکار در پایان مهلت (${formatJalaliDate(extras.autoApprovedAt)})`
            : ""}
          {" "}— مبلغ امانی تسویه شد.
        </p>
      ) : null}

      {/* چیپ اعتراض باز */}
      {hasOpenObjection ? (
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-[12px] font-extrabold text-amber-800">
          ⚠️ اعتراض شما ثبت شد — تا داوری ادمین تسویه متوقف است
        </p>
      ) : null}

      {/* در انتظار تأیید */}
      {isAwaiting && !approved ? (
        <div className="space-y-3">
          <p className="flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 p-3.5 text-[12.5px] font-black text-teal-800" dir="ltr">
            ⏳ تأیید خودکار در {countdown ?? "—"}
          </p>
          <p className="text-[11.5px] leading-6 text-slate-500">
            اگر تا پایان مهلت پاسخ ندهید، کار به‌صورت خودکار تأیید و مبلغ امانی تسویه می‌شود.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={approveBusy}
              onClick={onApprove}
              className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl bg-emerald-500 text-[13px] font-black text-white transition-colors hover:bg-emerald-600 disabled:opacity-60"
            >
              {approveBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              ✅ کار را تأیید می‌کنم
            </button>
            {!objectionFormOpen ? (
              <button
                type="button"
                onClick={onOpenObjection}
                className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl border border-amber-300 bg-white text-[13px] font-extrabold text-amber-700 transition-colors hover:bg-amber-50"
              >
                ⚠️ اعتراض دارم
              </button>
            ) : null}
          </div>

          {/* فرم اعتراض — حداقل ۱۰ کاراکتر */}
          {objectionFormOpen ? (
            <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
              <Label htmlFor="objection-reason" className="text-[12.5px] font-bold text-amber-900">
                شرح اعتراض (حداقل ۱۰ کاراکتر)
              </Label>
              <textarea
                id="objection-reason"
                rows={3}
                value={objectionReason}
                onChange={(event) => onObjectionReasonChange(event.target.value.slice(0, 500))}
                placeholder="مثلاً: نور مخفی طبق توافق نصب نشده است"
                className="w-full rounded-xl border border-slate-200 bg-white p-3 text-[12.5px] outline-none focus:border-brand-teal"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onCloseObjection}
                  className="flex min-h-[40px] flex-1 items-center justify-center rounded-xl border border-slate-200 bg-white text-[12px] font-extrabold text-slate-600"
                >
                  انصراف
                </button>
                <button
                  type="button"
                  disabled={objectionBusy || objectionReason.trim().length < 10}
                  onClick={onSubmitObjection}
                  className="flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 text-[12px] font-black text-white disabled:opacity-60"
                >
                  {objectionBusy ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : null}
                  ثبت اعتراض
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

/** گالری عکس قبل/بعد — دو ستون با تاریخ شمسی آپلود */
function PhotosGallery({ extras }: { extras: CustomerOrderDetailData["escrowExtras"] }) {
  const before = extras.photosBefore ?? [];
  const after = extras.photosAfter ?? [];

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm" aria-label="عکس‌های قبل و بعد از کار">
      <h3 className="text-[13px] font-black text-brand-navy">📸 مستندسازی قبل و بعد از کار</h3>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <p className="text-[11.5px] font-extrabold text-slate-600">
            📸 قبل از کار ({toPersianDigits(before.length)})
          </p>
          {before.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-3 text-[11px] text-slate-400">هنوز عکسی ثبت نشده</p>
          ) : (
            <div className="space-y-1.5">
              {before.map((photo, index) => (
                <img
                  key={`before-${index}`}
                  src={photo}
                  alt={`عکس قبل از کار ${toPersianDigits(index + 1)}`}
                  className="h-28 w-full rounded-xl border border-slate-200 object-cover"
                  loading="lazy"
                />
              ))}
            </div>
          )}
        </div>
        <div className="space-y-2">
          <p className="text-[11.5px] font-extrabold text-slate-600">
            🖼️ پس از کار ({toPersianDigits(after.length)})
          </p>
          {after.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-3 text-[11px] text-slate-400">هنوز عکسی ثبت نشده</p>
          ) : (
            <div className="space-y-1.5">
              {after.map((photo, index) => (
                <img
                  key={`after-${index}`}
                  src={photo}
                  alt={`عکس پس از کار ${toPersianDigits(index + 1)}`}
                  className="h-28 w-full rounded-xl border border-slate-200 object-cover"
                  loading="lazy"
                />
              ))}
            </div>
          )}
        </div>
      </div>
      {extras.photosBeforeUploadedAt || extras.photosAfterUploadedAt ? (
        <p className="text-[10.5px] text-slate-400">
          آخرین آپلود عکس‌های قبل: {extras.photosBeforeUploadedAt ? formatJalaliDate(extras.photosBeforeUploadedAt) : "—"}
          {" — "}
          آخرین آپلود عکس‌های پس از کار: {extras.photosAfterUploadedAt ? formatJalaliDate(extras.photosAfterUploadedAt) : "—"}
        </p>
      ) : null}
    </section>
  );
}

/** کارت گارانتی نصب — با لینک گواهی عمومی و کپی لینک */
function WarrantyCard({ warranty }: { warranty: NonNullable<CustomerOrderDetailData["escrowExtras"]["warranty"]> }) {
  const expiry = new Date(new Date(warranty.issuedAt).getTime() + warranty.months * 30 * 86_400_000);

  async function handleCopy() {
    try {
      const link = `${window.location.origin}/#/warranty/${encodeURIComponent(warranty.serial)}`;
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link);
      } else {
        const helper = document.createElement("textarea");
        helper.value = link;
        document.body.appendChild(helper);
        helper.select();
        document.execCommand("copy");
        helper.remove();
      }
      toast.success("لینک گواهی گارانتی کپی شد");
    } catch {
      toast.error("کپی لینک ممکن نشد");
    }
  }

  return (
    <section className="space-y-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4" aria-label="گواهی گارانتی نصب">
      <h3 className="text-[13px] font-black text-emerald-800">🛡️ گواهی گارانتی نصب</h3>
      <div className="grid grid-cols-2 gap-2 text-[12.5px]">
        <span className="font-bold text-emerald-700">سریال</span>
        <span dir="ltr" className="text-left font-mono font-extrabold text-brand-navy">{warranty.serial}</span>
        <span className="font-bold text-emerald-700">مدت</span>
        <span className="text-left font-extrabold text-brand-navy">{toPersianDigits(warranty.months)} ماه</span>
        <span className="font-bold text-emerald-700">تاریخ صدور</span>
        <span className="text-left font-extrabold text-brand-navy">{formatJalaliDate(warranty.issuedAt)}</span>
        <span className="font-bold text-emerald-700">اعتبار تا</span>
        <span className="text-left font-extrabold text-emerald-800">{formatJalaliDate(expiry)}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => navigateToWarranty(warranty.serial)}
          className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 text-[12px] font-black text-white transition-colors hover:bg-emerald-600"
        >
          مشاهده گواهی
        </button>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-white text-[12px] font-extrabold text-emerald-700 transition-colors hover:bg-emerald-50"
        >
          📋 کپی لینک گواهی
        </button>
      </div>
    </section>
  );
}

/** ردیف فاکتور متمم مشتری — تأیید/پرداخت یا رد */
function SupplementaryInvoiceRow({
  invoice,
  busy,
  onDecide,
}: {
  invoice: SupplementaryInvoiceData;
  busy: boolean;
  onDecide: (decision: "APPROVE" | "REJECT") => void;
}) {
  const pending = invoice.status === "PENDING";
  const statusLabel =
    invoice.status === "PENDING"
      ? "در انتظار پاسخ شما"
      : invoice.status === "APPROVED"
        ? "تأییدشده"
        : invoice.status === "REJECTED"
          ? "ردشده"
          : invoice.status;
  const statusClass = pending
    ? "border-amber-200 bg-amber-50 text-amber-700"
    : invoice.status === "APPROVED"
      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
      : "border-rose-200 bg-rose-50 text-rose-700";

  return (
    <article className="space-y-2 rounded-xl border border-slate-100 bg-brand-slate-light/30 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[12.5px] font-black text-brand-navy">{invoice.amount.toLocaleString("fa-IR")} تومان</span>
        <span className={cn("inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-extrabold", statusClass)}>
          {statusLabel}
        </span>
      </div>
      <p className="text-[12px] leading-6 text-slate-600">{invoice.reason}</p>
      <p className="text-[10.5px] text-slate-400">ثبت: {formatJalaliDateTime(invoice.createdAt)}</p>
      {pending ? (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => onDecide("APPROVE")}
            className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 text-[12px] font-black text-white transition-colors hover:bg-emerald-600 disabled:opacity-60"
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : null}
            ✅ تأیید و پرداخت
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onDecide("REJECT")}
            className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3.5 text-[12px] font-extrabold text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-60"
          >
            ❌ رد کردن
          </button>
        </div>
      ) : null}
    </article>
  );
}
