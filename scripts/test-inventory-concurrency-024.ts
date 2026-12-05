/**
 * بیلد 024 — تست هم‌زمانی رزرو موجودی (معیار پذیرش بخش ۱۰).
 * دو خرید هم‌زمان آخرین موجودی → یکی موفق، دیگری 409 INSUFFICIENT_STOCK.
 * داده‌های تست پس از پایان پاک‌سازی می‌شوند (هیچ داده نمایشی باقی نمی‌ماند).
 */
import { db } from "../src/lib/db";
import { createReservationsForOrderItems } from "../src/server/inventory";
import { loadPlatformSettings } from "../src/server/installer-view";

async function main() {
  const settings = await loadPlatformSettings();
  const stamp = Date.now();

  /* دادهٔ تست موقت */
  const shop = await db.user.create({
    data: {
      phone: `0912${stamp % 100000000}`,
      nationalId: `TEST${stamp}`,
      passwordHash: "test",
      role: "shop",
      displayName: "تست فروشگاه هم‌زمانی",
      shopProfile: {
        create: {
          shopName: "تست فروشگاه هم‌زمانی",
          ownerName: "تست",
          nationalId: `TEST${stamp}`,
          contactPhone: `0912${stamp % 100000000}`,
          status: "ACTIVE",
          inventoryEnabled: true,
        },
      },
    },
  });

  const product = await db.product.create({
    data: {
      shopId: shop.id,
      title: "کالای تست هم‌زمانی",
      description: "تست",
      price: 100000,
      photos: "[]",
      categoryCode: "general_tools",
      trackStock: true,
    },
  });
  await db.inventoryItem.create({
    data: { shopId: shop.id, productId: product.id, onHand: 1, reserved: 0 },
  });

  /* دو سفارش موازی روی آخرین موجودی */
  const orderA = await db.order.create({
    data: {
      orderNumber: `TEST-A-${stamp}`,
      customerId: shop.id,
      shopId: shop.id,
      orderType: "PRODUCT",
      pricingMethod: "DIRECT_PURCHASE",
      pricingPayload: "{}",
      status: "PENDING_PAYMENT",
      escrowStatus: "NONE",
      shippingAddress: "تست آدرس طولانی کافی برای اعتبارسنجی",
      shippingPhone: `0912${stamp % 100000000}`,
      productTotal: 100000,
    },
  });
  const orderB = await db.order.create({
    data: {
      orderNumber: `TEST-B-${stamp}`,
      customerId: shop.id,
      shopId: shop.id,
      orderType: "PRODUCT",
      pricingMethod: "DIRECT_PURCHASE",
      pricingPayload: "{}",
      status: "PENDING_PAYMENT",
      escrowStatus: "NONE",
      shippingAddress: "تست آدرس طولانی کافی برای اعتبارسنجی",
      shippingPhone: `0912${stamp % 100000000}`,
      productTotal: 100000,
    },
  });
  const itemA = await db.orderItem.create({
    data: { orderId: orderA.id, productId: product.id, productTitle: product.title, productPhoto: "", unitPrice: 100000, unitPriceAfterDiscount: 100000, quantity: 1, lineTotal: 100000 },
  });
  const itemB = await db.orderItem.create({
    data: { orderId: orderB.id, productId: product.id, productTitle: product.title, productPhoto: "", unitPrice: 100000, unitPriceAfterDiscount: 100000, quantity: 1, lineTotal: 100000 },
  });

  async function reserve(orderId: string, itemId: string): Promise<"OK" | "409"> {
    try {
      await db.$transaction(async (tx) => {
        await createReservationsForOrderItems(
          tx,
          { id: orderId, shopId: shop.id },
          [{ id: itemId, productId: product.id, quantity: 1, productTitle: product.title }],
          settings,
        );
      });
      return "OK";
    } catch (error) {
      if (error instanceof Error && error.message.includes("موجودی")) return "409";
      throw error;
    }
  }

  const [resultA, resultB] = await Promise.all([reserve(orderA.id, itemA.id), reserve(orderB.id, itemB.id)]);
  const item = await db.inventoryItem.findUnique({ where: { productId: product.id } });
  const reservations = await db.stockReservation.findMany({ where: { orderId: { in: [orderA.id, orderB.id] } } });

  console.log("نتیجه سفارش A:", resultA);
  console.log("نتیجه سفارش B:", resultB);
  console.log("reserved نهایی:", item?.reserved, "— onHand:", item?.onHand);
  console.log("رزروهای ساخته‌شده:", reservations.map((r) => `${r.orderItemId === itemA.id ? "A" : "B"}:${r.status}`).join(", "));

  const exactlyOneOk = (resultA === "OK") !== (resultB === "OK");
  console.log(exactlyOneOk ? "✅ قبول — دقیقاً یکی موفق، دیگری 409" : "❌ رد — هر دو نتیجه یکسان");

  /* پاک‌سازی کامل دادهٔ تست */
  await db.stockReservation.deleteMany({ where: { orderId: { in: [orderA.id, orderB.id] } } });
  await db.orderItem.deleteMany({ where: { orderId: { in: [orderA.id, orderB.id] } } });
  await db.order.deleteMany({ where: { id: { in: [orderA.id, orderB.id] } } });
  await db.inventoryMovement.deleteMany({ where: { productId: product.id } });
  await db.inventoryItem.deleteMany({ where: { productId: product.id } });
  await db.product.deleteMany({ where: { id: product.id } });
  await db.shopProfile.deleteMany({ where: { userId: shop.id } });
  await db.user.delete({ where: { id: shop.id } });
  console.log("پاک‌سازی دادهٔ تست انجام شد ✅");
  await db.$disconnect();
  process.exit(exactlyOneOk ? 0 : 1);
}

main().catch((error) => {
  console.error("خطای تست:", error);
  process.exit(1);
});
