/**
 * بازار باسلامی — هسته مشترک محصولات، تخفیف، سبد و سفارش محصول — بیلد 022.
 *
 * تنها منبع حقیقت «وضعیت سفارش محصول، انتقال‌های مجاز، قوانین موجودی و
 * اعتبارسنجی فرم‌ها» برای وب، موبایل و سرور. هیچ عدد تجاری اینجا هاردکد نیست —
 * همه سقف‌ها/سقف‌های پویا از PlatformSettings.product / cart / shipping خوانده می‌شوند.
 *
 * قوانین سخت دستور مالک (بیلد 022):
 * - هیچ شماره تماس گیرنده‌ای پیش از escrowStatus=HELD به فروشگاه داده نمی‌شود —
 *   حتی در پیام خطا (ضد زد و بند).
 * - snapshot کمیسیون و قیمت در لحظه ثبت/پرداخت قفل می‌شود.
 * - تخفیف‌ها جمع نمی‌شوند؛ روی هر محصول فقط بهترین تخفیف اعمال می‌شود.
 */

/* ─────────── وضعیت سفارش محصول ─────────── */

/** چرخه کامل سفارش محصول — از ثبت تا تأیید مشتری */
export const PRODUCT_ORDER_STATUSES = [
  "PENDING_PAYMENT",
  "PAID",
  "PREPARING",
  "SHIPPED",
  "DELIVERED",
  "AWAITING_CUSTOMER_APPROVAL",
  "COMPLETED",
  "CANCELLED",
] as const;

export type ProductOrderStatus = (typeof PRODUCT_ORDER_STATUSES)[number];

export const PRODUCT_ORDER_STATUS_FA: Record<ProductOrderStatus, string> = {
  PENDING_PAYMENT: "در انتظار پرداخت",
  PAID: "پرداخت‌شده (امانی)",
  PREPARING: "در حال آماده‌سازی",
  SHIPPED: "ارسال‌شده",
  DELIVERED: "تحویل‌شده",
  AWAITING_CUSTOMER_APPROVAL: "در انتظار تأیید مشتری",
  COMPLETED: "تکمیل‌شده",
  CANCELLED: "لغو شده",
};

/** رنگ Badge — بدون آبی/ایندگو (قانون طراحی) */
export const PRODUCT_ORDER_STATUS_BADGE_CLASS: Record<ProductOrderStatus, string> = {
  PENDING_PAYMENT: "border-amber-200 bg-amber-50 text-amber-700",
  PAID: "border-emerald-200 bg-emerald-50 text-emerald-700",
  PREPARING: "border-violet-200 bg-violet-50 text-violet-700",
  SHIPPED: "border-brand-teal/30 bg-brand-teal-light text-brand-teal-dark",
  DELIVERED: "border-brand-teal/30 bg-brand-teal-light text-brand-teal-dark",
  AWAITING_CUSTOMER_APPROVAL: "border-yellow-200 bg-yellow-50 text-yellow-700",
  COMPLETED: "border-emerald-200 bg-emerald-50 text-emerald-700",
  CANCELLED: "border-rose-200 bg-rose-50 text-rose-700",
};

/**
 * انتقال‌های مجاز وضعیت فروشگاه — دستور مالک بخش ۳.۴.
 * PAID → PREPARING → SHIPPED (شماره پیگیری اجباری) → DELIVERED
 * لغو فقط پیش از SHIPPED.
 */
export const PRODUCT_ORDER_ALLOWED_TRANSITIONS: Record<string, readonly string[]> = {
  PAID: ["PREPARING", "CANCELLED"],
  PREPARING: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["DELIVERED"],
  DELIVERED: ["AWAITING_CUSTOMER_APPROVAL", "COMPLETED"],
  AWAITING_CUSTOMER_APPROVAL: ["COMPLETED"],
  PENDING_PAYMENT: ["CANCELLED"],
};

export function canTransitionProductOrder(from: string, to: string): boolean {
  return (PRODUCT_ORDER_ALLOWED_TRANSITIONS[from] ?? []).includes(to);
}

/** وضعیت‌های «فعال» سفارش محصول (کارتابل فروشگاه) */
export const PRODUCT_ORDER_ACTIVE_STATUSES: readonly string[] = [
  "PAID",
  "PREPARING",
  "SHIPPED",
  "DELIVERED",
  "AWAITING_CUSTOMER_APPROVAL",
];

/** سفارش محصول: روش قیمت‌گذاری ثابت — خرید مستقیم از ویترین */
export const PRODUCT_PRICING_METHOD = "DIRECT_PURCHASE";

/* ─────────── وضعیت موجودی ─────────── */

export type ProductStockStatus = "in-stock" | "low-stock" | "out-of-stock";

export function productStockStatus(stock: number, lowStockThreshold: number): ProductStockStatus {
  if (stock <= 0) return "out-of-stock";
  if (stock <= lowStockThreshold) return "low-stock";
  return "in-stock";
}

export const PRODUCT_STOCK_STATUS_FA: Record<ProductStockStatus, string> = {
  "in-stock": "موجود",
  "low-stock": "موجودی کم",
  "out-of-stock": "ناموجود",
};

/* ─────────── فیلترهای لیست محصولات فروشگاه ─────────── */

export const SHOP_PRODUCT_SORTS = ["newest", "top-selling", "low-stock"] as const;
export type ShopProductSort = (typeof SHOP_PRODUCT_SORTS)[number];

export const SHOP_PRODUCT_SORT_FA: Record<ShopProductSort, string> = {
  newest: "جدیدترین",
  "top-selling": "پرفروش‌ترین",
  "low-stock": "موجودی کم",
};

/* ─────────── مرتب‌سازی ویترین عمومی فروشگاه ─────────── */

export const PUBLIC_PRODUCT_SORTS = [
  "featured",
  "cheapest",
  "expensive",
  "newest",
  "top-selling",
] as const;
export type PublicProductSort = (typeof PUBLIC_PRODUCT_SORTS)[number];

export const PUBLIC_PRODUCT_SORT_FA: Record<PublicProductSort, string> = {
  featured: "پیشنهادی",
  cheapest: "ارزان‌ترین",
  expensive: "گران‌ترین",
  newest: "جدیدترین",
  "top-selling": "پرفروش‌ترین",
};

/* ─────────── اعتبارسنجی فرم محصول ─────────── */

export interface ProductFormLimits {
  maxPhotosPerProduct: number;
  maxActivePerShop: number;
  featuredMaxPerShop: number;
  maxDiscountPercent: number;
}

export interface ProductFormInput {
  title: string;
  description: string;
  price: number;
  comparePrice: number | null;
  /** بیلد 024 — منسوخ: موجودی از انبار (InventoryItem) مدیریت می‌شود؛ این فیلد فقط برای سازگاری تایپ کالرهای قدیمی و هرگز در DB نوشته نمی‌شود */
  stock?: number;
  sku: string | null;
  photos: string[];
  categoryCode: string;
  tags: string[];
}

export type ProductFormValidation =
  | { ok: true; value: ProductFormInput }
  | { ok: false; error: string };

/** نرمال‌سازی ارقام فارسی/عربی به لاتین — برای ورودی‌های عددی فرم‌ها */
function normalizeFormDigits(raw: string): string {
  return raw
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}

function toInt(raw: unknown, fallback = 0): number {
  if (typeof raw === "number" && Number.isFinite(raw)) return Math.floor(raw);
  const digits = normalizeFormDigits(String(raw ?? "")).replace(/[^\d-]/g, "");
  if (!digits) return fallback;
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * اعتبارسنجی کامل فرم محصول — سمت سرور و کلاینت یکی است.
 * photos: حداقل ۱ عکس؛ SKU یونیک بودن در سرور چک می‌شود.
 */
export function validateProductForm(
  input: Partial<ProductFormInput>,
  limits: ProductFormLimits,
): ProductFormValidation {
  const title = String(input.title ?? "").trim();
  if (title.length < 3 || title.length > 140) {
    return { ok: false, error: "عنوان محصول باید بین ۳ تا ۱۴۰ کاراکتر باشد." };
  }

  const description = String(input.description ?? "").trim();
  if (description.length < 3 || description.length > 2000) {
    return { ok: false, error: "توضیحات محصول باید بین ۳ تا ۲۰۰۰ کاراکتر باشد." };
  }

  const price = toInt(input.price, -1);
  if (!(price > 0)) {
    return { ok: false, error: "قیمت محصول باید عددی بزرگ‌تر از صفر باشد." };
  }
  if (price > 1_000_000_000) {
    return { ok: false, error: "قیمت محصول خارج از بازه مجاز است." };
  }

  const comparePriceRaw: unknown = input.comparePrice;
  const comparePrice =
    comparePriceRaw === null || comparePriceRaw === undefined || comparePriceRaw === ""
      ? null
      : toInt(comparePriceRaw, 0);
  if (comparePrice !== null && comparePrice > 0) {
    if (comparePrice <= price) {
      return { ok: false, error: "قیمت خط‌خورده باید بیشتر از قیمت اصلی باشد تا تخفیف نمایش داده شود." };
    }
  } else if (comparePrice === 0) {
    return { ok: false, error: "قیمت خط‌خورده نامعتبر است." };
  }

  /* بیلد 024 — فیلد قدیمی stock از فرم حذف شد؛ اگر کالری قدیمی عدد فرستاد نادیده گرفته می‌شود */
  const stock = Math.max(0, toInt(input.stock, 0));

  const skuRaw = input.sku === null || input.sku === undefined ? null : String(input.sku).trim().toUpperCase().slice(0, 40);
  const sku = skuRaw && skuRaw.length > 0 ? skuRaw : null;

  const photos = (Array.isArray(input.photos) ? input.photos : []).filter(
    (p) =>
      typeof p === "string" &&
      (p.startsWith("data:image/") || p.startsWith("/uploads/products/")),
  );
  if (photos.length < 1) {
    return { ok: false, error: "حداقل یک عکس محصول الزامی است." };
  }
  if (photos.length > limits.maxPhotosPerProduct) {
    return {
      ok: false,
      error: `حداکثر ${limits.maxPhotosPerProduct.toLocaleString("fa-IR")} عکس برای هر محصول مجاز است.`,
    };
  }

  const tags = (Array.isArray(input.tags) ? input.tags : [])
    .map((t) => String(t).trim().slice(0, 60))
    .filter(Boolean)
    .slice(0, 5);

  const categoryCode = String(input.categoryCode ?? "").trim();
  if (!categoryCode) {
    return { ok: false, error: "دسته محصول الزامی است." };
  }

  return {
    ok: true,
    value: {
      title,
      description,
      price,
      comparePrice: comparePrice !== null && comparePrice > 0 ? comparePrice : null,
      stock,
      sku,
      photos,
      categoryCode,
      tags,
    },
  };
}

/* ─────────── اعتبارسنجی فرم تخفیف ─────────── */

export interface DiscountFormLimits {
  maxDiscountPercent: number;
}

export interface DiscountFormInput {
  title: string;
  type: "PERCENTAGE" | "FIXED";
  value: number;
  code: string | null;
  isCoupon: boolean;
  appliesTo: "ALL" | "SELECTED";
  productIds: string[];
  minSpend: number | null;
  maxUses: number | null;
  validFrom: string | null;
  validTo: string | null;
}

export type DiscountFormValidation =
  | { ok: true; value: DiscountFormInput }
  | { ok: false; error: string };

/** الفبای مجاز کد کوپن — حروف لاتین بزرگ + ارقام */
const COUPON_CODE_PATTERN = /^[A-Z0-9]{4,16}$/;

/** تولید کد کوپن خودکار (دکمه 🎲) — ۸ کاراکتر از الفبای مجاز */
export function generateCouponCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 8; i += 1) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

export function validateDiscountForm(
  input: Partial<DiscountFormInput>,
  limits: DiscountFormLimits,
): DiscountFormValidation {
  const title = String(input.title ?? "").trim();
  if (title.length < 2 || title.length > 60) {
    return { ok: false, error: "عنوان تخفیف باید بین ۲ تا ۶۰ کاراکتر باشد." };
  }

  const type = input.type === "FIXED" ? "FIXED" : input.type === "PERCENTAGE" ? "PERCENTAGE" : null;
  if (!type) {
    return { ok: false, error: "نوع تخفیف نامعتبر است." };
  }

  const value = toInt(input.value, -1);
  if (type === "PERCENTAGE") {
    if (!(value >= 1 && value <= limits.maxDiscountPercent)) {
      return {
        ok: false,
        error: `درصد تخفیف باید بین ۱ تا ${limits.maxDiscountPercent.toLocaleString("fa-IR")} باشد.`,
      };
    }
  } else if (!(value >= 1000)) {
    return { ok: false, error: "مبلغ تخفیف ثابت باید حداقل ۱٬۰۰۰ تومان باشد." };
  }

  const isCoupon = Boolean(input.isCoupon);
  let code: string | null = null;
  if (isCoupon) {
    const codeRaw = String(input.code ?? "").trim().toUpperCase();
    if (!COUPON_CODE_PATTERN.test(codeRaw)) {
      return {
        ok: false,
        error: "کد کوپن باید ۴ تا ۱۶ کاراکتر و فقط حروف لاتین بزرگ یا ارقام باشد.",
      };
    }
    code = codeRaw;
  }

  const appliesTo = input.appliesTo === "SELECTED" ? "SELECTED" : "ALL";
  let productIds: string[] = [];
  if (appliesTo === "SELECTED") {
    productIds = (Array.isArray(input.productIds) ? input.productIds : []).map(String).filter(Boolean);
    if (productIds.length === 0) {
      return { ok: false, error: "برای اعمال روی محصولات منتخب، حداقل یک محصول انتخاب کنید." };
    }
  }

  const minSpendRaw: unknown = input.minSpend;
  const minSpend =
    minSpendRaw === null || minSpendRaw === undefined || minSpendRaw === ""
      ? null
      : (() => {
          const v = toInt(minSpendRaw, 0);
          return v > 0 ? v : null;
        })();

  const maxUsesRaw: unknown = input.maxUses;
  const maxUses =
    maxUsesRaw === null || maxUsesRaw === undefined || maxUsesRaw === ""
      ? null
      : (() => {
          const v = toInt(maxUsesRaw, 0);
          return v > 0 ? v : null;
        })();

  const validFrom =
    typeof input.validFrom === "string" && input.validFrom ? new Date(input.validFrom).toISOString() : null;
  const validTo =
    typeof input.validTo === "string" && input.validTo ? new Date(input.validTo).toISOString() : null;

  if (validFrom && validTo && new Date(validTo).getTime() <= new Date(validFrom).getTime()) {
    return { ok: false, error: "تاریخ پایان باید بعد از تاریخ شروع باشد." };
  }

  return {
    ok: true,
    value: { title, type, value, code, isCoupon, appliesTo, productIds, minSpend, maxUses, validFrom, validTo },
  };
}

/** آیا تخفیف در بازه زمانی فعال است؟ */
export function isDiscountInWindow(
  discount: { validFrom: string | Date | null; validTo: string | Date | null },
  now: Date = new Date(),
): boolean {
  const from = discount.validFrom ? new Date(discount.validFrom) : null;
  const to = discount.validTo ? new Date(discount.validTo) : null;
  if (from && now.getTime() < from.getTime()) return false;
  if (to && now.getTime() > to.getTime()) return false;
  return true;
}

/* ─────────── برچسب‌های فارسی نوع تخفیف ─────────── */

export const DISCOUNT_TYPE_FA: Record<string, string> = {
  PERCENTAGE: "درصدی",
  FIXED: "مبلغ ثابت",
};

/** متن نمایشی مقدار تخفیف — «۱۵٪» یا «۵۰٬۰۰۰ تومان» */
export function discountValueText(type: string, value: number): string {
  if (type === "PERCENTAGE") return `${value.toLocaleString("fa-IR")}٪`;
  return `${value.toLocaleString("fa-IR")} تومان`;
}

/* ─────────── وضعیت‌های پرداخت امانی سفارش محصول ─────────── */

export const PRODUCT_PAYMENT_KIND = "PRODUCT_PAYMENT";

/* ─────────── انواع اعلان جدید بازار محصولات ─────────── */

export const PRODUCT_NOTIFICATION_TYPES = [
  "ORDER_PRODUCT_PLACED",
  "ORDER_PRODUCT_PAID",
  "ORDER_PRODUCT_SHIPPED",
  "ORDER_PRODUCT_DELIVERED",
  "ORDER_PRODUCT_RETURN_REQUESTED",
  "DISCOUNT_STARTED",
  "PRODUCT_LOW_STOCK",
  "PRODUCT_OUT_OF_STOCK",
] as const;

export type ProductNotificationType = (typeof PRODUCT_NOTIFICATION_TYPES)[number];
