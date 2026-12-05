import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { PRODUCT_ORDER_ACTIVE_STATUSES, PRODUCT_ORDER_STATUS_FA, type ProductOrderStatus } from "@shared/shop-products";
import { cancelStaleProductOrders, cleanupExpiredCartItems, requireShopSession } from "@/server/shop-products";

/**
 * GET /api/shop/orders — لیست سفارش‌های محصول فروشگاه (بیلد 022، بخش ۳.۴).
 *
 * قانون ضد زد و بند: شماره تماس مشتری فقط وقتی escrowStatus=HELD یا بعد از آن
 * در پاسخ می‌آید — حتی در JSON خطا هرگز تلفن لو نمی‌رود.
 * فیلترها: status (tab)، q (شماره سفارش/عنوان محصول)، dateFrom/dateTo، page/pageSize.
 */
export async function GET(request: Request) {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, settings } = guard;

  /* lazy cron — سفارش‌های پرداخت‌نشده منقضی */
  void cancelStaleProductOrders();
  void cleanupExpiredCartItems();

  const { searchParams } = new URL(request.url);
  const statusParam = (searchParams.get("status") ?? "all").trim();
  const q = (searchParams.get("q") ?? "").trim();
  const dateFrom = (searchParams.get("dateFrom") ?? "").trim();
  const dateTo = (searchParams.get("dateTo") ?? "").trim();
  const page = Math.max(1, Math.min(1000, Number(searchParams.get("page") ?? 1) || 1));
  const pageSize = Math.max(1, Math.min(50, Number(searchParams.get("pageSize") ?? 20) || 20));

  const where: Record<string, unknown> = { orderType: "PRODUCT", shopId: session.id };
  if (statusParam === "new") {
    where.status = "PAID";
  } else if (statusParam === "preparing") {
    where.status = "PREPARING";
  } else if (statusParam === "shipped") {
    where.status = "SHIPPED";
  } else if (statusParam === "delivered") {
    where.status = { in: ["DELIVERED", "AWAITING_CUSTOMER_APPROVAL", "COMPLETED"] };
  } else if (statusParam === "cancelled") {
    where.status = "CANCELLED";
  } else if (statusParam === "active") {
    where.status = { in: PRODUCT_ORDER_ACTIVE_STATUSES };
  }
  if (dateFrom || dateTo) {
    where.createdAt = {
      ...(dateFrom ? { gte: new Date(dateFrom) } : {}),
      ...(dateTo ? { lte: new Date(`${dateTo}T23:59:59.999Z`) } : {}),
    };
  }

  const total = await db.order.count({ where });
  const orders = await db.order.findMany({
    where,
    orderBy: { createdAt: "desc" },
    skip: (page - 1) * pageSize,
    take: pageSize,
    include: {
      customer: { select: { displayName: true } },
      items: true,
    },
  });

  /* جستجو پس از خواندن — روی شماره سفارش یا عنوان اقلام */
  const filtered = q
    ? orders.filter(
        (o) =>
          o.orderNumber.includes(q) ||
          o.items.some((item) => item.productTitle.includes(q)),
      )
    : orders;

  return NextResponse.json({
    ok: true,
    orders: filtered.map((order) => ({
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      statusLabel: PRODUCT_ORDER_STATUS_FA[order.status as ProductOrderStatus] ?? order.status,
      escrowStatus: order.escrowStatus,
      /** شماره تماس فقط پس از نگهداری امانی — قانون ضد زد و بند */
      customerPhone: isEscrowOpen(order.escrowStatus) ? order.shippingPhone : null,
      customerName: order.customer.displayName,
      productTotal: order.productTotal,
      productShipping: order.productShipping,
      productDiscount: order.productDiscount,
      itemCount: order.items.reduce((sum, item) => sum + item.quantity, 0),
      itemPreviews: order.items.slice(0, 2).map((item) => ({
        productTitle: item.productTitle,
        productPhoto: item.productPhoto,
        quantity: item.quantity,
      })),
      moreItems: Math.max(0, order.items.length - 2),
      trackingNumber: order.trackingNumber,
      createdAt: order.createdAt.toISOString(),
      shippedAt: order.shippedAt?.toISOString() ?? null,
      deliveredAt: order.deliveredAt?.toISOString() ?? null,
    })),
    total,
    page,
    pageSize,
    lowStockThreshold: settings.product.lowStockThreshold,
  });
}

/** امانی باز شده؟ — HELD یا RELEASED (قفل تماس برداشته می‌شود) */
function isEscrowOpen(escrowStatus: string): boolean {
  return escrowStatus === "HELD" || escrowStatus === "RELEASED";
}
