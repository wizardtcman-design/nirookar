import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { serializeOrderDetail } from "@/server/orders";
import { getSessionUser } from "@/server/session";

/**
 * GET /api/customer/orders/[id] — جزئیات سفارش مشتری (بیلد 015).
 * شامل payload متناسب با روش قیمت‌گذاری، تایم‌لاین Append-Only و فلگ لغو.
 * مشتری فقط سفارش خودش را می‌بیند.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "این بخش فقط برای حساب مشتری فعال است." }, { status: 403 });
  }

  const { id } = await context.params;

  const order = await db.order.findUnique({
    where: { id },
    include: {
      customer: { select: { displayName: true, phone: true } },
      installer: {
        select: { displayName: true, installerProfile: { select: { fullName: true } } },
      },
      events: true,
    },
  });

  if (!order || order.customerId !== session.id) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد." }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    order: serializeOrderDetail(
      {
        ...order,
        installer: {
          displayName: order.installer?.displayName ?? null,
          fullName: order.installer?.installerProfile?.fullName ?? null,
        },
      },
      "customer",
    ),
  });
}
