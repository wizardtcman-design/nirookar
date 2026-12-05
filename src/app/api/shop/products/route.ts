import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { refreshProductRowSafely } from "@/server/search-indexer";
import {
  productStockStatus,
  SHOP_PRODUCT_SORTS,
  validateProductForm,
  type ShopProductSort,
} from "@shared/shop-products";
import {
  cleanupExpiredCartItems,
  cancelStaleProductOrders,
  requireShopSession,
  shopActiveGuard,
} from "@/server/shop-products";

/**
 * GET /api/shop/products — لیست محصولات فروشگاه خودم (بیلد 022).
 *
 * فیلترها: q (جستجوی عنوان/SKU)، categoryCode، isActive (true/false/all)،
 * stockStatus (in-stock | low-stock | out-of-stock)، sort (newest | top-selling | low-stock).
 * صفحه‌بندی: page / pageSize (سقف ۵۰).
 */
export async function GET(request: Request) {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, profile, settings } = guard;

  /* lazy cron سبک — پاک‌سازی سبد منقضی و سفارش‌های پرداخت‌نشده */
  void cleanupExpiredCartItems();
  void cancelStaleProductOrders();

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim();
  const categoryCode = (searchParams.get("categoryCode") ?? "").trim();
  const isActiveParam = (searchParams.get("isActive") ?? "all").trim();
  const stockStatusParam = (searchParams.get("stockStatus") ?? "all").trim();
  const sortParam = (searchParams.get("sort") ?? "newest").trim();
  const sort: ShopProductSort = (SHOP_PRODUCT_SORTS as readonly string[]).includes(sortParam)
    ? (sortParam as ShopProductSort)
    : "newest";
  const page = Math.max(1, Math.min(1000, Number(searchParams.get("page") ?? 1) || 1));
  const pageSize = Math.max(1, Math.min(50, Number(searchParams.get("pageSize") ?? 20) || 20));

  const where: Record<string, unknown> = { shopId: session.id, deletedAt: null };
  if (q) {
    where.OR = [{ title: { contains: q } }, { sku: { contains: q.toUpperCase() } }];
  }
  if (categoryCode && categoryCode !== "all") where.categoryCode = categoryCode;
  if (isActiveParam === "true") where.isActive = true;
  if (isActiveParam === "false") where.isActive = false;

  const allRows = await db.product.findMany({
    where,
    orderBy:
      sort === "top-selling"
        ? [{ salesCount: "desc" }, { createdAt: "desc" }]
        : sort === "low-stock"
          ? [{ stock: "asc" }, { createdAt: "desc" }]
          : [{ createdAt: "desc" }],
  });

  /* فیلتر وضعیت موجودی — از تنظیمات آستانه خوانده می‌شود */
  const filtered =
    stockStatusParam === "all"
      ? allRows
      : allRows.filter((row) => productStockStatus(row.stock, settings.product.lowStockThreshold) === stockStatusParam);

  const total = filtered.length;
  const rows = filtered.slice((page - 1) * pageSize, (page - 1) * pageSize + pageSize);

  const products = rows.map((row) => {
    const stockLabel = productStockStatus(row.stock, settings.product.lowStockThreshold);
    const photos = parseStringArray(row.photos);
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      price: row.price,
      comparePrice: row.comparePrice,
      stock: row.stock,
      sku: row.sku,
      photos,
      categoryCode: row.categoryCode,
      tags: parseStringArray(row.tags),
      isActive: row.isActive,
      isFeatured: row.isFeatured,
      viewsCount: row.viewsCount,
      salesCount: row.salesCount,
      stockStatus: stockLabel,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });

  /* شمارنده‌های بالای صفحه — ۴ KPI پنل */
  const [allCount, activeCount, inactiveCount, lowStockCount, outOfStockCount, featuredCount] = await Promise.all([
    db.product.count({ where: { shopId: session.id, deletedAt: null } }),
    db.product.count({ where: { shopId: session.id, deletedAt: null, isActive: true } }),
    db.product.count({ where: { shopId: session.id, deletedAt: null, isActive: false } }),
    db.product.count({ where: { shopId: session.id, deletedAt: null, isActive: true, stock: { gt: 0, lte: settings.product.lowStockThreshold } } }),
    db.product.count({ where: { shopId: session.id, deletedAt: null, stock: { lte: 0 } } }),
    db.product.count({ where: { shopId: session.id, deletedAt: null, isFeatured: true } }),
  ]);

  return NextResponse.json({
    ok: true,
    products,
    total,
    page,
    pageSize,
    counters: { all: allCount, active: activeCount, inactive: inactiveCount, lowStock: lowStockCount, outOfStock: outOfStockCount, featured: featuredCount },
    limits: {
      maxActivePerShop: settings.product.maxActivePerShop,
      featuredMaxPerShop: settings.product.featuredMaxPerShop,
      maxPhotosPerProduct: settings.product.maxPhotosPerProduct,
      maxPhotoSizeKb: settings.product.maxPhotoSizeKb,
      lowStockThreshold: settings.product.lowStockThreshold,
      maxDiscountPercent: settings.product.maxDiscountPercent,
    },
    profileStatus: profile.status,
  });
}

/**
 * POST /api/shop/products — ایجاد محصول (بیلد 022).
 * شرایط: فروشگاه ACTIVE، سقف settings.product.maxActivePerShop، SKU یونیک در فروشگاه.
 */
export async function POST(request: Request) {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, profile, settings } = guard;

  const activeGuard = shopActiveGuard(profile);
  if (activeGuard) return activeGuard;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const validation = validateProductForm(
    {
      title: body.title as string,
      description: body.description as string,
      price: body.price as number,
      comparePrice: (body.comparePrice ?? null) as number | null,
      stock: body.stock as number,
      sku: (body.sku ?? null) as string | null,
      photos: (body.photos ?? []) as string[],
      categoryCode: (body.categoryCode ?? profile.categoryCode) as string,
      tags: (body.tags ?? []) as string[],
    },
    {
      maxPhotosPerProduct: settings.product.maxPhotosPerProduct,
      maxActivePerShop: settings.product.maxActivePerShop,
      featuredMaxPerShop: settings.product.featuredMaxPerShop,
      maxDiscountPercent: settings.product.maxDiscountPercent,
    },
  );
  if (!validation.ok) {
    return NextResponse.json({ ok: false, error: validation.error }, { status: 400 });
  }
  const value = validation.value;

  const activeCount = await db.product.count({ where: { shopId: session.id, deletedAt: null, isActive: true } });
  if (activeCount >= settings.product.maxActivePerShop) {
    return NextResponse.json(
      {
        ok: false,
        error: `سقف محصولات فعال فروشگاه (${settings.product.maxActivePerShop.toLocaleString("fa-IR")}) پر شده است.`,
      },
      { status: 409 },
    );
  }

  if (value.sku) {
    const skuTaken = await db.product.findFirst({
      where: { shopId: session.id, sku: value.sku, deletedAt: null },
      select: { id: true },
    });
    if (skuTaken) {
      return NextResponse.json({ ok: false, error: "این کد کالا (SKU) قبلاً در فروشگاه شما ثبت شده است." }, { status: 409 });
    }
  }

  const isFeatured = Boolean(body.isFeatured) && settings.product.featuredMaxPerShop > 0;
  if (isFeatured) {
    const featuredCount = await db.product.count({ where: { shopId: session.id, deletedAt: null, isFeatured: true } });
    if (featuredCount >= settings.product.featuredMaxPerShop) {
      return NextResponse.json(
        {
          ok: false,
          error: `سقف محصولات ویژه فروشگاه (${settings.product.featuredMaxPerShop.toLocaleString("fa-IR")}) پر شده است.`,
        },
        { status: 409 },
      );
    }
  }

  const product = await db.product.create({
    data: {
      shopId: session.id,
      title: value.title,
      description: value.description,
      price: value.price,
      comparePrice: value.comparePrice,
      stock: value.stock,
      sku: value.sku,
      photos: JSON.stringify(value.photos),
      categoryCode: value.categoryCode,
      tags: JSON.stringify(value.tags),
      isActive: true,
      isFeatured,
    },
  });

  await refreshProductRowSafely(product.id);
  await writeAudit({
    actorId: session.id,
    actorName: profile.shopName,
    actorRole: "shop",
    action: "PRODUCT_CREATED",
    entityType: "Product",
    entityId: product.id,
    details: { title: value.title, price: value.price, stock: value.stock },
  });

  return NextResponse.json({ ok: true, product: { id: product.id } });
}

/** پارس امن آرایه JSON ذخیره‌شده در ستون متنی */
function parseStringArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  } catch {
    return [];
  }
}
