"use client";

import { ChevronLeft, ChevronRight, Eye, ImageOff, Loader2, PackageSearch, RefreshCw, Search, ShoppingCart } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import type { AdminRole } from "@shared/admin-rbac";
import { roleHasPermission } from "@shared/admin-rbac";
import { SHOP_CATEGORIES_REGISTRY, getShopCategoryIcon, getShopCategoryLabel } from "@shared/shop-categories";
import { toPersianDigits } from "@shared/installer-catalog";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { LiveBadge, SectionBanner } from "@/components/admin/parts";
import {
  fetchAdminProductsPage,
  setAdminProductActive,
  type AdminProductRow,
  type AdminProductStockStatus,
  type AdminProductsStats,
} from "@/services/admin-api";
import { cn } from "@/lib/utils";

/**
 * محصولات فروشگاه‌ها — بیلد 022 (بخش ۱۱ دستور مالک).
 *
 *  - ۴ کارت آمار واقعی از /api/admin/products (محصول کل / فعال / فروشگاه دارای محصول / سفارش ۲۴ ساعت)
 *  - فیلترها: جستجو (debounce ۳۰۰ms)، دسته، وضعیت فعال، وضعیت موجودی + صفحه‌بندی
 *  - جدول: بندانگشتی، فروشگاه (با نشان وضعیت غیرفعال)، دسته، قیمت (با خط‌خورده)، موجودی، آمار، وضعیت
 *  - عملیات «غیرفعال/فعال‌سازی» فقط برای نقش‌های دارای «products.manage» — دلیل الزامی (≥۵ کاراکتر) + Audit سمت سرور
 *  - صادقانه: مرجوعی‌ها و اختلافات سفارش محصول در بیلد ۰۲۴ (داوری) رسیدگی می‌شود.
 */

interface ProductsSectionProps {
  role: AdminRole;
}

interface ProductsFilters {
  q: string;
  categoryCode: string;
  isActive: "true" | "false" | "all";
  stockStatus: AdminProductStockStatus | "all";
}

const EMPTY_FILTERS: ProductsFilters = {
  q: "",
  categoryCode: "all",
  isActive: "all",
  stockStatus: "all",
};

const STOCK_BADGE_FA: Record<AdminProductStockStatus, { label: string; classes: string }> = {
  "in-stock": { label: "موجود", classes: "border-emerald-200 bg-emerald-50 text-emerald-700" },
  "low-stock": { label: "موجودی کم", classes: "border-amber-200 bg-amber-50 text-amber-700" },
  "out-of-stock": { label: "ناموجود", classes: "border-rose-200 bg-rose-50 text-rose-700" },
};

/** وضعیت فروشگاه — فقط وقتی ACTIVE نیست نشان داده می‌شود */
const SHOP_STATUS_BADGE_FA: Record<string, { label: string; classes: string }> = {
  PENDING_VERIFICATION: { label: "در انتظار تأیید", classes: "border-amber-200 bg-amber-50 text-amber-700" },
  REJECTED: { label: "رد شده", classes: "border-rose-200 bg-rose-50 text-rose-700" },
  SUSPENDED: { label: "تعلیق‌شده", classes: "border-rose-200 bg-rose-50 text-rose-700" },
  INCOMPLETE: { label: "ناقص", classes: "border-slate-200 bg-slate-100 text-slate-600" },
};

function formatToman(value: number): string {
  return `${value.toLocaleString("fa-IR")} تومان`;
}

export function ProductsSection({ role }: ProductsSectionProps) {
  const canManage = roleHasPermission(role, "products.manage");

  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<ProductsFilters>(EMPTY_FILTERS);
  const [rows, setRows] = useState<AdminProductRow[]>([]);
  const [stats, setStats] = useState<AdminProductsStats | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // غیرفعال/فعال‌سازی با دلیل
  const [actionTarget, setActionTarget] = useState<AdminProductRow | null>(null);
  const [actionReason, setActionReason] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // debounce جستجو ۳۰۰ms — مثل بخش کاربران
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setFilters((previous) => ({ ...previous, q: query.trim() }));
      setPage(1);
    }, 300);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query]);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await fetchAdminProductsPage({
        q: filters.q || undefined,
        categoryCode: filters.categoryCode,
        isActive: filters.isActive,
        stockStatus: filters.stockStatus,
        page,
        pageSize,
      });
      setRows(result.products);
      setStats(result.stats);
      setTotal(result.total);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "خطا در دریافت محصولات");
    } finally {
      setLoading(false);
    }
  }, [filters, page, pageSize]);

  useEffect(() => {
    void load();
  }, [load]);

  function updateFilter<K extends keyof ProductsFilters>(key: K, value: ProductsFilters[K]) {
    setFilters((previous) => ({ ...previous, [key]: value }));
    setPage(1);
  }

  async function submitToggle() {
    if (!actionTarget) return;
    const nextActive = !actionTarget.isActive;
    if (!nextActive && actionReason.trim().length < 5) {
      setActionError("دلیل غیرفعال‌سازی الزامی است (حداقل ۵ کاراکتر).");
      return;
    }
    setActionBusy(true);
    setActionError(null);
    try {
      await setAdminProductActive(actionTarget.id, nextActive, actionReason.trim());
      toast.success(nextActive ? "محصول فعال شد." : "محصول غیرفعال شد و از ویترین حذف گردید.");
      setActionTarget(null);
      setActionReason("");
      await load();
    } catch (error) {
      // پیام فارسی سرور عیناً نمایش داده می‌شود
      const message = error instanceof Error ? error.message : "خطا در تغییر وضعیت محصول";
      setActionError(message);
      toast.error(message);
    } finally {
      setActionBusy(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const rangeStart = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = Math.min(total, page * pageSize);
  const hasFilters = filters.q !== "" || filters.categoryCode !== "all" || filters.isActive !== "all" || filters.stockStatus !== "all";

  return (
    <div className="space-y-5">
      <SectionBanner
        live
        extra="دیده‌بانی جهانی محصولات همه فروشگاه‌ها؛ غیرفعال‌سازی فقط برای نقش‌های دارای مجوز «مدیریت جهانی محصولات» است و با دلیل در Audit Log ثبت می‌شود."
      />

      {/* ── کارت‌های آمار — داده واقعی از endpoint محصولات ── */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "محصول در پلتفرم", value: stats?.totalProducts ?? 0, icon: PackageSearch, tone: "bg-brand-navy/5 text-brand-navy" },
          { label: "محصول فعال", value: stats?.activeProducts ?? 0, icon: PackageSearch, tone: "bg-emerald-50 text-emerald-700" },
          { label: "فروشگاه دارای محصول", value: stats?.shopsWithProducts ?? 0, icon: PackageSearch, tone: "bg-brand-teal-light text-brand-teal" },
          { label: "سفارش محصول در ۲۴ ساعت", value: stats?.productOrders24h ?? 0, icon: ShoppingCart, tone: "bg-amber-50 text-amber-600" },
        ].map((card) => (
          <div key={card.label} className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500">{card.label}</span>
              <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl", card.tone)}>
                <card.icon className="size-4.5" strokeWidth={1.9} aria-hidden="true" />
              </span>
            </div>
            <p className="mt-2.5 text-xl font-black text-brand-navy">{toPersianDigits(card.value)}</p>
          </div>
        ))}
      </div>

      {/* ── فیلترها ── */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div>
            <Label htmlFor="p-search" className="text-[11.5px] font-bold text-slate-500">جستجوی عنوان</Label>
            <div className="relative mt-1">
              <Search className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <Input
                id="p-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="نام محصول…"
                aria-label="جستجوی عنوان محصول"
                className="h-10 pr-9 text-[12.5px]"
              />
            </div>
          </div>
          <div>
            <Label htmlFor="p-category" className="text-[11.5px] font-bold text-slate-500">دسته</Label>
            <Select
              value={filters.categoryCode}
              onValueChange={(value) => updateFilter("categoryCode", value)}
            >
              <SelectTrigger id="p-category" className="mt-1 h-10 text-[12.5px]">
                <SelectValue placeholder="همه دسته‌ها" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">همه دسته‌ها</SelectItem>
                {SHOP_CATEGORIES_REGISTRY.map((category) => (
                  <SelectItem key={category.code} value={category.code}>
                    {category.icon} {category.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="p-active" className="text-[11.5px] font-bold text-slate-500">وضعیت</Label>
            <Select
              value={filters.isActive}
              onValueChange={(value) => updateFilter("isActive", value as ProductsFilters["isActive"])}
            >
              <SelectTrigger id="p-active" className="mt-1 h-10 text-[12.5px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">همه</SelectItem>
                <SelectItem value="true">فعال</SelectItem>
                <SelectItem value="false">غیرفعال</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="p-stock" className="text-[11.5px] font-bold text-slate-500">موجودی</Label>
            <Select
              value={filters.stockStatus}
              onValueChange={(value) => updateFilter("stockStatus", value as ProductsFilters["stockStatus"])}
            >
              <SelectTrigger id="p-stock" className="mt-1 h-10 text-[12.5px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">همه</SelectItem>
                <SelectItem value="in-stock">موجود</SelectItem>
                <SelectItem value="low-stock">موجودی کم</SelectItem>
                <SelectItem value="out-of-stock">ناموجود</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={() => void load()}
            className="h-9 gap-1.5 px-3 text-[12px]"
          >
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} aria-hidden="true" />
            تازه‌سازی
          </Button>
          {hasFilters ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setFilters(EMPTY_FILTERS);
                setPage(1);
              }}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-50"
            >
              پاک کردن فیلترها
            </button>
          ) : null}
          <span className="ms-auto text-[11px] font-bold text-slate-500">
            نمایش {toPersianDigits(rangeStart)} از {toPersianDigits(rangeEnd)} — مجموع {toPersianDigits(total)} محصول
          </span>
        </div>
      </section>

      {/* ── جدول محصولات ── */}
      <section className="rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 p-4">
          <h2 className="text-sm font-extrabold text-brand-navy">محصولات فروشگاه‌ها</h2>
          <LiveBadge />
        </div>
        {loading ? (
          <div aria-busy="true" aria-label="در حال دریافت محصولات" className="flex h-40 items-center justify-center">
            <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
          </div>
        ) : loadError ? (
          <div role="alert" className="p-5 text-sm font-bold text-rose-800">{loadError}</div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-3 p-10 text-center">
            <PackageSearch className="size-10 text-slate-300" aria-hidden="true" />
            <p className="text-sm font-bold text-slate-500">
              محصولی با این فیلترها یافت نشد — هنوز فروشگاهی محصولی ثبت نکرده یا فیلترها را باز کنید.
            </p>
          </div>
        ) : (
          <div className="scrollbar-thin max-h-[32rem] overflow-y-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>محصول</TableHead>
                  <TableHead>فروشگاه</TableHead>
                  <TableHead>دسته</TableHead>
                  <TableHead>قیمت</TableHead>
                  <TableHead>موجودی</TableHead>
                  <TableHead>آمار</TableHead>
                  <TableHead>وضعیت</TableHead>
                  <TableHead className="sr-only">عملیات</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((product) => {
                  const stockBadge = STOCK_BADGE_FA[product.stockStatus] ?? STOCK_BADGE_FA["in-stock"];
                  const shopBadge = SHOP_STATUS_BADGE_FA[product.shopStatus];
                  return (
                    <TableRow key={product.id}>
                      <TableCell className="max-w-[15rem]">
                        <div className="flex items-center gap-2.5">
                          {product.photoCover ? (
                             
                            <img
                              src={product.photoCover}
                              alt={`تصویر ${product.title}`}
                              className="size-10 shrink-0 rounded-xl border border-slate-200 object-cover"
                              loading="lazy"
                            />
                          ) : (
                            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-400">
                              <ImageOff className="size-4" aria-hidden="true" />
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-[13px] font-extrabold text-brand-navy" title={product.title}>{product.title}</p>
                            {product.isFeatured ? (
                              <span className="mt-0.5 inline-flex items-center rounded-full border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[9.5px] font-black text-violet-700">
                                ⭐ ویژه
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-[13px]">
                        <span className="font-bold text-slate-700">🏪 {product.shopName}</span>
                        {product.shopStatus !== "ACTIVE" ? (
                          <span className={cn("mt-1 block w-fit rounded-full border px-1.5 py-0.5 text-[9.5px] font-black", (shopBadge ?? SHOP_STATUS_BADGE_FA.INCOMPLETE).classes)}>
                            {(shopBadge ?? SHOP_STATUS_BADGE_FA.INCOMPLETE).label}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-[12.5px] text-slate-600">
                        {getShopCategoryIcon(product.categoryCode)} {getShopCategoryLabel(product.categoryCode)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-[12.5px]">
                        <span className="font-extrabold text-brand-teal-dark">{formatToman(product.price)}</span>
                        {product.comparePrice != null && product.comparePrice > product.price ? (
                          <span className="mr-2 text-[11px] text-slate-400 line-through">{formatToman(product.comparePrice)}</span>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-black", stockBadge.classes)}>
                          {stockBadge.label}
                        </span>
                        <span className="mr-1.5 text-[11px] text-slate-500">{toPersianDigits(product.stock)} عدد</span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-[11.5px] text-slate-500">
                        <span title="بازدید">👁 {toPersianDigits(product.viewsCount)}</span>
                        <span className="mr-2.5" title="فروش موفق">🛒 {toPersianDigits(product.salesCount)}</span>
                      </TableCell>
                      <TableCell>
                        <Badge
                          className={cn(
                            "border px-2.5 py-0.5 text-[10.5px] font-black",
                            product.isActive
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-50"
                              : "border-slate-200 bg-slate-100 text-slate-500 hover:bg-slate-100",
                          )}
                        >
                          {product.isActive ? "فعال" : "غیرفعال"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {canManage ? (
                          <Button
                            type="button"
                            variant={product.isActive ? "outline" : "ghost"}
                            size="sm"
                            onClick={() => {
                              setActionTarget(product);
                              setActionReason("");
                              setActionError(null);
                            }}
                            className={cn(
                              "h-8 gap-1.5 px-2.5 text-xs font-bold",
                              product.isActive
                                ? "border-rose-200 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                                : "text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800",
                            )}
                          >
                            {product.isActive ? "غیرفعال‌سازی" : "فعال‌سازی"}
                          </Button>
                        ) : (
                          <span className="text-[10.5px] text-slate-400" title="نقش شما مجوز «مدیریت جهانی محصولات» را ندارد">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}

        {/* صفحه‌بندی */}
        {total > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 p-4">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPage((previous) => Math.max(1, previous - 1))}
                disabled={page <= 1 || loading}
                className="h-8 gap-1 px-2.5 text-xs"
                aria-label="صفحه قبل"
              >
                <ChevronRight className="size-3.5" aria-hidden="true" />
                قبلی
              </Button>
              <span className="text-[11.5px] font-bold text-slate-600">
                صفحه {toPersianDigits(page)} از {toPersianDigits(totalPages)}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPage((previous) => Math.min(totalPages, previous + 1))}
                disabled={page >= totalPages || loading}
                className="h-8 gap-1 px-2.5 text-xs"
                aria-label="صفحه بعد"
              >
                بعدی
                <ChevronLeft className="size-3.5" aria-hidden="true" />
              </Button>
            </div>
            <div className="flex items-center gap-2 text-[11.5px]">
              <span className="font-bold text-slate-500">تعداد در صفحه:</span>
              <Select
                value={String(pageSize)}
                onValueChange={(value) => {
                  setPageSize(Number(value));
                  setPage(1);
                }}
              >
                <SelectTrigger className="h-8 w-[4.5rem] text-xs" aria-label="تعداد در صفحه">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="10">{toPersianDigits(10)}</SelectItem>
                  <SelectItem value="20">{toPersianDigits(20)}</SelectItem>
                  <SelectItem value="50">{toPersianDigits(50)}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        ) : null}
      </section>

      {/* ── یادداشت صادقانه — داوری در بیلد ۰۲۴ ── */}
      <div role="note" className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
        <p className="text-xs font-bold leading-6 text-amber-900">
          🚧 مرجوعی‌ها و اختلافات سفارش محصول در بخش داوری (بیلد ۰۲۴) رسیدگی می‌شود — فعلاً از همین بخش قابل اقدام نیست و
          ادمین فقط وضعیت محصولات و غیرفعال‌سازی جهانی را مدیریت می‌کند.
        </p>
      </div>

      {/* ── دیالوگ غیرفعال/فعال‌سازی — دلیل الزامی ── */}
      <AlertDialog
        open={actionTarget != null}
        onOpenChange={(open) => {
          if (!open) {
            setActionTarget(null);
            setActionReason("");
            setActionError(null);
          }
        }}
      >
        <AlertDialogContent dir="rtl" className="max-w-md rounded-3xl">
          <AlertDialogHeader className="space-y-2 text-right">
            <AlertDialogTitle className="text-base font-black text-brand-navy">
              {actionTarget?.isActive ? "غیرفعال‌سازی محصول" : "فعال‌سازی محصول"}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-[12.5px] leading-6">
              {actionTarget?.isActive
                ? "محصول از ویترین، جستجو و خرید حذف می‌شود و نشان «ویژه» آن پاک می‌گردد. این اقدام در Audit Log ثبت می‌شود."
                : "محصول دوباره به ویترین و جستجوی پلتفرم برمی‌گردد."}
              {actionTarget ? (
                <span className="mt-2 block font-extrabold text-brand-navy">«{actionTarget.title}» — فروشگاه {actionTarget.shopName}</span>
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {actionTarget?.isActive ? (
            <div className="space-y-2">
              <Label htmlFor="p-action-reason" className="text-[12px] font-bold text-slate-600">
                دلیل غیرفعال‌سازی (حداقل ۵ کاراکتر — الزامی)
              </Label>
              <textarea
                id="p-action-reason"
                value={actionReason}
                onChange={(event) => setActionReason(event.target.value)}
                rows={3}
                placeholder="مثلاً: مغایرت با قوانین پلتفرم / گزارش تخلف / درخواست فروشگاه"
                aria-label="دلیل غیرفعال‌سازی محصول"
                className="w-full rounded-xl border border-slate-200 bg-white p-3 text-[12.5px] leading-6 outline-none focus:border-brand-teal"
              />
              <p className="text-[10.5px] text-slate-400">
                {toPersianDigits(actionReason.trim().length)} کاراکتر — حداقل ۵ کاراکتر لازم است.
              </p>
            </div>
          ) : null}
          {actionError ? (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[12px] font-bold text-rose-800">
              {actionError}
            </div>
          ) : null}
          <AlertDialogFooter className="flex-row-reverse gap-2">
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                void submitToggle();
              }}
              disabled={actionBusy || (Boolean(actionTarget?.isActive) && actionReason.trim().length < 5)}
              className={cn(
                "min-h-[40px] flex-1 font-extrabold",
                actionTarget?.isActive
                  ? "bg-rose-600 text-white hover:bg-rose-700"
                  : "bg-brand-teal text-white hover:bg-brand-teal-dark",
              )}
            >
              {actionBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              {actionTarget?.isActive ? "غیرفعال کن" : "فعال‌سازی محصول"}
            </AlertDialogAction>
            <AlertDialogCancel className="min-h-[40px] flex-1 font-bold">انصراف</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
