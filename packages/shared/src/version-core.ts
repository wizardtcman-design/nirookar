/**
 * نسخه‌بندی محصول — منبع مشترک وب و موبایل.
 *
 * قوانین (طبق دستور مالک پروژه):
 * - نسخه رسمی اولین انتشار عمومی نهایی، «1.0.0» است و قبل از تأیید نهایی
 *   هیچ نسخه‌ای با شماره رسمی منتشر نمی‌شود.
 * - نسخه‌های آزمایشی (پیش‌انتشار) با شماره 0.x مشخص می‌شوند تا با نسخه
 *   رسمی اشتباه گرفته نشود.
 * - شماره Build کاملاً مستقل از نسخه محصول است و در هر ساخت افزایش می‌یابد
 *   (001، 002، 003 و ...). versionCode اندروید نیز افزایشی است.
 */

/** نسخه رسمی رزروشده برای اولین انتشار عمومی — تا تأیید نهایی استفاده نمی‌شود */
export const OFFICIAL_FIRST_VERSION = "1.0.0";

/** نسخه پیش‌انتشار جاری (فاز ۲ — گام ۹ه: انبار اختیاری فروشگاه + همگام‌سازی ویترین) */
export const APP_VERSION = "0.1.14";

/**
 * شماره Build جاری — طبق شماره‌گذاری نقشه راه مالک برای نسخه 0.1.14:
 * بیلد 024 = گام ۹ه — انبار اختیاری فروشگاه + همگام‌سازی ویترین:
 * InventoryItem/InventoryMovement (کاردکس فقط-افزودنی)/StockReservation،
 * مهاجرت idempotent از stock قدیمی بیلد 022، رزرو ضد فروش بیش از موجودی با
 * lazy sweep، تنظیمات shopInventory صفر-هاردکد، API فروشگاه/ادمین + reconcile،
 * ویترین/سبد/جستجو یکسان برای همه فروشگاه‌ها، پنل فروشگاه و ادمین وب+موبایل.
 */
export const APP_BUILD = "024";

/** برچسب فاز جاری — صفحه «درباره ما» و وضعیت توسعه */
export const APP_PHASE_LABEL = "فاز ۲ — گام ۹ه (انبار اختیاری فروشگاه + همگام‌سازی ویترین)";

/** پلتفرم‌های تحت پوشش محصول */
export const APP_PLATFORMS = "وب (Next.js) + اپ موبایل (Expo SDK 53) + هسته مشترک TypeScript";

/** برچسب اصلاح جاری بیلد — برای نمایش فوری اعمال تغییرات در پیش‌نمایش (دستور مالک) */
export const APP_BUILD_NOTE =
  "گام ۹ه — بیلد 024: انبار اختیاری فروشگاه + همگام‌سازی ویترین (قانون طلایی: ویترین/سبد/تخفیف/پرداخت امانی/سفارش‌ها برای همه فروشگاه‌ها یکسان — انبار ابزار اختیاری پشت‌صحنه): جدول‌های InventoryItem (کش onHand/reserved با available = max(0, onHand−reserved)) + InventoryMovement کاردکس فقط-افزودنی (۷ نوع حرکت، بدون API ویرایش/حذف) + StockReservation (ACTIVE/COMMITTED/RELEASED با انقضا lazy sweep) + گسترش ShopProfile (inventoryEnabled + lowStockThresholdDefault) و Product (trackStock) + مهاجرت idempotent از stock قدیمی بیلد 022 با MIGRATION_BASELINE + helper مشترک getProductAvailability/formatAvailabilityLabel در هسته مشترک + تنظیمات shopInventory ۱۴ کلیدی صفر-هاردکد از پنل ادمین + APIهای فروشگاه (settings/list/low-stock/movements/bulk/tracking/export CSV) + رزرو ضد فروش بیش از موجودی با 409 INSUFFICIENT_STOCK + commit در HELD و release در ناموفق/لغو/انقضا + restock در لغو/مرجوعی + reconcile ادمین + اعلان‌های LOW_STOCK با throttle/OUT_OF_STOCK/STOCK_RESTORED + پنل فروشگاه ویترین|انبار|کاردکس و ویترین مشتری با بج وضعیت — داوری و امتیازدهی چندمعیاره 🚧 بیلد ۰۲۵؛ versionCode اندروید افزایشی خودکار";
