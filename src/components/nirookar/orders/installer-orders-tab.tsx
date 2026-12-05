"use client";

import { AlertTriangle, Ban, CheckCircle2, ClipboardList, Eye, History, Inbox, Loader2, Lock, MapPin, Navigation, Phone, RefreshCw, Send, Smartphone, Target, Trash2, Undo2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import {
  ESCROW_CONTACT_LOCK_INSTALLER_FA,
  ORDER_016_PROJECTION_FA,
  ORDER_ESCROW_STATUS_FA,
  ORDER_PRIORITY_BADGE_CLASS,
  ORDER_PRIORITY_FA,
  NO_SLOT_WARNING_FA,
  PHOTOS_AFTER_REQUIRED_FA,
  PHOTOS_BEFORE_REQUIRED_FA,
  ORDER_PHOTOS_MAX,
  PRICE_PROPOSAL_STATUS_BADGE_CLASS,
  PRICE_PROPOSAL_STATUS_FA,
  slotLabelFA,
} from "@shared/order-core";
import { checkContactInfo } from "@shared/contact-guard";
import { toPersianDigits } from "@shared/installer-catalog";
import { compressImageTo200KB } from "@shared/image-compressor";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  formatToman,
  OrderBnplChip,
  OrderEscrowBadge,
  OrderMethodBadge,
  OrderPayloadDetails,
  OrderStatusBadge,
  OrderTimeline,
  formatJalaliDateTime,
} from "@/components/nirookar/orders/order-bits";
import { escrowApi } from "@/services/escrow-api";
import { ordersApi } from "@/services/orders-api";
import type {
  AvailabilitySlotData,
  InstallerAwaitingOrderData,
  InstallerOrderDetailData,
  OrderCardData,
} from "@/types/orders";
import { cn } from "@/lib/utils";

/**
 * کارتابل نصاب — بیلد 016 (گام ۶، دستور مالک).
 *
 * زبانه‌ها: «در انتظار پذیرش» (با قانون ۲ ساعته اولویت فروشگاه و فیلترهای
 * همه/مخصوص فروشگاه من/با عکس بازدید تصویری)، «در جریان»، «تاریخی».
 *
 * بیلد 016:
 *  - سفارش بازدید تصویری → «📝 ارسال پیشنهاد قیمت» (مبلغ + مدت + شیفت الزامی +
 *    پیام معرفی با فیلتر شماره/آیدی) و امکان پس گرفتن تا انتخاب مشتری؛
 *  - سفارش ماشین‌حساب/حضوری → قبول مستقیم با انتخاب شیفت آزاد الزامی؛
 *  - Badge اولویت: 🎯 فیروزه‌ای برای نصاب وابسته، 🌐 سبز برای سفارش آزادشده.
 */

type InboxTab = "awaiting" | "ongoing" | "history";
type CartableFilter = "all" | "shop" | "photo";

interface InstallerOrdersTabProps {
  myTradesHint?: string[];
}

export function InstallerOrdersTab({ myTradesHint }: InstallerOrdersTabProps) {
  const [subTab, setSubTab] = useState<InboxTab>("awaiting");
  const [filter, setFilter] = useState<CartableFilter>("all");
  const [awaiting, setAwaiting] = useState<InstallerAwaitingOrderData[]>([]);
  const [ongoing, setOngoing] = useState<OrderCardData[]>([]);
  const [history, setHistory] = useState<OrderCardData[]>([]);
  const [myTrades, setMyTrades] = useState<string[]>(myTradesHint ?? []);
  const [myShopName, setMyShopName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [detail, setDetail] = useState<(InstallerOrderDetailData & { canAccept: boolean; canReject: boolean }) | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const [rejectTarget, setRejectTarget] = useState<InstallerAwaitingOrderData | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectBusy, setRejectBusy] = useState(false);

  /* قبول با شیفت — مودال انتخاب شیفت آزاد */
  const [acceptTarget, setAcceptTarget] = useState<InstallerAwaitingOrderData | null>(null);
  const [acceptSlots, setAcceptSlots] = useState<AvailabilitySlotData[]>([]);
  const [acceptSlotId, setAcceptSlotId] = useState<string>("");
  const [acceptBusy, setAcceptBusy] = useState(false);

  /* مودال پیشنهاد قیمت */
  const [proposalTarget, setProposalTarget] = useState<InstallerAwaitingOrderData | null>(null);
  const [proposalAmount, setProposalAmount] = useState("");
  const [proposalHours, setProposalHours] = useState("");
  const [proposalSlotId, setProposalSlotId] = useState("");
  const [proposalMessage, setProposalMessage] = useState("");
  const [proposalSlots, setProposalSlots] = useState<AvailabilitySlotData[]>([]);
  const [proposalBusy, setProposalBusy] = useState(false);

  /* ── بیلد 017 — عکس‌های قبل/بعد کار و شروع/پایان ── */
  const [beforeModal, setBeforeModal] = useState<InstallerOrderDetailData | null>(null);
  const [beforePhotos, setBeforePhotos] = useState<string[]>([]);
  const [beforeBusy, setBeforeBusy] = useState(false);
  const [afterModal, setAfterModal] = useState<InstallerOrderDetailData | null>(null);
  const [afterPhotos, setAfterPhotos] = useState<string[]>([]);
  const [afterNote, setAfterNote] = useState("");
  const [afterBusy, setAfterBusy] = useState(false);

  /* ── بیلد 017 — فاکتور متمم ── */
  const [invoiceModal, setInvoiceModal] = useState<InstallerOrderDetailData | null>(null);
  const [invoiceAmount, setInvoiceAmount] = useState("");
  const [invoiceReason, setInvoiceReason] = useState("");
  const [invoiceEvidence, setInvoiceEvidence] = useState<string | null>(null);
  const [invoiceBusy, setInvoiceBusy] = useState(false);

  /* ── بیلد 017 — لغو توسط نصاب (بازگشت کامل به مشتری) ── */
  const [installerCancelTarget, setInstallerCancelTarget] = useState<InstallerOrderDetailData | null>(null);
  const [installerCancelReason, setInstallerCancelReason] = useState("");
  const [installerCancelBusy, setInstallerCancelBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await ordersApi.listInstaller(filter);
      setAwaiting(result.awaiting);
      setOngoing(result.ongoing);
      setHistory(result.history);
      setMyTrades(result.myTrades);
      setMyShopName(result.myShop?.shopName ?? null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "خطا در دریافت کارتابل سفارش‌ها");
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function openDetail(order: InstallerAwaitingOrderData) {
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

  /* ── قبول با شیفت ── */
  function openAccept(order: InstallerAwaitingOrderData) {
    setAcceptTarget(order);
    setAcceptSlotId("");
    setAcceptSlots([]);
    /* شیفت‌های آزاد از جزئیات سفارش */
    ordersApi
      .getInstallerOrder(order.id)
      .then((result) => {
        setAcceptSlots(result.freeSlots);
        if (result.freeSlots.length === 0) {
          toast.warning(NO_SLOT_WARNING_FA);
        }
      })
      .catch((error: unknown) => toast.error(error instanceof Error ? error.message : "خطا در دریافت شیفت‌ها"));
  }

  async function handleAccept() {
    if (!acceptTarget) return;
    if (!acceptSlotId) {
      toast.error("یک شیفت آزاد انتخاب کنید — بدون شیفت نمی‌توانید سفارش را قبول کنید.");
      return;
    }
    setAcceptBusy(true);
    try {
      await ordersApi.acceptOrder(acceptTarget.id, acceptSlotId);
      toast.success(`سفارش ${acceptTarget.orderNumber} پذیرفته و زمان‌بندی شد`);
      setAcceptTarget(null);
      setDetail(null);
      void load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در پذیرش سفارش");
    } finally {
      setAcceptBusy(false);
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

  /* ── پیشنهاد قیمت ── */
  function openProposal(order: InstallerAwaitingOrderData) {
    setProposalTarget(order);
    setProposalAmount("");
    setProposalHours("");
    setProposalSlotId("");
    setProposalMessage("");
    setProposalSlots([]);
    ordersApi
      .getInstallerOrder(order.id)
      .then((result) => {
        setProposalSlots(result.freeSlots);
        if (result.freeSlots.length === 0) {
          toast.warning(NO_SLOT_WARNING_FA);
        }
      })
      .catch((error: unknown) => toast.error(error instanceof Error ? error.message : "خطا در دریافت شیفت‌ها"));
  }

  const proposalIntroError = useMemo(
    () => (proposalMessage.trim() ? checkContactInfo(proposalMessage).message || null : null),
    [proposalMessage],
  );

  async function handleSubmitProposal() {
    if (!proposalTarget) return;
    const amount = Number(proposalAmount.replace(/[^\d]/g, ""));
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error("مبلغ پیشنهاد را به تومان وارد کنید.");
      return;
    }
    if (!proposalSlotId) {
      toast.error("انتخاب شیفت آزاد از تقویم برای ارسال پیشنهاد الزامی است.");
      return;
    }
    if (proposalIntroError) {
      toast.error(proposalIntroError);
      return;
    }
    setProposalBusy(true);
    try {
      const hours = Number(proposalHours.replace(/[^\d]/g, ""));
      await ordersApi.createProposal(proposalTarget.id, {
        amount,
        estimatedDurationMinutes: Number.isFinite(hours) && hours > 0 ? Math.round(hours * 60) : undefined,
        slotId: proposalSlotId,
        introMessage: proposalMessage.trim() || undefined,
      });
      toast.success("پیشنهاد قیمت شما ثبت شد — تا انتخاب مشتری می‌توانید آن را پس بگیرید.");
      setProposalTarget(null);
      setDetail(null);
      void load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در ثبت پیشنهاد");
    } finally {
      setProposalBusy(false);
    }
  }

  async function handleWithdraw(order: InstallerAwaitingOrderData) {
    if (!order.myProposal) return;
    setActionBusy(true);
    try {
      await ordersApi.withdrawProposal(order.myProposal.id);
      toast.info("پیشنهاد شما پس گرفته شد و شیفت رزروشده آزاد شد.");
      setDetail(null);
      void load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در پس گرفتن پیشنهاد");
    } finally {
      setActionBusy(false);
    }
  }

  /* ── بیلد 017 — شروع کار: عکس‌های قبل از کار الزامی، سپس تغییر وضعیت ── */
  async function handleStartWork() {
    if (!beforeModal) return;
    if (beforePhotos.length < beforeModal.photoRequirements.beforeMin) {
      toast.error(PHOTOS_BEFORE_REQUIRED_FA);
      return;
    }
    setBeforeBusy(true);
    try {
      await escrowApi.uploadPhotosBefore(beforeModal.id, beforePhotos);
      const result = await escrowApi.setOrderStatus(beforeModal.id, "start");
      toast.success("🛠️ کار شروع شد — عکس‌های قبل از کار ثبت و برای مشتری نمایش داده می‌شود.");
      setBeforeModal(null);
      setBeforePhotos([]);
      setDetail(null);
      void load();
      void result;
    } catch (error) {
      /* ۴۲۲ بدون عکس / ۴۰۳ بدون پرداخت امانی — پیام سرور عیناً */
      toast.error(error instanceof Error ? error.message : "خطا در شروع کار");
    } finally {
      setBeforeBusy(false);
    }
  }

  /* ── بیلد 017 — پایان کار: عکس‌های پایان کار الزامی، سپس تغییر وضعیت ── */
  async function handleFinishWork() {
    if (!afterModal) return;
    if (afterPhotos.length < afterModal.photoRequirements.afterMin) {
      toast.error(PHOTOS_AFTER_REQUIRED_FA);
      return;
    }
    setAfterBusy(true);
    try {
      await escrowApi.uploadPhotosAfter(afterModal.id, afterPhotos, afterNote.trim() || undefined);
      await escrowApi.setOrderStatus(afterModal.id, "finish");
      toast.success("🖼️ پایان کار ثبت شد — مهلت تأیید مشتری آغاز شد و تسویه پس از تأیید انجام می‌شود.");
      setAfterModal(null);
      setAfterPhotos([]);
      setAfterNote("");
      setDetail(null);
      void load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در ثبت پایان کار");
    } finally {
      setAfterBusy(false);
    }
  }

  /* ── بیلد 017 — صدور فاکتور متمم ── */
  async function handleCreateInvoice() {
    if (!invoiceModal) return;
    const amount = Number(invoiceAmount.replace(/[^\d]/g, ""));
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error("مبلغ فاکتور متمم را به تومان وارد کنید.");
      return;
    }
    if (invoiceReason.trim().length < 10 || invoiceReason.trim().length > 500) {
      toast.error("دلیل فاکتور متمم باید بین ۱۰ تا ۵۰۰ کاراکتر باشد.");
      return;
    }
    setInvoiceBusy(true);
    try {
      await escrowApi.createSupplementaryInvoice(invoiceModal.id, {
        amount,
        reason: invoiceReason.trim(),
        ...(invoiceEvidence ? { evidencePhotoUrl: invoiceEvidence } : {}),
      });
      toast.success("📝 فاکتور متمم صادر شد — پاسخ مشتری در جزئیات سفارش نمایش داده می‌شود.");
      setInvoiceModal(null);
      setInvoiceAmount("");
      setInvoiceReason("");
      setInvoiceEvidence(null);
      await reloadDetail(invoiceModal.id);
      void load();
    } catch (error) {
      /* ۴۲۲ سقف فاکتور/مبلغ نامعتبر — پیام سرور عیناً */
      toast.error(error instanceof Error ? error.message : "خطا در صدور فاکتور متمم");
    } finally {
      setInvoiceBusy(false);
    }
  }

  /* ── بیلد 017 — لغو توسط نصاب: بازگشت کامل به مشتری سمت سرور ── */
  async function handleInstallerCancel() {
    if (!installerCancelTarget) return;
    setInstallerCancelBusy(true);
    try {
      await escrowApi.cancelByInstaller(installerCancelTarget.id, installerCancelReason.trim() || "لغو توسط نصاب");
      toast.info(`سفارش ${installerCancelTarget.orderNumber} لغو شد — مبلغ امانی به‌طور کامل به مشتری بازگشت داده می‌شود.`);
      setInstallerCancelTarget(null);
      setInstallerCancelReason("");
      setDetail(null);
      void load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در لغو سفارش");
    } finally {
      setInstallerCancelBusy(false);
    }
  }

  async function reloadDetail(orderId: string) {
    try {
      const fresh = await ordersApi.getInstallerOrder(orderId);
      setDetail(fresh);
    } catch {
      /* جزئیات قبلی نمایش داده می‌شود */
    }
  }

  /* زبانه‌های در جریان/تاریخی کارت پایه دارند؛ فیلدهای کارتابل فقط در awaiting هستند */
  const list = (subTab === "awaiting" ? awaiting : subTab === "ongoing" ? ongoing : history) as InstallerAwaitingOrderData[];

  const FILTERS: readonly { key: CartableFilter; label: string }[] = [
    { key: "all", label: "همه سفارش‌ها" },
    { key: "shop", label: myShopName ? `مخصوص فروشگاه من (${myShopName})` : "مخصوص فروشگاه من" },
    { key: "photo", label: "با نمونه‌کار فوری (عکس بازدید)" },
  ];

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

      {/* یادداشت صادقانه بیلد 017 */}
      <p className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-[11.5px] font-bold leading-6 text-amber-800">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        قانون ۲ ساعته، پیشنهاد قیمت و تقویم ظرفیت فعال شد — {ORDER_016_PROJECTION_FA}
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

      {/* فیلترهای کارتابل — فقط زبانه در انتظار پذیرش */}
      {subTab === "awaiting" ? (
        <div role="group" aria-label="فیلتر سفارش‌ها" className="flex flex-wrap gap-2">
          {FILTERS.map((item) => (
            <button
              key={item.key}
              type="button"
              aria-pressed={filter === item.key}
              onClick={() => setFilter(item.key)}
              className={cn(
                "flex min-h-[36px] items-center gap-1.5 rounded-full border px-3.5 text-[11.5px] font-extrabold transition-colors",
                filter === item.key
                  ? "border-brand-teal bg-brand-teal-light text-brand-teal-dark"
                  : "border-slate-200 bg-white text-slate-500 hover:border-brand-teal/40",
              )}
            >
              <Target className="size-3.5" aria-hidden="true" />
              {item.label}
            </button>
          ))}
        </div>
      ) : null}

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
              ? `سفارش‌های اختصاصی شما و سفارش‌های عمومی شغل‌های فعال شما (${toPersianDigits(myTrades.length > 0 ? myTrades.length : 0)} شغل) با قانون ۲ ساعته اینجا ظاهر می‌شوند.`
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
                  {order.scheduledSlotLabel ? (
                    <p className="text-[11.5px] font-bold text-teal-700">📅 شیفت رزروشده: {order.scheduledSlotLabel}</p>
                  ) : null}
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <OrderStatusBadge status={order.status} />
                  <OrderEscrowBadge status={order.escrowStatus} />
                  <OrderMethodBadge method={order.pricingMethod} />
                  {order.bnplRequested ? <OrderBnplChip /> : null}
                  {subTab === "awaiting" && order.priorityStatus === "SHOP_EXCLUSIVE" && order.isFromMyShop ? (
                    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-extrabold", ORDER_PRIORITY_BADGE_CLASS.SHOP_EXCLUSIVE)}>
                      🎯 اولویت فروشگاه{order.priorityTimeLeft ? ` — ${order.priorityTimeLeft}` : ""}
                    </span>
                  ) : null}
                  {subTab === "awaiting" && order.priorityStatus === "CITY_WIDE" && !order.isFromMyShop ? (
                    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-extrabold", ORDER_PRIORITY_BADGE_CLASS.CITY_WIDE)}>
                      🌐 سفارش آزادشده
                    </span>
                  ) : null}
                  {subTab === "awaiting" && order.myProposal ? (
                    <span className={cn("inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-extrabold", PRICE_PROPOSAL_STATUS_BADGE_CLASS.PENDING)}>
                      پیشنهاد شما: {formatToman(order.myProposal.amount)}
                    </span>
                  ) : null}
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                <p className="text-[12.5px] font-extrabold text-brand-navy">
                  {order.estimatedAmount != null ? `تخمین: ${formatToman(order.estimatedAmount)}` : order.depositAmount != null ? `بیعانه: ${formatToman(order.depositAmount)}` : "مبلغ پس از قیمت‌دهی"}
                  {subTab === "awaiting" && order.pendingProposalCount > 0 ? (
                    <span className="mr-2 text-[11.5px] font-bold text-slate-500">
                      📬 {toPersianDigits(order.pendingProposalCount)} پیشنهاد فعال
                    </span>
                  ) : null}
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {subTab === "awaiting" && order.pricingMethod === "PHOTO_VISIT" ? (
                    order.myProposal ? (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void handleWithdraw(order)}
                        className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 text-[12px] font-extrabold text-amber-800 transition-colors hover:bg-amber-100 disabled:opacity-60"
                      >
                        <Undo2 className="size-3.5" aria-hidden="true" />
                        پس گرفتن پیشنهاد
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openProposal(order)}
                        className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-brand-teal/40 bg-brand-teal-light/60 px-3.5 text-[12px] font-extrabold text-brand-teal-dark transition-colors hover:bg-brand-teal-light"
                      >
                        <Send className="size-3.5" aria-hidden="true" />
                        ارسال پیشنهاد قیمت
                      </button>
                    )
                  ) : null}
                  {subTab === "awaiting" && order.pricingMethod !== "PHOTO_VISIT" ? (
                    <button
                      type="button"
                      onClick={() => openAccept(order)}
                      className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-[12px] font-black text-white transition-colors hover:bg-emerald-600"
                    >
                      <CheckCircle2 className="size-3.5" aria-hidden="true" />
                      قبول سفارش
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => void openDetail(order)}
                    className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-[12px] font-extrabold text-slate-600 transition-colors hover:border-brand-teal/40"
                  >
                    <Eye className="size-3.5" aria-hidden="true" />
                    مشاهده جزئیات
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* مودال جزئیات */}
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
                <OrderEscrowBadge status={detail.escrowStatus} />
                <OrderMethodBadge method={detail.pricingMethod} />
                {detail.bnplRequested ? <OrderBnplChip /> : null}
                {detail.priorityStatus === "SHOP_EXCLUSIVE" ? (
                  <span className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-extrabold", ORDER_PRIORITY_BADGE_CLASS.SHOP_EXCLUSIVE)}>
                    🎯 {ORDER_PRIORITY_FA.SHOP_EXCLUSIVE}{detail.priorityTimeLeft ? ` — ${detail.priorityTimeLeft}` : ""}
                  </span>
                ) : null}
                {detail.priorityStatus === "CITY_WIDE" ? (
                  <span className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-extrabold", ORDER_PRIORITY_BADGE_CLASS.CITY_WIDE)}>
                    🌐 {ORDER_PRIORITY_FA.CITY_WIDE}
                  </span>
                ) : null}
              </div>

              {/* کارت مشتری — قفل/باز بر اساس پرداخت امانی (بیلد 017) */}
              {detail.escrowUnlocked && detail.customerPhone && !detail.customerPhone.includes("🔒") ? (
                <div className="space-y-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                  <p className="text-[13px] font-black text-emerald-800">✅ تماس و مسیریابی — باز شده پس از پرداخت امانی</p>
                  <p dir="ltr" className="flex items-center gap-2 text-right text-[15px] font-black text-brand-navy">
                    <Smartphone className="size-4 text-emerald-700" aria-hidden="true" />
                    {detail.customerPhone}
                  </p>
                  {detail.payload?.method === "IN_PERSON_VISIT" && detail.payload.address ? (
                    <p className="flex items-start gap-1.5 text-[12px] leading-6 text-slate-700" dir="auto">
                      <MapPin className="mt-0.5 size-4 shrink-0 text-emerald-700" aria-hidden="true" />
                      {detail.payload.address}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={`tel:${detail.customerPhone}`}
                      className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 text-[12px] font-black text-white transition-colors hover:bg-emerald-600"
                    >
                      <Phone className="size-4" aria-hidden="true" />
                      📞 تماس
                    </a>
                    {detail.payload?.method === "IN_PERSON_VISIT" && detail.payload.address ? (
                      <a
                        href={`https://www.google.com/maps?q=${encodeURIComponent(detail.payload.address)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3.5 text-[12px] font-extrabold text-emerald-700 transition-colors hover:bg-emerald-50"
                      >
                        <Navigation className="size-4" aria-hidden="true" />
                        🗺️ مسیریابی
                      </a>
                    ) : null}
                    {detail.payload?.method === "IN_PERSON_VISIT" && detail.payload.address ? (
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard
                            ?.writeText(detail.payload?.method === "IN_PERSON_VISIT" ? (detail.payload.address ?? "") : "")
                            .then(() => toast.success("📋 کپی آدرس — آدرس مشتری کپی شد"))
                            .catch(() => toast.error("کپی آدرس ممکن نشد"));
                        }}
                        className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-[12px] font-extrabold text-slate-600 transition-colors hover:border-brand-teal/40"
                      >
                        📋 کپی آدرس
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : (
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
                  {detail.referredShopName ? (
                    <>
                      <span className="font-bold text-slate-600">فروشگاه معرف</span>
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
                  <span className="font-bold text-slate-600">تاریخ ثبت</span>
                  <span className="text-left font-extrabold text-brand-navy">{formatJalaliDateTime(detail.createdAt)}</span>
                </div>
              )}
              {!detail.escrowUnlocked && detail.status !== "AWAITING_INSTALLER" ? (
                <p className="flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-[11.5px] font-bold leading-6 text-amber-800">
                  {ESCROW_CONTACT_LOCK_INSTALLER_FA} — پس از پرداخت امانی توسط مشتری، تماس و مسیریابی همین‌جا باز می‌شود.
                </p>
              ) : null}

              {detail.myProposal ? (
                <section className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-4">
                  <h3 className="text-[13px] font-black text-amber-800">پیشنهاد ارسالی شما</h3>
                  <div className="grid grid-cols-2 gap-2 text-[12.5px]">
                    <span className="font-bold text-amber-700">مبلغ</span>
                    <span className="text-left font-extrabold text-amber-900">{formatToman(detail.myProposal.amount)}</span>
                    <span className="font-bold text-amber-700">وضعیت</span>
                    <span className="text-left font-extrabold text-amber-900">{PRICE_PROPOSAL_STATUS_FA[detail.myProposal.status as keyof typeof PRICE_PROPOSAL_STATUS_FA] ?? detail.myProposal.status}</span>
                    <span className="font-bold text-amber-700">اعتبار تا</span>
                    <span className="text-left font-extrabold text-amber-900">{formatJalaliDateTime(detail.myProposal.expiresAt)}</span>
                  </div>
                  {detail.myProposal.introMessage ? (
                    <p className="rounded-xl bg-white p-3 text-[12px] leading-6 text-slate-600">{detail.myProposal.introMessage}</p>
                  ) : null}
                </section>
              ) : null}

              {detail.pendingProposalCount > 0 ? (
                <p className="rounded-xl bg-slate-50 p-3 text-[11.5px] font-bold text-slate-600">
                  📬 {toPersianDigits(detail.pendingProposalCount)} پیشنهاد فعال روی این سفارش (سقف {toPersianDigits(detail.proposalMaxActivePerOrder)})
                </p>
              ) : null}

              {detail.payload ? (
                <section className="space-y-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
                  <h3 className="text-[13px] font-black text-brand-navy">جزئیات درخواست</h3>
                  <OrderPayloadDetails payload={detail.payload} escrowUnlocked={detail.escrowUnlocked} />
                </section>
              ) : null}

              {/* ── خلاصه امانی — بیلد 017 ── */}
              {detail.escrowHold ? (
                <div className="rounded-2xl border border-teal-200 bg-teal-50 p-4 text-[12.5px]">
                  <p className="font-black text-teal-800">
                    🔒 مبلغ در امانی: {formatToman(detail.escrowHold.amountCaptured)}
                    {" — "}
                    سهم شما پس از تأیید: {formatToman(detail.escrowHold.installerShareAmount)}
                  </p>
                  <p className="mt-1 text-[11px] leading-5 text-teal-700">
                    وضعیت امانی: {ORDER_ESCROW_STATUS_FA[detail.escrowStatus]} — تسویه پس از تأیید مشتری یا پایان مهلت خودکار انجام می‌شود.
                  </p>
                </div>
              ) : null}

              {/* ── در انتظار تأیید مشتری — بیلد 017 ── */}
              {detail.status === "AWAITING_CUSTOMER_APPROVAL" ? (
                <p className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-[12px] font-extrabold leading-6 text-amber-800">
                  ⏳ در انتظار تأیید مشتری — تسویه پس از تأیید یا پایان مهلت خودکار
                </p>
              ) : null}

              {/* ── دکمه‌های شروع/پایان کار — بیلد 017 ── */}
              {(detail.status === "INSTALLER_ACCEPTED" || detail.status === "SCHEDULED") && detail.escrowStatus === "HELD" ? (
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={!detail.canStartWork}
                    onClick={() => {
                      setBeforePhotos([]);
                      setBeforeModal(detail);
                    }}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-brand-teal text-[13.5px] font-black text-white transition-colors hover:bg-brand-teal-dark disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    🛠️ شروع کار (با عکس‌های قبل از کار)
                  </button>
                  {!detail.canStartWork && detail.startBlockReason ? (
                    <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11.5px] font-bold leading-6 text-amber-800">
                      {detail.startBlockReason}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {detail.status === "IN_PROGRESS" ? (
                <button
                  type="button"
                  onClick={() => {
                    setAfterPhotos([]);
                    setAfterNote("");
                    setAfterModal(detail);
                  }}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 text-[13.5px] font-black text-white transition-colors hover:bg-emerald-600"
                >
                  🖼️ پایان کار و تحویل به مشتری
                </button>
              ) : null}

              {/* ── فاکتور متمم — صادر و لیست پاسخ‌ها — بیلد 017 ── */}
              {detail.escrowStatus === "HELD" && detail.status !== "CANCELLED" && detail.status !== "COMPLETED" ? (
                <button
                  type="button"
                  onClick={() => {
                    setInvoiceAmount("");
                    setInvoiceReason("");
                    setInvoiceEvidence(null);
                    setInvoiceModal(detail);
                  }}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-slate-300 bg-white text-[13px] font-extrabold text-slate-700 transition-colors hover:border-brand-teal/40 hover:text-brand-teal-dark"
                >
                  📝 صدور فاکتور متمم
                </button>
              ) : null}

              {detail.supplementaryInvoices.length > 0 ? (
                <section className="space-y-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm" aria-label="فاکتورهای متمم">
                  <h3 className="text-[13px] font-black text-brand-navy">📝 فاکتورهای متمم</h3>
                  {detail.supplementaryInvoices.map((invoice) => (
                    <div key={invoice.id} className="rounded-xl border border-slate-100 bg-brand-slate-light/30 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[12px] font-black text-brand-navy">{invoice.amount.toLocaleString("fa-IR")} تومان</span>
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-extrabold",
                            invoice.status === "PENDING"
                              ? "border-amber-200 bg-amber-50 text-amber-700"
                              : invoice.status === "APPROVED"
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : "border-rose-200 bg-rose-50 text-rose-700",
                          )}
                        >
                          {invoice.status === "PENDING"
                            ? "در انتظار پاسخ مشتری"
                            : invoice.status === "APPROVED"
                              ? "تأیید مشتری"
                              : invoice.status === "REJECTED"
                                ? "رد توسط مشتری — داوری ادمین"
                                : invoice.status}
                        </span>
                      </div>
                      <p className="mt-1 text-[11.5px] leading-6 text-slate-600">{invoice.reason}</p>
                    </div>
                  ))}
                </section>
              ) : null}

              {/* ── لغو توسط نصاب — بازگشت کامل به مشتری (بیلد 017) ── */}
              {detail.escrowStatus === "HELD" && detail.status !== "IN_PROGRESS" && detail.status !== "AWAITING_CUSTOMER_APPROVAL" && detail.status !== "COMPLETED" ? (
                <button
                  type="button"
                  onClick={() => {
                    setInstallerCancelReason("");
                    setInstallerCancelTarget(detail);
                  }}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-white text-[13px] font-extrabold text-rose-600 transition-colors hover:bg-rose-50"
                >
                  <Ban className="size-4" aria-hidden="true" />
                  لغو سفارش (بازگشت کامل به مشتری)
                </button>
              ) : null}

              <section className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
                <h3 className="text-[13px] font-black text-brand-navy">تاریخچه وضعیت</h3>
                <OrderTimeline events={detail.timeline} />
              </section>

              <p className="rounded-xl bg-slate-50 p-3 text-[11.5px] leading-6 text-slate-500">{detail.paymentPendingNotice}</p>

              {detail.canPropose ? (
                <button
                  type="button"
                  onClick={() => {
                    const card = awaiting.find((item) => item.id === detail.id);
                    setDetail(null);
                    if (card) openProposal(card);
                  }}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-brand-teal text-[13.5px] font-black text-white transition-colors hover:bg-brand-teal-dark"
                >
                  <Send className="size-4" aria-hidden="true" />
                  ارسال پیشنهاد قیمت
                </button>
              ) : null}

              {detail.canAccept ? (
                <button
                  type="button"
                  onClick={() => {
                    const card = awaiting.find((item) => item.id === detail.id);
                    setDetail(null);
                    if (card) openAccept(card);
                  }}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 text-[13.5px] font-black text-white transition-colors hover:bg-emerald-600"
                >
                  <CheckCircle2 className="size-4" aria-hidden="true" />
                  قبول سفارش (با انتخاب شیفت)
                </button>
              ) : null}

              {detail.canReject ? (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => {
                    const card = awaiting.find((item) => item.id === detail.id);
                    setDetail(null);
                    if (card) setRejectTarget(card);
                  }}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-white text-[13.5px] font-extrabold text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-60"
                >
                  <Ban className="size-4" aria-hidden="true" />
                  رد سفارش
                </button>
              ) : null}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* مودال قبول با شیفت */}
      <Dialog open={acceptTarget != null} onOpenChange={(open) => (!open ? setAcceptTarget(null) : undefined)}>
        <DialogContent className="max-h-[88dvh] max-w-md overflow-y-auto rounded-3xl p-5 sm:p-6" dir="rtl">
          <DialogHeader className="space-y-1 text-right">
            <DialogTitle className="text-base font-black text-brand-navy">قبول سفارش — انتخاب شیفت</DialogTitle>
            <DialogDescription className="text-[12px] text-slate-500">
              سفارش <span dir="ltr" className="font-extrabold">{acceptTarget?.orderNumber}</span> — یکی از شیفت‌های آزاد تقویم را انتخاب کنید.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-2 space-y-3">
            {acceptSlots.length === 0 ? (
              <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-[12.5px] font-bold leading-6 text-amber-800">
                {NO_SLOT_WARNING_FA}
              </p>
            ) : (
              <ul className="scrollbar-thin max-h-64 space-y-1.5 overflow-y-auto" role="listbox" aria-label="شیفت‌های آزاد">
                {acceptSlots.map((slot) => (
                  <li key={slot.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={acceptSlotId === slot.id}
                      onClick={() => setAcceptSlotId(slot.id)}
                      className={cn(
                        "flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border px-3.5 text-[12.5px] font-extrabold transition-colors",
                        acceptSlotId === slot.id
                          ? "border-brand-teal bg-brand-teal-light text-brand-teal-dark"
                          : "border-slate-200 bg-white text-slate-600 hover:border-brand-teal/40",
                      )}
                    >
                      <span>📅 {slotLabelFA(slot.date, slot.startTime, slot.endTime)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAcceptTarget(null)}
                className="flex min-h-[44px] flex-1 items-center justify-center rounded-2xl border border-slate-200 bg-white text-[13px] font-extrabold text-slate-600"
              >
                بازگشت
              </button>
              <button
                type="button"
                disabled={acceptBusy || !acceptSlotId || acceptSlots.length === 0}
                onClick={() => void handleAccept()}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-emerald-500 text-[13px] font-black text-white disabled:opacity-60"
              >
                {acceptBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="size-4" aria-hidden="true" />}
                تأیید پذیرش
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* مودال پیشنهاد قیمت */}
      <Dialog open={proposalTarget != null} onOpenChange={(open) => (!open ? setProposalTarget(null) : undefined)}>
        <DialogContent className="max-h-[88dvh] max-w-md overflow-y-auto rounded-3xl p-5 sm:p-6" dir="rtl">
          <DialogHeader className="space-y-1 text-right">
            <DialogTitle className="text-base font-black text-brand-navy">📝 ارسال پیشنهاد قیمت</DialogTitle>
            <DialogDescription className="text-[12px] text-slate-500">
              سفارش <span dir="ltr" className="font-extrabold">{proposalTarget?.orderNumber}</span> — مشتری از میان پیشنهادها انتخاب می‌کند.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-2 space-y-3">
            <div>
              <Label htmlFor="proposal-amount" className="text-[13px] font-bold text-slate-600">مبلغ پیشنهادی (تومان)</Label>
              <Input
                id="proposal-amount"
                inputMode="numeric"
                value={proposalAmount ? Number(proposalAmount.replace(/[^\d]/g, "")).toLocaleString("fa-IR") : ""}
                onChange={(event) => setProposalAmount(event.target.value.replace(/[^\d۰-۹]/g, "").replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))))}
                placeholder="مثلاً ۲٬۵۰۰٬۰۰۰"
                className="mt-1.5"
                dir="ltr"
              />
            </div>
            <div>
              <Label htmlFor="proposal-hours" className="text-[13px] font-bold text-slate-600">مدت تخمینی انجام کار (ساعت — اختیاری)</Label>
              <Input
                id="proposal-hours"
                inputMode="numeric"
                value={proposalHours}
                onChange={(event) => setProposalHours(event.target.value.replace(/[^\d]/g, ""))}
                placeholder="مثلاً ۶"
                className="mt-1.5"
              />
            </div>
            <div>
              <Label htmlFor="proposal-slot" className="text-[13px] font-bold text-slate-600">شیفت پیشنهادی (الزامی)</Label>
              {proposalSlots.length === 0 ? (
                <p className="mt-1.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[12px] font-bold leading-6 text-amber-800">
                  {NO_SLOT_WARNING_FA}
                </p>
              ) : (
                <select
                  id="proposal-slot"
                  value={proposalSlotId}
                  onChange={(event) => setProposalSlotId(event.target.value)}
                  className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] outline-none focus:border-brand-teal"
                >
                  <option value="">— انتخاب کنید —</option>
                  {proposalSlots.map((slot) => (
                    <option key={slot.id} value={slot.id}>
                      {slotLabelFA(slot.date, slot.startTime, slot.endTime)}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div>
              <Label htmlFor="proposal-message" className="text-[13px] font-bold text-slate-600">پیام معرفی (اختیاری — حداکثر ۳۰۰ کاراکتر)</Label>
              <textarea
                id="proposal-message"
                rows={3}
                value={proposalMessage}
                onChange={(event) => setProposalMessage(event.target.value.slice(0, 300))}
                placeholder="چرا این قیمت و این شیفت؟"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-3.5 text-[13px] outline-none focus:border-brand-teal"
              />
              {proposalIntroError ? (
                <p role="alert" className="mt-1.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-[11.5px] font-bold leading-6 text-rose-700">
                  {proposalIntroError}
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-slate-400">
                  شماره تلفن و آیدی شبکه‌های اجتماعی در پیام معرفی ممنوع است (پلیس ضد تبانی) — {toPersianDigits(proposalMessage.length)}/۳۰۰
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setProposalTarget(null)}
                className="flex min-h-[44px] flex-1 items-center justify-center rounded-2xl border border-slate-200 bg-white text-[13px] font-extrabold text-slate-600"
              >
                بازگشت
              </button>
              <button
                type="button"
                disabled={proposalBusy || !proposalSlotId || proposalSlots.length === 0}
                onClick={() => void handleSubmitProposal()}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-brand-teal text-[13px] font-black text-white disabled:opacity-60"
              >
                {proposalBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}
                ثبت پیشنهاد
              </button>
            </div>
          </div>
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

      {/* ── مودال عکس‌های قبل از کار — بیلد 017 (الزامی، حداقل تنظیمات ادمین) ── */}
      <Dialog open={beforeModal != null} onOpenChange={(open) => (!open ? setBeforeModal(null) : undefined)}>
        <DialogContent className="max-h-[88dvh] max-w-md overflow-y-auto rounded-3xl p-5 sm:p-6" dir="rtl">
          <DialogHeader className="space-y-1 text-right">
            <DialogTitle className="text-base font-black text-brand-navy">📸 عکس‌های قبل از کار</DialogTitle>
            <DialogDescription className="text-[12px] text-slate-500">
              سفارش <span dir="ltr" className="font-extrabold">{beforeModal?.orderNumber}</span> — مستندسازی وضعیت اولیه برای محافظت دو طرف؛ حداقل{" "}
              {toPersianDigits(beforeModal?.photoRequirements.beforeMin ?? 1)} عکس، حداکثر {toPersianDigits(ORDER_PHOTOS_MAX)}.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-2 space-y-3">
            <PhotoMultiPicker
              id="photos-before"
              photos={beforePhotos}
              min={beforeModal?.photoRequirements.beforeMin ?? 1}
              onChange={setBeforePhotos}
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setBeforeModal(null)}
                className="flex min-h-[44px] flex-1 items-center justify-center rounded-2xl border border-slate-200 bg-white text-[13px] font-extrabold text-slate-600"
              >
                بازگشت
              </button>
              <button
                type="button"
                disabled={beforeBusy || beforePhotos.length < (beforeModal?.photoRequirements.beforeMin ?? 1)}
                onClick={() => void handleStartWork()}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-brand-teal text-[13px] font-black text-white disabled:opacity-60"
              >
                {beforeBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
                ثبت عکس‌ها و شروع کار
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── مودال عکس‌های پس از کار — بیلد 017 (الزامی + یادداشت اختیاری) ── */}
      <Dialog open={afterModal != null} onOpenChange={(open) => (!open ? setAfterModal(null) : undefined)}>
        <DialogContent className="max-h-[88dvh] max-w-md overflow-y-auto rounded-3xl p-5 sm:p-6" dir="rtl">
          <DialogHeader className="space-y-1 text-right">
            <DialogTitle className="text-base font-black text-brand-navy">🖼️ عکس‌های پس از کار</DialogTitle>
            <DialogDescription className="text-[12px] text-slate-500">
              سفارش <span dir="ltr" className="font-extrabold">{afterModal?.orderNumber}</span> — حداقل{" "}
              {toPersianDigits(afterModal?.photoRequirements.afterMin ?? 1)} عکس نتیجه نهایی؛ پس از ثبت، مهلت تأیید مشتری آغاز می‌شود.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-2 space-y-3">
            <PhotoMultiPicker
              id="photos-after"
              photos={afterPhotos}
              min={afterModal?.photoRequirements.afterMin ?? 1}
              onChange={setAfterPhotos}
            />
            <div>
              <Label htmlFor="after-note" className="text-[13px] font-bold text-slate-600">یادداشت تحویل (اختیاری)</Label>
              <textarea
                id="after-note"
                rows={2}
                value={afterNote}
                onChange={(event) => setAfterNote(event.target.value.slice(0, 300))}
                placeholder="مثلاً: نور مخفی طبق نقشه تست شد"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-3 text-[13px] outline-none focus:border-brand-teal"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAfterModal(null)}
                className="flex min-h-[44px] flex-1 items-center justify-center rounded-2xl border border-slate-200 bg-white text-[13px] font-extrabold text-slate-600"
              >
                بازگشت
              </button>
              <button
                type="button"
                disabled={afterBusy || afterPhotos.length < (afterModal?.photoRequirements.afterMin ?? 1)}
                onClick={() => void handleFinishWork()}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-emerald-500 text-[13px] font-black text-white disabled:opacity-60"
              >
                {afterBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
                ثبت عکس‌ها و پایان کار
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── مودال صدور فاکتور متمم — بیلد 017 ── */}
      <Dialog open={invoiceModal != null} onOpenChange={(open) => (!open ? setInvoiceModal(null) : undefined)}>
        <DialogContent className="max-h-[88dvh] max-w-md overflow-y-auto rounded-3xl p-5 sm:p-6" dir="rtl">
          <DialogHeader className="space-y-1 text-right">
            <DialogTitle className="text-base font-black text-brand-navy">📝 صدور فاکتور متمم</DialogTitle>
            <DialogDescription className="text-[12px] text-slate-500">
              سفارش <span dir="ltr" className="font-extrabold">{invoiceModal?.orderNumber}</span> — مشتری تأیید/رد می‌کند؛ در صورت رد، داوری ادمین (بیلد 024).
            </DialogDescription>
          </DialogHeader>
          <div className="mt-2 space-y-3">
            <div>
              <Label htmlFor="invoice-amount" className="text-[13px] font-bold text-slate-600">مبلغ (تومان)</Label>
              <Input
                id="invoice-amount"
                inputMode="numeric"
                value={invoiceAmount ? Number(invoiceAmount.replace(/[^\d]/g, "")).toLocaleString("fa-IR") : ""}
                onChange={(event) => setInvoiceAmount(event.target.value.replace(/[^\d۰-۹]/g, "").replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))))}
                placeholder="مثلاً ۴۵۰٬۰۰۰"
                className="mt-1.5"
                dir="ltr"
              />
            </div>
            <div>
              <Label htmlFor="invoice-reason" className="text-[13px] font-bold text-slate-600">
                دلیل/شرح هزینه ({toPersianDigits(invoiceReason.length)}/۵۰۰ — حداقل ۱۰ کاراکتر)
              </Label>
              <textarea
                id="invoice-reason"
                rows={3}
                value={invoiceReason}
                onChange={(event) => setInvoiceReason(event.target.value.slice(0, 500))}
                placeholder="مثلاً: ریل سقفی اضافه به‌درخواست مشتری در محل اضافه شد"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-3.5 text-[13px] outline-none focus:border-brand-teal"
              />
            </div>
            <EvidencePhotoField value={invoiceEvidence} onChange={setInvoiceEvidence} />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setInvoiceModal(null)}
                className="flex min-h-[44px] flex-1 items-center justify-center rounded-2xl border border-slate-200 bg-white text-[13px] font-extrabold text-slate-600"
              >
                بازگشت
              </button>
              <button
                type="button"
                disabled={invoiceBusy}
                onClick={() => void handleCreateInvoice()}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-brand-teal text-[13px] font-black text-white disabled:opacity-60"
              >
                {invoiceBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}
                صدور فاکتور
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── مودال لغو توسط نصاب — بازگشت کامل امانی به مشتری — بیلد 017 ── */}
      <Dialog open={installerCancelTarget != null} onOpenChange={(open) => (!open ? setInstallerCancelTarget(null) : undefined)}>
        <DialogContent className="max-w-md rounded-3xl p-5 sm:p-6" dir="rtl">
          <DialogHeader className="space-y-1 text-right">
            <DialogTitle className="text-base font-black text-brand-navy">لغو سفارش توسط نصاب</DialogTitle>
            <DialogDescription className="text-[12px] text-slate-500">
              سفارش <span dir="ltr" className="font-extrabold">{installerCancelTarget?.orderNumber}</span> — کل مبلغ امانی به‌طور کامل به مشتری بازگشت داده می‌شود و سفارش بسته می‌شود.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-1 space-y-3">
            <div>
              <Label htmlFor="installer-cancel-reason" className="text-[13px] font-bold text-slate-600">دلیل لغو</Label>
              <textarea
                id="installer-cancel-reason"
                rows={3}
                value={installerCancelReason}
                onChange={(event) => setInstallerCancelReason(event.target.value.slice(0, 300))}
                placeholder="مثلاً: امکان انجام در این بازه فراهم نشد"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-3.5 text-[13px] outline-none focus:border-brand-teal"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setInstallerCancelTarget(null)}
                className="flex min-h-[44px] flex-1 items-center justify-center rounded-2xl border border-slate-200 bg-white text-[13px] font-extrabold text-slate-600"
              >
                بازگشت
              </button>
              <button
                type="button"
                disabled={installerCancelBusy}
                onClick={() => void handleInstallerCancel()}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-rose-500 text-[13px] font-black text-white disabled:opacity-60"
              >
                {installerCancelBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Ban className="size-4" aria-hidden="true" />}
                تأیید لغو
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}

/* ═══════════ بیلد 017 — اجزای عکس/فایل متمم ═══════════ */

/** انتخاب چند عکس با فشرده‌ساز تضمینی ۲۰۰KB — حداقل/حداکثر از تنظیمات ادمین */
function PhotoMultiPicker({
  id,
  photos,
  min,
  onChange,
}: {
  id: string;
  photos: string[];
  min: number;
  onChange: (photos: string[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setBusy(true);
    try {
      const room = Math.max(0, ORDER_PHOTOS_MAX - photos.length);
      const picked = Array.from(files).slice(0, room);
      const compressed: string[] = [];
      for (const file of picked) {
        if (!file.type.startsWith("image/")) continue;
        const result = await compressImageTo200KB(file);
        compressed.push(result.dataUrl);
      }
      if (compressed.length > 0) {
        onChange([...photos, ...compressed].slice(0, ORDER_PHOTOS_MAX));
      }
      if (files.length > room) {
        toast.warning(`حداکثر ${toPersianDigits(ORDER_PHOTOS_MAX)} عکس مجاز است — بقیه نادیده گرفته شد.`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "فشرده‌سازی عکس ناموفق بود");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id} className="text-[13px] font-bold text-brand-navy">
          عکس‌ها <span className="text-rose-500">*</span>
        </Label>
        <span className="text-[11px] font-bold text-slate-400">
          {toPersianDigits(photos.length)}/{toPersianDigits(ORDER_PHOTOS_MAX)} — حداقل {toPersianDigits(min)}
        </span>
      </div>

      {photos.length > 0 ? (
        <div className="grid grid-cols-3 gap-2">
          {photos.map((photo, index) => (
            <div key={index} className="relative">
              <img
                src={photo}
                alt={`عکس ${toPersianDigits(index + 1)}`}
                className="h-20 w-full rounded-xl border border-slate-200 object-cover"
              />
              <button
                type="button"
                aria-label={`حذف عکس ${toPersianDigits(index + 1)}`}
                onClick={() => onChange(photos.filter((_, position) => position !== index))}
                className="absolute -left-1.5 -top-1.5 flex size-6 items-center justify-center rounded-full border border-white bg-rose-500 text-white shadow"
              >
                <Trash2 className="size-3" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {photos.length < ORDER_PHOTOS_MAX ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          className="flex min-h-20 w-full flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-200 bg-white p-4 text-center transition-colors hover:border-brand-teal hover:bg-brand-teal-light/20 disabled:opacity-60"
        >
          {busy ? (
            <Loader2 className="size-5 animate-spin text-brand-teal" aria-hidden="true" />
          ) : (
            <span className="text-lg" aria-hidden="true">📷</span>
          )}
          <span className="text-[12px] font-semibold text-slate-500">
            {busy ? "در حال فشرده‌سازی…" : photos.length === 0 ? "انتخاب عکس از دستگاه" : "افزودن عکس دیگر"}
          </span>
          <span className="text-[10px] text-slate-400">JPG یا PNG — خودکار زیر ۲۰۰ کیلوبایت فشرده می‌شود</span>
        </button>
      ) : null}

      <input
        ref={inputRef}
        id={id}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        onChange={(event) => void handleFiles(event.target.files)}
      />

      {photos.length < min ? (
        <p role="alert" className="text-[11px] font-bold text-amber-700">
          حداقل {toPersianDigits(min)} عکس لازم است — بدون آن ثبت ممکن نیست.
        </p>
      ) : null}
    </div>
  );
}

/** فیلد عکس مدرک اختیاری فاکتور متمم — فشرده‌ساز تضمینی ۲۰۰KB */
function EvidencePhotoField({ value, onChange }: { value: string | null; onChange: (value: string | null) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const result = await compressImageTo200KB(file);
      onChange(result.dataUrl);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "فشرده‌سازی عکس ناموفق بود");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div>
      <Label htmlFor="invoice-evidence" className="text-[13px] font-bold text-brand-navy">
        عکس مدرک (اختیاری)
      </Label>
      {value ? (
        <div className="mt-1.5 flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-2.5">
          <img src={value} alt="پیش‌نمایش مدرک" className="size-14 rounded-lg border border-slate-100 object-cover" />
          <span className="min-w-0 flex-1 text-[12px] font-semibold text-emerald-600">تصویر انتخاب شد</span>
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label="حذف عکس مدرک"
            className="flex size-9 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50"
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          className="mt-1.5 flex min-h-16 w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-200 bg-white p-3 text-[12px] font-semibold text-slate-500 transition-colors hover:border-brand-teal hover:bg-brand-teal-light/20 disabled:opacity-60"
        >
          {busy ? <Loader2 className="size-4 animate-spin text-brand-teal" aria-hidden="true" /> : <span aria-hidden="true">📎</span>}
          {busy ? "در حال فشرده‌سازی…" : "انتخاب عکس مدرک (فاکتور/رسید خرید)"}
        </button>
      )}
      <input
        ref={inputRef}
        id="invoice-evidence"
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(event) => void handleFile(event.target.files?.[0])}
      />
    </div>
  );
}
