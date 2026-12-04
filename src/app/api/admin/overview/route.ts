import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readRecentAudit } from "@/server/audit";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";
import { ADMIN_ROLES } from "@/server/session";

/**
 * GET /api/admin/overview — آمار واقعی داشبورد از دیتابیس (بدون داده نمایشی).
 * بیلد 015: شمارنده‌های سفارش واقعی (در انتظار پذیرش/پذیرفته‌شده/انجام‌شده/کل) اضافه شد.
 */
export async function GET() {
  await ensureSeed();
  const guard = await requireAdmin("dashboard.view");
  if (!guard.ok) return guard.response;

  const [
    totalUsers,
    customers,
    installersPending,
    installersActive,
    installersIncomplete,
    shopsPending,
    shopsActive,
    shopsIncomplete,
    recentAudit,
    ordersAwaiting,
    ordersAccepted,
    ordersCompleted,
    ordersCancelled,
    ordersTotal,
  ] = await Promise.all([
    db.user.count({ where: { role: { notIn: [...ADMIN_ROLES] } } }),
    db.user.count({ where: { role: "customer" } }),
    db.installerProfile.count({ where: { status: "PENDING_VERIFICATION" } }),
    db.installerProfile.count({ where: { status: "ACTIVE" } }),
    db.installerProfile.count({ where: { status: "INCOMPLETE" } }),
    db.shopProfile.count({ where: { status: "PENDING_VERIFICATION" } }),
    db.shopProfile.count({ where: { status: "ACTIVE" } }),
    db.shopProfile.count({ where: { status: "INCOMPLETE" } }),
    readRecentAudit(8),
    db.order.count({ where: { status: "AWAITING_INSTALLER" } }),
    db.order.count({ where: { status: "INSTALLER_ACCEPTED" } }),
    db.order.count({ where: { status: "COMPLETED" } }),
    db.order.count({ where: { status: "CANCELLED" } }),
    db.order.count(),
  ]);

  return NextResponse.json({
    ok: true,
    stats: {
      users: totalUsers,
      customers,
      installersPending,
      installersActive,
      installersIncomplete,
      shopsPending,
      shopsActive,
      shopsIncomplete,
      orders: ordersTotal,
      // بیلد 015 — شمارنده‌های واقعی موتور سفارش (دستور مالک: داشبورد از دیتابیس)
      ordersAwaiting,
      ordersAccepted,
      ordersCompleted,
      ordersCancelled,
    },
    recentAudit,
  });
}
