import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { computeBestDiscount, filterValidDiscounts, type EngineDiscount } from "@shared/discount-engine";
import { getSessionUser } from "@/server/session";
import { loadPlatformSettings } from "@/server/installer-view";
import { cleanupExpiredCartItems } from "@/server/shop-products";
import { availabilityFor, availabilityLabel, sweepExpiredReservations } from "@/server/inventory";

/**
 * GET /api/cart — سبد خرید مشتری با محاسبه لحظه‌ای تخفیف (بیلد 022، بخش ۴.۲).
 *
 * خروجی گروه‌بندی‌شده به تفکیک فروشگاه (یک سبد می‌تواند چند فروشگاه داشته باشد):
 * هر گروه: نام فروشگاه، اقلام، تخفیف‌های اعمال‌شده، subtotal، هزینه ارسال (از تنظیمات).
 * ?couponCode= کوپن را روی همه گروه‌های تطبیق‌پذیر امتحان می‌کند.
 * DELETE /api/cart — پاک‌سازی کل سبد (با تأیید کلاینت).
 */
export async function GET(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای مشاهده سبد خرید باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "سبد خرید فقط با حساب مشتری فعال است." }, { status: 403 });
  }

  const settings = await loadPlatformSettings();
  void cleanupExpiredCartItems();
  /* بیلد 024 — sweep رزروهای منقضی + به‌روزرسانی کمیت اقلامی که موجودی‌شان تغییر کرده */
  await sweepExpiredReservations();

  const { searchParams } = new URL(request.url);
  const couponCode = (searchParams.get("couponCode") ?? "").trim() || null;

  const items = await db.cartItem.findMany({
    where: { customerId: session.id },
    orderBy: { updatedAt: "desc" },
    include: {
      product: {
        select: {
          id: true,
          title: true,
          price: true,
          comparePrice: true,
          photos: true,
          isActive: true,
          deletedAt: true,
          shopId: true,
          trackStock: true,
          inventoryItem: { select: { onHand: true, reserved: true, lowStockThreshold: true } },
          shop: {
            select: { shopProfile: { select: { shopName: true, status: true, inventoryEnabled: true } } },
          },
        },
      },
    },
  });

  /* اقلام مرده: محصول حذف/غیرفعال یا فروشگاه غیرفعال — از سبد واقعی پاک می‌شوند */
  const deadItems = items.filter(
    (item) => !item.product.isActive || item.product.deletedAt !== null || item.product.shop.shopProfile?.status !== "ACTIVE",
  );
  if (deadItems.length > 0) {
    await db.cartItem.deleteMany({ where: { id: { in: deadItems.map((i) => i.id) } } });
  }
  const liveItems = items.filter((item) => !deadItems.includes(item));

  /* بیلد 024 — کاهش خودکار کمیت اقلامی که موجودی‌شان کمتر از کمیت سبد شده (پیام غیرمزاحم در کلاینت با adjustedIds) */
  const adjustedIds: string[] = [];
  const removedIds: string[] = [];
  for (const item of liveItems) {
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
    if (availability.available !== undefined && item.quantity > availability.available) {
      if (availability.available <= 0) {
        await db.cartItem.delete({ where: { id: item.id } });
        removedIds.push(item.id);
      } else {
        await db.cartItem.update({ where: { id: item.id }, data: { quantity: availability.available } });
        item.quantity = availability.available;
        adjustedIds.push(item.id); /* کمیت اصلاح شد ولی در سبد ماند */
      }
    }
  }
  const freshItems = liveItems.filter((item) => !removedIds.includes(item.id));

  /* گروه‌بندی به تفکیک فروشگاه */
  const shopMap = new Map<string, typeof freshItems>();
  for (const item of freshItems) {
    const list = shopMap.get(item.product.shopId) ?? [];
    list.push(item);
    shopMap.set(item.product.shopId, list);
  }

  interface CartShopGroup {
    shopId: string;
    shopName: string;
    items: {
      id: string;
      productId: string;
      title: string;
      photoCover: string | null;
      price: number;
      comparePrice: number | null;
      quantity: number;
      /** بیلد 024 — سقف قابل فروش (null = نامحدود)؛ فیلد قدیمی stock حذف شد */
      maxQuantity: number | null;
      availabilityStatus: string;
      availabilityLabel: string;
      lineTotal: number;
      discountAmount: number;
      lineTotalAfterDiscount: number;
    }[];
    subtotal: number;
    discountTotal: number;
    appliedDiscounts: { discountId: string; discountTitle: string; productId: string; amountOff: number }[];
    appliedCoupon: { id: string; title: string; savings: number } | null;
    shippingCost: number;
    shippingFree: boolean;
    total: number;
  }
  const shopGroups: CartShopGroup[] = [];
  let grandSubtotal = 0;
  let grandDiscount = 0;
  let grandShipping = 0;
  let grandTotal = 0;

  for (const [shopId, shopItems] of shopMap) {
    const discounts = await db.discount.findMany({ where: { shopId, isActive: true } });
    const engineDiscounts: EngineDiscount[] = discounts.map((d) => ({
      id: d.id,
      title: d.title,
      type: d.type as "PERCENTAGE" | "FIXED",
      value: d.value,
      code: d.code,
      isCoupon: d.isCoupon,
      appliesTo: d.appliesTo as "ALL" | "SELECTED",
      productIds: parseIds(d.productIds),
      minSpend: d.minSpend,
      maxUses: d.maxUses,
      usedCount: d.usedCount,
      validFrom: d.validFrom,
      validTo: d.validTo,
      isActive: d.isActive,
    }));
    const validDiscounts = filterValidDiscounts(engineDiscounts);

    const engineItems = shopItems.map((item) => ({
      productId: item.product.id,
      quantity: item.quantity,
      price: item.product.price,
    }));
    const engine = computeBestDiscount(engineItems, validDiscounts, { couponCode });

    const subtotal = engine.subtotal;
    const shippingCost = subtotal > 0 ? computeShipping(subtotal - engine.discountTotal, settings.shipping.freeMinSpend, settings.shipping.defaultCost) : 0;
    const shopTotal = subtotal - engine.discountTotal + shippingCost;

    const amountOffByProduct = new Map(engine.appliedDiscounts.map((a) => [a.productId, a.amountOff]));

    const group = {
      shopId,
      shopName: shopItems[0]?.product.shop.shopProfile?.shopName ?? "فروشگاه نیروکار",
      items: shopItems.map((item) => {
        let photos: string[] = [];
        try {
          const parsed = JSON.parse(item.product.photos) as unknown;
          if (Array.isArray(parsed)) photos = parsed.map(String).filter(Boolean);
        } catch {
          photos = [];
        }
        const amountOff = amountOffByProduct.get(item.product.id) ?? 0;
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
        return {
          id: item.id,
          productId: item.product.id,
          title: item.product.title,
          photoCover: photos[0] ?? null,
          price: item.product.price,
          comparePrice: item.product.comparePrice,
          quantity: item.quantity,
          maxQuantity: availability.available ?? null,
          availabilityStatus: availability.status,
          availabilityLabel: availabilityLabel(availability, settings),
          lineTotal: item.product.price * item.quantity,
          discountAmount: amountOff,
          lineTotalAfterDiscount: item.product.price * item.quantity - amountOff,
        };
      }),
      subtotal,
      discountTotal: engine.discountTotal,
      appliedDiscounts: engine.appliedDiscounts,
      appliedCoupon: engine.appliedCoupon,
      shippingCost,
      shippingFree: shippingCost === 0 && subtotal > 0,
      total: shopTotal,
    };

    shopGroups.push(group);
    grandSubtotal += subtotal;
    grandDiscount += engine.discountTotal;
    grandShipping += shippingCost;
    grandTotal += shopTotal;
  }

  return NextResponse.json({
    ok: true,
    shopGroups,
    cartItemsCount: freshItems.reduce((sum, item) => sum + item.quantity, 0),
    cartLinesCount: freshItems.length,
    removedDeadItems: deadItems.length,
    /** بیلد 024 — اقلامی که کمیت‌شان خودکار با موجودی همگام شد */
    adjustedItemIds: adjustedIds,
    totals: {
      subtotal: grandSubtotal,
      discount: grandDiscount,
      shipping: grandShipping,
      total: grandTotal,
    },
    limits: {
      maxQuantityPerItem: settings.cart.maxQuantityPerItem,
      maxItems: settings.cart.maxItems,
    },
    bnpl: {
      enabled: settings.bnpl.enabled,
      installmentsCount: settings.bnpl.installmentsCount,
      label: settings.bnpl.label,
      minAmount: settings.bnpl.minAmount,
      maxAmount: settings.bnpl.maxAmount,
      eligible: settings.bnpl.enabled && grandTotal >= settings.bnpl.minAmount && grandTotal <= settings.bnpl.maxAmount,
    },
  });
}

/** DELETE /api/cart — پاک‌سازی کل سبد (بعد از تأیید کلاینت) */
export async function DELETE() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "سبد خرید فقط با حساب مشتری فعال است." }, { status: 403 });
  }
  await db.cartItem.deleteMany({ where: { customerId: session.id } });
  return NextResponse.json({ ok: true });
}

function parseIds(raw: string | null): string[] {
  try {
    const parsed = JSON.parse(raw ?? "[]") as unknown;
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  } catch {
    return [];
  }
}

/** هزینه ارسال از تنظیمات — بالای freeMinSpend رایگان */
function computeShipping(subtotalAfterDiscount: number, freeMinSpend: number, defaultCost: number): number {
  if (subtotalAfterDiscount >= freeMinSpend) return 0;
  return defaultCost;
}
