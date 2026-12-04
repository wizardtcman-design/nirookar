import { NextResponse } from "next/server";
import type { PlatformSettings } from "@shared/platform-settings";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { getSessionUser } from "@/server/session";
import { loadPlatformSettings, membershipFromCreatedAt, parseSecondaryTrades, parseSpecialties, ratingForProfile } from "@/server/installer-view";
import type { ShowcaseInstallerCard } from "@/types/showcase";

/**
 * API نصاب‌های منتخب مشتری (Bookmark) — گام ۴ بخش اول.
 *
 * GET  : لیست نصاب‌های منتخب مشتری لاگین‌شده (کارت ویترین بدون داده تماسی)
 * POST : toggle — افزودن/حذف با { installerProfileId } → { favorited: boolean }
 *
 * فقط نقش مشتری؛ هر نقش دیگر ۴۰۳ می‌گیرد.
 */

const FORBIDDEN_MESSAGE = "نصاب‌های منتخب فقط برای حساب‌های مشتری فعال است.";

function toCard(
  profile: {
    id: string;
    fullName: string;
    specialties: string;
    bio: string | null;
    experienceYears: number | null;
    rating: number | null;
    ratingCount: number | null;
    completedJobs: number | null;
    collateralVerified: boolean;
    affiliatedShopName: string | null;
    mainTrade: string | null;
    secondaryTrades: string | null;
    punctualityScore: number | null;
    satisfactionScore: number | null;
    qualityScore: number | null;
  },
  userCreatedAt: Date,
  settings: PlatformSettings,
): ShowcaseInstallerCard {
  const specialties = parseSpecialties(profile.specialties);
  const rating = ratingForProfile(profile, settings);
  const membership = membershipFromCreatedAt(userCreatedAt);

  return {
    id: profile.id,
    fullName: profile.fullName,
    specialties,
    mainTrade: profile.mainTrade,
    secondaryTrades: parseSecondaryTrades(profile.secondaryTrades),
    punctualityScore: profile.punctualityScore,
    satisfactionScore: profile.satisfactionScore,
    qualityScore: profile.qualityScore,
    rating: rating.stars,
    trustScore: rating.score,
    trustLabel: rating.label,
    ratingCount: profile.ratingCount ?? 0,
    completedJobs: profile.completedJobs ?? 0,
    collateralVerified: profile.collateralVerified,
    affiliatedShopName: profile.affiliatedShopName,
    experienceYears: profile.experienceYears,
    bio: profile.bio,
    memberSince: {
      jalaliDate: membership.jalaliDate,
      durationText: membership.durationText,
      totalDays: membership.totalDays,
    },
  };
}

async function requireCustomer() {
  const session = await getSessionUser();
  if (!session) {
    return {
      error: NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 }),
    } as const;
  }
  if (session.role !== "customer") {
    return {
      error: NextResponse.json({ ok: false, error: FORBIDDEN_MESSAGE }, { status: 403 }),
    } as const;
  }
  return { session } as const;
}

export async function GET() {
  const guard = await requireCustomer();
  if ("error" in guard) return guard.error;

  const settings = await loadPlatformSettings();

  const favorites = await db.favoriteInstaller.findMany({
    where: { userId: guard.session.id },
    include: { installerProfile: { include: { user: { select: { createdAt: true } } } } },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({
    ok: true,
    favorites: favorites
      .filter((favorite) => favorite.installerProfile.status === "ACTIVE")
      .map((favorite) =>
        toCard(favorite.installerProfile, favorite.installerProfile.user.createdAt, settings),
      ),
  });
}

export async function POST(request: Request) {
  const guard = await requireCustomer();
  if ("error" in guard) return guard.error;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const installerProfileId = typeof body.installerProfileId === "string" ? body.installerProfileId : "";
  if (!installerProfileId) {
    return NextResponse.json({ ok: false, error: "شناسه نصاب ارسال نشده است." }, { status: 400 });
  }

  const installer = await db.installerProfile.findUnique({ where: { id: installerProfileId } });
  if (!installer || installer.status !== "ACTIVE" || !installer.isShowcase) {
    return NextResponse.json({ ok: false, error: "پروفایل نصاب یافت نشد." }, { status: 404 });
  }

  const existing = await db.favoriteInstaller.findUnique({
    where: { userId_installerProfileId: { userId: guard.session.id, installerProfileId } },
  });

  if (existing) {
    await db.favoriteInstaller.delete({ where: { id: existing.id } });
    await writeAudit({
      actorId: guard.session.id,
      actorName: guard.session.displayName,
      actorRole: guard.session.role,
      action: "FAVORITE_INSTALLER_REMOVED",
      entityType: "InstallerProfile",
      entityId: installerProfileId,
    });
    return NextResponse.json({ ok: true, favorited: false });
  }

  await db.favoriteInstaller.create({
    data: { userId: guard.session.id, installerProfileId },
  });
  await writeAudit({
    actorId: guard.session.id,
    actorName: guard.session.displayName,
    actorRole: guard.session.role,
    action: "FAVORITE_INSTALLER_ADDED",
    entityType: "InstallerProfile",
    entityId: installerProfileId,
  });

  return NextResponse.json({ ok: true, favorited: true });
}
