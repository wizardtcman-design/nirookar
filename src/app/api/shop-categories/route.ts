import { NextResponse } from "next/server";
import { SHOP_CATEGORIES_REGISTRY, getShopCategoryOptions } from "@shared/shop-categories";

/**
 * GET /api/shop-categories — دسته‌بندی فروشگاه‌ها (رجیستری «فروشگاه مکمل هر شغل»)
 * بیلد ۰۱۸ — عمومی و کش‌شده؛ فرانت‌اندهای وب و موبایل هر دو از این می‌خوانند.
 * منبع حقیقت: packages/shared/src/shop-categories.ts — هرگز هاردکد در UI نمی‌شود.
 */

export async function GET() {
  return NextResponse.json(
    { ok: true, categories: getShopCategoryOptions(), count: SHOP_CATEGORIES_REGISTRY.length },
    { headers: { "Cache-Control": "public, max-age=300, stale-while-revalidate=600" } },
  );
}
