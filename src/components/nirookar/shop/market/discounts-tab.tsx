"use client";

import {
  Dices,
  Loader2,
  MoreHorizontal,
  Pencil,
  Percent,
  Plus,
  Search,
  Ticket,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import {
  discountValueText,
  generateCouponCode,
  validateDiscountForm,
  type DiscountFormInput,
} from "@shared/shop-products";
import { toPersianDigits } from "@shared/installer-catalog";
import { persianDigitsToLatin } from "@shared/persian-normalize";

import { AppTextField } from "@/components/nirookar/app-text-field";
import { PrimaryButton } from "@/components/nirookar/primary-button";
import {
  countFa,
  DISCOUNT_PHASE_BADGE_CLASS,
  DISCOUNT_PHASE_FA,
  faDate,
  moneyFa,
} from "@/components/nirookar/shop/market/market-format";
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
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  createShopDiscount,
  deleteShopDiscount,
  fetchShopDiscounts,
  fetchShopProducts,
  toggleShopDiscountActive,
  updateShopDiscount,
  type ShopDiscount,
  type ShopDiscountPayload,
  type ShopProduct,
} from "@/services/shop-market-api";

type DiscountStatusFilter = "all" | "active" | "scheduled" | "expired";

interface DiscountsTabProps {
  /** محصولی که از تب محصولات با «تخفیف این محصول» پیش‌انتخاب شده */
  preselectedProductId?: string | null;
}

function digitsOnly(raw: string): string {
  return persianDigitsToLatin(raw).replace(/[^\d]/g, "");
}

function toIntOrNull(raw: string): number | null {
  const digits = digitsOnly(raw);
  if (!digits) return null;
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

/** ISO → مقدار مناسب input[type=date] */
function isoToDateInput(iso: string | null): string {
  return iso ? iso.slice(0, 10) : "";
}

/* ═══════════════ مودال فرم تخفیف ═══════════════ */

interface DiscountFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null = تخفیف جدید */
  editing: ShopDiscount | null;
  preselectProductId: string | null;
  products: ShopProduct[];
  maxDiscountPercent: number;
  onSaved: () => void;
}

function DiscountFormModal({
  open,
  onOpenChange,
  editing,
  preselectProductId,
  products,
  maxDiscountPercent,
  onSaved,
}: DiscountFormModalProps) {
  const [title, setTitle] = useState("");
  const [type, setType] = useState<"PERCENTAGE" | "FIXED">("PERCENTAGE");
  const [value, setValue] = useState("");
  const [appliesTo, setAppliesTo] = useState<"ALL" | "SELECTED">("ALL");
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [productSearch, setProductSearch] = useState("");
  const [isCoupon, setIsCoupon] = useState(false);
  const [code, setCode] = useState("");
  const [minSpend, setMinSpend] = useState("");
  const [maxUses, setMaxUses] = useState("");
  const [validFrom, setValidFrom] = useState("");
  const [validTo, setValidTo] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    setProductSearch("");
    if (editing) {
      setTitle(editing.title);
      setType(editing.type);
      setValue(String(editing.value));
      setAppliesTo(editing.appliesTo);
      setSelectedProductIds(editing.productIds);
      setIsCoupon(editing.isCoupon);
      setCode(editing.code ?? "");
      setMinSpend(editing.minSpend ? String(editing.minSpend) : "");
      setMaxUses(editing.maxUses ? String(editing.maxUses) : "");
      setValidFrom(isoToDateInput(editing.validFrom));
      setValidTo(isoToDateInput(editing.validTo));
    } else {
      setTitle("");
      setType("PERCENTAGE");
      setValue("");
      setIsCoupon(false);
      setCode("");
      setMinSpend("");
      setMaxUses("");
      setValidFrom("");
      setValidTo("");
      if (preselectProductId) {
        setAppliesTo("SELECTED");
        setSelectedProductIds([preselectProductId]);
      } else {
        setAppliesTo("ALL");
        setSelectedProductIds([]);
      }
    }
  }, [open, editing, preselectProductId]);

  const valueInt = toIntOrNull(value);
  const filteredProducts = useMemo(() => {
    const query = productSearch.trim();
    if (!query) return products;
    return products.filter((product) => product.title.includes(query));
  }, [products, productSearch]);

  const appliesText =
    appliesTo === "ALL"
      ? "این تخفیف روی همه محصولات اعمال می‌شود"
      : `این تخفیف روی ${countFa(selectedProductIds.length)} محصول اعمال می‌شود`;

  async function handleSubmit(): Promise<void> {
    setFormError(null);
    const input: Partial<DiscountFormInput> = {
      title,
      type,
      value: valueInt ?? 0,
      code: isCoupon ? code.trim().toUpperCase() : null,
      isCoupon,
      appliesTo,
      productIds: selectedProductIds,
      minSpend: toIntOrNull(minSpend),
      maxUses: toIntOrNull(maxUses),
      validFrom: validFrom ? new Date(`${validFrom}T00:00:00`).toISOString() : null,
      validTo: validTo ? new Date(`${validTo}T23:59:59`).toISOString() : null,
    };
    const validation = validateDiscountForm(input, { maxDiscountPercent });
    if (!validation.ok) {
      setFormError(validation.error);
      return;
    }
    setSubmitting(true);
    try {
      const payload: ShopDiscountPayload = validation.value;
      if (editing) {
        await updateShopDiscount(editing.id, payload);
        toast.success("تخفیف به‌روزرسانی شد ✅");
      } else {
        await createShopDiscount(payload);
        toast.success("تخفیف با موفقیت ثبت شد ✅");
      }
      onOpenChange(false);
      onSaved();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "ثبت تخفیف ناموفق بود");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto rounded-3xl sm:max-w-lg">
        <DialogHeader className="text-right">
          <DialogTitle className="flex items-center gap-2 text-brand-navy">
            <Percent className="size-5 text-brand-coral" aria-hidden="true" />
            {editing ? "ویرایش تخفیف" : "تخفیف جدید"}
          </DialogTitle>
          <DialogDescription>
            تخفیف روی قیمت ویترین مشتری اعمال می‌شود؛ روی هر محصول بهترین تخفیف لحاظ می‌شود و تخفیف‌ها جمع نمی‌شوند.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3.5">
          <AppTextField
            id="discount-title"
            name="discount-title"
            label="عنوان تخفیف *"
            value={title}
            onChange={setTitle}
            placeholder="مثال: حراج پایان فصل"
            hint={`${toPersianDigits(title.length)} از ${toPersianDigits(60)} کاراکتر`}
          />

          {/* نوع تخفیف */}
          <div>
            <Label className="mb-1.5 block text-[13px] font-bold text-brand-navy">نوع تخفیف *</Label>
            <RadioGroup
              value={type}
              onValueChange={(next) => setType(next === "FIXED" ? "FIXED" : "PERCENTAGE")}
              className="grid grid-cols-2 gap-2"
            >
              <Label
                htmlFor="discount-type-percentage"
                className={cn(
                  "flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border px-3 text-[13px] font-bold transition-colors",
                  type === "PERCENTAGE"
                    ? "border-brand-coral bg-brand-coral/10 text-brand-navy"
                    : "border-slate-200 bg-white text-slate-500",
                )}
              >
                <RadioGroupItem id="discount-type-percentage" value="PERCENTAGE" />
                درصدی
              </Label>
              <Label
                htmlFor="discount-type-fixed"
                className={cn(
                  "flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border px-3 text-[13px] font-bold transition-colors",
                  type === "FIXED"
                    ? "border-brand-coral bg-brand-coral/10 text-brand-navy"
                    : "border-slate-200 bg-white text-slate-500",
                )}
              >
                <RadioGroupItem id="discount-type-fixed" value="FIXED" />
                مبلغ ثابت
              </Label>
            </RadioGroup>
          </div>

          <AppTextField
            id="discount-value"
            name="discount-value"
            label="مقدار تخفیف *"
            value={value}
            onChange={(next) => setValue(digitsOnly(next))}
            inputMode="numeric"
            dir="ltr"
            placeholder={type === "PERCENTAGE" ? "مثال: 15" : "مثال: 50000"}
            hint={
              type === "PERCENTAGE"
                ? `۱ تا ${toPersianDigits(maxDiscountPercent)}٪ تخفیف مجاز است`
                : "حداقل ۱٬۰۰۰ تومان"
            }
          />

          {/* اعمال روی */}
          <div>
            <Label className="mb-1.5 block text-[13px] font-bold text-brand-navy">اعمال روی</Label>
            <RadioGroup
              value={appliesTo}
              onValueChange={(next) => setAppliesTo(next === "SELECTED" ? "SELECTED" : "ALL")}
              className="grid grid-cols-2 gap-2"
            >
              <Label
                htmlFor="discount-applies-all"
                className={cn(
                  "flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border px-3 text-[13px] font-bold transition-colors",
                  appliesTo === "ALL"
                    ? "border-brand-teal bg-brand-teal-light/60 text-brand-navy"
                    : "border-slate-200 bg-white text-slate-500",
                )}
              >
                <RadioGroupItem id="discount-applies-all" value="ALL" />
                همه محصولات
              </Label>
              <Label
                htmlFor="discount-applies-selected"
                className={cn(
                  "flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border px-3 text-[13px] font-bold transition-colors",
                  appliesTo === "SELECTED"
                    ? "border-brand-teal bg-brand-teal-light/60 text-brand-navy"
                    : "border-slate-200 bg-white text-slate-500",
                )}
              >
                <RadioGroupItem id="discount-applies-selected" value="SELECTED" />
                انتخاب محصولات
              </Label>
            </RadioGroup>
          </div>

          {/* انتخاب محصولات — جستجو + چک‌باکس */}
          {appliesTo === "SELECTED" ? (
            <div className="rounded-xl border border-slate-200">
              <div className="border-b border-slate-100 p-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  <Input
                    value={productSearch}
                    onChange={(event) => setProductSearch(event.target.value)}
                    placeholder="جستجوی محصول..."
                    aria-label="جستجوی محصول برای تخفیف"
                    className="h-9 rounded-lg border-slate-200 pl-9 text-[12px]"
                  />
                </div>
              </div>
              <div className="max-h-44 overflow-y-auto p-1.5">
                {products.length === 0 ? (
                  <p className="p-3 text-center text-[12px] text-slate-400">اول محصول ثبت کنید تا تخفیف روی آن اعمال شود.</p>
                ) : filteredProducts.length === 0 ? (
                  <p className="p-3 text-center text-[12px] text-slate-400">محصولی با این عنوان پیدا نشد.</p>
                ) : (
                  filteredProducts.map((product) => {
                    const checked = selectedProductIds.includes(product.id);
                    return (
                      <Label
                        key={product.id}
                        className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg px-2 hover:bg-slate-50"
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() =>
                            setSelectedProductIds((prev) =>
                              prev.includes(product.id)
                                ? prev.filter((id) => id !== product.id)
                                : [...prev, product.id],
                            )
                          }
                          aria-label={`انتخاب ${product.title}`}
                          className="size-4.5"
                        />
                        <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-brand-navy">
                          {product.title}
                        </span>
                        <span className="shrink-0 text-[11px] text-slate-400">{moneyFa(product.price)}</span>
                      </Label>
                    );
                  })
                )}
              </div>
              <p className="border-t border-slate-100 px-3 py-2 text-[11px] font-bold text-slate-500">{appliesText}</p>
            </div>
          ) : (
            <p className="rounded-xl bg-brand-teal-light/50 px-3 py-2 text-[12px] font-bold text-brand-teal-dark">{appliesText}</p>
          )}

          {/* کوپن */}
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-3">
            <div>
              <Label htmlFor="discount-coupon" className="text-[13px] font-bold text-brand-navy">
                نیاز به کد دارد؟
              </Label>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {isCoupon ? "مشتری باید کد کوپن را در سبد وارد کند" : "تخفیف خودکار روی ویترین اعمال می‌شود"}
              </p>
            </div>
            <Switch
              id="discount-coupon"
              checked={isCoupon}
              onCheckedChange={setIsCoupon}
              aria-label="نیاز به کد کوپن"
            />
          </div>
          {isCoupon ? (
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <AppTextField
                  id="discount-code"
                  name="discount-code"
                  label="کد کوپن *"
                  value={code}
                  onChange={(next) => setCode(next.toUpperCase())}
                  dir="ltr"
                  placeholder="مثال: NOWRUZ1404"
                  hint="۴ تا ۱۶ کاراکتر — حروف لاتین بزرگ یا ارقام"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                aria-label="تولید کد تصادفی"
                onClick={() => setCode(generateCouponCode())}
                className="mb-5 h-12 rounded-xl border-slate-200 px-3"
              >
                <Dices className="size-5" aria-hidden="true" />
              </Button>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-2.5">
            <AppTextField
              id="discount-min-spend"
              name="discount-min-spend"
              label="حداقل خرید (تومان)"
              value={minSpend}
              onChange={(next) => setMinSpend(digitsOnly(next))}
              inputMode="numeric"
              dir="ltr"
              placeholder="اختیاری"
            />
            <AppTextField
              id="discount-max-uses"
              name="discount-max-uses"
              label="حداکثر استفاده"
              value={maxUses}
              onChange={(next) => setMaxUses(digitsOnly(next))}
              inputMode="numeric"
              dir="ltr"
              placeholder="اختیاری"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <Label htmlFor="discount-valid-from" className="mb-1.5 block text-[13px] font-bold text-brand-navy">
                بازه زمانی از
              </Label>
              <Input
                id="discount-valid-from"
                type="date"
                value={validFrom}
                onChange={(event) => setValidFrom(event.target.value)}
                aria-label="تاریخ شروع تخفیف"
                className="h-12 rounded-xl border-slate-200 text-[13px]"
                dir="ltr"
              />
            </div>
            <div>
              <Label htmlFor="discount-valid-to" className="mb-1.5 block text-[13px] font-bold text-brand-navy">
                بازه زمانی تا
              </Label>
              <Input
                id="discount-valid-to"
                type="date"
                value={validTo}
                onChange={(event) => setValidTo(event.target.value)}
                aria-label="تاریخ پایان تخفیف"
                className="h-12 rounded-xl border-slate-200 text-[13px]"
                dir="ltr"
              />
            </div>
          </div>
          <p className="text-[11px] text-slate-400">بدون بازه زمانی = تخفیف دائمی تا وقتی فعال است</p>

          {formError ? (
            <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-700">
              {formError}
            </p>
          ) : null}

          <PrimaryButton type="button" disabled={submitting} onClick={() => void handleSubmit()}>
            {submitting ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <Plus className="size-5" aria-hidden="true" />}
            {submitting ? "در حال ثبت..." : editing ? "ذخیره تغییرات" : "ثبت تخفیف"}
          </PrimaryButton>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ═══════════════ تب تخفیف‌ها ═══════════════ */

export function DiscountsTab({ preselectedProductId = null }: DiscountsTabProps) {
  const [discounts, setDiscounts] = useState<ShopDiscount[] | null>(null);
  const [counts, setCounts] = useState<{ active: number; scheduled: number; expired: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<DiscountStatusFilter>("all");
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  // محصولات برای انتخاب در فرم + سقف درصد تخفیف
  const [products, setProducts] = useState<ShopProduct[]>([]);
  const [maxDiscountPercent, setMaxDiscountPercent] = useState(50);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ShopDiscount | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ShopDiscount | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await fetchShopDiscounts("all", searchQuery);
      setDiscounts(result.discounts);
      setCounts({ active: result.counts.active, scheduled: result.counts.scheduled, expired: result.counts.expired });
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "خطا در خواندن تخفیف‌ها");
    } finally {
      setLoading(false);
    }
  }, [searchQuery]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const timer = setTimeout(() => setSearchQuery(searchInput.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  /* محصولات فروشگاه — برای لیست انتخاب در فرم */
  useEffect(() => {
    let cancelled = false;
    fetchShopProducts({ pageSize: 50 })
      .then((result) => {
        if (cancelled) return;
        setProducts(result.products);
        setMaxDiscountPercent(result.limits.maxDiscountPercent);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const visible = useMemo(() => {
    const all = discounts ?? [];
    return statusFilter === "all" ? all : all.filter((discount) => discount.phase === statusFilter);
  }, [discounts, statusFilter]);

  async function handleToggle(discount: ShopDiscount): Promise<void> {
    try {
      const result = await toggleShopDiscountActive(discount.id);
      toast.success(result.isActive ? "تخفیف فعال شد ✅" : "تخفیف موقتاً غیرفعال شد");
      setDiscounts((prev) =>
        (prev ?? []).map((row) => (row.id === discount.id ? { ...row, isActive: result.isActive } : row)),
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تغییر وضعیت ناموفق بود");
    }
  }

  async function handleDelete(discount: ShopDiscount): Promise<void> {
    setBusy(true);
    try {
      await deleteShopDiscount(discount.id);
      toast.success(`«${discount.title}» حذف شد`);
      setDeleteTarget(null);
      void load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "حذف تخفیف ناموفق بود");
    } finally {
      setBusy(false);
    }
  }

  const countCards: readonly { key: DiscountStatusFilter; label: string; count: number; className: string }[] = [
    { key: "active", label: "فعال", count: counts?.active ?? 0, className: "border-emerald-200 bg-emerald-50 text-emerald-700" },
    { key: "scheduled", label: "زمان‌بندی‌شده", count: counts?.scheduled ?? 0, className: "border-violet-200 bg-violet-50 text-violet-700" },
    { key: "expired", label: "منقضی", count: counts?.expired ?? 0, className: "border-rose-200 bg-rose-50 text-rose-700" },
  ];

  return (
    <div className="space-y-4">
      {/* ── کارت‌های شمارش (فیلتر کلیک‌شدنی) ── */}
      <div className="grid grid-cols-3 gap-2.5">
        {countCards.map((card) => {
          const active = statusFilter === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setStatusFilter((prev) => (prev === card.key ? "all" : card.key))}
              aria-pressed={active}
              aria-label={`فیلتر تخفیف‌های ${card.label} — ${countFa(card.count)} مورد`}
              className={cn(
                "flex min-h-[72px] flex-col items-center justify-center gap-1 rounded-2xl border p-3 shadow-sm transition-all",
                card.className,
                active ? "ring-2 ring-brand-coral/50" : "opacity-90 hover:opacity-100",
              )}
            >
              <span className="text-[20px] font-black">{countFa(card.count)}</span>
              <span className="text-[11px] font-bold">{card.label}</span>
            </button>
          );
        })}
      </div>

      {/* ── جستجو + دکمه تخفیف جدید ── */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <Input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="جستجو در تخفیف‌ها..."
            aria-label="جستجوی تخفیف"
            className="h-11 rounded-xl border-slate-200 pr-4 pl-10 text-[14px]"
          />
        </div>
        <Button
          type="button"
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
          }}
          className="min-h-[44px] rounded-xl bg-brand-coral px-4 text-white hover:bg-brand-coral-dark"
        >
          <Plus className="size-4" aria-hidden="true" />
          تخفیف جدید
        </Button>
      </div>

      {/* ── لیست تخفیف‌ها ── */}
      {loading ? (
        <div aria-busy="true" aria-label="در حال بارگذاری تخفیف‌ها" className="flex h-40 items-center justify-center rounded-2xl border border-slate-200/80 bg-white">
          <Loader2 className="size-6 animate-spin text-brand-coral" aria-hidden="true" />
        </div>
      ) : loadError ? (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-800">
          {loadError}
        </div>
      ) : visible.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <Ticket className="size-10 text-slate-300" aria-hidden="true" />
          <p className="text-[14px] font-black text-brand-navy">هنوز تخفیفی نساخته‌اید</p>
          <p className="max-w-xs text-[12px] leading-6 text-slate-500">
            با تخفیف، محصولات شما در ویترین با قیمت جذاب‌تر دیده می‌شوند.
          </p>
        </div>
      ) : (
        <ul className="space-y-2.5" aria-label="لیست تخفیف‌ها">
          {visible.map((discount) => (
            <li key={discount.id} className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-black text-brand-navy">{discount.title}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className="border-brand-coral/30 bg-brand-coral/10 text-[10.5px] font-black text-brand-coral-dark">
                      {discountValueText(discount.type, discount.value)}
                    </Badge>
                    <Badge variant="outline" className="border-slate-200 bg-slate-50 text-[10.5px] font-bold text-slate-600">
                      {discount.isCoupon ? `کوپن · ${discount.code ?? "—"}` : "خودکار"}
                    </Badge>
                    <Badge variant="outline" className="border-slate-200 bg-slate-50 text-[10.5px] font-bold text-slate-600">
                      {discount.appliesTo === "ALL" ? "همه محصولات" : `${countFa(discount.productIds.length)} محصول`}
                    </Badge>
                    <Badge
                      variant="outline"
                      className={cn("text-[10.5px] font-black", DISCOUNT_PHASE_BADGE_CLASS[discount.phase])}
                    >
                      {DISCOUNT_PHASE_FA[discount.phase]}
                    </Badge>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Switch
                    checked={discount.isActive}
                    onCheckedChange={() => void handleToggle(discount)}
                    aria-label={`${discount.isActive ? "غیرفعال کردن" : "فعال کردن"} تخفیف ${discount.title}`}
                  />
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        aria-label={`منوی اقدامات تخفیف ${discount.title}`}
                        className="size-9 rounded-lg border-slate-200"
                      >
                        <MoreHorizontal className="size-4" aria-hidden="true" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-40">
                      <DropdownMenuItem
                        onClick={() => {
                          setEditing(discount);
                          setFormOpen(true);
                        }}
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                        ویرایش
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => setDeleteTarget(discount)}
                        className="text-rose-600 focus:text-rose-700"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                        حذف
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                <span>
                  بازه:{" "}
                  {discount.validFrom || discount.validTo
                    ? `${discount.validFrom ? `از ${faDate(discount.validFrom)}` : "بدون شروع"} ${discount.validTo ? `تا ${faDate(discount.validTo)}` : "بدون پایان"}`
                    : "دائمی"}
                </span>
                <span>
                  استفاده: {countFa(discount.usedCount)} از {discount.maxUses ? countFa(discount.maxUses) : "نامحدود"}
                </span>
                {discount.minSpend ? <span>حداقل خرید: {moneyFa(discount.minSpend)}</span> : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* ── مودال فرم ── */}
      <DiscountFormModal
        open={formOpen}
        onOpenChange={setFormOpen}
        editing={editing}
        preselectProductId={preselectedProductId}
        products={products}
        maxDiscountPercent={maxDiscountPercent}
        onSaved={() => void load()}
      />

      {/* ── تأیید حذف ── */}
      <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent className="rounded-3xl">
          <AlertDialogHeader className="text-right">
            <AlertDialogTitle>حذف تخفیف «{deleteTarget?.title}»؟</AlertDialogTitle>
            <AlertDialogDescription>
              حذف تخفیف فعال، قیمت ویترین را فوراً به حالت عادی برمی‌گرداند. این عمل قابل بازگشت نیست.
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
              حذف تخفیف
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
