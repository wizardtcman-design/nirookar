import { NextResponse } from "next/server";
import { isOrderActiveStatus } from "@shared/order-core";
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

  const cards = orders.map((order) =>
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
    active: cards
      .filter((card) => isOrderActiveStatus(card.status))
      .map((card) => ({
        ...card,
        pendingProposalCount: countByOrder.get(card.id) ?? 0,
      })),
    history: cards.filter((card) => !isOrderActiveStatus(card.status)),
  });
}
