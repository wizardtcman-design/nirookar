import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { refreshProductRowSafely } from "@/server/search-indexer";
import {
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
import {
  availabilityFor,
  availabilityLabel,
  sweepExpiredReservations,
} from "@/server/inventory";

/**
 * GET /api/shop/products — لیست محصولات فروشگاه خودم (بیلد 022 + انبار 024).
 *
 * فیلترها: q، categoryCode، isActive، stockStatus (in-stock | low-stock | out-of-stock | untracked)،
 * sort (newest | top-selling | low-stock). صفحه‌بندی: page / pageSize (سقف ۵۰).
 *
 * بیلد 024 — قانون طلایی: بج موجودی فقط برای کالای انباردار؛ کالای نامحدود هیچ
 * بج موجودی ندارد و در لیست با وضعیت UNLIMITED می‌آید. فیلد قدیمی stock هرگز
 * خوانده/نوشته نمی‌شود.
 */
export async function GET(request: Request) {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, profile, settings } = guard;

  /* lazy cron سبک — پاک‌سازی سبد منقضی، سفارش پرداخت‌نشده و رزرو منقضی */
  void cleanupExpiredCartItems();
  void cancelStaleProductOrders();
  void sweepExpiredReservations();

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
    include: {
      shop: { select: { shopProfile: { select: { inventoryEnabled: true } } } },
      inventoryItem: { select: { onHand: true, reserved: true, lowStockThreshold: true, lastMovementAt: true } },
    },
    orderBy: sort === "top-selling" ? [{ salesCount: "desc" }, { createdAt: "desc" }] : [{ createdAt: "desc" }],
  });

  /* وضعیت هر محصول از helper مشترک هسته (وب و موبایل یکسان) */
  const enriched = allRows.map((row) => {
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
    return { row, availability, label: availabilityLabel(availability, settings) };
  });

  /* فیلتر وضعیت موجودی — نگاشت به وضعیت‌های هسته مشترک */
  const STATUS_MAP: Record<string, string> = {
    "in-stock": "IN_STOCK",
    "low-stock": "LOW_STOCK",
    "out-of-stock": "OUT_OF_STOCK",
    untracked: "UNLIMITED",
  };
  const wantStatus = STATUS_MAP[stockStatusParam];
  const filtered = wantStatus ? enriched.filter((e) => e.availability.status === wantStatus) : enriched;

  /* مرتب‌سازی کم‌موجودی — در حافظه بر اساس available صعودی */
  if (sort === "low-stock") {
    filtered.sort((a, b) => (a.availability.available ?? Infinity) - (b.availability.available ?? Infinity));
  }

  const total = filtered.length;
  const rows = filtered.slice((page - 1) * pageSize, (page - 1) * pageSize + pageSize);

  const products = rows.map(({ row, availability, label }) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    price: row.price,
    comparePrice: row.comparePrice,
    /* بیلد 024 — فیلد قدیمی stock دیگر برگردانده نمی‌شود */
    sku: row.sku,
    photos: parseStringArray(row.photos),
    categoryCode: row.categoryCode,
    tags: parseStringArray(row.tags),
    isActive: row.isActive,
    isFeatured: row.isFeatured,
    viewsCount: row.viewsCount,
    salesCount: row.salesCount,
    /* ── انبار بیلد 024 ── */
    trackStock: row.trackStock,
    availability: {
      status: availability.status,
      available: availability.available,
      onHand: availability.status === "UNLIMITED" ? null : (row.inventoryItem?.onHand ?? null),
      reserved: availability.status === "UNLIMITED" ? null : (row.inventoryItem?.reserved ?? null),
      threshold: availability.threshold ?? null,
      label,
      lastMovementAt: row.inventoryItem?.lastMovementAt?.toISOString() ?? null,
    },
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));

  /* شمارنده‌های بالای صفحه — از وضعیت هسته مشترک (نه فیلد قدیمی stock) */
  let trackedCount = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  for (const entry of enriched) {
    if (entry.availability.status === "UNLIMITED") continue;
    trackedCount += 1;
    if (entry.availability.status === "LOW_STOCK") lowStockCount += 1;
    if (entry.availability.status === "OUT_OF_STOCK") outOfStockCount += 1;
  }

  const [allCount, activeCount, inactiveCount, featuredCount] = await Promise.all([
    db.product.count({ where: { shopId: session.id, deletedAt: null } }),
    db.product.count({ where: { shopId: session.id, deletedAt: null, isActive: true } }),
    db.product.count({ where: { shopId: session.id, deletedAt: null, isActive: false } }),
    db.product.count({ where: { shopId: session.id, deletedAt: null, isFeatured: true } }),
  ]);

  return NextResponse.json({
    ok: true,
    products,
    total,
    page,
    pageSize,
    counters: {
      all: allCount,
      active: activeCount,
      inactive: inactiveCount,
      tracked: trackedCount,
      lowStock: lowStockCount,
      outOfStock: outOfStockCount,
      featured: featuredCount,
    },
    inventory: {
      globalEnabled: settings.shopInventory.enabled,
      shopInventoryEnabled: profile.inventoryEnabled,
      defaultLowStockThreshold:
        profile.lowStockThresholdDefault ?? settings.shopInventory.defaultLowStockThreshold,
    },
    limits: {
      maxActivePerShop: settings.product.maxActivePerShop,
      featuredMaxPerShop: settings.product.featuredMaxPerShop,
      maxPhotosPerProduct: settings.product.maxPhotosPerProduct,
      maxPhotoSizeKb: settings.product.maxPhotoSizeKb,
      maxDiscountPercent: settings.product.maxDiscountPercent,
    },
    profileStatus: profile.status,
  });
}

/**
 * POST /api/shop/products — ایجاد محصول (بیلد 022 + انبار 024).
 * شرایط: فروشگاه ACTIVE، سقف settings.product.maxActivePerShop، SKU یونیک در فروشگاه.
 * بیلد 024 — فیلد قدیمی stock نوشته نمی‌شود؛ اگر انبار فروشگاه روشن و
 * defaultTrackStock فعال باشد، قلم انبار با موجودی صفر ساخته می‌شود (نامحدود تا
 * ورود اول از تب انبار یا PATCH tracking).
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

  /* بیلد 024 — ردیابی پیش‌فرض از تنظیمات؛ فقط وقتی انبار فروشگاه روشن است معنا دارد */
  const shopInventoryActive = settings.shopInventory.enabled && profile.inventoryEnabled;
  const trackStock = shopInventoryActive && settings.shopInventory.defaultTrackStock;

  const product = await db.$transaction(async (tx) => {
    const created = await tx.product.create({
      data: {
        shopId: session.id,
        title: value.title,
        description: value.description,
        price: value.price,
        comparePrice: value.comparePrice,
        sku: value.sku,
        photos: JSON.stringify(value.photos),
        categoryCode: value.categoryCode,
        tags: JSON.stringify(value.tags),
        isActive: true,
        isFeatured,
        trackStock,
      },
    });
    if (trackStock) {
      await tx.inventoryItem.create({
        data: { shopId: session.id, productId: created.id, onHand: 0, reserved: 0 },
      });
    }
    return created;
  });

  await refreshProductRowSafely(product.id);
  await writeAudit({
    actorId: session.id,
    actorName: profile.shopName,
    actorRole: "shop",
    action: "PRODUCT_CREATED",
    entityType: "Product",
    entityId: product.id,
    details: { title: value.title, price: value.price, trackStock },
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
