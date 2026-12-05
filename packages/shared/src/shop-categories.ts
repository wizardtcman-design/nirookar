/**
 * رجیستری جامع «فروشگاه مکمل هر شغل» — بیلد 018 (دستور مالک، بخش ۳).
 *
 * این رجیستری «دسته‌بندی فروشگاه‌ها» را تعریف می‌کند؛ هر فروشگاه در ثبت‌نام
 * یک categoryCode از همین لیست می‌گیرد و در پنل فروشگاه قابل ویرایش است.
 * همه entryها available:true هستند چون این‌ها «کلیدواژه دسته‌بندی»اند نه
 * مشاغل — فعال/غیرفعال شدن مشاغل در TRADES_REGISTRY جداگانه مدیریت می‌شود.
 *
 * نگاشت شغل → فروشگاه مکمل در trade-to-shop-map.ts است و برای بیلد 019
 * (جستجوی یکپارچه) تابع مشترک getComplementShops مصرف می‌شود.
 */

export interface ShopCategoryDefinition {
  /** کلید پایدار دسته — در دیتابیس (ShopProfile.categoryCode) ذخیره می‌شود؛ هرگز تغییر نام داده نشود */
  code: string;
  /** برچسب فارسی دسته */
  title: string;
  /** ایموجی نمایشی */
  icon: string;
  /** توضیح کوتاه */
  description: string;
  /** همیشه true — این‌ها دسته‌بندی‌اند نه مشاغل */
  available: boolean;
}

/** رجیستری ۱۷ دسته فروشگاه — عیناً طبق دستور مالک */
export const SHOP_CATEGORIES_REGISTRY: readonly ShopCategoryDefinition[] = [
  { code: "building_materials", title: "مصالح ساختمانی", icon: "🧱", description: "سیمان، گچ، آجر، شن و ماسه و مصالح پایه", available: true },
  { code: "plumbing_tools", title: "ابزارآلات لوله‌کشی و شیرآلات", icon: "🔧", description: "لوله، شیرآلات، اتصالات و ابزار لوله‌کشی", available: true },
  { code: "electrical_tools", title: "ابزار برق‌کاری و تابلوبرق", icon: "💡", description: "سیم و کابل، کلید و پریز، تابلوبرق و ابزار برق", available: true },
  { code: "gypsum_boards", title: "کناف و پروفیل گالوانیزه", icon: "🏗️", description: "ورق کناف، پروفیل، تیغه و لوازم سقف کناف", available: true },
  { code: "paint_shop", title: "رنگ و ابزار نقاشی", icon: "🎨", description: "رنگ‌های ساختمانی، رول، برس و ابزار نقاشی", available: true },
  { code: "wallpaper_shop", title: "کاغذ دیواری و ابزار نصب", icon: "🖼️", description: "کاغذ دیواری، پنل سه‌بعدی و چسب نصب", available: true },
  { code: "curtain_fabric", title: "پرده و پارچه و یراق‌آلات", icon: "🪟", description: "پرده، پارچه، والانس و یراق پرده", available: true },
  { code: "curtain_hardware", title: "ریل، پانچ، موتور پرده برقی", icon: "⚙️", description: "ریل سقفی، پرده پانچ و موتور پرده برقی", available: true },
  { code: "marble_sheet_supplier", title: "ماربل‌شیت و ترمووال", icon: "🧿", description: "ورق ماربل‌شیت، ترمووال و PVC دیواری", available: true },
  { code: "wood_shop", title: "ام‌دی‌اف و چوب", icon: "🚪", description: "ام‌دی‌اف، نئوپان، چوب و یراق درب و کابینت", available: true },
  { code: "tile_ceramic", title: "کاشی و سرامیک", icon: "🟦", description: "کاشی، سرامیک، پرسلان و چسب کاشی", available: true },
  { code: "lighting", title: "لوازم روشنایی و چراغ", icon: "🏮", description: "چراغ، نور مخفی، لاستری و لوستر خطی", available: true },
  { code: "tiles_ceiling", title: "تایل سقفی", icon: "🔲", description: "تایل سقفی کناف، تیغه تایل و اسکلت سقف", available: true },
  { code: "smart_home", title: "هوشمندسازی", icon: "🏠", description: "کلیدهای هوشمند، سنسور و سامانه خانه هوشمند", available: true },
  { code: "security_cameras", title: "دوربین و امنیتی", icon: "📹", description: "دوربین مداربسته، دزدگیر و تجهیزات امنیتی", available: true },
  { code: "cleaning", title: "نظافت و شوینده", icon: "🧹", description: "مواد شوینده و لوازم نظافت ساختمان", available: true },
  { code: "general_tools", title: "ابزار عمومی", icon: "🛠️", description: "دریل، پیچ‌گوشتی و ابزار عمومی ساختمان", available: true },
] as const;

/** همه دسته‌های فعال (همه — چون دسته‌بندی‌اند) */
export const AVAILABLE_SHOP_CATEGORIES: readonly ShopCategoryDefinition[] =
  SHOP_CATEGORIES_REGISTRY.filter((category) => category.available);

/** برچسب فارسی دسته از کلید — کلید ناشناخته خودش برگردانده می‌شود */
export function getShopCategoryLabel(code: string): string {
  return SHOP_CATEGORIES_REGISTRY.find((category) => category.code === code)?.title ?? code;
}

/** ایموجی دسته از کلید — اگر نبود رشته خالی */
export function getShopCategoryIcon(code: string): string {
  return SHOP_CATEGORIES_REGISTRY.find((category) => category.code === code)?.icon ?? "";
}

/** کل دسته از کلید */
export function getShopCategory(code: string): ShopCategoryDefinition | undefined {
  return SHOP_CATEGORIES_REGISTRY.find((category) => category.code === code);
}

/** آیا این کلید یک دسته معتبر است؟ — محافظ یکسان UI و سرور */
export function isValidShopCategoryCode(code: string): boolean {
  return SHOP_CATEGORIES_REGISTRY.some((category) => category.code === code);
}

/** گزینه‌های Dropdown فرم ثبت‌نام و پنل فروشگاه */
export function getShopCategoryOptions(): readonly { code: string; label: string; available: boolean }[] {
  return SHOP_CATEGORIES_REGISTRY.map((category) => ({
    code: category.code,
    label: `${category.icon} ${category.title}`,
    available: category.available,
  }));
}

/** دسته پیش‌فرض برای فروشگاه‌های قدیمی بدون categoryCode — ابزار عمومی */
export const DEFAULT_SHOP_CATEGORY_CODE = "general_tools";
