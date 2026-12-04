import { NextResponse } from "next/server";
import { isOrderActiveStatus } from "@shared/order-core";
import { db } from "@/lib/db";
import { serializeOrderCard } from "@/server/orders";
import { getSessionUser } from "@/server/session";

/**
 * GET /api/customer/orders — سفارش‌های مشتری لاگین‌شده (بیلد 015).
 * خروجی به دو زبانه فعال/تاریخی تقسیم شده است (قانون تب «سفارش‌های من»).
 */
export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "سفارش‌ها فقط برای حساب مشتری فعال است." }, { status: 403 });
  }

  const orders = await db.order.findMany({
    where: { customerId: session.id },
    orderBy: { createdAt: "desc" },
    include: {
      installer: {
        select: { displayName: true, installerProfile: { select: { fullName: true } } },
      },
    },
    take: 200,
  });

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
    active: cards.filter((card) => isOrderActiveStatus(card.status)),
    history: cards.filter((card) => !isOrderActiveStatus(card.status)),
  });
}
