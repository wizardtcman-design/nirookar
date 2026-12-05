"use client";

import {
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Loader2,
  Package,
  Plus,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { validateProductForm } from "@shared/shop-products";
import { getProductAvailability } from "@shared/inventory-core";
import { toPersianDigits } from "@shared/installer-catalog";
import { getShopCategoryIcon, getShopCategoryLabel, SHOP_CATEGORIES_REGISTRY } from "@shared/shop-categories";
import { persianDigitsToLatin } from "@shared/persian-normalize";
import { compressImageTo200KB } from "@shared/image-compressor";

import { AppTextField } from "@/components/nirookar/app-text-field";
import { PrimaryButton } from "@/components/nirookar/primary-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  createShopProduct,
  fetchShopInventorySettings,
  fetchShopProduct,
  updateProductTracking,
  updateShopProduct,
  uploadShopProductPhoto,
  type ShopProductLimits,
} from "@/services/shop-market-api";
import { countFa, moneyFa, STOCK_STATUS_BADGE_CLASS } from "@/components/nirookar/shop/market/market-format";

const TITLE_MAX = 140;
const DESCRIPTION_MAX = 2000;

interface ProductFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null = ثبت محصول جدید */
  productId: string | null;
  limits: ShopProductLimits;
  /** دسته پیش‌فرض — دسته خود فروشگاه */
  defaultCategoryCode: string;
  onSaved: () => void;
}

interface PhotoEntry {
  url: string;
  sizeKb: number | null;
}

/** نرمال‌سازی ورودی عددی — حذف جداکننده و تبدیل ارقام فارسی */
function digitsOnly(raw: string): string {
  return persianDigitsToLatin(raw).replace(/[^\d]/g, "");
}

function toIntOrNull(raw: string): number | null {
  const digits = digitsOnly(raw);
  if (!digits) return null;
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

const STEPS: readonly { number: number; label: string }[] = [
  { number: 1, label: "اطلاعات پایه" },
  { number: 2, label: "قیمت" },
  { number: 3, label: "عکس‌ها" },
  { number: 4, label: "بازبینی" },
];

/**
 * فرم ثبت/ویرایش محصول — ۴ گام با نشانگر گام:
 * اطلاعات پایه → قیمت → عکس‌ها (فشرده‌سازی + آپلود) → بازبینی و ثبت.
 * بیلد 024 — فیلد قدیمی stock حذف شد؛ بخش «موجودی» با سوییچ ردیابی انبار جایگزین شد.
 */
export function ProductFormModal({
  open,
  onOpenChange,
  productId,
  limits,
  defaultCategoryCode,
  onSaved,
}: ProductFormModalProps) {
  const [step, setStep] = useState(1);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // گام ۱ — اطلاعات پایه
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [categoryCode, setCategoryCode] = useState<string>(defaultCategoryCode);
  const [sku, setSku] = useState("");

  // گام ۲ — قیمت (موجودی از انبار بیلد 024 مدیریت می‌شود)
  const [price, setPrice] = useState("");
  const [comparePrice, setComparePrice] = useState("");
  // بیلد 024 — بخش انبار: سوییچ ردیابی + آستانه اختصاصی
  const [trackStock, setTrackStock] = useState(false);
  const [trackThreshold, setTrackThreshold] = useState("");
  const [shopInventoryActive, setShopInventoryActive] = useState<boolean | null>(null);

  // گام ۳ — عکس‌ها
  const [photos, setPhotos] = useState<PhotoEntry[]>([]);
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // گام ۴ — بازبینی
  const [isFeatured, setIsFeatured] = useState(false);

  /* بازنشانی و بارگذاری محصول در حال ویرایش */
  useEffect(() => {
    if (!open) return;
    /* بیلد 024 — وضعیت انبار فروشگاه برای فعال/غیرفعال بودن سوییچ ردیابی */
    fetchShopInventorySettings()
      .then((settings) => {
        setShopInventoryActive(settings.globalEnabled && settings.shopInventoryEnabled);
        if (!productId) {
          setTrackStock(false);
          setTrackThreshold("");
        }
      })
      .catch(() => setShopInventoryActive(false));
  }, [open, productId]);

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setFormError(null);
    setPhotoError(null);
    setPhotos([]);
    setTitle("");
    setDescription("");
    setSku("");
    setPrice("");
    setComparePrice("");
    setIsFeatured(false);
    if (productId) {
      setCategoryCode(defaultCategoryCode);
      setLoadingDetail(true);
      fetchShopProduct(productId)
        .then((product) => {
          setTitle(product.title);
          setDescription(product.description);
          setCategoryCode(product.categoryCode);
          setSku(product.sku ?? "");
          setPrice(String(product.price));
          setComparePrice(product.comparePrice ? String(product.comparePrice) : "");
          setPhotos(product.photos.map((url) => ({ url, sizeKb: null })));
          setIsFeatured(product.isFeatured);
          setTrackStock(product.trackStock);
          setTrackThreshold(product.availability.threshold != null ? String(product.availability.threshold) : "");
        })
        .catch((error: unknown) => {
          setFormError(error instanceof Error ? error.message : "خطا در خواندن محصول");
        })
        .finally(() => setLoadingDetail(false));
    } else {
      setCategoryCode(defaultCategoryCode);
    }
  }, [open, productId, defaultCategoryCode]);

  const priceInt = toIntOrNull(price);
  const comparePriceInt = toIntOrNull(comparePrice);

  /** اعتبارسنجی گام‌به‌گام — پیام‌های فارسی کوتاه */
  function validateStep(current: number): string | null {
    if (current === 1) {
      if (title.trim().length < 3 || title.trim().length > TITLE_MAX) {
        return "عنوان محصول باید بین ۳ تا ۱۴۰ کاراکتر باشد.";
      }
      if (description.trim().length < 3 || description.trim().length > DESCRIPTION_MAX) {
        return "توضیحات محصول باید بین ۳ تا ۲۰۰۰ کاراکتر باشد.";
      }
      if (!categoryCode) return "دسته محصول را انتخاب کنید.";
      return null;
    }
    if (current === 2) {
      if (!priceInt || priceInt <= 0) return "قیمت محصول باید عددی بزرگ‌تر از صفر باشد.";
      if (comparePriceInt !== null && comparePriceInt > 0 && comparePriceInt <= priceInt) {
        return "قیمت خط‌خورده باید بیشتر از قیمت اصلی باشد.";
      }
      /* بیلد 024 — موجودی از انبار مدیریت می‌شود؛ اعتبارسنجی قدیمی stock حذف شد */
      return null;
    }
    if (current === 3) {
      if (photos.length < 1) return "حداقل یک عکس محصول الزامی است.";
      return null;
    }
    return null;
  }

  function goNext(): void {
    const error = validateStep(step);
    if (error) {
      setFormError(error);
      return;
    }
    setFormError(null);
    setStep((prev) => Math.min(4, prev + 1));
  }

  function goPrev(): void {
    setFormError(null);
    setStep((prev) => Math.max(1, prev - 1));
  }

  /* آپلود عکس: فشرده‌سازی تضمینی زیر ۲۰۰KB سپس ارسال dataURL به سرور */
  const handleFiles = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      setPhotoError(null);
      const remaining = limits.maxPhotosPerProduct - photos.length;
      const picked = Array.from(files).filter((file) => file.type.startsWith("image/")).slice(0, Math.max(0, remaining));
      if (picked.length === 0) {
        setPhotoError(`حداکثر ${countFa(limits.maxPhotosPerProduct)} عکس برای هر محصول مجاز است.`);
        return;
      }
      setUploading(true);
      try {
        for (const file of picked) {
          const compressed = await compressImageTo200KB(file);
          const uploaded = await uploadShopProductPhoto(compressed.dataUrl);
          setPhotos((prev) => [...prev, { url: uploaded.url, sizeKb: uploaded.sizeKb }]);
        }
      } catch (error) {
        setPhotoError(error instanceof Error ? error.message : "آپلود عکس ناموفق بود");
      } finally {
        setUploading(false);
      }
    },
    [limits.maxPhotosPerProduct, photos.length],
  );

  /* ثبت نهایی — اعتبارسنجی مشترک با سرور (packages/shared) */
  async function handleSubmit(): Promise<void> {
    setFormError(null);
    const validation = validateProductForm(
      {
        title,
        description,
        price: priceInt ?? 0,
        comparePrice: comparePriceInt,
        /* بیلد 024 — موجودی دیگر در فرم محصول نیست */
        sku: sku.trim() ? sku.trim() : null,
        photos: photos.map((p) => p.url),
        categoryCode,
        tags: [],
      },
      {
        maxPhotosPerProduct: limits.maxPhotosPerProduct,
        maxActivePerShop: limits.maxActivePerShop,
        featuredMaxPerShop: limits.featuredMaxPerShop,
        maxDiscountPercent: limits.maxDiscountPercent,
      },
    );
    if (!validation.ok) {
      setFormError(validation.error);
      return;
    }
    setSubmitting(true);
    try {
      const payload = { ...validation.value, isFeatured, trackStock: shopInventoryActive ? trackStock : undefined };
      let savedId: string | null = productId;
      if (productId) {
        await updateShopProduct(productId, payload);
        toast.success("محصول به‌روزرسانی شد ✅");
      } else {
        const created = await createShopProduct(payload);
        savedId = created?.id ?? null;
        toast.success("محصول با موفقیت ثبت شد ✅");
      }
      /* بیلد 024 — ردیابی موجودی و آستانه اختصاصی از مسیر انبار (PATCH tracking) */
      if (savedId && shopInventoryActive) {
        try {
          await updateProductTracking(savedId, {
            trackStock,
            lowStockThreshold: trackThreshold ? Math.max(1, toIntOrNull(trackThreshold) ?? 1) : null,
          });
        } catch {
          /* محصول ثبت شد؛ تنظیم ردیابی بعداً از تب انبار ممکن است */
        }
      }
      onOpenChange(false);
      onSaved();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "ثبت محصول ناموفق بود");
    } finally {
      setSubmitting(false);
    }
  }

  /* بیلد 024 — برچسب وضعیت از helper مشترک هسته (وب و موبایل یکسان) */
  const formAvailability = getProductAvailability({
    inventoryEnabled: Boolean(shopInventoryActive),
    trackStock,
    onHand: null,
    reserved: null,
    lowStockThreshold: toIntOrNull(trackThreshold),
    defaultThreshold: 0,
  });
  const stockLabel =
    formAvailability.status === "UNLIMITED"
      ? "نامحدود — بدون بج موجودی در ویترین"
      : "انباردار — بج موجودی در ویترین";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto rounded-3xl sm:max-w-lg">
        <DialogHeader className="text-right">
          <DialogTitle className="flex items-center gap-2 text-brand-navy">
            <Package className="size-5 text-brand-coral" aria-hidden="true" />
            {productId ? "ویرایش محصول" : "ثبت محصول جدید"}
          </DialogTitle>
          <DialogDescription>
            محصول پس از ثبت و فعال‌سازی، بلافاصله در ویترین عمومی فروشگاه شما نمایش داده می‌شود.
          </DialogDescription>
        </DialogHeader>

        {loadingDetail ? (
          <div aria-busy="true" aria-label="در حال خواندن محصول" className="flex h-32 items-center justify-center">
            <Loader2 className="size-6 animate-spin text-brand-coral" aria-hidden="true" />
          </div>
        ) : (
          <div className="space-y-4">
            {/* ── نشانگر گام‌ها ── */}
            <ol aria-label="گام‌های ثبت محصول" className="flex items-center gap-1">
              {STEPS.map((entry) => {
                const done = step > entry.number;
                const active = step === entry.number;
                return (
                  <li key={entry.number} className="flex flex-1 flex-col items-center gap-1">
                    <span
                      aria-current={active ? "step" : undefined}
                      className={cn(
                        "flex size-8 w-full max-w-9 items-center justify-center rounded-full border text-[12px] font-black transition-colors",
                        active
                          ? "border-brand-coral bg-brand-coral text-white"
                          : done
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-slate-200 bg-white text-slate-400",
                      )}
                    >
                      {toPersianDigits(entry.number)}
                    </span>
                    <span className={cn("text-[10px] font-bold", active ? "text-brand-navy" : "text-slate-400")}>
                      {entry.label}
                    </span>
                  </li>
                );
              })}
            </ol>

            {/* ── گام ۱: اطلاعات پایه ── */}
            {step === 1 ? (
              <div className="space-y-3.5">
                <AppTextField
                  id="product-title"
                  name="product-title"
                  label="عنوان محصول *"
                  value={title}
                  onChange={setTitle}
                  placeholder="مثال: کاشت طلایی بوش کاری ۵ سانتی"
                  hint={`${toPersianDigits(title.length)} از ${toPersianDigits(TITLE_MAX)} کاراکتر`}
                />
                <div>
                  <Label htmlFor="product-description" className="mb-1.5 block text-[13px] font-bold text-brand-navy">
                    توضیحات محصول *
                  </Label>
                  <Textarea
                    id="product-description"
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    rows={4}
                    maxLength={DESCRIPTION_MAX}
                    placeholder="مشخصات، جنس، ابعاد و هر نکته‌ای که مشتری باید بداند"
                    className="min-h-[110px] rounded-xl border-slate-200 text-[14px] focus-visible:ring-brand-teal/30"
                  />
                  <p className="mt-1 text-[11px] text-slate-400">
                    {toPersianDigits(description.length)} از {toPersianDigits(DESCRIPTION_MAX)} کاراکتر
                  </p>
                </div>
                <div>
                  <Label className="mb-1.5 block text-[13px] font-bold text-brand-navy">دسته محصول *</Label>
                  <Select value={categoryCode} onValueChange={setCategoryCode}>
                    <SelectTrigger aria-label="دسته محصول" className="h-12 w-full rounded-xl border-slate-200 text-right">
                      <SelectValue placeholder="دسته را انتخاب کنید" />
                    </SelectTrigger>
                    <SelectContent>
                      {SHOP_CATEGORIES_REGISTRY.map((category) => (
                        <SelectItem key={category.code} value={category.code}>
                          {category.icon} {category.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <AppTextField
                  id="product-sku"
                  name="product-sku"
                  label="کد کالا (SKU)"
                  value={sku}
                  onChange={setSku}
                  placeholder="مثال: NK-1234"
                  hint="اختیاری — برای مدیریت انبار خودتان؛ در فروشگاه شما یکتا باید باشد"
                  dir="ltr"
                />
              </div>
            ) : null}

            {/* ── گام ۲: قیمت و موجودی ── */}
            {step === 2 ? (
              <div className="space-y-3.5">
                <AppTextField
                  id="product-price"
                  name="product-price"
                  label="قیمت (تومان) *"
                  value={price}
                  onChange={(value) => setPrice(digitsOnly(value))}
                  inputMode="numeric"
                  placeholder="مثال: 250000"
                  dir="ltr"
                  hint={priceInt ? `نمایش برای مشتری: ${moneyFa(priceInt)}` : "فقط رقم — بدون جداکننده"}
                />
                <AppTextField
                  id="product-compare-price"
                  name="product-compare-price"
                  label="قیمت خط‌خورده (تومان)"
                  value={comparePrice}
                  onChange={(value) => setComparePrice(digitsOnly(value))}
                  inputMode="numeric"
                  placeholder="مثال: 300000"
                  dir="ltr"
                  hint={
                    comparePriceInt && priceInt
                      ? comparePriceInt > priceInt
                        ? `تخفیف نمایشی: ${moneyFa(comparePriceInt - priceInt)} ارزان‌تر`
                        : "باید بیشتر از قیمت اصلی باشد"
                      : "اختیاری — برای نمایش «تخفیف» در ویترین؛ خالی = بدون تخفیف"
                  }
                />
                {/* ── بیلد 024 — بخش موجودی (جایگزین فیلد قدیمی stock) ── */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <Label htmlFor="product-track-stock" className="text-[13px] font-bold text-brand-navy">
                        ردیابی موجودی این کالا
                      </Label>
                      <p className="mt-0.5 text-[11px] leading-5 text-slate-500">
                        {shopInventoryActive === null
                          ? "در حال خواندن وضعیت انبار..."
                          : shopInventoryActive
                            ? "اگر ردیابی خاموش باشد، این محصول بدون محدودیت قابل خرید است"
                            : "ابتدا مدیریت موجودی را از تب انبار فعال کنید"}
                      </p>
                    </div>
                    <Switch
                      id="product-track-stock"
                      checked={trackStock}
                      onCheckedChange={setTrackStock}
                      disabled={shopInventoryActive !== true}
                      aria-label="ردیابی موجودی این کالا"
                    />
                  </div>
                  {trackStock && shopInventoryActive ? (
                    <div className="mt-3">
                      <AppTextField
                        id="product-track-threshold"
                        name="product-track-threshold"
                        label="آستانه هشدار کم‌موجودی (اختیاری)"
                        value={trackThreshold}
                        onChange={(value) => setTrackThreshold(digitsOnly(value))}
                        inputMode="numeric"
                        placeholder="مثال: 5"
                        dir="ltr"
                        hint="خالی = آستانه پیش‌فرض فروشگاه"
                      />
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* ── گام ۳: عکس‌ها ── */}
            {step === 3 ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-[13px] font-bold text-brand-navy">
                    عکس‌های محصول — حداقل ۱، حداکثر {toPersianDigits(limits.maxPhotosPerProduct)}
                  </p>
                  <Badge variant="outline" className="border-slate-200 text-[10px] text-slate-500">
                    {toPersianDigits(photos.length)} از {toPersianDigits(limits.maxPhotosPerProduct)}
                  </Badge>
                </div>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading || photos.length >= limits.maxPhotosPerProduct}
                  className={cn(
                    "flex min-h-[88px] w-full flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed bg-white p-4 text-center transition-colors",
                    photoError ? "border-red-300" : "border-slate-200 hover:border-brand-teal hover:bg-brand-teal-light/20",
                    (uploading || photos.length >= limits.maxPhotosPerProduct) && "cursor-not-allowed opacity-60",
                  )}
                  aria-label="انتخاب عکس از دستگاه"
                >
                  {uploading ? (
                    <Loader2 className="size-5 animate-spin text-brand-coral" aria-hidden="true" />
                  ) : (
                    <ImagePlus className="size-5 text-slate-400" aria-hidden="true" />
                  )}
                  <span className="text-[12px] font-semibold text-slate-600">
                    {uploading
                      ? "در حال فشرده‌سازی و آپلود..."
                      : photos.length >= limits.maxPhotosPerProduct
                        ? "سقف عکس‌ها پر شده است"
                        : "انتخاب عکس از دستگاه"}
                  </span>
                  <span className="flex items-center gap-1 text-[10px] text-slate-400">
                    <UploadCloud className="size-3" aria-hidden="true" />
                    JPG یا PNG — خودکار زیر ۲۰۰ کیلوبایت فشرده می‌شود
                  </span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="sr-only"
                  aria-label="انتخاب فایل عکس محصول"
                  onChange={(event) => {
                    void handleFiles(event.target.files);
                    event.target.value = "";
                  }}
                />

                {photoError ? (
                  <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                    {photoError}
                  </p>
                ) : null}

                {photos.length > 0 ? (
                  <ul className="grid grid-cols-3 gap-2" aria-label="عکس‌های انتخاب‌شده">
                    {photos.map((photo, index) => (
                      <li
                        key={`${photo.url}-${index}`}
                        className="group relative overflow-hidden rounded-xl border border-slate-200 bg-white"
                      >
                        <img src={photo.url} alt={`عکس ${toPersianDigits(index + 1)} محصول`} className="h-20 w-full object-cover" />
                        <div className="flex items-center justify-between px-1.5 py-1">
                          <span className="text-[9px] font-bold text-emerald-600">
                            {photo.sizeKb !== null ? `${countFa(photo.sizeKb)} کیلوبایت ✅` : "روی سرور"}
                          </span>
                          <button
                            type="button"
                            aria-label={`حذف عکس ${toPersianDigits(index + 1)}`}
                            onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== index))}
                            className="flex size-7 items-center justify-center rounded-md text-rose-500 transition-colors hover:bg-rose-50"
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}

            {/* ── گام ۴: بازبینی و ثبت ── */}
            {step === 4 ? (
              <div className="space-y-3.5">
                <p className="text-[13px] font-bold text-brand-navy">پیش‌نمایش همان چیزی که مشتری می‌بیند:</p>
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <div className="flex h-36 items-center justify-center bg-slate-50">
                    {photos[0] ? (
                      <img src={photos[0].url} alt="عکس اول محصول" className="h-full w-full object-cover" />
                    ) : (
                      <span className="text-3xl" aria-hidden="true">🛍️</span>
                    )}
                  </div>
                  <div className="space-y-1.5 p-3">
                    <p className="line-clamp-2 text-[14px] font-black text-brand-navy">{title || "—"}</p>
                    <p className="text-[11px] text-slate-500">
                      {getShopCategoryIcon(categoryCode)} {getShopCategoryLabel(categoryCode)}
                    </p>
                    <div className="flex items-center gap-2">
                      <span className="text-[15px] font-black text-brand-teal-dark">
                        {priceInt ? moneyFa(priceInt) : "—"}
                      </span>
                      {comparePriceInt && priceInt && comparePriceInt > priceInt ? (
                        <span className="text-[12px] text-slate-400 line-through">{moneyFa(comparePriceInt)}</span>
                      ) : null}
                    </div>
                    <Badge variant="outline" className="border-slate-200 text-[10px] font-bold text-slate-600">
                      {stockLabel}
                    </Badge>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-3">
                  <div>
                    <Label htmlFor="product-featured" className="text-[13px] font-bold text-brand-navy">
                      نمایش در محصولات ویژه (سقف {toPersianDigits(limits.featuredMaxPerShop)})
                    </Label>
                    <p className="mt-0.5 text-[11px] text-slate-500">محصول ویژه بالای ویترین فروشگاه شما دیده می‌شود</p>
                  </div>
                  <Switch
                    id="product-featured"
                    checked={isFeatured}
                    onCheckedChange={setIsFeatured}
                    aria-label="نمایش در محصولات ویژه"
                  />
                </div>
              </div>
            ) : null}

            {/* ── خطا و دکمه‌های ناوبری ── */}
            {formError ? (
              <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-700">
                {formError}
              </p>
            ) : null}

            <div className="flex items-center gap-2 pt-1">
              {step > 1 ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={goPrev}
                  className="min-h-[44px] flex-1 rounded-xl border-slate-200"
                >
                  <ChevronRight className="size-4" aria-hidden="true" />
                  قبلی
                </Button>
              ) : null}
              {step < 4 ? (
                <Button
                  type="button"
                  onClick={goNext}
                  className="min-h-[44px] flex-1 rounded-xl bg-brand-coral text-white hover:bg-brand-coral-dark"
                >
                  گام بعد
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </Button>
              ) : (
                <PrimaryButton
                  type="button"
                  onClick={() => void handleSubmit()}
                  disabled={submitting}
                  className="flex-1"
                >
                  {submitting ? (
                    <Loader2 className="size-5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Plus className="size-5" aria-hidden="true" />
                  )}
                  {submitting ? "در حال ثبت..." : productId ? "ذخیره تغییرات" : "ثبت نهایی محصول"}
                </PrimaryButton>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
