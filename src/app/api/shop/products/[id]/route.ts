import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { refreshProductRowSafely } from "@/server/search-indexer";
import { validateProductForm } from "@shared/shop-products";
import { requireShopSession, shopActiveGuard } from "@/server/shop-products";

/**
 * GET /api/shop/products/[id] — جزئیات محصول فروشگاه خودم (بیلد 022).
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, settings } = guard;
  const { id } = await context.params;

  const product = await db.product.findFirst({
    where: { id, shopId: session.id, deletedAt: null },
  });
  if (!product) {
    return NextResponse.json({ ok: false, error: "محصول یافت نشد." }, { status: 404 });
  }

  const photos = parseStringArray(product.photos);
  return NextResponse.json({
    ok: true,
    product: {
      id: product.id,
      title: product.title,
      description: product.description,
      price: product.price,
      comparePrice: product.comparePrice,
      stock: product.stock,
      sku: product.sku,
      photos,
      categoryCode: product.categoryCode,
      tags: parseStringArray(product.tags),
      isActive: product.isActive,
      isFeatured: product.isFeatured,
      viewsCount: product.viewsCount,
      salesCount: product.salesCount,
      createdAt: product.createdAt.toISOString(),
    },
    limits: {
      maxPhotosPerProduct: settings.product.maxPhotosPerProduct,
      featuredMaxPerShop: settings.product.featuredMaxPerShop,
      maxDiscountPercent: settings.product.maxDiscountPercent,
      lowStockThreshold: settings.product.lowStockThreshold,
    },
  });
}

/**
 * PATCH /api/shop/products/[id] — ویرایش محصول. هر تغییر در Audit.
 * فیلدهای featured تغییر اینجا ممنوع — از toggle/bulk مسیر جدا با سقف چک می‌شود.
 */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, profile, settings } = guard;
  const activeGuard = shopActiveGuard(profile);
  if (activeGuard) return activeGuard;
  const { id } = await context.params;

  const product = await db.product.findFirst({
    where: { id, shopId: session.id, deletedAt: null },
  });
  if (!product) {
    return NextResponse.json({ ok: false, error: "محصول یافت نشد." }, { status: 404 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const validation = validateProductForm(
    {
      title: (body.title ?? product.title) as string,
      description: (body.description ?? product.description) as string,
      price: (body.price ?? product.price) as number,
      comparePrice: (body.comparePrice !== undefined ? body.comparePrice : product.comparePrice) as number | null,
      stock: (body.stock ?? product.stock) as number,
      sku: (body.sku !== undefined ? body.sku : product.sku) as string | null,
      photos: ((body.photos as string[] | undefined) ?? parseStringArray(product.photos)),
      categoryCode: (body.categoryCode ?? product.categoryCode) as string,
      tags: ((body.tags as string[] | undefined) ?? parseStringArray(product.tags)),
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

  if (value.sku && value.sku !== product.sku) {
    const skuTaken = await db.product.findFirst({
      where: { shopId: session.id, sku: value.sku, deletedAt: null, NOT: { id: product.id } },
      select: { id: true },
    });
    if (skuTaken) {
      return NextResponse.json({ ok: false, error: "این کد کالا (SKU) قبلاً در فروشگاه شما ثبت شده است." }, { status: 409 });
    }
  }

  const prevStock = product.stock;
  const updated = await db.product.update({
    where: { id: product.id },
    data: {
      title: value.title,
      description: value.description,
      price: value.price,
      comparePrice: value.comparePrice,
      stock: value.stock,
      sku: value.sku,
      photos: JSON.stringify(value.photos),
      categoryCode: value.categoryCode,
      tags: JSON.stringify(value.tags),
    },
  });

  await refreshProductRowSafely(product.id);
  await writeAudit({
    actorId: session.id,
    actorName: profile.shopName,
    actorRole: "shop",
    action: "PRODUCT_UPDATED",
    entityType: "Product",
    entityId: product.id,
    details: { title: value.title, price: value.price, stock: value.stock, prevStock },
  });

  /* اعلان گذر از آستانه موجودی — ضد اسپم */
  const { maybeNotifyStockLevel } = await import("@/server/shop-products");
  void maybeNotifyStockLevel(session.id, profile.shopName, updated, settings.product.lowStockThreshold, prevStock);

  return NextResponse.json({ ok: true });
}

/**
 * DELETE /api/shop/products/[id] — حذف نرم (بیلد 022).
 * اگر در سفارش فعال فروشگاه باشد ممنوع — «غیرفعال کنید»؛
 * اگر در سبد مشتریان بود، خودکار از سبدها حذف می‌شود.
 */
export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, profile } = guard;
  const activeGuard = shopActiveGuard(profile);
  if (activeGuard) return activeGuard;
  const { id } = await context.params;

  const product = await db.product.findFirst({
    where: { id, shopId: session.id, deletedAt: null },
    include: { cartItems: { select: { id: true } } },
  });
  if (!product) {
    return NextResponse.json({ ok: false, error: "محصول یافت نشد." }, { status: 404 });
  }

  /* سفارش فعال؟ — PAID/PREPARING/SHIPPED/DELIVERED/AWAITING_CUSTOMER_APPROVAL */
  const activeOrderItem = await db.orderItem.findFirst({
    where: {
      productId: product.id,
      order: { orderType: "PRODUCT", status: { in: ["PAID", "PREPARING", "SHIPPED", "DELIVERED", "AWAITING_CUSTOMER_APPROVAL"] } },
    },
    include: { order: { select: { orderNumber: true } } },
  });
  if (activeOrderItem) {
    return NextResponse.json(
      {
        ok: false,
        error: `این محصول در سفارش ${activeOrderItem.order.orderNumber} استفاده شده — به‌جای حذف، غیرفعال کنید.`,
      },
      { status: 409 },
    );
  }

  await db.$transaction([
    db.cartItem.deleteMany({ where: { productId: product.id } }),
    db.product.update({ where: { id: product.id }, data: { deletedAt: new Date(), isActive: false, isFeatured: false } }),
  ]);

  await refreshProductRowSafely(product.id);
  await writeAudit({
    actorId: session.id,
    actorName: profile.shopName,
    actorRole: "shop",
    action: "PRODUCT_DELETED",
    entityType: "Product",
    entityId: product.id,
    details: { title: product.title, softDelete: true },
  });

  return NextResponse.json({ ok: true });
}

function parseStringArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  } catch {
    return [];
  }
}
