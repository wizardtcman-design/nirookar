import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { refreshProductRowSafely } from "@/server/search-indexer";
import { requireShopSession, shopActiveGuard } from "@/server/shop-products";

/**
 * POST /api/shop/products/bulk — عملیات گروهی روی محصولات فروشگاه (بیلد 022).
 * body: { action: "activate" | "deactivate" | "delete" | "change-category", productIds[], categoryCode? }
 * عملیات حذف همان قوانین حذف تکی را دارد (سفارش فعال → ممنوع).
 */
export async function POST(request: Request) {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, profile, settings } = guard;
  const activeGuard = shopActiveGuard(profile);
  if (activeGuard) return activeGuard;

  let body: { action?: string; productIds?: string[]; categoryCode?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const action = String(body.action ?? "");
  const productIds = [...new Set((body.productIds ?? []).map(String).filter(Boolean))];
  if (!productIds.length) {
    return NextResponse.json({ ok: false, error: "حداقل یک محصول انتخاب کنید." }, { status: 400 });
  }
  if (!["activate", "deactivate", "delete", "change-category"].includes(action)) {
    return NextResponse.json({ ok: false, error: "عملیات گروهی نامعتبر است." }, { status: 400 });
  }

  const products = await db.product.findMany({
    where: { id: { in: productIds }, shopId: session.id, deletedAt: null },
    select: { id: true, title: true },
  });
  if (products.length === 0) {
    return NextResponse.json({ ok: false, error: "محصولی برای عملیات یافت نشد." }, { status: 404 });
  }
  const ownedIds = products.map((p) => p.id);

  if (action === "change-category") {
    const categoryCode = String(body.categoryCode ?? "").trim();
    if (!categoryCode) {
      return NextResponse.json({ ok: false, error: "دسته جدید الزامی است." }, { status: 400 });
    }
    for (const productId of ownedIds) {
      await db.product.update({ where: { id: productId }, data: { categoryCode } });
      await refreshProductRowSafely(productId);
    }
  }

  if (action === "activate") {
    const activeCount = await db.product.count({
      where: { shopId: session.id, deletedAt: null, isActive: true, NOT: { id: { in: ownedIds } } },
    });
    if (activeCount + ownedIds.length > settings.product.maxActivePerShop) {
      return NextResponse.json(
        { ok: false, error: `سقف محصولات فعال فروشگاه (${settings.product.maxActivePerShop.toLocaleString("fa-IR")}) اجازه این عملیات نمی‌دهد.` },
        { status: 409 },
      );
    }
    await db.product.updateMany({ where: { id: { in: ownedIds } }, data: { isActive: true } });
  }

  if (action === "deactivate") {
    await db.product.updateMany({ where: { id: { in: ownedIds } }, data: { isActive: false, isFeatured: false } });
  }

  if (action === "delete") {
    const activeOrderItems = await db.orderItem.findFirst({
      where: {
        productId: { in: ownedIds },
        order: { orderType: "PRODUCT", status: { in: ["PAID", "PREPARING", "SHIPPED", "DELIVERED", "AWAITING_CUSTOMER_APPROVAL"] } },
      },
      include: { product: { select: { title: true } } },
    });
    if (activeOrderItems?.product) {
      return NextResponse.json(
        {
          ok: false,
          error: `محصول «${activeOrderItems.product.title}» در سفارش فعال است — به‌جای حذف، غیرفعال کنید.`,
        },
        { status: 409 },
      );
    }
    await db.cartItem.deleteMany({ where: { productId: { in: ownedIds } } });
    await db.product.updateMany({
      where: { id: { in: ownedIds } },
      data: { deletedAt: new Date(), isActive: false, isFeatured: false },
    });
  }

  for (const productId of ownedIds) {
    await refreshProductRowSafely(productId);
  }

  await writeAudit({
    actorId: session.id,
    actorName: profile.shopName,
    actorRole: "shop",
    action: `PRODUCT_BULK_${action.toUpperCase()}`,
    entityType: "Product",
    entityId: null,
    details: { productIds: ownedIds, count: ownedIds.length, ...(action === "change-category" ? { categoryCode: body.categoryCode } : {}) },
  });

  return NextResponse.json({ ok: true, affected: ownedIds.length });
}
