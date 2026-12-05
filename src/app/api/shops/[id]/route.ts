import { NextResponse } from "next/server";
import { getComplementShopCategoriesForShop } from "@shared/trade-to-shop-map";
import { getShopCategoryLabel } from "@shared/shop-categories";
import { getTradeLabel } from "@shared/trades";
import { db } from "@/lib/db";
import { ensureSeed } from "@/server/seed";
import { membershipFromCreatedAt, parseSecondaryTrades, ratingForProfile, loadPlatformSettings } from "@/server/installer-view";
import { availabilityFor, availabilityLabel } from "@/server/inventory";

/**
 * GET /api/shops/[id] — پروفایل عمومی فروشگاه (نسخه سبک) — بیلد ۰۱۹ (بخش ۴.۱).
 *
 * ⚠️ قانون ضد زد و بند: شماره تماس، آدرس و شبا «هرگز» در این endpoint
 * برنمی‌گردند — تماس فقط پس از ثبت سفارش/پرداخت امانی باز می‌شود و گفتگوی
 * امن از چت بیلد ۰۱۸ در دسترس است.
 *
 * خروجی: نام، بیو، لوگو، دسته، روزشمار عضویت، نصاب‌های وابسته APPROVED
 * (حداکثر ۶)، فروشگاه‌های مرتبط از getComplementShops و پرچم صادقانه
 * upcomingProducts برای بخش محصولات (بیلد ۰۲۰).
 */

const CACHE_HEADER = "public, max-age=60, stale-while-revalidate=600";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const { id } = await params;

  const profile = await db.shopProfile.findFirst({
    where: { id, status: "ACTIVE" },
    include: { user: { select: { id: true, createdAt: true } } },
  });

  if (!profile) {
    return NextResponse.json({ ok: false, error: "فروشگاه یافت نشد یا فعال نیست." }, { status: 404 });
  }

  const settings = await loadPlatformSettings();
  const membership = membershipFromCreatedAt(profile.user.createdAt);

  // نصاب‌های وابسته APPROVED — مینی‌کارت‌های افقی پروفایل
  const approved = await db.affiliationRequest.findMany({
    where: { shopId: profile.id, status: "APPROVED" },
    include: { installerProfile: { include: { user: { select: { createdAt: true } } } } },
    take: 6,
    orderBy: { decidedAt: "desc" },
  });

  const affiliatedInstallers = approved
    .filter((row) => row.installerProfile.status === "ACTIVE")
    .slice(0, 6)
    .map((row) => {
      const installerProfile = row.installerProfile;
      const rating = ratingForProfile(installerProfile, settings);
      return {
        id: installerProfile.id,
        name: installerProfile.fullName,
        mainTrade: installerProfile.mainTrade,
        mainTradeLabel: installerProfile.mainTrade ? getTradeLabel(installerProfile.mainTrade) : null,
        secondaryTrades: parseSecondaryTrades(installerProfile.secondaryTrades),
        rating: rating.stars,
        trustLabel: rating.label,
        completedJobs: installerProfile.completedJobs ?? 0,
        collateralVerified: installerProfile.collateralVerified,
        membershipDays: membershipFromCreatedAt(installerProfile.user.createdAt).totalDays,
      };
    });

  // تعداد کل نصاب‌های وابسته (بدون سقف ۶) برای نمایش عدد در هدر
  const installersCount = await db.affiliationRequest.count({
    where: { shopId: profile.id, status: "APPROVED" },
  });

  // فروشگاه‌های مرتبط — مسیر معکوس نگاشت مکمل (بیلد ۰۱۸)
  const relatedCategories = profile.categoryCode
    ? reverseComplementCategories(profile.categoryCode)
    : [];
  const relatedShops = relatedCategories.length
    ? await db.shopProfile.findMany({
        where: { status: "ACTIVE", categoryCode: { in: relatedCategories } },
        include: { user: { select: { createdAt: true } } },
        take: 6,
        orderBy: { createdAt: "desc" },
      })
    : [];

  /* ── بیلد 022 — بخش محصولات ویترین ── */
  const productVisibility = {
    isActive: true,
    deletedAt: null,
    shop: { role: "shop", deletedAt: null, shopProfile: { status: "ACTIVE" } },
  } as const;
  const [productsTotal, featuredProducts, categoryRows, activeDiscounts] = await Promise.all([
    db.product.count({ where: { ...productVisibility, shopId: profile.user.id } }),
    db.product.findMany({
      where: { ...productVisibility, shopId: profile.user.id, isFeatured: true },
      orderBy: [{ salesCount: "desc" }, { createdAt: "desc" }],
      take: 6,
      select: {
        id: true,
        title: true,
        price: true,
        comparePrice: true,
        photos: true,
        trackStock: true,
        shop: { select: { shopProfile: { select: { inventoryEnabled: true } } } },
        inventoryItem: { select: { onHand: true, reserved: true, lowStockThreshold: true } },
      },
    }),
    db.product.findMany({
      where: { ...productVisibility, shopId: profile.user.id },
      select: { categoryCode: true },
      distinct: ["categoryCode"],
    }),
    db.discount.findMany({
      where: {
        shopId: profile.user.id,
        isActive: true,
        OR: [{ validTo: null }, { validTo: { gte: new Date() } }],
      },
      select: { id: true, title: true, type: true, value: true, isCoupon: true },
      take: 5,
    }),
  ]);

  return NextResponse.json(
    {
      ok: true,
      shop: {
        id: profile.id,
        /** بیلد ۰۱۹ — userId کاربر برای شروع گفتگوی چت امن (peerId) — هم‌الگوی پروفایل نصاب */
        userId: profile.user.id,
        name: profile.shopName,
        bio: profile.bio ?? "",
        logoUrl: profile.logoUrl,
        categoryCode: profile.categoryCode,
        categoryTitle: getShopCategoryLabel(profile.categoryCode),
        membershipDays: membership.totalDays,
        membershipDurationText: membership.durationText,
        memberSinceJalali: membership.jalaliDate,
        installersCount,
        affiliatedInstallers,
      },
      relatedShops: relatedShops.map((shop) => ({
        id: shop.id,
        name: shop.shopName,
        categoryCode: shop.categoryCode,
        categoryTitle: getShopCategoryLabel(shop.categoryCode),
        logoUrl: shop.logoUrl,
      })),
      /* ── بیلد 022 — محصولات و تخفیف‌های فعال ویترین ── */
      productsTotal,
      /* بیلد 024 — بج اختیاری «📦 موجودی به‌روز» فقط وقتی انبار فروشگاه روشن است */
      inventoryBadge: settings.shopInventory.enabled && profile.inventoryEnabled,
      featuredProducts: featuredProducts.map((product) => {
        const availability = availabilityFor(
          {
            trackStock: product.trackStock,
            shopInventoryEnabled: product.shop?.shopProfile?.inventoryEnabled ?? false,
            onHand: product.inventoryItem?.onHand,
            reserved: product.inventoryItem?.reserved,
            lowStockThreshold: product.inventoryItem?.lowStockThreshold,
          },
          settings,
        );
        return {
          id: product.id,
          title: product.title,
          price: product.price,
          comparePrice: product.comparePrice,
          photoCover: firstPhoto(product.photos),
          availability: {
            status: availability.status,
            available: availability.available ?? null,
            label: availabilityLabel(availability, settings),
          },
          purchasable: availability.status !== "OUT_OF_STOCK",
        };
      }).filter((p) => (settings.shopInventory.outOfStockBehavior === "HIDE_FROM_SHOWCASE" ? p.purchasable : true)),
      categoriesUsed: categoryRows.map((row) => row.categoryCode),
      activeDiscounts,
      /* بیلد 020 پرچم صادقانه بود — از 0.1.12 محصولات واقعی برمی‌گردند */
      upcomingProducts: false,
    },
    { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } },
  );
}

/** اولین عکس JSON آرایه محصول */
function firstPhoto(photos: string): string | null {
  try {
    const parsed = JSON.parse(photos) as unknown;
    if (Array.isArray(parsed)) return String(parsed[0] ?? "") || null;
  } catch {
    return null;
  }
  return null;
}

/**
 * فروشگاه‌های مرتبط برای یک دسته — معکوسِ نگاشت مکمل: دسته‌های مکملِ شغل‌هایی
 * که این دسته مکملشان است (همان تابع مشترک پنل فروشگاه بیلد ۰۱۸).
 */
function reverseComplementCategories(categoryCode: string): string[] {
  return getComplementShopCategoriesForShop(categoryCode)
    .map((category) => category.code)
    .filter((code) => code !== categoryCode)
    .slice(0, 4);
}
