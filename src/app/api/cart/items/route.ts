import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import { loadPlatformSettings } from "@/server/installer-view";
import { cleanupExpiredCartItems } from "@/server/shop-products";
import { availabilityFor } from "@/server/inventory";

/**
 * POST /api/cart/items — افزودن محصول به سبد (بیلد 022، بخش ۴.۲).
 *
 * قوانین:
 * - فقط نقش CUSTOMER
 * - محصول فعال + فروشگاه ACTIVE + موجودی کافی
 * - قلم تکراری → quantity اضافه می‌شود (+) نه ردیف جدید
 * - سقف: settings.cart.maxQuantityPerItem برای هر قلم، settings.cart.maxItems برای کل سبد
 */
export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای افزودن به سبد باید با حساب مشتری وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "سبد خرید فقط با حساب مشتری فعال است." }, { status: 403 });
  }

  let body: { productId?: string; quantity?: number };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const productId = String(body.productId ?? "").trim();
  const settings = await loadPlatformSettings();
  const quantity = Math.floor(Number(body.quantity ?? 1) || 1);
  if (!productId) {
    return NextResponse.json({ ok: false, error: "شناسه محصول الزامی است." }, { status: 400 });
  }
  if (quantity < 1) {
    return NextResponse.json({ ok: false, error: "تعداد باید حداقل ۱ باشد." }, { status: 400 });
  }

  void cleanupExpiredCartItems();

  const product = await db.product.findFirst({
    where: { id: productId, isActive: true, deletedAt: null },
    include: {
      shop: { select: { shopProfile: { select: { status: true, shopName: true, inventoryEnabled: true } } } },
      inventoryItem: { select: { onHand: true, reserved: true, lowStockThreshold: true } },
    },
  });
  if (!product || product.shop.shopProfile?.status !== "ACTIVE") {
    return NextResponse.json({ ok: false, error: "این محصول در حال حاضر در دسترس نیست." }, { status: 404 });
  }

  /* بیلد 024 — سقف موجودی فقط برای کالای انباردار؛ بقیه نامحدود */
  const availability = availabilityFor(
    {
      trackStock: product.trackStock,
      shopInventoryEnabled: product.shop.shopProfile?.inventoryEnabled ?? false,
      onHand: product.inventoryItem?.onHand,
      reserved: product.inventoryItem?.reserved,
      lowStockThreshold: product.inventoryItem?.lowStockThreshold,
    },
    settings,
  );
  if (availability.status === "OUT_OF_STOCK") {
    return NextResponse.json(
      { ok: false, code: "OUT_OF_STOCK", error: `«${product.title}» فعلاً موجود نیست — این کالا فعلاً قابل خرید نیست.` },
      { status: 409 },
    );
  }

  const existing = await db.cartItem.findUnique({
    where: { customerId_productId: { customerId: session.id, productId } },
  });

  const currentQuantity = existing?.quantity ?? 0;
  const nextQuantity = currentQuantity + quantity;

  if (nextQuantity > settings.cart.maxQuantityPerItem) {
    return NextResponse.json(
      {
        ok: false,
        error: `حداکثر ${settings.cart.maxQuantityPerItem.toLocaleString("fa-IR")} عدد از هر محصول می‌توانید سفارش دهید.`,
      },
      { status: 409 },
    );
  }

  if (availability.available !== undefined && nextQuantity > availability.available) {
    return NextResponse.json(
      {
        ok: false,
        code: "INSUFFICIENT_STOCK",
        items: [{ productId, title: product.title, requested: nextQuantity, available: availability.available }],
        error: `موجودی «${product.title}» کافی نیست — تنها ${availability.available.toLocaleString("fa-IR")} عدد قابل فروش است.`,
      },
      { status: 409 },
    );
  }

  if (!existing) {
    const itemsCount = await db.cartItem.count({ where: { customerId: session.id } });
    if (itemsCount >= settings.cart.maxItems) {
      return NextResponse.json(
        { ok: false, error: `سقف اقلام سبد (${settings.cart.maxItems.toLocaleString("fa-IR")}) پر شده است.` },
        { status: 409 },
      );
    }
    await db.cartItem.create({ data: { customerId: session.id, productId, quantity } });
  } else {
    await db.cartItem.update({ where: { id: existing.id }, data: { quantity: nextQuantity } });
  }

  const cartItemsCount = await db.cartItem.count({ where: { customerId: session.id } });

  return NextResponse.json({
    ok: true,
    cartLinesCount: cartItemsCount,
    quantity: nextQuantity,
  });
}
