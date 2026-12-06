import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireProviderKind } from "@/server/provider-guard";
import { toPersianDigits } from "@shared/installer-catalog";

/**
 * بیلد 026 — GET /api/me/dashboard/installer
 * آمار پنل نصاب خدمات — فقط داده خودش (هیچ داده وانت بار/فروشگاه).
 */
export async function GET() {
  const guard = await requireProviderKind("SERVICE");
  if (!guard.ok) return guard.response;

  const profile = await db.installerProfile.findUnique({
    where: { userId: guard.userId },
    select: {
      id: true,
      fullName: true,
      status: true,
      mainTrade: true,
      providerKind: true,
      ratingAverage: true,
      ratingCount: true,
      completedJobs: true,
    },
  });
  if (!profile) {
    return NextResponse.json({ ok: false, error: "پرونده نصاب یافت نشد." }, { status: 404 });
  }

  const [activeJobs, completedCount, wallet, openComplaints, unreadNotifications] = await Promise.all([
    db.order.count({
      where: {
        installerId: profile.id,
        status: { in: ["ACCEPTED", "IN_PROGRESS", "COMPLETED_PENDING_APPROVAL"] },
      },
    }),
    db.order.count({ where: { installerId: profile.id, status: "COMPLETED" } }),
    db.wallet.findFirst({
      where: { userId: guard.userId, role: "INSTALLER" },
      select: { availableBalance: true, pendingBalance: true },
    }),
    db.objection.count({
      where: {
        againstUserId: guard.userId,
        status: { in: ["OPEN", "UNDER_REVIEW", "NEED_INFO"] },
      },
    }),
    db.notification.count({ where: { userId: guard.userId, isRead: false } }),
  ]);

  return NextResponse.json({
    ok: true,
    dashboardType: "INSTALLER",
    providerKind: profile.providerKind,
    fullName: profile.fullName,
    status: profile.status,
    mainTrade: profile.mainTrade,
    stats: {
      activeJobs,
      completedJobs: completedCount,
      ratingAverage: profile.ratingAverage,
      ratingCount: profile.ratingCount ?? 0,
      walletAvailable: wallet?.availableBalance ?? 0,
      walletPending: wallet?.pendingBalance ?? 0,
      openComplaints,
      unreadNotifications,
    },
    /** اعداد فارسی‌شده آماده نمایش — همگام وب/موبایل */
    display: {
      activeJobsFa: toPersianDigits(activeJobs),
      completedJobsFa: toPersianDigits(completedCount),
    },
  });
}
