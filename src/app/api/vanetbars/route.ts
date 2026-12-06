import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { loadPlatformSettings } from "@/server/installer-view";
import { parseServiceAreas } from "@/server/vanetbar";
import { toPersianDigits } from "@shared/installer-catalog";

/**
 * GET /api/vanetbars — فهرست عمومی وانت بارها برای جستجو (S10 سند مادر).
 *
 * فقط وانت بارهای ACTIVE تأییدشده (طبق تنظیمات requireVehicleVerification)
 * با بج نوع خودرو و ظرفیت؛ بدون هیچ داده تماسی — شماره/نشانی تا escrow قفل است.
 * فیلتر: ?area= محله و ?city= شهر؛ محله باید داخل serviceAreas وانت بار باشد.
 */
export async function GET(request: Request) {
  const settings = await loadPlatformSettings();
  if (!settings.vanetbar.enabled) {
    return NextResponse.json({ ok: true, vanetbars: [], disabled: true, messageFa: "خدمت حمل در حال حاضر فعال نیست." });
  }

  const url = new URL(request.url);
  const area = url.searchParams.get("area")?.trim() ?? "";

  const profiles = await db.installerProfile.findMany({
    where: {
      providerKind: "TRANSPORT",
      status: "ACTIVE",
      mainTrade: "pickup_truck_driver",
      ...(settings.vanetbar.requireVehicleVerification ? { vehicleVerified: true } : {}),
    },
    select: {
      id: true,
      userId: true,
      fullName: true,
      vehicleType: true,
      vanetbarLoadCapacityKg: true,
      vehicleDimensions: true,
      helperCount: true,
      serviceAreas: true,
      vehicleVerified: true,
      vehicleVerifiedAt: true,
      ratingAverage: true,
      ratingCount: true,
      completedJobs: true,
      city: true,
    },
    take: 100,
    orderBy: { ratingAverage: "desc" },
  });

  const rows = profiles
    .filter((profile) => {
      const areas = parseServiceAreas(profile.serviceAreas);
      if (area && !areas.includes(area)) return false;
      /* حداقل یک محدودهٔ کاری لازم است (S2) */
      return areas.length > 0;
    })
    .map((profile) => ({
      id: profile.id,
      fullName: profile.fullName,
      vehicleType: profile.vehicleType,
      loadCapacityKg: profile.vanetbarLoadCapacityKg,
      vehicleDimensions: profile.vehicleDimensions,
      helperCount: profile.helperCount,
      serviceAreas: parseServiceAreas(profile.serviceAreas),
      verified: profile.vehicleVerified,
      ratingAverage: profile.ratingAverage,
      ratingCount: profile.ratingCount ?? 0,
      completedTrips: profile.completedJobs ?? 0,
      city: profile.city,
    }));

  return NextResponse.json({
    ok: true,
    vanetbars: rows,
    serviceAreas: settings.vanetbar.serviceAreas,
    display: { countFa: toPersianDigits(rows.length) },
  });
}
