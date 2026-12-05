"use client";

import { Eye, Filter, Loader2, RefreshCw, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import {
  ORDER_ESCROW_STATUSES,
  ORDER_ESCROW_STATUS_FA,
  ORDER_EVENT_FA,
  ORDER_PRICING_METHODS,
  ORDER_PRICING_METHOD_SHORT_FA,
  ORDER_STATUSES,
  ORDER_STATUS_FA,
  PAYMENT_KIND_FA,
  type OrderEscrowStatus,
  type OrderEventType,
  type OrderPricingMethod,
  type OrderStatus,
  type PaymentIntentKind,
} from "@shared/order-core";
import { TRADES_REGISTRY, getTradeLabel } from "@shared/trades";
import { toPersianDigits } from "@shared/installer-catalog";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LiveBadge, SectionBanner } from "@/components/admin/parts";
import {
  formatToman,
  OrderBnplChip,
  OrderEscrowBadge,
  OrderMethodBadge,
  OrderPayloadDetails,
  OrderStatusBadge,
  PaymentStatusBadge,
  formatJalaliDateTime,
} from "@/components/nirookar/orders/order-bits";
import { ordersApi } from "@/services/orders-api";
import { cn } from "@/lib/utils";
import type {
  EscrowHoldData,
  ObjectionData,
  OrderCardData,
  OrderDetailData,
  PaymentRowData,
  SupplementaryInvoiceData,
} from "@/types/orders";

/** جزئیات کامل ادمین = order + بخش‌های بیلد 017 */
interface AdminOrderDetailData extends OrderDetailData {
  payments: PaymentRowData[];
  supplementaryInvoices: SupplementaryInvoiceData[];
  objections: ObjectionData[];
  escrowHold: EscrowHoldData | null;
}

/**
 * مدیریت سفارش‌ها — بیلد 015 (دستور مالک): بخش واقعی متصل به دیتابیس.
 *
 * لیست همه سفارش‌ها با فیلتر (وضعیت، شغل، روش قیمت‌گذاری، بازه تاریخ) +
 * جزئیات کامل با تایم‌لاین Append-Only. ادمین آدرس و شماره مشتری را بدون قفل
 * می‌بیند (نمای "admin" سمت سرور)؛ نصاب همان داده را قفل می‌بیند.
 */

interface AdminOrdersFilters {
  status: OrderStatus | "";
  tradeCode: string;
  pricingMethod: OrderPricingMethod | "";
  from: string;
  to: string;
  /** بیلد 016 — اولویت فروشگاه: در پنجره / آزاد شده / بدون معرف */
  priorityStatus: "SHOP_EXCLUSIVE" | "CITY_WIDE" | "ALL" | "";
  /** بیلد 017 — وضعیت امانی + فیلتر اعتراض باز */
  escrowStatus: OrderEscrowStatus | "";
  hasOpenObjection: boolean;
}

const EMPTY_FILTERS: AdminOrdersFilters = {
  status: "",
  tradeCode: "",
  pricingMethod: "",
  from: "",
  to: "",
  priorityStatus: "",
  escrowStatus: "",
  hasOpenObjection: false,
};

const COUNT_LABEL_FA: Record<string, string> = {
  AWAITING_INSTALLER: "در انتظار پذیرش",
  INSTALLER_ACCEPTED: "پذیرفته‌شده",
  SCHEDULED: "زمان‌بندی‌شده",
  IN_PROGRESS: "در حال انجام",
  AWAITING_CUSTOMER_APPROVAL: "در انتظار تأیید مشتری",
  COMPLETED: "انجام‌شده",
  CANCELLED: "لغو شده",
};

export function OrdersSection() {
  const [filters, setFilters] = useState<AdminOrdersFilters>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<AdminOrdersFilters>(EMPTY_FILTERS);
  const [orders, setOrders] = useState<OrderCardData[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [detail, setDetail] = useState<AdminOrderDetailData | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const load = useCallback(async (current: AdminOrdersFilters) => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await ordersApi.listAdmin({
        status: current.status,
        tradeCode: current.tradeCode,
        pricingMethod: current.pricingMethod,
        from: current.from,
        to: current.to,
        priorityStatus: current.priorityStatus,
        escrowStatus: current.escrowStatus,
        hasOpenObjection: current.hasOpenObjection,
      });
      setOrders(result.orders);
      setCounts(result.counts);
      setTotal(result.total);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "خطا در دریافت سفارش‌ها");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(applied);
  }, [load, applied]);

  async function openDetail(order: OrderCardData) {
    setDetail(null);
    setDetailError(null);
    setDetailLoading(true);
    try {
      const result = await ordersApi.getAdminOrder(order.id);
      setDetail({
        ...result.order,
        payments: result.payments ?? [],
        supplementaryInvoices: result.supplementaryInvoices ?? [],
        objections: result.objections ?? [],
        escrowHold: result.escrowHold ?? null,
      });
    } catch (error) {
      setDetailError(error instanceof Error ? error.message : "خطا در دریافت جزئیات سفارش");
    } finally {
      setDetailLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <SectionBanner
        live
        extra="همه سفارش‌ها از دیتابیس واقعی خوانده می‌شوند؛ آدرس و شماره مشتری فقط در جزئیات و فقط برای نقش‌های مجاز نمایش داده می‌شود."
      />

      {/* شمارنده‌های وضعیت — از کل دیتابیس */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-extrabold text-brand-navy">وضعیت کلی سفارش‌ها</h2>
          <LiveBadge />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
          {ORDER_STATUSES.map((status) => (
            <div key={status} className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3">
              <p className="text-lg font-black text-brand-navy">{toPersianDigits(counts[status] ?? 0)}</p>
              <p className="mt-0.5 text-[10.5px] leading-4 text-slate-500">{COUNT_LABEL_FA[status]}</p>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-slate-400">مجموع کل: {toPersianDigits(total)} سفارش</p>
      </section>

      {/* فیلترها */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2">
          <Filter className="size-4 text-brand-teal" aria-hidden="true" />
          <h2 className="text-sm font-extrabold text-brand-navy">فیلتر سفارش‌ها</h2>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
          <div>
            <label htmlFor="f-status" className="text-[11.5px] font-bold text-slate-500">وضعیت</label>
            <select
              id="f-status"
              value={filters.status}
              onChange={(event) => setFilters((previous) => ({ ...previous, status: event.target.value as OrderStatus | "" }))}
              className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[12.5px] outline-none focus:border-brand-teal"
            >
              <option value="">همه وضعیت‌ها</option>
              {ORDER_STATUSES.map((status) => (
                <option key={status} value={status}>{ORDER_STATUS_FA[status]}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="f-trade" className="text-[11.5px] font-bold text-slate-500">شغل</label>
            <select
              id="f-trade"
              value={filters.tradeCode}
              onChange={(event) => setFilters((previous) => ({ ...previous, tradeCode: event.target.value }))}
              className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[12.5px] outline-none focus:border-brand-teal"
            >
              <option value="">همه شغل‌ها</option>
              {TRADES_REGISTRY.map((trade) => (
                <option key={trade.key} value={trade.key}>{trade.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="f-method" className="text-[11.5px] font-bold text-slate-500">روش قیمت‌گذاری</label>
            <select
              id="f-method"
              value={filters.pricingMethod}
              onChange={(event) => setFilters((previous) => ({ ...previous, pricingMethod: event.target.value as OrderPricingMethod | "" }))}
              className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[12.5px] outline-none focus:border-brand-teal"
            >
              <option value="">همه روش‌ها</option>
              {ORDER_PRICING_METHODS.map((method) => (
                <option key={method} value={method}>{ORDER_PRICING_METHOD_SHORT_FA[method]}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="f-from" className="text-[11.5px] font-bold text-slate-500">از تاریخ (میلادی)</label>
            <input
              id="f-from"
              type="date"
              value={filters.from}
              onChange={(event) => setFilters((previous) => ({ ...previous, from: event.target.value }))}
              className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[12.5px] outline-none focus:border-brand-teal"
            />
          </div>
          <div>
            <label htmlFor="f-to" className="text-[11.5px] font-bold text-slate-500">تا تاریخ (میلادی)</label>
            <input
              id="f-to"
              type="date"
              value={filters.to}
              onChange={(event) => setFilters((previous) => ({ ...previous, to: event.target.value }))}
              className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[12.5px] outline-none focus:border-brand-teal"
            />
          </div>
          <div>
            <label htmlFor="f-priority" className="text-[11.5px] font-bold text-slate-500">اولویت فروشگاه</label>
            <select
              id="f-priority"
              value={filters.priorityStatus}
              onChange={(event) => setFilters((previous) => ({ ...previous, priorityStatus: event.target.value as AdminOrdersFilters["priorityStatus"] }))}
              className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[12.5px] outline-none focus:border-brand-teal"
            >
              <option value="">همه</option>
              <option value="SHOP_EXCLUSIVE">در اولویت فروشگاه</option>
              <option value="CITY_WIDE">آزاد شده</option>
              <option value="ALL">بدون فروشگاه معرف</option>
            </select>
          </div>
          {/* بیلد 017 — فیلتر وضعیت امانی */}
          <div>
            <label htmlFor="f-escrow" className="text-[11.5px] font-bold text-slate-500">وضعیت امانی</label>
            <select
              id="f-escrow"
              value={filters.escrowStatus}
              onChange={(event) => setFilters((previous) => ({ ...previous, escrowStatus: event.target.value as OrderEscrowStatus | "" }))}
              className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[12.5px] outline-none focus:border-brand-teal"
            >
              <option value="">همه</option>
              {ORDER_ESCROW_STATUSES.map((escrow) => (
                <option key={escrow} value={escrow}>{ORDER_ESCROW_STATUS_FA[escrow]}</option>
              ))}
            </select>
          </div>
        </div>
        {/* بیلد 017 — فیلتر اعتراض باز */}
        <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-[12.5px] font-bold text-slate-600">
          <input
            type="checkbox"
            checked={filters.hasOpenObjection}
            onChange={(event) => setFilters((previous) => ({ ...previous, hasOpenObjection: event.target.checked }))}
            className="size-4 rounded border-slate-300 accent-amber-500"
          />
          فقط سفارش‌های با اعتراض باز
        </label>
        <div className="mt-3 flex items-center gap-2">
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
              setFilters(EMPTY_FILTERS);
              setApplied(EMPTY_FILTERS);
            }}
            className="h-10 gap-1.5 px-4 text-[12.5px]"
          >
            <X className="size-3.5" aria-hidden="true" />
            پاک‌سازی
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => void load(applied)}
            className="h-10 gap-1.5 px-4 text-[12.5px]"
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            تازه‌سازی
          </Button>
        </div>
      </section>

      {/* جدول سفارش‌ها */}
      <section className="rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 p-4">
          <h2 className="text-sm font-extrabold text-brand-navy">سفارش‌ها ({toPersianDigits(orders.length)})</h2>
          <LiveBadge />
        </div>
        {loading ? (
          <div aria-busy="true" aria-label="در حال دریافت سفارش‌ها" className="flex h-40 items-center justify-center">
            <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
          </div>
        ) : loadError ? (
          <div role="alert" className="p-5 text-sm font-bold text-rose-800">{loadError}</div>
        ) : orders.length === 0 ? (
          <p className="p-6 text-center text-[13px] font-bold text-slate-500">
            سفارشی با این فیلترها یافت نشد — هنوز هیچ سفارشی ثبت نشده یا فیلترها را باز کنید.
          </p>
        ) : (
          <div className="scrollbar-thin max-h-[28rem] overflow-y-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>شماره</TableHead>
                  <TableHead>مشتری</TableHead>
                  <TableHead>شغل</TableHead>
                  <TableHead>نصاب</TableHead>
                  <TableHead>روش</TableHead>
                  <TableHead>مبلغ</TableHead>
                  <TableHead>وضعیت</TableHead>
                  <TableHead>امانی</TableHead>
                  <TableHead>اولویت</TableHead>
                  <TableHead>تاریخ ثبت</TableHead>
                  <TableHead className="sr-only">جزئیات</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell dir="ltr" className="text-xs font-bold text-brand-teal-dark">{order.orderNumber}</TableCell>
                    <TableCell className="text-[13px]">{order.customerName ?? "—"}</TableCell>
                    <TableCell className="text-[13px] font-bold text-brand-navy">{getTradeLabel(order.tradeCode)}</TableCell>
                    <TableCell className="text-[13px]">{order.installerName ?? "—"}</TableCell>
                    <TableCell><OrderMethodBadge method={order.pricingMethod} /></TableCell>
                    <TableCell className="whitespace-nowrap text-xs">
                      {order.estimatedAmount != null ? formatToman(order.estimatedAmount) : order.depositAmount != null ? `بیعانه: ${formatToman(order.depositAmount)}` : "—"}
                      {order.bnplRequested ? <span className="mr-1">💳</span> : null}
                    </TableCell>
                    <TableCell><OrderStatusBadge status={order.status} /></TableCell>
                    <TableCell><OrderEscrowBadge status={order.escrowStatus} /></TableCell>
                    <TableCell>
                      {order.priorityStatus === "SHOP_EXCLUSIVE" ? (
                        <span className="inline-flex items-center rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-[10.5px] font-extrabold text-teal-700">
                          🎯 اولویت فروشگاه
                        </span>
                      ) : order.priorityStatus === "CITY_WIDE" ? (
                        <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10.5px] font-extrabold text-emerald-700">
                          🌐 آزادشده
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                      {order.referredShopName ? <p className="mt-1 text-[10px] text-slate-400">🏪 {order.referredShopName}</p> : null}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-slate-500">{formatJalaliDateTime(order.createdAt)}</TableCell>
                    <TableCell>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => void openDetail(order)}
                        className="h-8 gap-1.5 px-2 text-xs"
                        aria-label={`مشاهده جزئیات سفارش ${order.orderNumber}`}
                      >
                        <Eye className="size-3.5" aria-hidden="true" />
                        جزئیات
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      {/* مودال جزئیات — ادمین آدرس و شماره را بدون قفل می‌بیند */}
      <Dialog open={detailLoading || detail != null || detailError != null} onOpenChange={(open) => (!open ? (setDetail(null), setDetailError(null)) : undefined)}>
        <DialogContent className="max-h-[88dvh] max-w-xl overflow-y-auto rounded-3xl p-5 sm:p-6" dir="rtl">
          <DialogHeader className="space-y-1 text-right">
            <DialogTitle className="text-lg font-black text-brand-navy">
              سفارش <span dir="ltr" className="text-brand-teal-dark">{detail?.orderNumber ?? "…"}</span>
            </DialogTitle>
            <DialogDescription className="text-[12px] text-slate-500">
              جزئیات کامل ادمینی — تایم‌لاین فقط-الحاقی و داده تماسی بدون قفل
            </DialogDescription>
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
                  <span className="inline-flex items-center rounded-full border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-extrabold text-teal-700">
                    🎯 اولویت فروشگاه{detail.priorityTimeLeft ? ` — ${detail.priorityTimeLeft}` : ""}
                  </span>
                ) : null}
                {detail.priorityStatus === "CITY_WIDE" && detail.referredShopName ? (
                  <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-extrabold text-emerald-700">
                    🌐 آزادشده برای شهر
                  </span>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-brand-slate-light/40 p-3.5 text-[12.5px]">
                <span className="font-bold text-slate-600">مشتری</span>
                <span className="text-left font-extrabold text-brand-navy">{detail.customerName ?? "—"}</span>
                <span className="font-bold text-slate-600">شماره مشتری</span>
                <span className="text-left font-extrabold text-brand-navy" dir="ltr">{detail.customerPhone ?? "—"}</span>
                {detail.customerAddress ? (
                  <>
                    <span className="font-bold text-slate-600">آدرس محل کار</span>
                    <span className="text-left font-extrabold text-brand-navy" dir="auto">{detail.customerAddress}</span>
                  </>
                ) : null}
                <span className="font-bold text-slate-600">نصاب</span>
                <span className="text-left font-extrabold text-brand-navy">{detail.installerName ?? "در انتظار پذیرش"}</span>
                <span className="font-bold text-slate-600">شغل</span>
                <span className="text-left font-extrabold text-brand-navy">{detail.tradeLabel}</span>
                {detail.referredShopName ? (
                  <>
                    <span className="font-bold text-slate-600">فروشگاه معرف</span>
                    <span className="text-left font-extrabold text-teal-700">🏪 {detail.referredShopName}</span>
                  </>
                ) : null}
                {detail.scheduledSlotLabel ? (
                  <>
                    <span className="font-bold text-slate-600">شیفت رزروشده</span>
                    <span className="text-left font-extrabold text-brand-navy">📅 {detail.scheduledSlotLabel}</span>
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

              {detail.payload ? (
                <section className="space-y-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
                  <h3 className="text-[13px] font-black text-brand-navy">جزئیات قیمت‌گذاری</h3>
                  <OrderPayloadDetails payload={detail.payload} />
                </section>
              ) : null}

              {/* ── بیلد 017 — snapshot حساب امانی ── */}
              {detail.escrowHold ? (
                <section className="space-y-2 rounded-2xl border border-teal-200 bg-teal-50/60 p-4" aria-label="snapshot حساب امانی">
                  <h3 className="text-[13px] font-black text-brand-navy">🔒 حساب امانی (snapshot تسویه)</h3>
                  <div className="grid grid-cols-2 gap-2 text-[12.5px]">
                    <span className="font-bold text-slate-600">وضعیت</span>
                    <span className="text-left font-extrabold text-brand-navy">{detail.escrowHold.status}</span>
                    <span className="font-bold text-slate-600">مبلغ گرفته‌شده</span>
                    <span className="text-left font-extrabold text-brand-navy">{formatToman(detail.escrowHold.amountCaptured)}</span>
                    <span className="font-bold text-slate-600">مبلغ منتشرشده</span>
                    <span className="text-left font-extrabold text-emerald-700">{formatToman(detail.escrowHold.amountReleased ?? 0)}</span>
                    <span className="font-bold text-slate-600">کارمزد پلتفرم (snapshot)</span>
                    <span className="text-left font-extrabold text-brand-navy">
                      {detail.escrowHold.commissionPercentSnapshot != null ? `${detail.escrowHold.commissionPercentSnapshot.toLocaleString("fa-IR")}٪ — ${formatToman(detail.escrowHold.platformShareAmount)}` : formatToman(detail.escrowHold.platformShareAmount)}
                    </span>
                    <span className="font-bold text-slate-600">سهم فروشگاه (snapshot)</span>
                    <span className="text-left font-extrabold text-brand-navy">
                      {detail.escrowHold.shopSharePercentSnapshot != null ? `${detail.escrowHold.shopSharePercentSnapshot.toLocaleString("fa-IR")}٪ — ${formatToman(detail.escrowHold.shopShareAmount)}` : formatToman(detail.escrowHold.shopShareAmount)}
                    </span>
                    <span className="font-bold text-slate-600">سهم نصاب</span>
                    <span className="text-left font-extrabold text-emerald-700">{formatToman(detail.escrowHold.installerShareAmount)}</span>
                    {detail.escrowHold.forfeitPlatformAmount ? (
                      <>
                        <span className="font-bold text-slate-600">سوخت — سهم پلتفرم</span>
                        <span className="text-left font-extrabold text-amber-700">{formatToman(detail.escrowHold.forfeitPlatformAmount)}</span>
                      </>
                    ) : null}
                    {detail.escrowHold.forfeitInstallerAmount ? (
                      <>
                        <span className="font-bold text-slate-600">سوخت — سهم نصاب</span>
                        <span className="text-left font-extrabold text-amber-700">{formatToman(detail.escrowHold.forfeitInstallerAmount)}</span>
                      </>
                    ) : null}
                    {detail.escrowHold.releasedAt ? (
                      <>
                        <span className="font-bold text-slate-600">زمان تسویه</span>
                        <span className="text-left font-extrabold text-brand-navy">{formatJalaliDateTime(detail.escrowHold.releasedAt)}</span>
                      </>
                    ) : null}
                    {detail.escrowHold.refundedAt ? (
                      <>
                        <span className="font-bold text-slate-600">زمان بازگشت</span>
                        <span className="text-left font-extrabold text-brand-navy">{formatJalaliDateTime(detail.escrowHold.refundedAt)}</span>
                      </>
                    ) : null}
                  </div>
                </section>
              ) : null}

              {/* ── بیلد 017 — 🧾 رسیدهای پرداخت ── */}
              <section className="space-y-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm" aria-label="رسیدهای پرداخت">
                <h3 className="text-[13px] font-black text-brand-navy">🧾 رسیدهای پرداخت ({toPersianDigits(detail.payments.length)})</h3>
                {detail.payments.length === 0 ? (
                  <p className="rounded-xl bg-slate-50 p-3 text-[11.5px] text-slate-500">هیچ تراکنشی برای این سفارش ثبت نشده است.</p>
                ) : (
                  <ul className="space-y-2">
                    {detail.payments.map((payment) => (
                      <li key={payment.id} className="rounded-xl border border-slate-100 bg-brand-slate-light/30 p-3 text-[12px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-black text-brand-navy">{PAYMENT_KIND_FA[payment.kind as PaymentIntentKind] ?? payment.kind}</span>
                          <PaymentStatusBadge status={payment.status} />
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-0.5 text-[11px] text-slate-500">
                          <span className="font-extrabold text-brand-navy">{payment.amount.toLocaleString("fa-IR")} تومان</span>
                          <span>درگاه: {payment.gateway}</span>
                          {payment.refId ? <span>refId: <span dir="ltr" className="font-bold text-brand-navy">{payment.refId}</span></span> : null}
                          {payment.cardMask ? <span dir="ltr">{payment.cardMask}</span> : null}
                          <span>{formatJalaliDateTime(payment.capturedAt ?? payment.createdAt)}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* ── بیلد 017 — 📝 فاکتورهای متمم ── */}
              <section className="space-y-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm" aria-label="فاکتورهای متمم">
                <h3 className="text-[13px] font-black text-brand-navy">📝 فاکتورهای متمم ({toPersianDigits(detail.supplementaryInvoices.length)})</h3>
                {detail.supplementaryInvoices.length === 0 ? (
                  <p className="rounded-xl bg-slate-50 p-3 text-[11.5px] text-slate-500">فاکتور متممی صادر نشده است.</p>
                ) : (
                  <ul className="space-y-2">
                    {detail.supplementaryInvoices.map((invoice) => (
                      <li key={invoice.id} className="rounded-xl border border-slate-100 bg-brand-slate-light/30 p-3 text-[12px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-black text-brand-navy">
                            {invoice.amount.toLocaleString("fa-IR")} تومان
                            {invoice.installerName ? <span className="mr-1.5 text-[10.5px] font-bold text-slate-400">— {invoice.installerName}</span> : null}
                          </span>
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
                                ? "تأیید و پرداخت‌شده"
                                : invoice.status === "REJECTED"
                                  ? "نیاز به داوری (بیلد 020)"
                                  : invoice.status}
                          </span>
                        </div>
                        <p className="mt-1 leading-6 text-slate-600">{invoice.reason}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* ── بیلد 017 — ⚠️ اعتراض‌ها ── */}
              <section className="space-y-2 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm" aria-label="اعتراض‌ها">
                <h3 className="text-[13px] font-black text-brand-navy">⚠️ اعتراض‌ها ({toPersianDigits(detail.objections.length)})</h3>
                {detail.objections.length === 0 ? (
                  <p className="rounded-xl bg-slate-50 p-3 text-[11.5px] text-slate-500">اعتراضی ثبت نشده است.</p>
                ) : (
                  <ul className="space-y-2">
                    {detail.objections.map((objection) => (
                      <li key={objection.id} className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-[12px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-extrabold text-amber-900">{objection.reason}</span>
                          <span
                            className={cn(
                              "inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-extrabold",
                              objection.status === "OPEN"
                                ? "border-amber-300 bg-amber-100 text-amber-800"
                                : "border-slate-200 bg-slate-50 text-slate-600",
                            )}
                          >
                            {objection.status === "OPEN" ? "باز — تسویه متوقف" : objection.status === "RESOLVED" ? "حل‌شده" : objection.status}
                          </span>
                        </div>
                        <p className="mt-1 text-[10.5px] text-slate-400">{formatJalaliDateTime(objection.createdAt)}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* ── بیلد 017 — Timeline کامل رویدادها ── */}
              <section className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
                <h3 className="text-[13px] font-black text-brand-navy">Timeline کامل (Append-Only)</h3>
                <AdminFullTimeline events={detail.timeline} />
              </section>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * بیلد 017 — Timeline کامل ادمین: هر رویداد با برچسب ORDER_EVENT_FA (fallback
 * «ℹ️ بروزرسانی وضعیت»)، بازیگر، یادداشت و خلاصه metadata (amount/warrantySerial/refId).
 */
interface AdminTimelineEvent {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  actorName: string | null;
  actorRole: string | null;
  note: string | null;
  createdAt: string;
  /** فیلدهای runtime — اگر سرور در پاسخ داشته باشد */
  eventType?: string;
  metadata?: string | null;
}

function AdminFullTimeline({ events }: { events: AdminTimelineEvent[] }) {
  if (events.length === 0) {
    return <p className="text-[12px] text-slate-500">هنوز رویدادی ثبت نشده است.</p>;
  }
  return (
    <ol className="space-y-4 border-r-2 border-slate-100 pr-5">
      {events.map((event) => {
        const eventMeta = ORDER_EVENT_FA[event.eventType as OrderEventType] ?? null;
        let metaSummary: string[] = [];
        if (event.metadata) {
          try {
            const parsed: unknown = JSON.parse(event.metadata);
            if (parsed && typeof parsed === "object") {
              const entries = parsed as Record<string, unknown>;
              if (entries.amount != null) metaSummary.push(`مبلغ: ${formatToman(Number(entries.amount))}`);
              if (typeof entries.warrantySerial === "string") metaSummary.push(`سریال گارانتی: ${entries.warrantySerial}`);
              if (typeof entries.refId === "string" && entries.refId) metaSummary.push(`refId: ${entries.refId}`);
              if (typeof entries.orderNumber === "string" && entries.orderNumber) metaSummary.push(`سفارش: ${entries.orderNumber}`);
            }
          } catch {
            /* metadata غیر JSON — نمایش داده نمی‌شود */
          }
        }
        return (
          <li key={event.id} className="relative">
            <span
              aria-hidden="true"
              className="absolute -right-[27px] top-1 size-3.5 rounded-full border-2 border-white bg-brand-teal shadow"
            />
            <p className="flex flex-wrap items-center gap-2 text-[12.5px] font-extrabold text-brand-navy">
              <span aria-hidden="true">{eventMeta?.emoji ?? "ℹ️"}</span>
              {eventMeta?.label ?? "ℹ️ بروزرسانی وضعیت"}
              <span className="text-[11px] font-bold text-slate-500">
                ({ORDER_STATUS_FA[event.toStatus as OrderStatus] ?? event.toStatus})
              </span>
            </p>
            {event.actorName ? (
              <p className="mt-0.5 text-[11px] text-slate-500">
                بازیگر: {event.actorName}
                {event.actorRole ? ` (${event.actorRole})` : ""}
              </p>
            ) : null}
            {event.note ? <p className="mt-0.5 text-[11.5px] leading-6 text-slate-600">{event.note}</p> : null}
            {metaSummary.length > 0 ? (
              <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 rounded-lg bg-brand-slate-light/50 px-2.5 py-1.5 text-[10.5px] font-bold text-slate-600">
                {metaSummary.map((line) => (
                  <span key={line}>{line}</span>
                ))}
              </p>
            ) : null}
            <p className="mt-0.5 text-[11px] text-slate-400">{formatJalaliDateTime(event.createdAt)}</p>
          </li>
        );
      })}
    </ol>
  );
}
