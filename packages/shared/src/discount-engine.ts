/**
 * موتور تخفیف باسلامی — بیلد 022 (دستور مالک، بخش ۲).
 *
 * قانون طلایی: روی هر محصول فقط «یک» تخفیف اعمال می‌شود — بهترین تخفیف
 * (بیشترین صرفه‌جویی). تخفیف‌ها هرگز جمع نمی‌شوند.
 *
 * - تخفیف خودکار (isCoupon=false): همیشه روی محصولات مشمول اعمال می‌شود.
 * - کوپن (isCoupon=true): فقط وقتی کدش در چک‌اوت وارد شده و فعال باشد؛
 *   یک کوپن در هر چک‌اوت (کد معتبر اول).
 * - سهمیه (maxUses) و بازه زمانی در هر محاسبه چک می‌شود؛ افزایش usedCount
 *   فقط پس از پرداخت موفق انجام می‌شود نه هنگام افزودن به سبد.
 * - minSpend روی subtotal «قبل از تخفیف» محصولات فروشگاه چک می‌شود.
 *
 * این ماژول خالص است (بدون I/O) — سرور و دو کلاینت از همان منطق استفاده می‌کنند.
 */

import {
  isDiscountInWindow,
  type DiscountFormInput,
} from "./shop-products";

/** شکل خوانده‌شده از DB — همه فیلدهای لازم موتور */
export interface EngineDiscount {
  id: string;
  title: string;
  type: "PERCENTAGE" | "FIXED";
  value: number;
  code: string | null;
  isCoupon: boolean;
  appliesTo: "ALL" | "SELECTED";
  productIds: string[] | null;
  minSpend: number | null;
  maxUses: number | null;
  usedCount: number;
  validFrom: string | Date | null;
  validTo: string | Date | null;
  isActive: boolean;
}

export interface EngineCartItem {
  productId: string;
  quantity: number;
  price: number;
}

export interface AppliedDiscount {
  discountId: string;
  discountTitle: string;
  productId: string;
  /** مبلغ صرفه‌جویی روی این قلم — تومان */
  amountOff: number;
}

export interface ComputeResult {
  appliedDiscounts: AppliedDiscount[];
  /** جمع قبل از تخفیف */
  subtotal: number;
  /** جمع صرفه‌جویی */
  discountTotal: number;
  /** جمع نهایی اقلام (بدون ارسال) */
  finalSubtotal: number;
  /** مبلغ صرفه‌جویی کوپن انتخابی (برای خط سبز سبد) */
  couponSavings: number;
  /** کوپن معتبر اعمال‌شده (null = بدون کوپن یا نامعتبر) */
  appliedCoupon: { id: string; title: string; savings: number } | null;
}

/** حذف تخفیف‌های نامعتبر: غیرفعال، خارج بازه، اتمام سهمیه */
export function filterValidDiscounts(
  discounts: readonly EngineDiscount[],
  now: Date = new Date(),
): EngineDiscount[] {
  return discounts.filter((d) => {
    if (!d.isActive) return false;
    if (!isDiscountInWindow(d, now)) return false;
    if (d.maxUses !== null && d.maxUses !== undefined && d.usedCount >= d.maxUses) return false;
    return true;
  });
}

/** آیا تخفیف به این محصول مشمول می‌شود (بخش اعمال) */
function discountCoversProduct(discount: EngineDiscount, productId: string): boolean {
  if (discount.appliesTo === "ALL") return true;
  return Array.isArray(discount.productIds) && discount.productIds.includes(productId);
}

/** مبلغ صرفه‌جویی یک تخفیف روی یک قیمت واحد */
function discountAmountFor(type: EngineDiscount["type"], value: number, unitPrice: number): number {
  if (type === "PERCENTAGE") {
    return Math.floor((unitPrice * value) / 100);
  }
  // FIXED — تا قیمت واحد (تخفیف نمی‌تواند منفی شود)
  return Math.min(value, unitPrice);
}

/**
 * محاسبه بهترین تخفیف‌ها روی سبد یک فروشگاه.
 *
 * @param items اقلام سبد این فروشگاه (product.price قیمت فعلی ویترین)
 * @param shopDiscounts همه تخفیف‌های این فروشگاه (فعال و نام فعال — اینجا فیلتر می‌شود)
 * @param couponCode کد کوپن وارد‌شده در چک‌اوت/سبد (اختیاری — فقط یکی)
 */
export function computeBestDiscount(
  items: readonly EngineCartItem[],
  shopDiscounts: readonly EngineDiscount[],
  options: { couponCode?: string | null; now?: Date } = {},
): ComputeResult {
  const now = options.now ?? new Date();
  const couponCode = options.couponCode?.trim().toUpperCase() || null;

  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const empty: ComputeResult = {
    appliedDiscounts: [],
    subtotal,
    discountTotal: 0,
    finalSubtotal: subtotal,
    couponSavings: 0,
    appliedCoupon: null,
  };
  if (items.length === 0) return empty;

  const valid = filterValidDiscounts(shopDiscounts, now);
  if (valid.length === 0) return empty;

  /* کوپن معتبر اول — بالاترین صرفه‌جویی کل در صورت چند کد؟ فقط یک کد در چک‌اوت است */
  let coupon: EngineDiscount | null = null;
  if (couponCode) {
    coupon =
      valid.find(
        (d) => d.isCoupon && (d.code ?? "").toUpperCase() === couponCode,
      ) ?? null;
    if (coupon) {
      // minSpend کوپن روی کل سبد فروشگاه چک می‌شود
      if (coupon.minSpend !== null && coupon.minSpend !== undefined && subtotal < coupon.minSpend) {
        coupon = null;
      }
    }
  }

  const appliedDiscounts: AppliedDiscount[] = [];
  let couponSavings = 0;
  let discountTotal = 0;

  for (const item of items) {
    const lineBase = item.price * item.quantity;
    let bestAmount = 0;
    let bestDiscount: EngineDiscount | null = null;

    /* کاندیدها: خودکارهای مشمول + کوپن انتخابی (اگر مشمول محصول باشد) */
    const candidates = valid.filter(
      (d) => !d.isCoupon || (coupon && d.id === coupon.id),
    );
    for (const d of candidates) {
      if (!discountCoversProduct(d, item.productId)) continue;
      const amount = discountAmountFor(d.type, d.value, item.price) * item.quantity;
      if (amount > bestAmount) {
        bestAmount = amount;
        bestDiscount = d;
      }
    }

    /* خط پایه ممکن است با comparePrice دائمی نمایش داده شده باشد؛ تخفیف موتور
       روی price واقعی محاسبه می‌شود — comparePrice فقط نمایشی است. */
    if (bestDiscount && bestAmount > 0) {
      appliedDiscounts.push({
        discountId: bestDiscount.id,
        discountTitle: bestDiscount.title,
        productId: item.productId,
        amountOff: bestAmount,
      });
      discountTotal += bestAmount;
      if (bestDiscount.isCoupon) {
        couponSavings += bestAmount;
      }
    }
    void lineBase;
  }

  const finalSubtotal = Math.max(0, subtotal - discountTotal);

  return {
    appliedDiscounts,
    subtotal,
    discountTotal,
    finalSubtotal,
    couponSavings,
    appliedCoupon: coupon && couponSavings > 0
      ? { id: coupon.id, title: coupon.title, savings: couponSavings }
      : null,
  };
}

/**
 * اعتبارسنجی سریع مقدار تخفیف — در پنل فروشگاه و API سرور یکی.
 * درصدها: ۱ تا maxDiscountPercent | ثابت: حداقل ۱۰۰۰ تومان.
 */
export function validateDiscountValue(
  type: DiscountFormInput["type"],
  value: number,
  maxDiscountPercent: number,
): string | null {
  if (type === "PERCENTAGE") {
    if (!(value >= 1 && value <= maxDiscountPercent)) {
      return `درصد تخفیف باید بین ۱ تا ${maxDiscountPercent.toLocaleString("fa-IR")} باشد.`;
    }
  } else if (!(value >= 1000)) {
    return "مبلغ تخفیف ثابت باید حداقل ۱٬۰۰۰ تومان باشد.";
  }
  return null;
}
