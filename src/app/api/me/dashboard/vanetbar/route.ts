import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireProviderKind } from "@/server/provider-guard";
import { loadPlatformSettings } from "@/server/installer-view";
import { toPersianDigits } from "@shared/installer-catalog";
import { parseServiceAreas, vehicleExpiryWarning } from "@/server/vanetbar";

/**
 * بیلد 027 — GET /api/me/dashboard/vanetbar (S5 سند مادر — داشبورد کامل).
 * فقط برای providerKind=TRANSPORT؛ نقش نادرست → 403 با پیام فارسی.
 * سفرهای فعال، انجام‌شده، درآمد کل، موجودی کیف پول، میانگین امتیاز،
 * درخواست‌های در انتظار، محدودهٔ کاری، وضعیت تأیید نقلیه.
 * هیچ دادهٔ نصاب/فروشگاه برنمی‌گردد — جداسازی کامل پنل‌ها (S1).
 */
export async function GET() {
  const guard = await requireProviderKind("TRANSPORT");
  if (!guard.ok) return guard.response;

  const settings = await loadPlatformSettings();

  const profile = await db.installerProfile.findUnique({
    where: { userId: guard.userId },
    select: {
      id: true,
      fullName: true,
      status: true,
      mainTrade: true,
      providerKind: true,
      vehicleType: true,
      vanetbarLoadCapacityKg: true,
      plateNumber: true,
      vehicleVerified: true,
      vehicleVerifiedAt: true,
      vehicleRejectionReason: true,
      insuranceExpiryDate: true,
      inspectionExpiryDate: true,
      serviceAreas: true,
      ratingAverage: true,
      ratingCount: true,
    },
  });
  if (!profile) {
    return NextResponse.json({ ok: false, error: "پروندهٔ وانت بار یافت نشد." }, { status: 404 });
  }

  /* سفرها — فقط سفارش‌های serviceKind=TRANSPORT خودش (بدون هیچ دادهٔ متقاطع) */
  const [activeTrips, completedTrips, wallet, openComplaints, unreadNotifications, pendingRequests] = await Promise.all([
    db.order.count({
      where: {
        serviceKind: "TRANSPORT",
        installerId: guard.userId,
        status: { in: ["INSTALLER_ACCEPTED", "PAID", "SCHEDULED", "IN_PROGRESS", "AWAITING_CUSTOMER_APPROVAL"] },
      },
    }),
    db.order.count({
      where: { serviceKind: "TRANSPORT", installerId: guard.userId, status: "COMPLETED" },
    }),
    db.wallet.findFirst({
      where: { userId: guard.userId, role: "INSTALLER" },
      select: { availableBalance: true, pendingBalance: true, totalEarned: true },
    }),
    db.objection.count({
      where: { againstUserId: guard.userId, status: { in: ["OPEN", "UNDER_REVIEW", "NEED_INFO"] } },
    }),
    db.notification.count({ where: { userId: guard.userId, isRead: false } }),
    db.order.count({
      where: { serviceKind: "TRANSPORT", status: "AWAITING_INSTALLER", installerId: null },
    }),
  ]);

  /* درآمد کل از دفتر تراکنش واقعی — سفرهای تکمیل‌شده */
  const earnings = await db.walletLedger.aggregate({
    where: { userId: guard.userId, role: "INSTALLER", kind: "ESCROW_CREDIT", amount: { gt: 0 } },
    _sum: { amount: true },
  });

  const expiryWarning = vehicleExpiryWarning(
    { insuranceExpiryDate: profile.insuranceExpiryDate, inspectionExpiryDate: profile.inspectionExpiryDate },
    settings,
  );

  return NextResponse.json({
    ok: true,
    dashboardType: "VANETBAR",
    providerKind: profile.providerKind,
    fullName: profile.fullName,
    status: profile.status,
    mainTrade: profile.mainTrade,
    vehicle: {
      type: profile.vehicleType,
      loadCapacityKg: profile.vanetbarLoadCapacityKg,
      plateNumber: profile.plateNumber,
      verified: profile.vehicleVerified,
      verifiedAt: profile.vehicleVerifiedAt?.toISOString() ?? null,
      rejectionReason: profile.vehicleRejectionReason,
      insuranceExpiryDate: profile.insuranceExpiryDate?.toISOString() ?? null,
      inspectionExpiryDate: profile.inspectionExpiryDate?.toISOString() ?? null,
    },
    serviceAreas: parseServiceAreas(profile.serviceAreas),
    stats: {
      activeTrips,
      completedTrips,
      totalEarned: earnings._sum.amount ?? 0,
      walletAvailable: wallet?.availableBalance ?? 0,
      walletPending: wallet?.pendingBalance ?? 0,
      ratingAverage: profile.ratingAverage,
      ratingCount: profile.ratingCount ?? 0,
      openComplaints,
      unreadNotifications,
      pendingRequests,
    },
    display: {
      activeTripsFa: toPersianDigits(activeTrips),
      completedTripsFa: toPersianDigits(completedTrips),
      pendingRequestsFa: toPersianDigits(pendingRequests),
      ratingCountFa: toPersianDigits(profile.ratingCount ?? 0),
    },
    expiryWarning,
  });
}
