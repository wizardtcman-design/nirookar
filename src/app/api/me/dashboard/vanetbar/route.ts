import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireProviderKind } from "@/server/provider-guard";
import { toPersianDigits } from "@shared/installer-catalog";

/**
 * بیلد 026 — GET /api/me/dashboard/vanetbar
 * اسکلت داشبورد مستقل وانت بار — فاز اول (پنل کامل و سفرها در بیلد 027).
 * فقط داده وانت بار؛ هیچ داده نصاب/فروشگاه برنمی‌گردد.
 */
export async function GET() {
  const guard = await requireProviderKind("TRANSPORT");
  if (!guard.ok) return guard.response;

  const profile = await db.installerProfile.findUnique({
    where: { userId: guard.userId },
    select: {
      id: true,
      fullName: true,
      status: true,
      mainTrade: true,
      providerKind: true,
      vanetbarVehicleType: true,
      vanetbarLoadCapacityKg: true,
      plateNumber: true,
      vehicleVerified: true,
      ratingAverage: true,
      ratingCount: true,
    },
  });
  if (!profile) {
    return NextResponse.json({ ok: false, error: "پرونده وانت بار یافت نشد." }, { status: 404 });
  }

  const [activeTrips, wallet, openComplaints, unreadNotifications] = await Promise.all([
    db.order.count({
      where: {
        installerId: profile.id,
        status: { in: ["ACCEPTED", "IN_PROGRESS", "COMPLETED_PENDING_APPROVAL"] },
      },
    }),
    db.wallet.findFirst({
      where: { userId: guard.userId, role: "INSTALLER" },
      select: { availableBalance: true, pendingBalance: true },
    }),
    db.objection.count({
      where: { againstUserId: guard.userId, status: { in: ["OPEN", "UNDER_REVIEW", "NEED_INFO"] } },
    }),
    db.notification.count({ where: { userId: guard.userId, isRead: false } }),
  ]);

  return NextResponse.json({
    ok: true,
    dashboardType: "VANETBAR",
    providerKind: profile.providerKind,
    fullName: profile.fullName,
    status: profile.status,
    mainTrade: profile.mainTrade,
    vehicle: {
      type: profile.vanetbarVehicleType,
      loadCapacityKg: profile.vanetbarLoadCapacityKg,
      plateNumber: profile.plateNumber,
      verified: profile.vehicleVerified,
    },
    stats: {
      // اسکلت 026 — سفرها در بیلد 027 کامل می‌شوند
      activeTrips,
      completedTrips: 0,
      ratingAverage: profile.ratingAverage,
      ratingCount: profile.ratingCount ?? 0,
      walletAvailable: wallet?.availableBalance ?? 0,
      walletPending: wallet?.pendingBalance ?? 0,
      openComplaints,
      unreadNotifications,
    },
    display: {
      activeTripsFa: toPersianDigits(activeTrips),
    },
    /** یادداشت صادقانه برای UI */
    note: "پنل کامل وانت بار در بیلد ۰۲۷ فعال می‌شود",
  });
}
