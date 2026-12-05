import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { PUBLIC_PRODUCT_SORTS, PUBLIC_PRODUCT_SORT_FA, type PublicProductSort } from "@shared/shop-products";
import { getShopCategoryLabel } from "@shared/shop-categories";
import { availabilityFor, availabilityLabel, sweepExpiredReservations } from "@/server/inventory";
import { loadPlatformSettings } from "@/server/installer-view";

/**
 * GET /api/shops/[id]/products — لیست عمومی محصولات یک فروشگاه (بیلد 022، بخش ۴.۱).
 *
 * فیلتر: q (جستجوی داخلی)، categoryCode، sort (featured | cheapest | expensive | newest | top-selling)،
 * page/pageSize. فقط محصولات فعال فروشگاه ACTIVE برمی‌گردند.
 * Cache: max-age=60 + stale-while-revalidate=300 (دستور مالک بخش ۱۲).
 */
const CACHE_HEADER = "public, max-age=60, stale-while-revalidate=300";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim();
  const categoryCode = (searchParams.get("categoryCode") ?? "").trim();
  const sortParam = (searchParams.get("sort") ?? "featured").trim();
  const sort: PublicProductSort = (PUBLIC_PRODUCT_SORTS as readonly string[]).includes(sortParam)
    ? (sortParam as PublicProductSort)
    : "featured";
  const page = Math.max(1, Math.min(1000, Number(searchParams.get("page") ?? 1) || 1));
  const pageSize = Math.max(1, Math.min(50, Number(searchParams.get("pageSize") ?? 12) || 12));

  const shopUser = await db.user.findFirst({
    where: { id, role: "shop", deletedAt: null, shopProfile: { status: "ACTIVE" } },
    select: { id: true },
  });
  if (!shopUser) {
    return NextResponse.json({ ok: false, error: "فروشگاه یافت نشد یا فعال نیست." }, { status: 404 });
  }

  const visibility = {
    shopId: shopUser.id,
    isActive: true,
    deletedAt: null,
  };

  /* بیلد 024 — sweep رزروهای منقضی؛ وضعیت موجودی همیشه تازه */
  await sweepExpiredReservations();
  const settings = await loadPlatformSettings();

  const where = {
    ...visibility,
    ...(categoryCode && categoryCode !== "all" ? { categoryCode } : {}),
    ...(q ? { OR: [{ title: { contains: q } }, { description: { contains: q } }] } : {}),
  };

  const orderBy =
    sort === "cheapest"
      ? [{ price: "asc" as const }, { createdAt: "desc" as const }]
      : sort === "expensive"
        ? [{ price: "desc" as const }, { createdAt: "desc" as const }]
        : sort === "newest"
          ? [{ createdAt: "desc" as const }]
          : sort === "top-selling"
            ? [{ salesCount: "desc" as const }, { createdAt: "desc" as const }]
            : [{ isFeatured: "desc" as const }, { salesCount: "desc" as const }, { createdAt: "desc" as const }];

  const [total, rows] = await Promise.all([
    db.product.count({ where }),
    db.product.findMany({
      where,
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        title: true,
        price: true,
        comparePrice: true,
        photos: true,
        salesCount: true,
        categoryCode: true,
        isFeatured: true,
        shopId: true,
        trackStock: true,
        shop: { select: { shopProfile: { select: { inventoryEnabled: true } } } },
        inventoryItem: { select: { onHand: true, reserved: true, lowStockThreshold: true } },
      },
    }),
  ]);

  /* دسته‌های استفاده‌شده — برای فیلتر چیپ‌ها */
  const categoryRows = await db.product.findMany({
    where: visibility,
    select: { categoryCode: true },
    distinct: ["categoryCode"],
  });

  const products = rows.map((row) => {
    let photos: string[] = [];
    try {
      const parsed = JSON.parse(row.photos) as unknown;
      if (Array.isArray(parsed)) photos = parsed.map(String).filter(Boolean);
    } catch {
      photos = [];
    }
    /* بیلد 024 — بج وضعیت فقط برای کالای انباردار؛ هرگز onHand خام عمومی نمی‌آید */
    const availability = availabilityFor(
      {
        trackStock: row.trackStock,
        shopInventoryEnabled: row.shop?.shopProfile?.inventoryEnabled ?? false,
        onHand: row.inventoryItem?.onHand,
        reserved: row.inventoryItem?.reserved,
        lowStockThreshold: row.inventoryItem?.lowStockThreshold,
      },
      settings,
    );
    return {
      id: row.id,
      title: row.title,
      price: row.price,
      comparePrice: row.comparePrice,
      photoCover: photos[0] ?? null,
      availability: {
        status: availability.status,
        available: availability.available ?? null,
        label: availabilityLabel(availability, settings),
      },
      purchasable: availability.status !== "OUT_OF_STOCK",
      salesCount: row.salesCount,
      categoryCode: row.categoryCode,
      categoryTitle: getShopCategoryLabel(row.categoryCode),
      isFeatured: row.isFeatured,
    };
  });

  /* بیلد 024 — رفتار HIDE_FROM_SHOWCASE: کالای ناموجود از لیست عمومی حذف */
  const visibleProducts =
    settings.shopInventory.outOfStockBehavior === "HIDE_FROM_SHOWCASE"
      ? products.filter((p) => p.availability.status !== "OUT_OF_STOCK")
      : products;

  return NextResponse.json(
    {
      ok: true,
      products: visibleProducts,
      total: visibleProducts.length,
      page,
      pageSize,
      categoriesUsed: categoryRows.map((row) => ({
        code: row.categoryCode,
        title: getShopCategoryLabel(row.categoryCode),
      })),
      sort,
      sortLabel: PUBLIC_PRODUCT_SORT_FA[sort],
    },
    { headers: { "Cache-Control": CACHE_HEADER } },
  );
}
