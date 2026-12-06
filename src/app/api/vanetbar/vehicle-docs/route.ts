import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireProviderKind } from "@/server/provider-guard";
import { loadPlatformSettings } from "@/server/installer-view";
import { consumeRateLimit } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

/**
 * POST /api/vanetbar/vehicle-docs — ارسال مدارک نقلیه (S2 سند مادر).
 *
 * چهار مدرک: گواهینامه (license)، کارت خودرو (vehicleCard)، بیمه (insurance)،
 * معاینهٔ فنی (inspection) + عکس خودرو (vehiclePhoto). هر تصویر باید با
 * فشرده‌ساز موجود زیر سقف تنظیمات (photoMaxKb) رسیده باشد؛ سقف تعداد از
 * تنظیمات. ارسال مدارک وضعیت تأیید را برای بازبینی دوبارهٔ ادمین می‌گذارد
 * (بدون تأیید → پنهان از جستجو طبق تنظیمات). rate limit از تنظیمات (S11).
 */
export async function POST(request: Request) {
  const guard = await requireProviderKind("TRANSPORT");
  if (!guard.ok) return guard.response;

  const settings = await loadPlatformSettings();
  if (!consumeRateLimit(`vanetbar-docs:${guard.userId}`, settings.vanetbar.maxDocSubmissionsPerDay, 86_400_000)) {
    return NextResponse.json(
      { ok: false, error: `سقف ارسال مدارک روزانه (${settings.vanetbar.maxDocSubmissionsPerDay} بار) پر شده است.` },
      { status: 429 },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const maxChars = settings.vanetbar.photoMaxKb * 1024 * 1.4; // base64 ≈ ×1.37

  const DOCS: { key: string; labelFa: string }[] = [
    { key: "license", labelFa: "گواهینامه" },
    { key: "vehicleCard", labelFa: "کارت خودرو" },
    { key: "insurance", labelFa: "بیمه" },
    { key: "inspection", labelFa: "معاینه فنی" },
    { key: "vehiclePhoto", labelFa: "عکس خودرو" },
  ];

  const provided = new Map<string, string | null>();
  for (const doc of DOCS) {
    if (!(doc.key in body)) continue;
    const value = body[doc.key];
    if (value === null || value === "") {
      provided.set(doc.key, null);
      continue;
    }
    if (typeof value !== "string" || !value.startsWith("data:image/")) {
      return NextResponse.json({ ok: false, error: `${doc.labelFa}: تصویر نامعتبر است.` }, { status: 400 });
    }
    if (value.length > maxChars) {
      return NextResponse.json(
        { ok: false, error: `${doc.labelFa} باید فشرده‌شده و زیر ${settings.vanetbar.photoMaxKb} کیلوبایت باشد.` },
        { status: 400 },
      );
    }
    provided.set(doc.key, value);
  }

  if (provided.size === 0) {
    return NextResponse.json({ ok: false, error: "هیچ مدرکی برای ارسال همراه درخواست نیست." }, { status: 400 });
  }

  const current = await db.installerProfile.findUnique({
    where: { userId: guard.userId },
    select: { vehicleDocs: true },
  });
  let docs: Record<string, string | null> = { license: null, vehicleCard: null, insurance: null, inspection: null };
  try {
    const parsed = JSON.parse(current?.vehicleDocs ?? "{}") as Record<string, unknown>;
    docs = {
      license: typeof parsed.license === "string" ? parsed.license : null,
      vehicleCard: typeof parsed.vehicleCard === "string" ? parsed.vehicleCard : null,
      insurance: typeof parsed.insurance === "string" ? parsed.insurance : null,
      inspection: typeof parsed.inspection === "string" ? parsed.inspection : null,
    };
  } catch {
    /* پیش‌فرض حفظ می‌شود */
  }

  const data: Record<string, unknown> = {};
  for (const [key, value] of provided.entries()) {
    if (key === "vehiclePhoto") {
      data.vehiclePhotoUrl = value;
    } else {
      docs[key] = value;
    }
  }
  data.vehicleDocs = JSON.stringify(docs);
  /* ارسال دوبارهٔ مدارک → بازبینی ادمین */
  data.vehicleVerified = false;
  data.vehicleRejectionReason = null;

  await db.installerProfile.update({ where: { userId: guard.userId }, data });

  await writeAudit({
    actorId: guard.userId,
    actorName: guard.displayName,
    actorRole: guard.role,
    action: "VANETBAR_DOCS_SUBMITTED",
    entityType: "InstallerProfile",
    entityId: guard.userId,
    details: { submitted: [...provided.keys()] },
  });

  return NextResponse.json({
    ok: true,
    message: "مدارک نقلیه ارسال شد — پس از تأیید مدیریت، پروفایل شما در جستجو نمایش داده می‌شود.",
  });
}
