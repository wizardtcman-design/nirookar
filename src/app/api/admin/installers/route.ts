import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";
import { loadPlatformSettings, membershipFromCreatedAt, parseSecondaryTrades, ratingForProfile } from "@/server/installer-view";

/**
 * GET /api/admin/installers — پرونده کامل نصاب‌ها از دیتابیس.
 * شامل فیلدهای محرمانه (آدرس سکونت، کد ملی) که فقط با مجوز سمت سرور
 * «installers.view» قابل دسترسی هستند.
 * بیلد 013: شغل اصلی/فرعی، سه شاخص اعتبار با ستاره موتور مشترک و روزشمار عضویت.
 */

export interface AdminInstallerRow {
  id: string;
  userId: string;
  displayName: string;
  phone: string;
  fullName: string;
  nationalId: string;
  city: string;
  postalCode: string | null;
  residenceAddress: string | null;
  workHistory: string;
  specialties: string[];
  /** بیلد 013 — مشاغل ساختمانی + شاخص‌های اعتبار + روزشمار عضویت */
  mainTrade: string | null;
  secondaryTrades: string[];
  punctualityScore: number | null;
  satisfactionScore: number | null;
  qualityScore: number | null;
  trustScore: number;
  trustLabel: string;
  memberSinceText: string;
  memberSinceJalali: string;
  sheba: string | null;
  photoUrl: string | null;
  nationalCardUrl: string | null;
  status: string;
  contractSignedAt: string | null;
  verifiedByName: string | null;
  createdAt: string;
}

export async function GET() {
  await ensureSeed();
  const guard = await requireAdmin("installers.view");
  if (!guard.ok) return guard.response;

  const settings = await loadPlatformSettings();

  const profiles = await db.installerProfile.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { user: { select: { displayName: true, phone: true, createdAt: true } } },
  });

  const rows: AdminInstallerRow[] = profiles.map((profile) => {
    const rating = ratingForProfile(profile, settings);
    const membership = membershipFromCreatedAt(profile.user.createdAt);
    return {
      id: profile.id,
      userId: profile.userId,
      displayName: profile.user.displayName,
      phone: profile.user.phone,
      fullName: profile.fullName,
      nationalId: profile.nationalId,
      city: profile.city,
      postalCode: profile.postalCode,
      residenceAddress: profile.residenceAddress,
      workHistory: profile.workHistory,
      specialties: safeParseSpecialties(profile.specialties),
      mainTrade: profile.mainTrade,
      secondaryTrades: parseSecondaryTrades(profile.secondaryTrades),
      punctualityScore: profile.punctualityScore,
      satisfactionScore: profile.satisfactionScore,
      qualityScore: profile.qualityScore,
      trustScore: rating.score,
      trustLabel: rating.label,
      memberSinceText: membership.durationText,
      memberSinceJalali: membership.jalaliDate,
      sheba: profile.sheba,
      photoUrl: profile.photoUrl,
      nationalCardUrl: profile.nationalCardUrl,
      status: profile.status,
      contractSignedAt: profile.contractSignedAt?.toISOString() ?? null,
      verifiedByName: profile.verifiedByName,
      createdAt: profile.createdAt.toISOString(),
    };
  });

  return NextResponse.json({ ok: true, installers: rows });
}

function safeParseSpecialties(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}
