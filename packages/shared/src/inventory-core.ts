/**
 * بیلد 024 — هسته مشترک انبار اختیاری فروشگاه (وب + موبایل).
 *
 * قانون طلایی بیلد: ویترین، سبد خرید، تخفیف، پرداخت امانی و سفارش‌ها برای همهٔ
 * فروشگاه‌ها یکسان است؛ انبار ابزار اختیاری پشت‌صحنه است و هیچ فروشگاهی به‌خاطر
 * خاموش بودن انبار از فروش آنلاین محروم نمی‌شود.
 *
 * ⚠️ وب و موبایل موظفند وضعیت موجودی را فقط از همین توابع خالص بسازند تا
 * رفتار دو پلتفرم همیشه یکسان بماند (صفر هاردکد — آستانه‌ها از تنظیمات می‌آیند).
 */

/** وضعیت‌های موجودی محصول در خروجی عمومی — هرگز onHand خام برنمی‌گردد */
export const AVAILABILITY_STATUSES = ["UNLIMITED", "IN_STOCK", "LOW_STOCK", "OUT_OF_STOCK"] as const;

export type AvailabilityStatus = (typeof AVAILABILITY_STATUSES)[number];

/** برچسب فارسی وضعیت‌ها — مشترک وب و موبایل */
export const AVAILABILITY_STATUS_FA: Record<AvailabilityStatus, string> = {
  UNLIMITED: "نامحدود",
  IN_STOCK: "موجود",
  LOW_STOCK: "کم‌موجود",
  OUT_OF_STOCK: "ناموجود",
};

/** رنگ‌بندی پیشنهادی بج — مشترک دو پلتفرم (کلاس‌های Tailwind وب؛ موبایل با رنگ معادل) */
export const AVAILABILITY_BADGE_TONE: Record<AvailabilityStatus, "neutral" | "green" | "amber" | "red"> = {
  UNLIMITED: "neutral",
  IN_STOCK: "green",
  LOW_STOCK: "amber",
  OUT_OF_STOCK: "red",
};

export interface AvailabilityInput {
  /** کلید سراسری یا انبار فروشگاه — هر دو خاموش → همه چیز UNLIMITED */
  inventoryEnabled: boolean;
  /** ردیابی موجودی این محصول */
  trackStock: boolean;
  /** موجودی فیزیکی (کش) — فقط وقتی trackStock */
  onHand?: number | null;
  /** رزروشده — فقط وقتی trackStock */
  reserved?: number | null;
  /** آستانه اختصاصی محصول یا فروشگاه */
  lowStockThreshold?: number | null;
  /** آستانه پیش‌فرض از تنظیمات جهانی shopInventory.defaultLowStockThreshold */
  defaultThreshold: number;
}

export interface ProductAvailability {
  status: AvailabilityStatus;
  /** قابل فروش = max(0, onHand − reserved) — فقط وقتی trackStock معنادار */
  available?: number;
  /** آستانه مؤثری که برای قضاوت LOW_STOCK استفاده شد */
  threshold?: number;
}

/**
 * تابع خالص وضعیت موجودی — تنها منبع تصمیم وب و موبایل.
 * - inventoryEnabled=false → UNLIMITED بدون عدد.
 * - trackStock=false → UNLIMITED بدون عدد (کالای سفارشی).
 * - trackStock=true → IN_STOCK / LOW_STOCK (available ≤ آستانه) / OUT_OF_STOCK (available ≤ 0).
 */
export function getProductAvailability(input: AvailabilityInput): ProductAvailability {
  const { inventoryEnabled, trackStock } = input;
  if (!inventoryEnabled || !trackStock) {
    return { status: "UNLIMITED" };
  }
  const onHand = Math.max(0, Math.trunc(Number(input.onHand ?? 0)));
  const reserved = Math.max(0, Math.trunc(Number(input.reserved ?? 0)));
  const available = Math.max(0, onHand - reserved);
  const threshold = Math.max(
    0,
    Math.trunc(Number(input.lowStockThreshold ?? input.defaultThreshold ?? 0)),
  );
  if (available <= 0) return { status: "OUT_OF_STOCK", available: 0, threshold };
  if (available <= threshold) return { status: "LOW_STOCK", available, threshold };
  return { status: "IN_STOCK", available, threshold };
}

/** تبدیل ارقام به فارسی — بدون وابستگی (موبایل هم همین را استفاده می‌کند) */
function toFaDigits(value: number): string {
  return String(value).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
}

/**
 * برچسب فارسی وضعیت — تنها منبع متن وب و موبایل.
 * showCount=true فقط وقتی تنظیمات showLowStockCount اجازه دهد؛
 * در آن حالت LOW_STOCK برچسب «تنها X عدد باقی مانده» می‌گیرد.
 */
export function formatAvailabilityLabel(
  status: AvailabilityStatus,
  available?: number,
  lang: "fa" | "en" = "fa",
  showCount = false,
): string {
  if (lang === "en") {
    if (status === "LOW_STOCK" && showCount && typeof available === "number" && available > 0) {
      return `Only ${available} left`;
    }
    return AVAILABILITY_STATUSES.includes(status)
      ? { UNLIMITED: "Unlimited", IN_STOCK: "In stock", LOW_STOCK: "Low stock", OUT_OF_STOCK: "Out of stock" }[
          status
        ]
      : "";
  }
  if (status === "LOW_STOCK" && showCount && typeof available === "number" && available > 0) {
    return `کم‌موجود — تنها ${toFaDigits(available)} عدد باقی مانده`;
  }
  return AVAILABILITY_STATUS_FA[status] ?? "";
}

/** آیا محصول با این وضعیت قابل خرید آنلاین است؟ (درگاه خرید دکمه) */
export function isPurchasable(availability: ProductAvailability): boolean {
  return availability.status !== "OUT_OF_STOCK";
}

/** سقف انتخاب تعداد در صفحهٔ محصول — نامحدودها null برمی‌گردانند (بدون محدودیت) */
export function maxSelectableQuantity(availability: ProductAvailability): number | null {
  if (availability.status === "UNLIMITED") return null;
  return Math.max(0, availability.available ?? 0);
}

// ── انواع حرکت کاردکس (فقط-افزودنی) ──
export const INVENTORY_MOVEMENT_TYPES = [
  "IN_PURCHASE",
  "IN_RETURN",
  "OUT_SALE",
  "OUT_DAMAGE",
  "ADJUST_SET",
  "ADJUST_DELTA",
  "MIGRATION_BASELINE",
] as const;

export type InventoryMovementType = (typeof INVENTORY_MOVEMENT_TYPES)[number];

export const INVENTORY_MOVEMENT_FA: Record<InventoryMovementType, string> = {
  IN_PURCHASE: "ورود کالا (خرید/تولید)",
  IN_RETURN: "بازگشت کالا (لغو/مرجوعی)",
  OUT_SALE: "فروش (خروج)",
  OUT_DAMAGE: "خروج/خرابی",
  ADJUST_SET: "اصلاح — تنظیم مقدار",
  ADJUST_DELTA: "اصلاح — افزودن/کاهش",
  MIGRATION_BASELINE: "موجودی پایه (مهاجرت)",
};

/** جهت حرکت — مثبت (ورود) یا منفی (خروج)؛ برای رنگ‌بندی کاردکس */
export function movementDirection(type: InventoryMovementType): "IN" | "OUT" {
  return type === "IN_PURCHASE" || type === "IN_RETURN" ? "IN" : "OUT";
}

/** حرکت‌هایی که دلیل اجباری دارند (کاهش و اصلاح) */
export function movementRequiresReason(type: InventoryMovementType): boolean {
  return type === "OUT_DAMAGE" || type === "ADJUST_SET" || type === "ADJUST_DELTA";
}

// ── وضعیت رزرو ──
export const RESERVATION_STATUSES = ["ACTIVE", "COMMITTED", "RELEASED"] as const;

export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

export const RESERVATION_STATUS_FA: Record<ReservationStatus, string> = {
  ACTIVE: "فعال",
  COMMITTED: "قطعی‌شده (فروش)",
  RELEASED: "آزادشده",
};

// ── وضعیت قلم انبار در لیست پنل فروشگاه ──
export type InventoryItemStatusFilter = "all" | "tracked" | "low" | "out" | "untracked";

export const INVENTORY_STATUS_FILTER_FA: Record<InventoryItemStatusFilter, string> = {
  all: "همه",
  tracked: "انباردار",
  low: "کم‌موجود",
  out: "ناموجود",
  untracked: "نامحدود",
};

/** پیام‌های خطای انبار — مشترک وب و موبایل (صفر هاردکد در لایه UI) */
export const INVENTORY_ERRORS_FA = {
  INSUFFICIENT_STOCK: "موجودی کافی نیست — لطفاً سبد خرید را به‌روزرسانی کنید.",
  MOVEMENT_REASON_REQUIRED: "ثبت دلیل برای کاهش و اصلاح موجودی الزامی است.",
  NEGATIVE_STOCK_FORBIDDEN: "مقدار اصلاح نمی‌تواند منفی یا کمتر از رزروشده باشد.",
  PRODUCT_HAS_ACTIVE_RESERVATION: "این کالا رزرو فعال دارد — ابتدا رزروها را آزاد کنید یا صبر کنید.",
  QUANTITY_INVALID: "مقدار باید عددی بزرگ‌تر از صفر باشد.",
  INVENTORY_DISABLED: "ابتدا مدیریت موجودی (اختیاری) را در پنل فروشگاه فعال کنید.",
  PRODUCT_NOT_OWNED: "این کالا متعلق به فروشگاه شما نیست.",
} as const;
