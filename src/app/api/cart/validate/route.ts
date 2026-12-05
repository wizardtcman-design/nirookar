import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import { loadPlatformSettings } from "@/server/installer-view";
import { cleanupExpiredCartItems } from "@/server/shop-products";
import { availabilityFor, availabilityLabel, sweepExpiredReservations } from "@/server/inventory";

/**
 * POST /api/cart/validate — بررسی موجودی سبد پیش از پرداخت (بیلد 024).
 * خروجی: مشکل‌های موجودی به تفکیک قلم (ناموجود / کمبود) — کلاینت پیش از ساخت
 * نیت پرداخت این را صدا می‌زند تا خطای شفاف با فهرست اقلام ببیند.
 * بدنه اختیاری: { items?: [{ productId, quantity }] } — اگر خالی باشد کل سبد بررسی می‌شود.
 */
export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "سبد خرید فقط با حساب مشتری فعال است." }, { status: 403 });
  }

  const settings = await loadPlatformSettings();
  void cleanupExpiredCartItems();
  await sweepExpiredReservations();

  let body: { items?: { productId?: string; quantity?: number }[] } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  const requested = Array.isArray(body.items) ? body.items : null;
  const productIds = requested ? requested.map((i) => String(i.productId ?? "")) : [];

  const cartItems = await db.cartItem.findMany({
    where: {
      customerId: session.id,
      ...(requested && productIds.length > 0 ? { productId: { in: productIds } } : {}),
    },
    include: {
      product: {
        select: {
          id: true,
          title: true,
          isActive: true,
          deletedAt: true,
          trackStock: true,
          inventoryItem: { select: { onHand: true, reserved: true, lowStockThreshold: true } },
          shop: { select: { shopProfile: { select: { status: true, inventoryEnabled: true } } } },
        },
      },
    },
  });

  const issues: {
    productId: string;
    title: string;
    code: "OUT_OF_STOCK" | "INSUFFICIENT_STOCK" | "UNAVAILABLE";
    requested: number;
    available: number | null;
    message: string;
  }[] = [];

  for (const item of cartItems) {
    const wanted = requested
      ? (requested.find((r) => String(r.productId ?? "") === item.productId)?.quantity ?? item.quantity)
      : item.quantity;

    if (!item.product.isActive || item.product.deletedAt !== null || item.product.shop.shopProfile?.status !== "ACTIVE") {
      issues.push({
        productId: item.productId,
        title: item.product.title,
        code: "UNAVAILABLE",
        requested: wanted,
        available: null,
        message: `«${item.product.title}» در حال حاضر در دسترس نیست.`,
      });
      continue;
    }

    const availability = availabilityFor(
      {
        trackStock: item.product.trackStock,
        shopInventoryEnabled: item.product.shop.shopProfile?.inventoryEnabled ?? false,
        onHand: item.product.inventoryItem?.onHand,
        reserved: item.product.inventoryItem?.reserved,
        lowStockThreshold: item.product.inventoryItem?.lowStockThreshold,
      },
      settings,
    );

    if (availability.status === "OUT_OF_STOCK") {
      issues.push({
        productId: item.productId,
        title: item.product.title,
        code: "OUT_OF_STOCK",
        requested: wanted,
        available: 0,
        message: `«${item.product.title}» فعلاً موجود نیست.`,
      });
    } else if (availability.available !== undefined && wanted > availability.available) {
      issues.push({
        productId: item.productId,
        title: item.product.title,
        code: "INSUFFICIENT_STOCK",
        requested: wanted,
        available: availability.available,
        message: `${availabilityLabel(availability, settings)} — «${item.product.title}» تنها ${availability.available.toLocaleString("fa-IR")} عدد قابل فروش است.`,
      });
    }
  }

  return NextResponse.json({
    ok: issues.length === 0,
    issues,
    checked: cartItems.length,
  });
}
