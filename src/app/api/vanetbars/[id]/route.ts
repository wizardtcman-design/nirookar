import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { loadPlatformSettings } from "@/server/installer-view";
import { parseServiceAreas } from "@/server/vanetbar";
import { toPersianDigits } from "@shared/installer-catalog";

/**
 * GET /api/vanetbars/[id] — پروفایل عمومی وانت بار (S10 سند مادر).
 * شبیه پروفایل نصاب: نام، نوع خودرو، ظرفیت، محدودهٔ، میانگین امتیاز، تعداد
 * سفر، بج تأیید + آخرین امتیازهای حمل. شماره تماس و نشانی تا قبل از escrow
 * مخفی است — هیچ داده تماسی اینجا برنمی‌گردد.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const settings = await loadPlatformSettings();
  const { id } = await context.params;

  const profile = await db.installerProfile.findUnique({
    where: { id },
    select: {
      id: true,
      userId: true,
      fullName: true,
      status: true,
      mainTrade: true,
      providerKind: true,
      vehicleType: true,
      vanetbarLoadCapacityKg: true,
      vehicleDimensions: true,
      helperCount: true,
      serviceAreas: true,
      vehicleVerified: true,
      vehicleVerifiedAt: true,
      vehiclePhotoUrl: true,
      ratingAverage: true,
      ratingCount: true,
      completedJobs: true,
      city: true,
      createdAt: true,
    },
  });

  if (!profile || profile.providerKind !== "TRANSPORT" || profile.status !== "ACTIVE" || profile.mainTrade !== "pickup_truck_driver") {
    return NextResponse.json({ ok: false, error: "وانت بار یافت نشد." }, { status: 404 });
  }
  if (settings.vanetbar.requireVehicleVerification && !profile.vehicleVerified) {
    return NextResponse.json({ ok: false, error: "این وانت بار هنوز تأیید نشده است." }, { status: 404 });
  }

  /* آخرین امتیازهای حمل — فقط امتیازهای فعال؛ نظر ناشناس */
  const ratings = await db.rating.findMany({
    where: { targetUserId: profile.userId, status: "ACTIVE", order: { serviceKind: "TRANSPORT" } },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: { overallScore: true, comment: true, isAnonymous: true, createdAt: true, criteriaScores: true },
  });

  return NextResponse.json({
    ok: true,
    vanetbar: {
      id: profile.id,
      fullName: profile.fullName,
      vehicleType: profile.vehicleType,
      loadCapacityKg: profile.vanetbarLoadCapacityKg,
      vehicleDimensions: profile.vehicleDimensions,
      helperCount: profile.helperCount,
      serviceAreas: parseServiceAreas(profile.serviceAreas),
      verified: profile.vehicleVerified,
      verifiedAt: profile.vehicleVerifiedAt?.toISOString() ?? null,
      ratingAverage: profile.ratingAverage,
      ratingCount: profile.ratingCount ?? 0,
      completedTrips: profile.completedJobs ?? 0,
      city: profile.city,
      memberSince: profile.createdAt.toISOString(),
    },
    ratings: ratings.map((rating) => ({
      overallScore: rating.overallScore,
      comment: rating.comment,
      isAnonymous: rating.isAnonymous,
      createdAt: rating.createdAt.toISOString(),
    })),
    /* شماره تماس عمداً حذف — پس از escrow از مسیر سفارش باز می‌شود */
    display: { ratingCountFa: toPersianDigits(profile.ratingCount ?? 0) },
  });
}
