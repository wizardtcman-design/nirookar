import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { serializeOrderDetail } from "@/server/orders";
import { ensureSeed } from "@/server/seed";

/**
 * GET /api/admin/orders/[id] — جزئیات کامل سفارش برای ادمین (بیلد 015).
 * ادمین آدرس و شماره مشتری را بدون قفل می‌بیند + تایم‌لاین Append-Only کامل.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const guard = await requireAdmin("orders.view");
  if (!guard.ok) return guard.response;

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
  if (!order) {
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
      "admin",
    ),
  });
}
