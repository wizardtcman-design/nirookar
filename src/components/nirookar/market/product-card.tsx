"use client";

import { Star } from "lucide-react";

import { toPersianDigits } from "@shared/installer-catalog";

import { cn } from "@/lib/utils";

/**
 * کارت محصول بازار — بیلد 022 (بازار باسلامی).
 *
 * - عکس مربعی ۱:۱ + عنوان یک‌خطی truncate
 * - قیمت bold + قیمت خط‌خورده comparePrice + Badge «٪ تخفیف» کهربایی
 * - وضعیت موجودی: نقطه زمردی «موجود» / متن رزی «ناموجود» با استایل غیرفعال
 * - ستاره ویترین برای محصول شاخص (isFeatured)
 * - ردیف اختیاری نام فروشگاه (showShop)
 *
 * استفاده گرید: grid-cols-2 موبایل / sm:grid-cols-3 / lg:grid-cols-4
 */

export interface ProductCardProduct {
  id: string;
  title: string;
  price: number;
  comparePrice: number | null;
  photoCover: string | null;
  /** بیلد 024 — وضعیت از helper مشترک هسته؛ فیلد قدیمی stock حذف شد */
  availability?: {
    status: "UNLIMITED" | "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
    available: number | null;
    label: string;
  };
  purchasable?: boolean;
  isFeatured?: boolean;
}

interface ProductCardProps {
  product: ProductCardProduct;
  onClick: () => void;
  /** ردیف کوچک نام فروشگاه زیر عنوان */
  showShop?: { name: string };
  className?: string;
  /** بیلد 028 — بج «پیشنهاد ویژه» برای محصول ارتقایافتهٔ PRODUCT_GRID_BOOST (S2) */
  boostBadge?: boolean;
}

export function ProductCard({ product, onClick, showShop, className, boostBadge }: ProductCardProps) {
  /* بیلد 024 — قانون طلایی: کالای نامحدود هیچ بج موجودی ندارد؛ بج فقط برای انباردار */
  const availability = product.availability ?? null;
  const inStock = availability ? availability.status !== "OUT_OF_STOCK" : true;
  const hasDiscount = product.comparePrice != null && product.comparePrice > product.price;
  const discountPercent = hasDiscount
    ? Math.round(((product.comparePrice! - product.price) / product.comparePrice!) * 100)
    : 0;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`مشاهده محصول ${product.title}`}
      className={cn(
        "group flex w-full flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white text-right shadow-sm transition-all hover:-translate-y-0.5 hover:border-brand-teal/40 hover:shadow-md",
        !inStock && "opacity-70",
        className,
      )}
    >
      {/* عکس ۱:۱ */}
      <span className="relative block w-full pt-[100%]">
        {product.photoCover ? (
          <img
            src={product.photoCover}
            alt={`عکس ${product.title}`}
            loading="lazy"
            className="absolute inset-0 size-full object-cover"
          />
        ) : (
          <span
            aria-hidden="true"
            className="absolute inset-0 flex items-center justify-center bg-brand-slate-light text-3xl text-brand-teal"
          >
            🛍️
          </span>
        )}
        {product.isFeatured ? (
          <span className="absolute right-1.5 top-1.5 flex items-center gap-0.5 rounded-full bg-violet-500 px-2 py-0.5 text-[10px] font-black text-white shadow-sm">
            <Star className="size-3 fill-white" aria-hidden="true" />
            ویترین
          </span>
        ) : null}
        {boostBadge ? (
          <span className="absolute right-1.5 bottom-1.5 rounded-full bg-brand-teal px-2 py-0.5 text-[10px] font-black text-white shadow-sm">
            پیشنهاد ویژه
          </span>
        ) : null}
        {hasDiscount ? (
          <span className="absolute left-1.5 top-1.5 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-black text-amber-950 shadow-sm">
            ٪ {toPersianDigits(discountPercent)} تخفیف
          </span>
        ) : null}
      </span>

      <span className="flex min-w-0 flex-1 flex-col gap-1 p-2.5">
        <span className="truncate text-[12.5px] font-black text-brand-navy">{product.title}</span>
        {showShop ? (
          <span className="truncate text-[10.5px] font-bold text-slate-400">🏪 {showShop.name}</span>
        ) : null}
        <span className="mt-auto flex flex-wrap items-baseline gap-x-1.5">
          <span className="text-[13.5px] font-black text-brand-navy">
            {product.price.toLocaleString("fa-IR")} تومان
          </span>
          {hasDiscount ? (
            <span className="text-[10.5px] font-bold text-slate-400 line-through">
              {product.comparePrice!.toLocaleString("fa-IR")}
            </span>
          ) : null}
        </span>
        <span className="flex items-center gap-1 text-[10.5px] font-extrabold">
          {!availability ? null : availability.status === "OUT_OF_STOCK" ? (
            <span className="text-rose-600">ناموجود</span>
          ) : availability.status === "LOW_STOCK" ? (
            <span className="text-amber-700">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-amber-500" />
              {availability.label}
            </span>
          ) : availability.status === "IN_STOCK" ? (
            <span className="flex items-center gap-1 text-emerald-700">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-500" />
              موجود
            </span>
          ) : null}
        </span>
      </span>
    </button>
  );
}
