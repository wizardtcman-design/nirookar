import { NextResponse } from "next/server";
import { addDaysIso, todayDateIso } from "@shared/order-core";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";

/**
 * GET /api/admin/availability — تقویم ظرفیت نصاب‌ها برای ادمین (بیلد 016).
 *
 * بدون installerId: آمار کلی — «X نصاب فعال این هفته شیفت دارند، Y بدون شیفت هستند».
 * با ?installerId=<userId>: تقویم کامل آن نصاب (view only) — از امروز به بعد.
 */
export async function GET(request: Request) {
  await ensureSeed();
  const guard = await requireAdmin("orders.view");
  if (!guard.ok) return guard.response;

  const url = new URL(request.url);
  const installerId = url.searchParams.get("installerId") ?? "";
  const today = todayDateIso();

  if (installerId) {
    const installer = await db.user.findUnique({
      where: { id: installerId, role: "installer" },
      select: {
        id: true,
        displayName: true,
        installerProfile: { select: { fullName: true, mainTrade: true, city: true, status: true } },
      },
    });
    if (!installer || !installer.installerProfile) {
      return NextResponse.json({ ok: false, error: "پروفایل نصاب یافت نشد." }, { status: 404 });
    }

    const slots = await db.availabilitySlot.findMany({
      where: { installerId, date: { gte: today } },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
      take: 200,
    });

    const bookedOrderIds = slots.filter((slot) => slot.orderId).map((slot) => slot.orderId as string);
    const bookedOrders = bookedOrderIds.length
      ? await db.order.findMany({ where: { id: { in: bookedOrderIds } }, select: { id: true, orderNumber: true } })
      : [];
    const orderNumberById = new Map(bookedOrders.map((order) => [order.id, order.orderNumber]));

    return NextResponse.json({
      ok: true,
      installer: {
        id: installer.id,
        displayName: installer.displayName,
        fullName: installer.installerProfile.fullName,
        mainTrade: installer.installerProfile.mainTrade,
        city: installer.installerProfile.city,
        status: installer.installerProfile.status,
      },
      slots: slots.map((slot) => ({
        id: slot.id,
        date: slot.date,
        startTime: slot.startTime,
        endTime: slot.endTime,
        status: slot.status,
        orderNumber: slot.orderId ? (orderNumberById.get(slot.orderId) ?? null) : null,
        /** یادداشت شیفت «فقط خود نصاب می‌بیند» — برای ادمین هم منتشر نمی‌شود */
        note: null,
      })),
    });
  }

  /* آمار کلی — نصاب‌های ACTIVE با/بدون شیفت در ۷ روز آینده */
  const weekEnd = addDaysIso(7);
  const activeInstallers = await db.installerProfile.findMany({
    where: { status: "ACTIVE" },
    select: { userId: true, fullName: true },
  });

  const slotsThisWeek = await db.availabilitySlot.groupBy({
    by: ["installerId"],
    where: {
      installerId: { in: activeInstallers.map((installer) => installer.userId) },
      date: { gte: today, lte: weekEnd },
    },
    _count: { _all: true },
  });

  const withSlots = new Set(slotsThisWeek.map((row) => row.installerId));
  const withoutSlots = activeInstallers.filter((installer) => !withSlots.has(installer.userId));

  return NextResponse.json({
    ok: true,
    stats: {
      activeInstallers: activeInstallers.length,
      withSlotsThisWeek: withSlots.size,
      withoutSlotsThisWeek: withoutSlots.length,
      /** برچسب آمار — «X نصاب فعال این هفته شیفت دارند، Y بدون شیفت هستند» */
      withoutSlotsNames: withoutSlots.slice(0, 12).map((installer) => installer.fullName),
    },
  });
}
