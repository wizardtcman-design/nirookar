import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireProviderKind } from "@/server/provider-guard";
import { loadPlatformSettings } from "@/server/installer-view";
import { parseServiceAreas, vehicleExpiryWarning } from "@/server/vanetbar";
import { validateIranianPlate, transportLoadTypeLabelFa } from "@shared/vanetbar-core";
import { writeAudit } from "@/server/audit";
import { toPersianDigits } from "@shared/installer-catalog";

/**
 * GET /api/vanetbar/profile — پروفایل نقلیهٔ وانت بار (S2 سند مادر).
 * فقط providerKind=TRANSPORT؛ نصاب SERVICES با requireProviderKind ‏403 می‌گیرد.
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
      vehicleType: true,
      plateNumber: true,
      vanetbarLoadCapacityKg: true,
      vehicleDimensions: true,
      helperCount: true,
      serviceAreas: true,
      workHours: true,
      vehicleDocs: true,
      vehiclePhotoUrl: true,
      insuranceExpiryDate: true,
      inspectionExpiryDate: true,
      vehicleVerified: true,
      vehicleVerifiedAt: true,
      vehicleVerifiedByName: true,
      vehicleRejectionReason: true,
      ratingAverage: true,
      ratingCount: true,
      user: { select: { phone: true } },
    },
  });
  if (!profile) {
    return NextResponse.json({ ok: false, error: "پروندهٔ وانت بار یافت نشد." }, { status: 404 });
  }

  const settings = await loadPlatformSettings();
  const parsedDocs = (() => {
    try {
      const raw = JSON.parse(profile.vehicleDocs ?? "[]") as Record<string, unknown>;
      return {
        license: typeof raw.license === "string" ? raw.license : null,
        vehicleCard: typeof raw.vehicleCard === "string" ? raw.vehicleCard : null,
        insurance: typeof raw.insurance === "string" ? raw.insurance : null,
        inspection: typeof raw.inspection === "string" ? raw.inspection : null,
      };
    } catch {
      return { license: null, vehicleCard: null, insurance: null, inspection: null };
    }
  })();

  return NextResponse.json({
    ok: true,
    profile: {
      id: profile.id,
      fullName: profile.fullName,
      phone: profile.user.phone,
      status: profile.status,
      mainTrade: profile.mainTrade,
      mainTradeLabel: transportLoadTypeLabelFa(profile.mainTrade),
      providerKind: profile.providerKind,
      vehicle: {
        type: profile.vehicleType,
        plateNumber: profile.plateNumber,
        loadCapacityKg: profile.vanetbarLoadCapacityKg,
        dimensions: profile.vehicleDimensions,
        helperCount: profile.helperCount,
        photoUrl: profile.vehiclePhotoUrl,
        insuranceExpiryDate: profile.insuranceExpiryDate?.toISOString() ?? null,
        inspectionExpiryDate: profile.inspectionExpiryDate?.toISOString() ?? null,
        docs: parsedDocs,
      },
      serviceAreas: parseServiceAreas(profile.serviceAreas),
      workHours: profile.workHours,
      verification: {
        verified: profile.vehicleVerified,
        verifiedAt: profile.vehicleVerifiedAt?.toISOString() ?? null,
        verifiedByName: profile.vehicleVerifiedByName,
        rejectionReason: profile.vehicleRejectionReason,
        required: settings.vanetbar.requireVehicleVerification,
      },
      ratingAverage: profile.ratingAverage,
      ratingCount: profile.ratingCount ?? 0,
      expiryWarning: vehicleExpiryWarning(
        { insuranceExpiryDate: profile.insuranceExpiryDate, inspectionExpiryDate: profile.inspectionExpiryDate },
        settings,
      ),
    },
    options: {
      vehicleTypes: settings.vanetbar.vehicleTypes,
      serviceAreas: settings.vanetbar.serviceAreas,
      maxDocKb: settings.vanetbar.photoMaxKb,
      expiryWarningDays: settings.vanetbar.expiryWarningDaysBefore,
    },
    display: {
      ratingCountFa: toPersianDigits(profile.ratingCount ?? 0),
    },
  });
}

/**
 * PUT /api/vanetbar/profile — ویرایش پروفایل نقلیه (بدون تغییر تأیید ادمین).
 * هر ویرایش مدارک تأیید را باطل نمی‌کند؛ فقط داده‌های ذخیره به‌روز می‌شوند.
 */
export async function PUT(request: Request) {
  const guard = await requireProviderKind("TRANSPORT");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const settings = await loadPlatformSettings();

  /* نوع خودرو از رجیستری قابل مدیریت ادمین */
  let vehicleType: string | null | undefined = undefined;
  if ("vehicleType" in body) {
    const raw = String(body.vehicleType ?? "").trim();
    if (raw && !settings.vanetbar.vehicleTypes.includes(raw)) {
      return NextResponse.json({ ok: false, error: "نوع خودرو انتخابی در رجیستری فعال نیست." }, { status: 400 });
    }
    vehicleType = raw || null;
  }

  /* اعتبارسنجی پلاک ایرانی با نرمال‌سازی ارقام فارسی/عربی */
  let plateNumber: string | null | undefined = undefined;
  if ("plateNumber" in body) {
    const raw = String(body.plateNumber ?? "").trim();
    if (raw) {
      const plate = validateIranianPlate(raw);
      if (!plate.ok) {
        return NextResponse.json({ ok: false, error: plate.error }, { status: 400 });
      }
      plateNumber = plate.normalized;
    } else {
      plateNumber = null;
    }
  }

  let loadCapacityKg: number | null | undefined = undefined;
  if ("loadCapacityKg" in body) {
    const n = Math.round(Number(body.loadCapacityKg) || 0);
    loadCapacityKg = n > 0 ? Math.min(n, 100_000) : null;
  }

  let helperCount: number | undefined = undefined;
  if ("helperCount" in body) {
    helperCount = Math.min(10, Math.max(0, Math.round(Number(body.helperCount) || 0)));
  }

  let vehicleDimensions: string | null | undefined = undefined;
  if ("vehicleDimensions" in body) {
    vehicleDimensions = String(body.vehicleDimensions ?? "").trim().slice(0, 120) || null;
  }

  /* محدودهٔ کاری — حداقل یک محدوده برای فعال شدن در جستجو لازم است */
  let serviceAreas: string | undefined = undefined;
  if ("serviceAreas" in body) {
    const list = Array.isArray(body.serviceAreas)
      ? body.serviceAreas.map((a) => String(a).trim()).filter((a) => settings.vanetbar.serviceAreas.includes(a))
      : [];
    const unique = [...new Set(list)].slice(0, 50);
    serviceAreas = JSON.stringify(unique);
  }

  /* ساعات کاری — هر روز هفته با شروع/پایان */
  let workHours: string | undefined = undefined;
  if ("workHours" in body && body.workHours && typeof body.workHours === "object") {
    const days = ["sat", "sun", "mon", "tue", "wed", "thu", "fri"] as const;
    const raw = body.workHours as Record<string, unknown>;
    const clean: Record<string, { enabled: boolean; start: string; end: string }> = {};
    for (const day of days) {
      const entry = raw[day] as { enabled?: boolean; start?: string; end?: string } | undefined;
      const enabled = Boolean(entry?.enabled);
      const start = String(entry?.start ?? "08:00").slice(0, 5);
      const end = String(entry?.end ?? "18:00").slice(0, 5);
      clean[day] = { enabled, start, end };
    }
    workHours = JSON.stringify(clean);
  }

  let insuranceExpiryDate: Date | null | undefined = undefined;
  if ("insuranceExpiryDate" in body) {
    const raw = String(body.insuranceExpiryDate ?? "").trim();
    insuranceExpiryDate = raw ? new Date(raw) : null;
    if (insuranceExpiryDate && Number.isNaN(insuranceExpiryDate.getTime())) insuranceExpiryDate = null;
  }
  let inspectionExpiryDate: Date | null | undefined = undefined;
  if ("inspectionExpiryDate" in body) {
    const raw = String(body.inspectionExpiryDate ?? "").trim();
    inspectionExpiryDate = raw ? new Date(raw) : null;
    if (inspectionExpiryDate && Number.isNaN(inspectionExpiryDate.getTime())) inspectionExpiryDate = null;
  }

  const data: Record<string, unknown> = {};
  if (vehicleType !== undefined) data.vehicleType = vehicleType;
  if (plateNumber !== undefined) data.plateNumber = plateNumber;
  if (loadCapacityKg !== undefined) data.vanetbarLoadCapacityKg = loadCapacityKg;
  if (helperCount !== undefined) data.helperCount = helperCount;
  if (vehicleDimensions !== undefined) data.vehicleDimensions = vehicleDimensions;
  if (serviceAreas !== undefined) data.serviceAreas = serviceAreas;
  if (workHours !== undefined) data.workHours = workHours;
  if (insuranceExpiryDate !== undefined) data.insuranceExpiryDate = insuranceExpiryDate;
  if (inspectionExpiryDate !== undefined) data.inspectionExpiryDate = inspectionExpiryDate;

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ ok: false, error: "هیچ فیلدی برای به‌روزرسانی ارسال نشده است." }, { status: 400 });
  }

  await db.installerProfile.update({ where: { userId: guard.userId }, data });

  await writeAudit({
    actorId: guard.userId,
    actorName: guard.displayName,
    actorRole: guard.role,
    action: "VANETBAR_PROFILE_UPDATED",
    entityType: "InstallerProfile",
    entityId: guard.userId,
    details: { fields: Object.keys(data) },
  });

  return NextResponse.json({ ok: true });
}
