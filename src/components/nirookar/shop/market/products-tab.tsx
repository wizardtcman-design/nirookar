"use client";

import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Eye,
  Loader2,
  MoreHorizontal,
  Package,
  PackageOpen,
  Pencil,
  Percent,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { SHOP_PRODUCT_SORT_FA, type ShopProductSort } from "@shared/shop-products";
import type { AvailabilityStatus } from "@shared/inventory-core";
import { toPersianDigits } from "@shared/installer-catalog";
import { getShopCategoryLabel, SHOP_CATEGORIES_REGISTRY } from "@shared/shop-categories";

import { HonestNotice } from "@/components/nirookar/honest-notice";
import { PrimaryButton } from "@/components/nirookar/primary-button";
import { ProductFormModal } from "@/components/nirookar/shop/market/product-form-modal";
import { countFa, moneyFa, AVAILABILITY_BADGE_CLASS } from "@/components/nirookar/shop/market/market-format";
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
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  bulkShopProducts,
  deleteShopProduct,
  fetchShopProducts,
  toggleShopProductActive,
  type ShopProduct,
  type ShopProductsPage,
} from "@/services/shop-market-api";

const PAGE_SIZE = 9;

interface ProductsTabProps {
  /** رفتن به تب تخفیف‌ها با محصول پیش‌انتخاب‌شده */
  onManageDiscounts: (productId?: string) => void;
  /** دسته پیش‌فرض فرم محصول — دسته خود فروشگاه */
  defaultCategoryCode: string;
}

/** کارت KPI بالای لیست محصولات */
function KpiCard({
  icon,
  label,
  value,
  sub,
  tone,
}: {
  icon: "package" | "check" | "alert" | "cart";
  label: string;
  value: string;
  sub?: string;
  tone: "navy" | "emerald" | "amber" | "teal";
}) {
  const toneClass: Record<typeof tone, string> = {
    navy: "bg-slate-100 text-brand-navy",
    emerald: "bg-emerald-50 text-emerald-600",
    amber: "bg-amber-50 text-amber-600",
    teal: "bg-brand-teal-light text-brand-teal-dark",
  };
  const Icon = icon === "package" ? Package : icon === "check" ? CircleCheck : icon === "alert" ? AlertTriangle : ShoppingCart;
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", toneClass[tone])}>
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-bold text-slate-500">{label}</p>
        <p className="truncate text-[16px] font-black text-brand-navy">{value}</p>
        {sub ? <p className="truncate text-[10px] text-slate-400">{sub}</p> : null}
      </div>
    </div>
  );
}

/**
 * تب «🛍️ محصولات من» — لیست با فیلتر، انتخاب گروهی، فعال/غیرفعال، حذف و
 * فرم ۴ گام ثبت/ویرایش محصول.
 */
export function ProductsTab({ onManageDiscounts, defaultCategoryCode }: ProductsTabProps) {
  const [list, setList] = useState<ShopProductsPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // فیلترها — جستجو با debounce ۳۰۰ms
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"true" | "false" | "all">("all");
  const [stockFilter, setStockFilter] = useState<AvailabilityStatus | "all">("all");
  const [sortFilter, setSortFilter] = useState<ShopProductSort>("newest");
  const [page, setPage] = useState(1);

  // انتخاب گروهی
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // مودال‌ها
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ShopProduct | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkCategoryOpen, setBulkCategoryOpen] = useState(false);
  const [bulkCategory, setBulkCategory] = useState("");
  const [busy, setBusy] = useState(false);

  // پرفروش‌ترین — KPI چهارم
  const [topSeller, setTopSeller] = useState<{ title: string; salesCount: number } | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await fetchShopProducts({
        q: searchQuery || undefined,
        categoryCode: categoryFilter !== "all" ? categoryFilter : undefined,
        isActive: statusFilter,
        stockStatus: stockFilter,
        sort: sortFilter,
        page,
        pageSize: PAGE_SIZE,
      });
      setList(result);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "خطا در خواندن محصولات");
    } finally {
      setLoading(false);
    }
  }, [searchQuery, categoryFilter, statusFilter, stockFilter, sortFilter, page]);

  useEffect(() => {
    void load();
  }, [load]);

  /* debounce جستجو — ۳۰۰ms */
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchQuery(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  /* پرفروش‌ترین محصول — برای KPI چهارم */
  useEffect(() => {
    let cancelled = false;
    fetchShopProducts({ sort: "top-selling", pageSize: 1, isActive: "true" })
      .then((result) => {
        if (cancelled) return;
        const top = result.products[0];
        setTopSeller(top && top.salesCount > 0 ? { title: top.title, salesCount: top.salesCount } : null);
      })
      .catch(() => {
        if (!cancelled) setTopSeller(null);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshTick]);

  const counters = list?.counters;
  const limits = list?.limits;
  const profileStatus = list?.profileStatus ?? "ACTIVE";
  const products = list?.products ?? [];
  const total = list?.total ?? 0;
  const rangeStart = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * PAGE_SIZE, total);

  function refresh(): void {
    void load();
    setRefreshTick((tick) => tick + 1);
  }

  /* فعال/غیرفعال کردن تک محصول */
  async function handleToggle(product: ShopProduct): Promise<void> {
    try {
      const result = await toggleShopProductActive(product.id);
      toast.success(result.isActive ? "محصول فعال شد و در ویترین دیده می‌شود ✅" : "محصول غیرفعال شد");
      setList((prev) =>
        prev
          ? {
              ...prev,
              products: prev.products.map((row) =>
                row.id === product.id ? { ...row, isActive: result.isActive } : row,
              ),
            }
          : prev,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تغییر وضعیت ناموفق بود");
    }
  }

  /* حذف تک محصول — خطای ۴۰۹ سرور عیناً نمایش داده می‌شود */
  async function handleDelete(product: ShopProduct): Promise<void> {
    setBusy(true);
    try {
      await deleteShopProduct(product.id);
      toast.success(`«${product.title}» حذف شد`);
      setDeleteTarget(null);
      setSelectedIds((prev) => prev.filter((id) => id !== product.id));
      refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "حذف محصول ناموفق بود");
    } finally {
      setBusy(false);
    }
  }

  /* عملیات گروهی */
  async function runBulk(action: "activate" | "deactivate" | "delete" | "change-category", categoryCode?: string): Promise<void> {
    setBusy(true);
    try {
      const result = await bulkShopProducts(action, selectedIds, categoryCode);
      toast.success(`${countFa(result.affected)} محصول به‌روزرسانی شد ✅`);
      setSelectedIds([]);
      setBulkDeleteOpen(false);
      setBulkCategoryOpen(false);
      refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "عملیات گروهی ناموفق بود");
    } finally {
      setBusy(false);
    }
  }

  function toggleSelected(productId: string): void {
    setSelectedIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId],
    );
  }

  const canAdd = profileStatus === "ACTIVE";

  return (
    <div className="space-y-4">
      {/* ── کارت‌های KPI ── */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <KpiCard icon="package" label="تعداد محصولات" value={counters ? countFa(counters.all) : "—"} sub={counters ? `${countFa(counters.inactive)} غیرفعال` : undefined} tone="navy" />
        <KpiCard
          icon="check"
          label="فعال / غیرفعال"
          value={counters ? `${countFa(counters.active)} / ${countFa(counters.inactive)}` : "—"}
          sub={counters ? `${countFa(counters.featured)} ویژه` : undefined}
          tone="emerald"
        />
        <KpiCard
          icon="alert"
          label="موجودی کم"
          value={counters ? countFa(counters.lowStock) : "—"}
          sub={counters ? `${countFa(counters.outOfStock)} ناموجود` : undefined}
          tone="amber"
        />
        <KpiCard
          icon="cart"
          label="پرفروش‌ترین"
          value={topSeller ? countFa(topSeller.salesCount) : "—"}
          sub={topSeller ? topSeller.title : "هنوز فروشی ثبت نشده"}
          tone="teal"
        />
      </div>

      {/* ── اعلان عدم تأیید پرونده ── */}
      {!canAdd && list ? (
        <HonestNotice
          title="فروشگاه شما هنوز تأیید نشده است"
          body="پس از فعال شدن پرونده می‌توانید محصول ثبت کنید و در ویترین عمومی بفروشید."
        />
      ) : null}

      {/* ── دکمه ثبت محصول ── */}
      <PrimaryButton
        type="button"
        variant="coral"
        disabled={!canAdd}
        onClick={() => {
          setEditingId(null);
          setFormOpen(true);
        }}
      >
        <span className="flex items-center justify-center gap-2">
          <Plus className="size-5" aria-hidden="true" />
          محصول جدید
        </span>
      </PrimaryButton>

      {/* ── نوار فیلتر چسبان ── */}
      <div className="sticky top-0 z-10 space-y-2 rounded-2xl border border-slate-200/80 bg-white/95 p-3 shadow-sm backdrop-blur">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <Input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="جستجو در محصولات..."
            aria-label="جستجوی محصول"
            className="h-11 rounded-xl border-slate-200 pr-4 pl-10 text-[14px]"
          />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Select
            value={categoryFilter}
            onValueChange={(value) => {
              setCategoryFilter(value);
              setPage(1);
            }}
          >
            <SelectTrigger aria-label="فیلتر دسته" className="h-11 rounded-xl border-slate-200 text-[12px]">
              <SelectValue placeholder="دسته" />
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
          <Select
            value={statusFilter}
            onValueChange={(value) => {
              setStatusFilter(value as "true" | "false" | "all");
              setPage(1);
            }}
          >
            <SelectTrigger aria-label="فیلتر وضعیت" className="h-11 rounded-xl border-slate-200 text-[12px]">
              <SelectValue placeholder="وضعیت" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه وضعیت‌ها</SelectItem>
              <SelectItem value="true">فعال</SelectItem>
              <SelectItem value="false">غیرفعال</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={stockFilter}
            onValueChange={(value) => {
              setStockFilter(value as AvailabilityStatus | "all");
              setPage(1);
            }}
          >
            <SelectTrigger aria-label="فیلتر موجودی" className="h-11 rounded-xl border-slate-200 text-[12px]">
              <SelectValue placeholder="موجودی" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه موجودی‌ها</SelectItem>
              <SelectItem value="untracked">نامحدود</SelectItem>
              <SelectItem value="in-stock">موجود</SelectItem>
              <SelectItem value="low-stock">کم‌موجود</SelectItem>
              <SelectItem value="out-of-stock">ناموجود</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={sortFilter}
            onValueChange={(value) => {
              setSortFilter(value as ShopProductSort);
              setPage(1);
            }}
          >
            <SelectTrigger aria-label="ترتیب نمایش" className="h-11 rounded-xl border-slate-200 text-[12px]">
              <SelectValue placeholder="ترتیب" />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(SHOP_PRODUCT_SORT_FA) as ShopProductSort[]).map((sort) => (
                <SelectItem key={sort} value={sort}>
                  {SHOP_PRODUCT_SORT_FA[sort]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* ── نوار عملیات گروهی ── */}
      {selectedIds.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-brand-teal/30 bg-brand-teal-light/50 p-3">
          <span className="text-[12px] font-black text-brand-navy">
            {countFa(selectedIds.length)} محصول انتخاب شده
          </span>
          <div className="flex flex-1 flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void runBulk("activate")}
              className="min-h-[44px] rounded-xl border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50"
            >
              فعال‌سازی
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void runBulk("deactivate")}
              className="min-h-[44px] rounded-xl border-amber-200 bg-white text-amber-700 hover:bg-amber-50"
            >
              غیرفعال‌سازی
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setBulkCategoryOpen(true)}
              className="min-h-[44px] rounded-xl border-violet-200 bg-white text-violet-700 hover:bg-violet-50"
            >
              تغییر دسته
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setBulkDeleteOpen(true)}
              className="min-h-[44px] rounded-xl border-rose-200 bg-white text-rose-600 hover:bg-rose-50"
            >
              حذف
            </Button>
          </div>
        </div>
      ) : null}

      {/* ── حالت بارگذاری / خطا / خالی ── */}
      {loading ? (
        <div aria-busy="true" aria-label="در حال بارگذاری محصولات" className="flex h-40 items-center justify-center rounded-2xl border border-slate-200/80 bg-white">
          <Loader2 className="size-6 animate-spin text-brand-coral" aria-hidden="true" />
        </div>
      ) : loadError ? (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-800">
          {loadError}
        </div>
      ) : products.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <PackageOpen className="size-10 text-slate-300" aria-hidden="true" />
          <p className="text-[14px] font-black text-brand-navy">هنوز محصولی ثبت نکرده‌اید</p>
          <p className="max-w-xs text-[12px] leading-6 text-slate-500">
            اولین محصول خود را اضافه کنید تا در ویترین عمومی فروشگاه نمایش داده شود.
          </p>
          <PrimaryButton
            type="button"
            variant="coral"
            disabled={!canAdd}
            onClick={() => {
              setEditingId(null);
              setFormOpen(true);
            }}
          >
            <span className="flex items-center justify-center gap-2">
              <Plus className="size-5" aria-hidden="true" />
              افزودن اولین محصول
            </span>
          </PrimaryButton>
        </div>
      ) : (
        <>
          {/* ── شبکه کارت محصولات ── */}
          <ul className="grid gap-3 sm:grid-cols-2" aria-label="لیست محصولات">
            {products.map((product) => {
              const selected = selectedIds.includes(product.id);
              return (
                <li
                  key={product.id}
                  className={cn(
                    "overflow-hidden rounded-2xl border bg-white shadow-sm transition-colors",
                    selected ? "border-brand-teal ring-1 ring-brand-teal/40" : "border-slate-200/80",
                  )}
                >
                  <div className="relative h-32 bg-slate-50">
                    <span className="absolute inset-0 flex items-center justify-center text-3xl" aria-hidden="true">🛍️</span>
                    {product.photos[0] ? (
                      <img
                        src={product.photos[0]}
                        alt={`عکس ${product.title}`}
                        className="absolute inset-0 h-full w-full object-cover"
                        onError={(event) => {
                          event.currentTarget.style.display = "none";
                        }}
                      />
                    ) : null}
                    {product.isFeatured ? (
                      <Badge className="absolute left-2 top-2 border-amber-200 bg-amber-100 text-[10px] font-black text-amber-700">
                        ⭐ ویژه
                      </Badge>
                    ) : null}
                    {/* بیلد 024 — بج فقط برای کالای انباردار؛ کالای نامحدود بج موجودی ندارد */}
                    {product.availability.status !== "UNLIMITED" ? (
                      <Badge
                        variant="outline"
                        className={cn(
                          "absolute bottom-2 right-2 text-[10px] font-black",
                          AVAILABILITY_BADGE_CLASS[product.availability.status],
                        )}
                      >
                        {product.availability.label}
                      </Badge>
                    ) : null}
                  </div>
                  <div className="space-y-2 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-1 flex-1 text-[14px] font-black text-brand-navy">{product.title}</p>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            aria-label={`منوی اقدامات ${product.title}`}
                            className="size-9 shrink-0 rounded-lg border-slate-200"
                          >
                            <MoreHorizontal className="size-4" aria-hidden="true" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44">
                          <DropdownMenuItem
                            onClick={() => {
                              setEditingId(product.id);
                              setFormOpen(true);
                            }}
                          >
                            <Pencil className="size-4" aria-hidden="true" />
                            ویرایش
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => onManageDiscounts(product.id)}>
                            <Percent className="size-4" aria-hidden="true" />
                            تخفیف این محصول
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={() => setDeleteTarget(product)}
                            className="text-rose-600 focus:text-rose-700"
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                            حذف
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {getShopCategoryLabel(product.categoryCode)}
                      {product.sku ? ` · کد: ${product.sku}` : ""}
                    </p>
                    <div className="flex items-center gap-2">
                      <span className="text-[15px] font-black text-brand-teal-dark">{moneyFa(product.price)}</span>
                      {product.comparePrice ? (
                        <span className="text-[12px] text-slate-400 line-through">{moneyFa(product.comparePrice)}</span>
                      ) : null}
                    </div>
                    <div className="flex items-center justify-between border-t border-slate-100 pt-2">
                      <div className="flex items-center gap-3 text-[11px] text-slate-500">
                        <span className="flex items-center gap-1" title="بازدید">
                          <Eye className="size-3.5" aria-hidden="true" />
                          {countFa(product.viewsCount)}
                        </span>
                        <span className="flex items-center gap-1" title="فروش">
                          <ShoppingCart className="size-3.5" aria-hidden="true" />
                          {countFa(product.salesCount)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Switch
                          checked={product.isActive}
                          onCheckedChange={() => void handleToggle(product)}
                          aria-label={`${product.isActive ? "غیرفعال کردن" : "فعال کردن"} ${product.title}`}
                        />
                        <Checkbox
                          checked={selected}
                          onCheckedChange={() => toggleSelected(product.id)}
                          aria-label={`انتخاب ${product.title} برای عملیات گروهی`}
                          className="size-5"
                        />
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          {/* ── صفحه‌بندی ── */}
          <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white p-2.5">
            <span className="text-[12px] font-bold text-slate-600">
              {total > 0
                ? `نمایش ${toPersianDigits(rangeStart)} تا ${toPersianDigits(rangeEnd)} از ${countFa(total)} محصول`
                : "بدون محصول"}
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

      {/* ── مودال فرم محصول ── */}
      <ProductFormModal
        open={formOpen}
        onOpenChange={setFormOpen}
        productId={editingId}
        limits={
          limits ?? {
            maxActivePerShop: 500,
            featuredMaxPerShop: 6,
            maxPhotosPerProduct: 5,
            maxPhotoSizeKb: 200,
            maxDiscountPercent: 50,
          }
        }
        defaultCategoryCode={defaultCategoryCode}
        onSaved={refresh}
      />

      {/* ── تأیید حذف تک محصول ── */}
      <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent className="rounded-3xl">
          <AlertDialogHeader className="text-right">
            <AlertDialogTitle>حذف «{deleteTarget?.title}»؟</AlertDialogTitle>
            <AlertDialogDescription>
              محصول از ویترین حذف می‌شود. اگر در سفارش فعالی استفاده شده باشد، سرور اجازه حذف نمی‌دهد.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row-reverse gap-2">
            <AlertDialogCancel className="mt-0 rounded-xl">انصراف</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                if (deleteTarget) void handleDelete(deleteTarget);
              }}
              className="rounded-xl bg-rose-600 text-white hover:bg-rose-700"
            >
              حذف محصول
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── تأیید حذف گروهی ── */}
      <AlertDialog open={bulkDeleteOpen} onOpenChange={setBulkDeleteOpen}>
        <AlertDialogContent className="rounded-3xl">
          <AlertDialogHeader className="text-right">
            <AlertDialogTitle>حذف {countFa(selectedIds.length)} محصول انتخاب‌شده؟</AlertDialogTitle>
            <AlertDialogDescription>
              محصولات از ویترین حذف می‌شوند. محصولاتی که در سفارش فعال دارند حذف نمی‌شوند.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row-reverse gap-2">
            <AlertDialogCancel className="mt-0 rounded-xl">انصراف</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                void runBulk("delete");
              }}
              className="rounded-xl bg-rose-600 text-white hover:bg-rose-700"
            >
              حذف گروهی
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── مودال تغییر دسته گروهی ── */}
      <Dialog open={bulkCategoryOpen} onOpenChange={setBulkCategoryOpen}>
        <DialogContent className="max-w-sm rounded-3xl">
          <DialogHeader className="text-right">
            <DialogTitle>تغییر دسته {countFa(selectedIds.length)} محصول</DialogTitle>
            <DialogDescription>دسته جدید برای همه محصولات انتخاب‌شده اعمال می‌شود.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Select value={bulkCategory} onValueChange={setBulkCategory}>
              <SelectTrigger aria-label="دسته جدید" className="h-12 w-full rounded-xl border-slate-200 text-right">
                <SelectValue placeholder="دسته جدید را انتخاب کنید" />
              </SelectTrigger>
              <SelectContent>
                {SHOP_CATEGORIES_REGISTRY.map((category) => (
                  <SelectItem key={category.code} value={category.code}>
                    {category.icon} {category.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <PrimaryButton
              type="button"
              disabled={!bulkCategory || busy}
              onClick={() => void runBulk("change-category", bulkCategory)}
            >
              اعمال دسته جدید
            </PrimaryButton>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
