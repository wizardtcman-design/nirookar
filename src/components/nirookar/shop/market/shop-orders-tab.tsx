"use client";

import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Loader2,
  MapPin,
  PackageSearch,
  Save,
  Search,
  Truck,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import {
  PRODUCT_ORDER_STATUS_BADGE_CLASS,
  PRODUCT_ORDER_STATUS_FA,
  type ProductOrderStatus,
} from "@shared/shop-products";
import { toPersianDigits } from "@shared/installer-catalog";

import { AppTextField } from "@/components/nirookar/app-text-field";
import { HonestNotice } from "@/components/nirookar/honest-notice";
import { PrimaryButton } from "@/components/nirookar/primary-button";
import { countFa, faDate, faDateTime, moneyFa } from "@/components/nirookar/shop/market/market-format";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  cancelShopOrder,
  fetchShopOrderDetail,
  fetchShopOrders,
  updateShopOrderStatus,
  type ShopOrderDetail,
  type ShopOrderListItem,
  type ShopOrdersPage,
} from "@/services/shop-market-api";

const PAGE_SIZE = 8;

const ORDER_TABS: readonly { value: "new" | "preparing" | "shipped" | "delivered" | "cancelled" | "all"; label: string }[] = [
  { value: "new", label: "جدید" },
  { value: "preparing", label: "آماده‌سازی" },
  { value: "shipped", label: "ارسال‌شده" },
  { value: "delivered", label: "تحویل‌شده" },
  { value: "cancelled", label: "لغو‌شده" },
  { value: "all", label: "همه" },
];

const ESCROW_STATUS_FA: Record<string, string> = {
  NONE: "بدون امانی",
  PENDING: "در انتظار نگهداری امانی",
  HELD: "نزد پلتفرم (امانی)",
  RELEASED: "تسویه‌شده",
  REFUNDED: "مسترد شده",
};

interface OrderDetailState {
  order: ShopOrderDetail;
  allowedTransitions: string[];
}

function escrowStatusFa(status: string): string {
  return ESCROW_STATUS_FA[status] ?? status;
}

/* ═══════════════ کارت سفارش ═══════════════ */

function OrderCard({ order, onOpen }: { order: ShopOrderListItem; onOpen: (order: ShopOrderListItem) => void }) {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`مشاهده جزئیات سفارش ${order.orderNumber}`}
      onClick={() => onOpen(order)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen(order);
        }
      }}
      className="cursor-pointer rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm transition-colors hover:border-brand-coral/40"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p dir="ltr" className="text-right font-mono text-[13px] font-black text-brand-navy">
            {order.orderNumber}
          </p>
          <p className="mt-0.5 truncate text-[12px] text-slate-500">
            {order.customerName}
            {order.customerPhone ? ` · ${order.customerPhone}` : ""}
          </p>
        </div>
        <Badge variant="outline" className={cn("shrink-0 text-[10.5px] font-black", PRODUCT_ORDER_STATUS_BADGE_CLASS[order.status as ProductOrderStatus] ?? "")}>
          {order.statusLabel}
        </Badge>
      </div>

      <div className="mt-2.5 space-y-1.5">
        {order.itemPreviews.map((item, index) => (
          <div key={`${order.id}-${index}`} className="flex items-center gap-2">
            <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-50">
              {item.productPhoto ? (
                <img src={item.productPhoto} alt="" className="size-9 rounded-lg object-cover" />
              ) : (
                <span aria-hidden="true">🛍️</span>
              )}
            </span>
            <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-slate-600">{item.productTitle}</span>
            <span className="shrink-0 text-[11px] text-slate-400">×{toPersianDigits(item.quantity)}</span>
          </div>
        ))}
        {order.moreItems > 0 ? (
          <p className="text-[11px] font-bold text-brand-teal-dark">+{countFa(order.moreItems)} مورد دیگر</p>
        ) : null}
      </div>

      <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2.5">
        <span className="text-[11px] text-slate-400">{faDate(order.createdAt)}</span>
        <div className="flex items-center gap-2">
          {order.trackingNumber ? (
            <span dir="ltr" className="rounded-md bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
              {order.trackingNumber}
            </span>
          ) : null}
          <span className="text-[13px] font-black text-brand-teal-dark">{moneyFa(order.productTotal)}</span>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════ تب سفارش‌های فروشگاه ═══════════════ */

export function ShopOrdersTab() {
  const [statusTab, setStatusTab] = useState<"new" | "preparing" | "shipped" | "delivered" | "cancelled" | "all">("new");
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);

  const [data, setData] = useState<ShopOrdersPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // جزئیات
  const [detail, setDetail] = useState<OrderDetailState | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [internalNote, setInternalNote] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [acting, setActing] = useState(false);

  // مودال ثبت ارسال
  const [shipDialogOrder, setShipDialogOrder] = useState<ShopOrderDetail | null>(null);
  const [trackingNumber, setTrackingNumber] = useState("");
  const [shipError, setShipError] = useState<string | null>(null);

  // لغو سفارش
  const [cancelOrderId, setCancelOrderId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await fetchShopOrders({
        status: statusTab,
        q: searchQuery || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        page,
        pageSize: PAGE_SIZE,
      });
      setData(result);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "خطا در خواندن سفارش‌ها");
    } finally {
      setLoading(false);
    }
  }, [statusTab, searchQuery, dateFrom, dateTo, page]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchQuery(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const orders = data?.orders ?? [];
  const total = data?.total ?? 0;
  const rangeStart = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * PAGE_SIZE, total);

  async function openDetail(order: ShopOrderListItem): Promise<void> {
    setDetail(null);
    setDetailError(null);
    setInternalNote("");
    setDetailLoading(true);
    try {
      const result = await fetchShopOrderDetail(order.id);
      setDetail(result);
      setInternalNote(result.order.internalNote);
    } catch (error) {
      setDetailError(error instanceof Error ? error.message : "خطا در خواندن سفارش");
    } finally {
      setDetailLoading(false);
    }
  }

  async function refreshDetail(): Promise<void> {
    if (!detail) return;
    try {
      const result = await fetchShopOrderDetail(detail.order.id);
      setDetail(result);
    } catch {
      // جزئیات تازه‌سازی نشد — لیست مهم‌تر است
    }
  }

  /* تغییر وضعیت — بر اساس انتقال‌های مجاز سرور */
  async function handleTransition(order: ShopOrderDetail, status: "PREPARING" | "SHIPPED" | "DELIVERED", tracking?: string): Promise<void> {
    setActing(true);
    try {
      await updateShopOrderStatus(order.id, { status, trackingNumber: tracking });
      toast.success(`وضعیت سفارش به «${PRODUCT_ORDER_STATUS_FA[status]}» تغییر کرد ✅`);
      setShipDialogOrder(null);
      setTrackingNumber("");
      await Promise.all([refreshDetail(), void load()]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تغییر وضعیت ناموفق بود");
    } finally {
      setActing(false);
    }
  }

  /* ذخیره یادداشت داخلی — فقط خود فروشگاه می‌بیند */
  async function handleSaveNote(): Promise<void> {
    if (!detail) return;
    setSavingNote(true);
    try {
      await updateShopOrderStatus(detail.order.id, { internalNote });
      toast.success("یادداشت داخلی ذخیره شد ✅");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "ذخیره یادداشت ناموفق بود");
    } finally {
      setSavingNote(false);
    }
  }

  /* لغو سفارش — دلیل حداقل ۱۰ کاراکتر */
  async function handleCancel(): Promise<void> {
    if (!cancelOrderId) return;
    if (cancelReason.trim().length < 10) {
      toast.error("دلیل لغو باید حداقل ۱۰ کاراکتر باشد.");
      return;
    }
    setActing(true);
    try {
      await cancelShopOrder(cancelOrderId, cancelReason.trim());
      toast.success("سفارش لغو شد و امانی مشتری مسترد می‌شود");
      setCancelOrderId(null);
      setCancelReason("");
      await Promise.all([refreshDetail(), void load()]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "لغو سفارش ناموفق بود");
    } finally {
      setActing(false);
    }
  }

  const transitions = detail?.allowedTransitions ?? [];
  const order = detail?.order ?? null;

  return (
    <div className="space-y-4">
      {/* ── تب‌های وضعیت ── */}
      <Tabs
        value={statusTab}
        onValueChange={(value) => {
          setStatusTab(value as typeof statusTab);
          setPage(1);
        }}
      >
        <TabsList aria-label="فیلتر وضعیت سفارش‌ها" className="grid h-auto w-full grid-cols-3 gap-1 rounded-2xl bg-slate-100 p-1 sm:grid-cols-6">
          {ORDER_TABS.map((tab) => (
            <TabsTrigger
              key={tab.value}
              value={tab.value}
              className="min-h-[40px] rounded-xl px-2 text-[12px] font-bold data-[state=active]:bg-white data-[state=active]:text-brand-navy data-[state=active]:shadow-sm"
            >
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {/* ── جستجو و بازه تاریخ ── */}
      <div className="space-y-2 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <Input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="جستجوی شماره سفارش یا محصول..."
            aria-label="جستجوی سفارش"
            className="h-11 rounded-xl border-slate-200 pr-4 pl-10 text-[14px]"
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <Label htmlFor="orders-date-from" className="mb-1 block text-[11px] font-bold text-slate-500">
              از تاریخ
            </Label>
            <Input
              id="orders-date-from"
              type="date"
              value={dateFrom}
              onChange={(event) => {
                setDateFrom(event.target.value);
                setPage(1);
              }}
              aria-label="از تاریخ"
              className="h-11 rounded-xl border-slate-200 text-[13px]"
              dir="ltr"
            />
          </div>
          <div>
            <Label htmlFor="orders-date-to" className="mb-1 block text-[11px] font-bold text-slate-500">
              تا تاریخ
            </Label>
            <Input
              id="orders-date-to"
              type="date"
              value={dateTo}
              onChange={(event) => {
                setDateTo(event.target.value);
                setPage(1);
              }}
              aria-label="تا تاریخ"
              className="h-11 rounded-xl border-slate-200 text-[13px]"
              dir="ltr"
            />
          </div>
        </div>
      </div>

      {/* ── لیست سفارش‌ها ── */}
      {loading ? (
        <div aria-busy="true" aria-label="در حال بارگذاری سفارش‌ها" className="flex h-40 items-center justify-center rounded-2xl border border-slate-200/80 bg-white">
          <Loader2 className="size-6 animate-spin text-brand-coral" aria-hidden="true" />
        </div>
      ) : loadError ? (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-800">
          {loadError}
        </div>
      ) : orders.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <PackageSearch className="size-10 text-slate-300" aria-hidden="true" />
          <p className="text-[14px] font-black text-brand-navy">سفارشی در این وضعیت نیست</p>
          <p className="max-w-xs text-[12px] leading-6 text-slate-500">
            سفارش‌های محصول مشتری‌ها پس از پرداخت امانی اینجا ظاهر می‌شوند.
          </p>
        </div>
      ) : (
        <>
          <ul className="space-y-2.5" aria-label="لیست سفارش‌ها">
            {orders.map((row) => (
              <li key={row.id}>
                <OrderCard order={row} onOpen={(item) => void openDetail(item)} />
              </li>
            ))}
          </ul>

          {/* صفحه‌بندی */}
          <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white p-2.5">
            <span className="text-[12px] font-bold text-slate-600">
              {total > 0
                ? `نمایش ${toPersianDigits(rangeStart)} تا ${toPersianDigits(rangeEnd)} از ${countFa(total)} سفارش`
                : "بدون سفارش"}
            </span>
            <div className="flex gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="icon"
                disabled={page <= 1}
                aria-label="صفحه قبل"
                onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                className="size-11 rounded-xl border-slate-200"
              >
                <ChevronRight className="size-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                disabled={rangeEnd >= total}
                aria-label="صفحه بعد"
                onClick={() => setPage((prev) => prev + 1)}
                className="size-11 rounded-xl border-slate-200"
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </>
      )}

      {/* ── دیالوگ جزئیات سفارش ── */}
      <Dialog open={detailLoading || detail !== null || detailError !== null} onOpenChange={(open) => !open && (setDetail(null), setDetailError(null))}>
        <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto rounded-3xl sm:max-w-2xl">
          {detailLoading ? (
            <div aria-busy="true" aria-label="در حال خواندن سفارش" className="flex h-40 items-center justify-center">
              <Loader2 className="size-6 animate-spin text-brand-coral" aria-hidden="true" />
            </div>
          ) : detailError ? (
            <div role="alert" className="rounded-2xl bg-rose-50 p-4 text-sm font-bold text-rose-700">
              {detailError}
            </div>
          ) : order ? (
            <div className="space-y-4">
              <DialogHeader className="text-right">
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  <span dir="ltr" className="font-mono">{order.orderNumber}</span>
                  <Badge variant="outline" className={cn("text-[10.5px] font-black", PRODUCT_ORDER_STATUS_BADGE_CLASS[order.status as ProductOrderStatus] ?? "")}>
                    {order.statusLabel}
                  </Badge>
                  {order.bnplRequested ? (
                    <Badge variant="outline" className="border-violet-200 bg-violet-50 text-[10.5px] font-black text-violet-700">
                      درخواست پرداخت اقساطی
                    </Badge>
                  ) : null}
                </DialogTitle>
                <DialogDescription>
                  مشتری: {order.customerName} · ثبت: {faDateTime(order.createdAt)}
                </DialogDescription>
              </DialogHeader>

              {/* اقلام */}
              <section aria-label="اقلام سفارش" className="space-y-2 rounded-2xl border border-slate-200 p-3">
                <p className="text-[12px] font-black text-brand-navy">اقلام سفارش</p>
                <ul className="space-y-2">
                  {order.items.map((item) => (
                    <li key={item.id} className="flex items-center gap-2.5">
                      <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-50">
                        {item.productPhoto ? (
                          <img src={item.productPhoto} alt="" className="size-11 rounded-lg object-cover" />
                        ) : (
                          <span aria-hidden="true">🛍️</span>
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12.5px] font-bold text-brand-navy">{item.productTitle}</p>
                        <p className="text-[11px] text-slate-500">
                          {moneyFa(item.unitPriceAfterDiscount)} × {toPersianDigits(item.quantity)}
                        </p>
                      </div>
                      <span className="shrink-0 text-[12.5px] font-black text-brand-teal-dark">{moneyFa(item.lineTotal)}</span>
                    </li>
                  ))}
                </ul>
                <div className="space-y-1 border-t border-slate-100 pt-2 text-[12px]">
                  <div className="flex justify-between text-slate-500">
                    <span>جمع جزء</span>
                    <span>{moneyFa(order.productSubtotal)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-600">
                    <span>تخفیف</span>
                    <span>−{moneyFa(order.productDiscount)}</span>
                  </div>
                  <div className="flex justify-between text-slate-500">
                    <span>ارسال</span>
                    <span>{moneyFa(order.productShipping)}</span>
                  </div>
                  <div className="flex justify-between pt-1 text-[14px] font-black text-brand-navy">
                    <span>مبلغ نهایی</span>
                    <span>{moneyFa(order.productTotal)}</span>
                  </div>
                </div>
              </section>

              {/* ارسال */}
              <section aria-label="اطلاعات ارسال" className="rounded-2xl border border-slate-200 p-3">
                <p className="mb-2 flex items-center gap-1.5 text-[12px] font-black text-brand-navy">
                  <MapPin className="size-4 text-brand-coral" aria-hidden="true" />
                  اطلاعات ارسال
                </p>
                {order.shippingLocked ? (
                  <HonestNotice
                    title="🔒 آدرس و شماره گیرنده قفل است"
                    body="آدرس و شماره گیرنده پس از پرداخت امانی مشتری باز می‌شود — تا آن زمان به هیچ وجه در دسترس نیست."
                  />
                ) : (
                  <div className="space-y-1.5 text-[12.5px] text-slate-600">
                    <p>{order.shippingAddress ?? "—"}</p>
                    {order.shippingPhone ? (
                      <p dir="ltr" className="text-right font-mono text-[13px] text-brand-navy">{order.shippingPhone}</p>
                    ) : null}
                    {order.shippingNotes ? (
                      <p className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11.5px] text-slate-500">
                        یادداشت مشتری: {order.shippingNotes}
                      </p>
                    ) : null}
                  </div>
                )}
                {order.trackingNumber ? (
                  <p className="mt-2 flex items-center gap-1.5 text-[12px] font-bold text-brand-teal-dark">
                    <Truck className="size-4" aria-hidden="true" />
                    کد رهگیری: <span dir="ltr" className="font-mono">{order.trackingNumber}</span>
                  </p>
                ) : null}
              </section>

              {/* امانی و تسویه */}
              <section aria-label="وضعیت امانی" className="rounded-2xl border border-slate-200 p-3">
                <p className="mb-2 text-[12px] font-black text-brand-navy">امانی و تسویه — {escrowStatusFa(order.escrowStatus)}</p>
                {order.escrow ? (
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-slate-50 p-2">
                      <p className="text-[10px] text-slate-400">مبلغ امانی</p>
                      <p className="text-[12.5px] font-black text-brand-navy">{moneyFa(order.escrow.amountCaptured)}</p>
                    </div>
                    <div className="rounded-xl bg-emerald-50 p-2">
                      <p className="text-[10px] text-slate-400">سهم فروشگاه</p>
                      <p className="text-[12.5px] font-black text-emerald-700">{moneyFa(order.escrow.shopShareAmount)}</p>
                    </div>
                    <div className="rounded-xl bg-amber-50 p-2">
                      <p className="text-[10px] text-slate-400">کارمزد پلتفرم</p>
                      <p className="text-[12.5px] font-black text-amber-700">{moneyFa(order.escrow.platformShareAmount)}</p>
                    </div>
                  </div>
                ) : (
                  <p className="text-[12px] text-slate-500">هنوز پرداخت امانی ثبت نشده است.</p>
                )}
              </section>

              {/* تایم‌لاین */}
              <section aria-label="تایم‌لاین سفارش" className="rounded-2xl border border-slate-200 p-3">
                <p className="mb-3 text-[12px] font-black text-brand-navy">تایم‌لاین سفارش</p>
                <ol className="relative space-y-4 border-r-2 border-slate-100 pr-4">
                  {order.timeline.map((event) => (
                    <li key={event.id} className="relative">
                      <span className="absolute -right-[21px] top-1 size-3 rounded-full border-2 border-white bg-brand-teal ring-2 ring-brand-teal/20" aria-hidden="true" />
                      <p className="text-[12.5px] font-black text-brand-navy">{event.toStatusLabel}</p>
                      {event.note ? <p className="mt-0.5 text-[11.5px] text-slate-500">{event.note}</p> : null}
                      <p className="mt-0.5 text-[10.5px] text-slate-400">
                        {faDateTime(event.createdAt)}
                        {event.actorName ? ` · ${event.actorName}` : ""}
                      </p>
                    </li>
                  ))}
                </ol>
              </section>

              {/* یادداشت داخلی */}
              <section aria-label="یادداشت داخلی" className="rounded-2xl border border-slate-200 p-3">
                <Label htmlFor="order-internal-note" className="mb-1.5 block text-[12px] font-black text-brand-navy">
                  یادداشت داخلی فروشگاه (فقط خودتان می‌بینید)
                </Label>
                <Textarea
                  id="order-internal-note"
                  value={internalNote}
                  onChange={(event) => setInternalNote(event.target.value)}
                  rows={2}
                  placeholder="مثال: مشتری گفت ساعت ۶ عصر تماس بگیریم"
                  className="min-h-[64px] rounded-xl border-slate-200 text-[13px]"
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={savingNote}
                  onClick={() => void handleSaveNote()}
                  className="mt-2 min-h-[44px] w-full rounded-xl border-brand-teal/40 bg-white text-brand-teal-dark hover:bg-brand-teal-light/50"
                >
                  {savingNote ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Save className="size-4" aria-hidden="true" />}
                  ذخیره یادداشت
                </Button>
              </section>

              {/* اقدامات — بر اساس انتقال‌های مجاز سرور */}
              {transitions.length > 0 ? (
                <section aria-label="اقدامات سفارش" className="space-y-2">
                  {transitions.includes("PREPARING") ? (
                    <PrimaryButton
                      type="button"
                      disabled={acting}
                      onClick={() => void handleTransition(order, "PREPARING")}
                    >
                      <ClipboardList className="size-5" aria-hidden="true" />
                      شروع آماده‌سازی
                    </PrimaryButton>
                  ) : null}
                  {transitions.includes("SHIPPED") ? (
                    <PrimaryButton
                      type="button"
                      variant="coral"
                      disabled={acting}
                      onClick={() => {
                        setTrackingNumber("");
                        setShipError(null);
                        setShipDialogOrder(order);
                      }}
                    >
                      <Truck className="size-5" aria-hidden="true" />
                      ثبت ارسال
                    </PrimaryButton>
                  ) : null}
                  {transitions.includes("DELIVERED") ? (
                    <PrimaryButton type="button" disabled={acting} onClick={() => void handleTransition(order, "DELIVERED")}>
                      تحویل شد
                    </PrimaryButton>
                  ) : null}
                  {transitions.includes("CANCELLED") ? (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={acting}
                      onClick={() => {
                        setCancelReason("");
                        setCancelOrderId(order.id);
                      }}
                      className="min-h-[44px] w-full rounded-xl border-rose-300 bg-white text-rose-600 hover:bg-rose-50"
                    >
                      لغو سفارش
                    </Button>
                  ) : null}
                </section>
              ) : null}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* ── مودال ثبت ارسال (کد رهگیری) ── */}
      <Dialog open={shipDialogOrder !== null} onOpenChange={(open) => !open && setShipDialogOrder(null)}>
        <DialogContent className="max-w-sm rounded-3xl">
          <DialogHeader className="text-right">
            <DialogTitle className="flex items-center gap-2">
              <Truck className="size-5 text-brand-coral" aria-hidden="true" />
              ثبت ارسال سفارش
            </DialogTitle>
            <DialogDescription>
              کد رهگیری پست یا پیک را وارد کنید — الزامی و حداقل ۳ کاراکتر.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <AppTextField
              id="tracking-number"
              name="tracking-number"
              label="کد رهگیری *"
              value={trackingNumber}
              onChange={setTrackingNumber}
              dir="ltr"
              placeholder="مثال: 12345678901234567"
              error={shipError ?? undefined}
            />
            <PrimaryButton
              type="button"
              variant="coral"
              disabled={acting}
              onClick={() => {
                if (!shipDialogOrder) return;
                if (trackingNumber.trim().length < 3) {
                  setShipError("کد رهگیری باید حداقل ۳ کاراکتر باشد.");
                  return;
                }
                void handleTransition(shipDialogOrder, "SHIPPED", trackingNumber.trim());
              }}
            >
              {acting ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : null}
              ثبت و اعلام ارسال
            </PrimaryButton>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── تأیید لغو سفارش ── */}
      <AlertDialog open={cancelOrderId !== null} onOpenChange={(open) => !open && setCancelOrderId(null)}>
        <AlertDialogContent className="rounded-3xl">
          <AlertDialogHeader className="text-right">
            <AlertDialogTitle>لغو سفارش؟</AlertDialogTitle>
            <AlertDialogDescription>
              امانی مشتری مسترد می‌شود و سفارش به وضعیت «لغو شده» می‌رود. دلیل لغو (حداقل ۱۰ کاراکتر) الزامی است.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea
            value={cancelReason}
            onChange={(event) => setCancelReason(event.target.value)}
            rows={3}
            placeholder="مثال: موجودی این کالا به پایان رسیده است"
            aria-label="دلیل لغو سفارش"
            className="min-h-[80px] rounded-xl border-slate-200 text-[13px]"
          />
          <AlertDialogFooter className="flex-row-reverse gap-2">
            <AlertDialogCancel className="mt-0 rounded-xl">انصراف</AlertDialogCancel>
            <AlertDialogAction
              disabled={acting}
              onClick={(event) => {
                event.preventDefault();
                void handleCancel();
              }}
              className="rounded-xl bg-rose-600 text-white hover:bg-rose-700"
            >
              لغو سفارش
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
