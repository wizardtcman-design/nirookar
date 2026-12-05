import { NextResponse } from "next/server";
import { isOrderActiveStatus } from "@shared/order-core";
import { PRODUCT_ORDER_ACTIVE_STATUSES, PRODUCT_ORDER_STATUS_FA, type ProductOrderStatus } from "@shared/shop-products";
import { db } from "@/lib/db";
import { expireShopPriorities, expireStaleProposals } from "@/server/build016";
import { serializeOrderCard } from "@/server/orders";
import { runAutoApprovalSweep } from "@/server/escrow";
import { getSessionUser } from "@/server/session";

/**
 * GET /api/customer/orders — سفارش‌های مشتری لاگین‌شده (بیلد 015 + بیلد 016).
 * خروجی به دو زبانه فعال/تاریخی تقسیم شده است (قانون تب «سفارش‌های من»).
 * بیلد 016: آزادسازی پنجره ۲ ساعته computed at read + شمار پیشنهادهای فعال
 * هر سفارش (Badge «📬 پیشنهادهای دریافتی») + نام فروشگاه معرف.
 */
export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "سفارش‌ها فقط برای حساب مشتری فعال است." }, { status: 403 });
  }

  await expireShopPriorities();
  await expireStaleProposals();
  await runAutoApprovalSweep();

  const orders = await db.order.findMany({
    where: { customerId: session.id },
    orderBy: { createdAt: "desc" },
    include: {
      installer: {
        select: { displayName: true, installerProfile: { select: { fullName: true } } },
      },
      referringShop: { select: { shopProfile: { select: { shopName: true } } } },
      scheduledSlot: { select: { date: true, startTime: true, endTime: true } },
    },
    take: 200,
  });

  const orderIds = orders.map((order) => order.id);
  const pendingCounts = orderIds.length
    ? await db.priceProposal.groupBy({
        by: ["orderId"],
        where: { orderId: { in: orderIds }, status: "PENDING" },
        _count: { _all: true },
      })
    : [];
  const countByOrder = new Map(pendingCounts.map((row) => [row.orderId, row._count._all] as const));

  /* ── بیلد 022 — سفارش‌های محصول جدا از سفارش‌های خدمت ── */
  const productOrders = orders.filter((order) => order.orderType === "PRODUCT");
  const serviceOrders = orders.filter((order) => order.orderType !== "PRODUCT");

  const productCardPromises = productOrders.map(async (order) => {
    const [items, shop] = await Promise.all([
      db.orderItem.findMany({ where: { orderId: order.id }, orderBy: { createdAt: "asc" } }),
      order.shopId
        ? db.user.findUnique({ where: { id: order.shopId }, select: { shopProfile: { select: { shopName: true } } } })
        : null,
    ]);
    return {
      id: order.id,
      orderNumber: order.orderNumber,
      orderType: "PRODUCT" as const,
      status: order.status,
      statusLabel: PRODUCT_ORDER_STATUS_FA[order.status as ProductOrderStatus] ?? order.status,
      escrowStatus: order.escrowStatus,
      shopName: shop?.shopProfile?.shopName ?? "فروشگاه نیروکار",
      productTotal: order.productTotal ?? 0,
      productDiscount: order.productDiscount ?? 0,
      productShipping: order.productShipping ?? 0,
      trackingNumber: order.trackingNumber,
      itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
      itemPreviews: items.slice(0, 3).map((item) => ({
        productTitle: item.productTitle,
        productPhoto: item.productPhoto,
        quantity: item.quantity,
        lineTotal: item.lineTotal,
      })),
      createdAt: order.createdAt.toISOString(),
      completedAt: order.completedAt?.toISOString() ?? null,
      bnplRequested: order.bnplRequested,
    };
  });

  const productCards = await Promise.all(productCardPromises);

  const cards = serviceOrders.map((order) =>
    serializeOrderCard(
      {
        ...order,
        installer: {
          displayName: order.installer?.displayName ?? null,
          fullName: order.installer?.installerProfile?.fullName ?? null,
        },
      },
      "customer",
    ),
  );

  return NextResponse.json({
    ok: true,
    /* سفارش‌های خدمت (بیلد 015 — سازگاری کامل) */
    active: cards
      .filter((card) => isOrderActiveStatus(card.status))
      .map((card) => ({
        ...card,
        pendingProposalCount: countByOrder.get(card.id) ?? 0,
      })),
    history: cards.filter((card) => !isOrderActiveStatus(card.status)),
    /* بیلد 022 — سفارش‌های محصول */
    productOrders: productCards.filter((card) => (PRODUCT_ORDER_ACTIVE_STATUSES as readonly string[]).includes(card.status) || card.status === "PENDING_PAYMENT"),
    productOrdersHistory: productCards.filter(
      (card) => !(PRODUCT_ORDER_ACTIVE_STATUSES as readonly string[]).includes(card.status) && card.status !== "PENDING_PAYMENT",
    ),
  });
}
