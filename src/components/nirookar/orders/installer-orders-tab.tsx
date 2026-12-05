"use client";

import { AlertTriangle, Ban, CheckCircle2, ClipboardList, Eye, History, Inbox, Loader2, Lock, MapPin, RefreshCw, Send, Smartphone, Target, Undo2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import {
  ORDER_PRIORITY_BADGE_CLASS,
  ORDER_PRIORITY_FA,
  NO_SLOT_WARNING_FA,
  ORDER_016_PROJECTION_FA,
  PRICE_PROPOSAL_STATUS_BADGE_CLASS,
  PRICE_PROPOSAL_STATUS_FA,
  slotLabelFA,
} from "@shared/order-core";
import { checkContactInfo } from "@shared/contact-guard";
import { toPersianDigits } from "@shared/installer-catalog";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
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

              {/* کارت مشتری با قفل آدرس/شماره */}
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
                  <OrderPayloadDetails payload={detail.payload} />
                </section>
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
    </section>
  );
}
