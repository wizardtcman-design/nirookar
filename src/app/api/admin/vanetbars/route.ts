import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { requireAdmin } from "@/server/guards";
import { parseServiceAreas } from "@/server/vanetbar";
import { refreshSearchRowSafely } from "@/server/search-indexer";
import { PROVIDER_KIND_FA } from "@shared/trades";
import { toPersianDigits } from "@shared/installer-catalog";

/**
 * GET /api/admin/vanetbars — فهرست وانت بارها (S9 سند مادر).
 * فیلتر: ?verification=pending|verified|rejected و ?city=؛ نمایش مشخصات
 * نقلیه و مدارک؛ هیچ سفر یا مالی اینجا نیست (بخش‌های مربوطه خودشان).
 */
export async function GET(request: Request) {
  const guard = await requireAdmin("installers.view");
  if (!guard.ok) return guard.response;

  const url = new URL(request.url);
  const verification = url.searchParams.get("verification") ?? "all";
  const city = url.searchParams.get("city")?.trim() ?? "";

  const profiles = await db.installerProfile.findMany({
    where: {
      providerKind: "TRANSPORT",
      ...(verification === "pending" ? { vehicleVerified: false, vehicleRejectionReason: null } : {}),
      ...(verification === "verified" ? { vehicleVerified: true } : {}),
      ...(verification === "rejected" ? { vehicleRejectionReason: { not: null } } : {}),
      ...(city ? { city: { contains: city } } : {}),
    },
    select: {
      id: true,
      userId: true,
      fullName: true,
      city: true,
      status: true,
      mainTrade: true,
      vehicleType: true,
      plateNumber: true,
      vanetbarLoadCapacityKg: true,
      vehicleDimensions: true,
      helperCount: true,
      serviceAreas: true,
      workHours: true,
      vehiclePhotoUrl: true,
      insuranceExpiryDate: true,
      inspectionExpiryDate: true,
      vehicleVerified: true,
      vehicleVerifiedAt: true,
      vehicleVerifiedByName: true,
      vehicleRejectionReason: true,
      ratingAverage: true,
      ratingCount: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  /* شماره تماس از جدول کاربر — ردیف‌های یتیم (کاربر حذف‌شده) فیلتر می‌شوند */
  const userIds = [...new Set(profiles.map((profile) => profile.userId))];
  const users = await db.user.findMany({
    where: { id: { in: userIds }, deletedAt: null },
    select: { id: true, phone: true },
  });
  const phoneByUser = new Map(users.map((u) => [u.id, u.phone] as const));
  const validProfiles = profiles.filter((profile) => phoneByUser.has(profile.userId));

  return NextResponse.json({
    ok: true,
    vanetbars: validProfiles.map((profile) => ({
      id: profile.id,
      userId: profile.userId,
      fullName: profile.fullName,
      phone: phoneByUser.get(profile.userId) ?? null,
      city: profile.city,
      status: profile.status,
      providerKindLabel: PROVIDER_KIND_FA[profile.mainTrade === "pickup_truck_driver" ? "TRANSPORT" : "SERVICE"],
      vehicle: {
        type: profile.vehicleType,
        plateNumber: profile.plateNumber,
        loadCapacityKg: profile.vanetbarLoadCapacityKg,
        dimensions: profile.vehicleDimensions,
        helperCount: profile.helperCount,
        photoUrl: profile.vehiclePhotoUrl,
        insuranceExpiryDate: profile.insuranceExpiryDate?.toISOString() ?? null,
        inspectionExpiryDate: profile.inspectionExpiryDate?.toISOString() ?? null,
      },
      serviceAreas: parseServiceAreas(profile.serviceAreas),
      verification: {
        verified: profile.vehicleVerified,
        verifiedAt: profile.vehicleVerifiedAt?.toISOString() ?? null,
        verifiedByName: profile.vehicleVerifiedByName,
        rejectionReason: profile.vehicleRejectionReason,
      },
      ratingAverage: profile.ratingAverage,
      ratingCount: profile.ratingCount ?? 0,
      createdAt: profile.createdAt.toISOString(),
    })),
    display: { countFa: toPersianDigits(profiles.length) },
  });
}
