import { NextResponse } from "next/server";
import { getComplementShops } from "@shared/trade-to-shop-map";
import { isAvailableTradeKey } from "@shared/trades";
import { AVAILABLE_SHOP_CATEGORIES, isValidShopCategoryCode } from "@shared/shop-categories";
import { db } from "@/lib/db";
import { ensureSeed } from "@/server/seed";
import { loadPlatformSettings, membershipFromCreatedAt, ratingForProfile } from "@/server/installer-view";

/**
 * GET /api/search/recommendations — پیشنهادهای کشف — بیلد ۰۱۹ (بخش ۲.۲).
 *
 * پارامتر: tradeCode (وقتی مشتری یک شغل انتخاب کرد) یا categoryCode
 * (وقتی یک دسته فروشگاه را انتخاب کرد).
 *
 * - با tradeCode: دسته‌های فروشگاه مکمل از تابع مشترک getComplementShops
 *   (بیلد ۰۱۸) + فروشگاه‌های واقعی همان دسته‌ها + نصاب‌های همان شغل.
 * - با categoryCode: فروشگاه‌های واقعی همان دسته + دسته‌های مرتبط معکوس.
 *
 * خروجی در UI پایین صفحه کشف نمایش داده می‌شود: «🏪 فروشگاه‌های مکمل این
 * خدمت: مصالح، کناف، روشنایی».
 */

const CACHE_HEADER = "public, max-age=60, stale-while-revalidate=600";

export async function GET(request: Request) {
  await ensureSeed();

  const { searchParams } = new URL(request.url);
  const tradeCode = (searchParams.get("tradeCode") ?? "").trim();
  const categoryCode = (searchParams.get("categoryCode") ?? "").trim();

  if (!tradeCode && !categoryCode) {
    return NextResponse.json(
      { ok: false, error: "یکی از پارامترهای tradeCode یا categoryCode الزامی است." },
      { status: 400 },
    );
  }

  const settings = await loadPlatformSettings();
  const complementCategories = tradeCode ? getComplementShops(tradeCode) : [];
  const relatedCategoryCodes = tradeCode
    ? complementCategories.map((category) => category.code)
    : isValidShopCategoryCode(categoryCode)
      ? [categoryCode]
      : [];

  // فروشگاه‌های واقعی همان دسته‌های مکمل (یا همان دسته در حالت معکوس)
  const shopProfiles = relatedCategoryCodes.length
    ? await db.shopProfile.findMany({
        where: { status: "ACTIVE", categoryCode: { in: relatedCategoryCodes } },
        orderBy: { createdAt: "desc" },
        include: { user: { select: { createdAt: true } } },
        take: 24,
      })
    : [];

  const shops = await Promise.all(
    shopProfiles.map(async (profile) => ({
      id: profile.id,
      name: profile.shopName,
      categoryCode: profile.categoryCode,
      categoryTitle: profile.categoryCode,
      logoUrl: profile.logoUrl,
      description: profile.bio ?? "",
      membershipDays: membershipFromCreatedAt(profile.user.createdAt).totalDays,
    })),
  );

  // دسته‌های مکمل بدون فروشگاه واقعی هم برمی‌گردند تا UI چیپ‌های «مکمل» را بسازد
  const complementCategoriesOut = tradeCode
    ? complementCategories.map((category) => ({
        code: category.code,
        title: category.title,
        icon: category.icon,
        description: category.description,
        realShopCount: shops.filter((shop) => shop.categoryCode === category.code).length,
      }))
    : AVAILABLE_SHOP_CATEGORIES.filter((category) => category.code === categoryCode).map((category) => ({
        code: category.code,
        title: category.title,
        icon: category.icon,
        description: category.description,
        realShopCount: shops.filter((shop) => shop.categoryCode === category.code).length,
      }));

  // نصاب‌های همان شغل — وقتی tradeCode معتبر فعال بود
  let installers: {
    id: string;
    name: string;
    mainTrade: string | null;
    rating: number;
    completedJobs: number;
    collateralVerified: boolean;
    membershipDays: number;
  }[] = [];

  if (tradeCode && isAvailableTradeKey(tradeCode)) {
    const profiles = await db.installerProfile.findMany({
      where: { status: "ACTIVE" },
      orderBy: [{ rating: "desc" }, { completedJobs: "desc" }],
      include: { user: { select: { createdAt: true } } },
    });
    installers = profiles
      .filter((profile) => profile.mainTrade === tradeCode)
      .slice(0, 6)
      .map((profile) => ({
        id: profile.id,
        name: profile.fullName,
        mainTrade: profile.mainTrade,
        rating: ratingForProfile(profile, settings).stars,
        completedJobs: profile.completedJobs ?? 0,
        collateralVerified: profile.collateralVerified,
        membershipDays: membershipFromCreatedAt(profile.user.createdAt).totalDays,
      }));
  }

  return NextResponse.json(
    {
      ok: true,
      tradeCode: tradeCode || null,
      categoryCode: categoryCode || null,
      complementCategories: complementCategoriesOut,
      shops,
      installers,
      hint: tradeCode
        ? "🏪 فروشگاه‌های مکمل این خدمت"
        : "🏬 فروشگاه‌های این دسته",
    },
    { headers: { "Cache-Control": CACHE_HEADER } },
  );
}
