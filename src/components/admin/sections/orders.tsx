"use client";

import { Eye, Filter, Loader2, Package, RefreshCw, X } from "lucide-react";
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
  AdminProductItemData,
  EscrowHoldData,
  ObjectionData,
  OrderCardData,
  OrderDetailData,
  PaymentRowData,
  SupplementaryInvoiceData,
} from "@/types/orders";

/** جزئیات کامل ادمین = order + بخش‌های بیلد 017 + اقلام محصول بیلد 022 */
interface AdminOrderDetailData extends OrderDetailData {
  payments: PaymentRowData[];
  supplementaryInvoices: SupplementaryInvoiceData[];
  objections: ObjectionData[];
  escrowHold: EscrowHoldData | null;
  productItems: AdminProductItemData[];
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
  /** بیلد 022 — نوع سفارش: خدمت / محصول */
  type: "SERVICE" | "PRODUCT" | "";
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
  type: "",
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
        type: current.type,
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
        productItems: result.productItems ?? [],
      });
    } catch (error) {
      setDetailError(error instanceof Error ? error.message : "خطا در دریافت جزئیات سفارش");
    } finally {
      setDetailLoading(false);
    }
  }

  /** بیلد 024 — بازخوانی جزئیات پس از داوری اعتراض */
  async function reloadDetail(orderId: string) {
    setDetailLoading(true);
    try {
      const result = await ordersApi.getAdminOrder(orderId);
      setDetail({
        ...result.order,
        payments: result.payments ?? [],
        supplementaryInvoices: result.supplementaryInvoices ?? [],
        objections: result.objections ?? [],
        escrowHold: result.escrowHold ?? null,
        productItems: result.productItems ?? [],
      });
    } catch {
      /* خطای بازخوانی جزئیات — بی‌صدا */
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
          {/* بیلد 022 — فیلتر نوع سفارش */}
          <div>
            <label htmlFor="f-type" className="text-[11.5px] font-bold text-slate-500">نوع سفارش</label>
            <select
              id="f-type"
              value={filters.type}
              onChange={(event) => setFilters((previous) => ({ ...previous, type: event.target.value as AdminOrdersFilters["type"] }))}
              className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[12.5px] outline-none focus:border-brand-teal"
            >
              <option value="">همه سفارش‌ها</option>
              <option value="SERVICE">🔧 خدمات</option>
              <option value="PRODUCT">🛒 محصولات</option>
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
                    <TableCell className="text-[13px]">
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-extrabold",
                          order.orderType === "PRODUCT"
                            ? "border-violet-200 bg-violet-50 text-violet-700"
                            : "border-teal-200 bg-teal-50 text-teal-700",
                        )}
                      >
                        {order.orderType === "PRODUCT" ? "🛒 محصول" : "🔧 خدمت"}
                      </span>
                      {order.orderType !== "PRODUCT" ? <span className="mr-1.5 font-bold text-brand-navy">{getTradeLabel(order.tradeCode ?? "")}</span> : null}
                    </TableCell>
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
                <span
                  className={cn(
                    "inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-extrabold",
                    detail.orderType === "PRODUCT"
                      ? "border-violet-200 bg-violet-50 text-violet-700"
                      : "border-teal-200 bg-teal-50 text-teal-700",
                  )}
                >
                  {detail.orderType === "PRODUCT" ? "🛒 سفارش محصول" : "🔧 سفارش خدمت"}
                </span>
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

              {/* ── بیلد 022 — ارسال مرسوله + اقلام سفارش محصول ── */}
              {detail.orderType === "PRODUCT" ? (
                <section className="space-y-3 rounded-2xl border border-violet-200 bg-violet-50/50 p-4" aria-label="اقلام و ارسال سفارش محصول">
                  <h3 className="text-[13px] font-black text-brand-navy">🛒 اقلام سفارش محصول ({toPersianDigits(detail.productItems.length)})</h3>
                  {detail.productItems.length === 0 ? (
                    <p className="rounded-xl bg-white p-3 text-[11.5px] text-slate-500">قلمی برای این سفارش ثبت نشده است.</p>
                  ) : (
                    <ul className="space-y-2">
                      {detail.productItems.map((item) => (
                        <li key={item.id} className="rounded-xl border border-slate-200 bg-white p-3 text-[12px]">
                          <div className="flex items-center gap-2.5">
                            {item.productPhoto ? (
                               
                              <img src={item.productPhoto} alt={item.productTitle} className="size-11 shrink-0 rounded-lg border border-slate-200 object-cover" loading="lazy" />
                            ) : (
                              <span className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-400">
                                <Package className="size-4" aria-hidden="true" />
                              </span>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-extrabold text-brand-navy">{item.productTitle}</p>
                              <p className="mt-0.5 text-[10.5px] text-slate-500">
                                {toPersianDigits(item.quantity)} × {formatToman(item.unitPriceAfterDiscount)}
                                {item.unitPriceAfterDiscount < item.unitPrice ? (
                                  <span className="mr-1.5 line-through">{formatToman(item.unitPrice)}</span>
                                ) : null}
                              </p>
                            </div>
                            <span className="shrink-0 text-[12.5px] font-black text-brand-teal-dark">{formatToman(item.lineTotal)}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                  {detail.shippingAddress || detail.shippingPhone || detail.trackingNumber || detail.shippingNotes ? (
                    <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-white p-3 text-[12px]">
                      <span className="font-bold text-slate-600">آدرس ارسال</span>
                      <span className="text-left font-extrabold text-brand-navy" dir="auto">{detail.shippingAddress ?? "—"}</span>
                      <span className="font-bold text-slate-600">شماره گیرنده</span>
                      <span className="text-left font-extrabold text-brand-navy" dir="ltr">{detail.shippingPhone ?? "—"}</span>
                      {detail.shippingNotes ? (
                        <>
                          <span className="font-bold text-slate-600">توضیح ارسال</span>
                          <span className="text-left font-extrabold text-brand-navy" dir="auto">{detail.shippingNotes}</span>
                        </>
                      ) : null}
                      <span className="font-bold text-slate-600">کد رهگیری</span>
                      <span className="text-left font-extrabold text-brand-navy" dir="ltr">{detail.trackingNumber ?? "—"}</span>
                    </div>
                  ) : null}
                </section>
              ) : null}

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
                        {/* بیلد 024 — داوری ادمین: تأیید مرجوعی محصول → بازگشت موجودی + مبلغ امانی */}
                        {objection.status === "OPEN" || objection.status === "ESCALATED" ? (
                          <ObjectionDecision
                            objectionId={objection.id}
                            onDecided={() => {
                              void reloadDetail(detail.id);
                            }}
                          />
                        ) : null}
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


/**
 * بیلد 024 — دکمه‌های داوری اعتراض/مرجوعی (تأیید → بازگشت موجودی + مبلغ امانی؛ رد → اعلان مشتری).
 * فقط با مجوز shops.manage روی سرور (PATCH /api/admin/objections/[id]/decide).
 */
function ObjectionDecision({ objectionId, onDecided }: { objectionId: string; onDecided: () => void }) {
  const [busy, setBusy] = useState<"APPROVED" | "REJECTED" | null>(null);
  const [note, setNote] = useState("");

  async function decide(decision: "APPROVED" | "REJECTED") {
    setBusy(decision);
    try {
      const { decideAdminObjection } = await import("@/services/admin-api");
      await decideAdminObjection(objectionId, decision, note.trim() || undefined);
      onDecided();
    } catch (error) {
      console.error("[admin-orders] objection decide failed:", error);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-2 space-y-2 border-t border-amber-200/70 pt-2">
      <input
        type="text"
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder="یادداشت داوری (اختیاری)..."
        aria-label="یادداشت داوری اعتراض"
        className="h-9 w-full rounded-lg border border-amber-200 bg-white px-3 text-[11.5px] outline-none focus:border-brand-teal"
      />
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          disabled={busy !== null}
          onClick={() => void decide("APPROVED")}
          className="min-h-[36px] flex-1 rounded-lg bg-emerald-600 text-[11px] font-black text-white hover:bg-emerald-700"
        >
          {busy === "APPROVED" ? "در حال تأیید..." : "تأیید مرجوعی"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy !== null}
          onClick={() => void decide("REJECTED")}
          className="min-h-[36px] flex-1 rounded-lg border-rose-200 text-[11px] font-black text-rose-700 hover:bg-rose-50"
        >
          {busy === "REJECTED" ? "در حال رد..." : "رد درخواست"}
        </Button>
      </div>
    </div>
  );
}
