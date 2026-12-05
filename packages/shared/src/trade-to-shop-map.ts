/**
 * نقشه ارتباط «شغل → فروشگاه مکمل» — بیلد 018 (دستور مالک، بخش ۳.۲).
 *
 * برای هر شغل از TRADES_REGISTRY، آرایه‌ای از codes دسته‌های فروشگاهی
 * (SHOP_CATEGORIES_REGISTRY) که مکمل آن شغل هستند نگه داشته می‌شود؛
 * مثلاً کناف‌کار به فروشگاه کناف و لوازم روشنایی مرتبط است.
 *
 * تابع مشترک getComplementShops(tradeCode) در بیلد 019 (جستجوی یکپارچه)
 * مصرف می‌شود و همین حالا در پنل فروشگاه برای پیشنهاد «فروشگاه‌های مکمل
 * کسب‌وکار شما» (مسیر معکوس) به کار می‌رود.
 */

import { TRADES_REGISTRY, type TradeDefinition } from "./trades";
import {
  SHOP_CATEGORIES_REGISTRY,
  getShopCategory,
  type ShopCategoryDefinition,
} from "./shop-categories";

/** نگاشت کلید شغل → دسته‌های فروشگاه مکمل (عیناً طبق دستور مالک + بقیه شغل‌ها مشابه) */
export const TRADE_TO_SHOP_MAP: Readonly<Record<string, readonly string[]>> = {
  // ── شغل‌های فعال جاری ──
  knauf_worker: ["gypsum_boards", "lighting", "general_tools"],
  wallpaper_worker: ["wallpaper_shop", "general_tools"],
  curtain_installer: ["curtain_fabric", "curtain_hardware"],
  tv_wall_installer: ["wood_shop", "lighting", "marble_sheet_supplier"],

  // ── به‌زودی — ولی نگاشت از حالا کامل است تا بیلد 019 بدون تغییر این فایل فعال شود ──
  painter: ["paint_shop", "building_materials"],
  electrician: ["electrical_tools", "lighting", "smart_home"],
  plumber: ["plumbing_tools", "building_materials"],
  mason: ["building_materials", "tile_ceramic", "wood_shop"],
  plasterer: ["building_materials", "paint_shop"],
  tiler: ["tile_ceramic", "building_materials"],
  ceramic_worker: ["tile_ceramic", "building_materials"],
  carpenter: ["wood_shop", "general_tools"],
  mdf_worker: ["wood_shop", "general_tools"],
  blacksmith: ["general_tools", "building_materials"],
  welder: ["general_tools", "building_materials"],
  stone_worker: ["tile_ceramic", "building_materials"],
  cabinet_installer: ["wood_shop", "general_tools"],
  flooring_laminate: ["wood_shop", "building_materials"],
  isogam: ["building_materials", "general_tools"],
  insulation_worker: ["building_materials", "general_tools"],
  glass_cutter: ["general_tools", "building_materials"],
  aluminum_worker: ["general_tools", "building_materials"],
  thermowall_worker: ["marble_sheet_supplier", "building_materials"],
  marble_sheet_worker: ["marble_sheet_supplier", "general_tools"],
  roofgard: ["building_materials", "general_tools"],
  cctv_installer: ["security_cameras", "electrical_tools"],
  bms_smart_home: ["smart_home", "electrical_tools"],
  electric_curtain_installer: ["curtain_hardware", "curtain_fabric", "electrical_tools"],
  post_construction_cleaner: ["cleaning", "general_tools"],
  pickup_truck_driver: ["building_materials", "tile_ceramic"], // چون بار سنگین می‌برد
};

/** نتیجه اعتبارسنجی نقشه — کلید شغل بدون نگاشت یا دسته ناشناخته را گزارش می‌دهد */
export function validateTradeToShopMap(): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  for (const trade of TRADES_REGISTRY) {
    if (!(trade.key in TRADE_TO_SHOP_MAP)) {
      errors.push(`شغل «${trade.label}» (${trade.key}) در نقشه فروشگاه مکمل نیست`);
    }
  }
  for (const [tradeKey, codes] of Object.entries(TRADE_TO_SHOP_MAP)) {
    const trade = TRADES_REGISTRY.find((item) => item.key === tradeKey);
    if (!trade) errors.push(`کلید شغل ناشناخته در نقشه: ${tradeKey}`);
    for (const code of codes) {
      if (!getShopCategory(code)) errors.push(`دسته فروشگاه ناشناخته در نگاشت ${tradeKey}: ${code}`);
    }
  }
  return { ok: errors.length === 0, errors };
}

/**
 * فروشگاه‌های مکمل یک شغل — تابع مشترک بیلد 019.
 * شغل ناشناخته → آرایه خالی (هرگز خطا؛ صادقانه خالی).
 */
export function getComplementShops(tradeCode: string): ShopCategoryDefinition[] {
  const codes = TRADE_TO_SHOP_MAP[tradeCode] ?? [];
  return codes
    .map((code) => SHOP_CATEGORIES_REGISTRY.find((category) => category.code === code))
    .filter((category): category is ShopCategoryDefinition => Boolean(category));
}

/**
 * کلیدهای شغل‌هایی که این دسته فروشگاهی مکملشان است — مسیر معکوس.
 * در پنل فروشگاه: «کسب‌وکار شما مکمل این شغل‌هاست».
 */
export function getTradesForShopCategory(categoryCode: string): TradeDefinition[] {
  return TRADES_REGISTRY.filter((trade) => (TRADE_TO_SHOP_MAP[trade.key] ?? []).includes(categoryCode));
}

/**
 * پیشنهاد «فروشگاه‌های مکمل کسب‌وکار شما» — پنل فروشگاه بیلد 018.
 * برای دسته فروشگاه جاری: شغل‌هایی که این دسته مکملشان است پیدا می‌شود و
 * دسته‌های مکمل آن شغل‌ها (به‌جز دسته خود فروشگاه) پیشنهاد می‌شوند.
 * مثال: فروشگاه مصالح ساختمانی → شغل «بنا» → مکمل‌های بنا: کاشی و سرامیک، ام‌دی‌اف و چوب.
 */
export function getComplementShopCategoriesForShop(categoryCode: string): ShopCategoryDefinition[] {
  const relatedTrades = getTradesForShopCategory(categoryCode);
  const seen = new Set<string>([categoryCode]);
  const result: ShopCategoryDefinition[] = [];
  for (const trade of relatedTrades) {
    for (const category of getComplementShops(trade.key)) {
      if (seen.has(category.code)) continue;
      seen.add(category.code);
      result.push(category);
    }
  }
  return result;
}

/** برچسب ترکیبی «شغل + دسته‌های مکمل» برای نمایش ادمین */
export function formatTradeComplementLine(trade: TradeDefinition): string {
  const shops = getComplementShops(trade.key);
  return `${trade.emoji ?? "🔧"} ${trade.label}: ${shops.length > 0 ? shops.map((shop) => shop.title).join("، ") : "—"}`;
}
