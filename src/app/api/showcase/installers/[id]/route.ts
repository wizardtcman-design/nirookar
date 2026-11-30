import { NextResponse } from "next/server";
import { CITY_FALLBACK_LABEL } from "@shared/installer-catalog";
import type { PlatformSettings } from "@shared/platform-settings";
import { db } from "@/lib/db";
import { ensureSeed } from "@/server/seed";
import type { ShowcaseInstallerProfile } from "@/types/showcase";

/**
 * GET /api/showcase/installers/[id] — پروفایل عمومی نصاب.
 *
 * شامل بیوگرافی، سابقه، تخصص‌ها، نمونه‌کارها، نظرات و گارانتی نصب (خوانده‌شده
 * از تنظیمات پویا ادمین). ⚠️ شماره تماس و آدرس هرگز در پاسخ نیست — قفل ضد
 * تبانی: فقط پس از ثبت سفارش و پرداخت امانی باز می‌شود.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  await ensureSeed();

  const { id } = await context.params;

  const profile = await db.installerProfile.findUnique({
    where: { id },
    include: {
      portfolioItems: { orderBy: { sortOrder: "asc" } },
      reviews: { orderBy: { createdAt: "desc" } },
    },
  });

  if (!profile || profile.status !== "ACTIVE" || !profile.isShowcase) {
    return NextResponse.json({ ok: false, error: "پروفایل نصاب یافت نشد." }, { status: 404 });
  }

  let specialties: string[] = [];
  try {
    const parsed: unknown = JSON.parse(profile.specialties);
    if (Array.isArray(parsed)) specialties = parsed.map(String);
  } catch {
    specialties = [];
  }

  // گارانتی نصب — پویا از تنظیمات ادمین: حداکثر مدت بین دسته‌های تخصصی این نصاب
  const settingsRow = await db.platformSettings.findUnique({ where: { id: "singleton" } });
  const settings: PlatformSettings | null = settingsRow
    ? ((await import("@shared/platform-settings")).sanitizePlatformSettings(
        JSON.parse(settingsRow.dataJson) as Partial<PlatformSettings>,
      ) as PlatformSettings)
    : null;

  let warrantyMonths: number | null = null;
  const warrantyEnabled = settings?.warrantyEnabled ?? false;
  if (warrantyEnabled && settings && settings.warrantyCategories.length > 0) {
    const matched = settings.warrantyCategories
      .filter((category) => specialties.includes(category.categoryKey) && category.months > 0)
      .map((category) => category.months);
    if (matched.length > 0) {
      warrantyMonths = Math.max(...matched);
    }
  }

  const body: ShowcaseInstallerProfile = {
    id: profile.id,
    fullName: profile.fullName,
    specialties,
    rating: profile.rating ?? 0,
    ratingCount: profile.ratingCount ?? 0,
    completedJobs: profile.completedJobs ?? 0,
    collateralVerified: profile.collateralVerified,
    affiliatedShopName: profile.affiliatedShopName,
    experienceYears: profile.experienceYears,
    bio: profile.bio,
    workHistory: profile.workHistory,
    portfolio: profile.portfolioItems.map((item) => ({
      id: item.id,
      title: item.title,
      description: item.description,
    })),
    reviews: profile.reviews.map((review) => ({
      id: review.id,
      authorName: review.authorName,
      rating: review.rating,
      text: review.text,
    })),
    warrantyEnabled,
    warrantyMonths,
    cityLabel: CITY_FALLBACK_LABEL,
  };

  return NextResponse.json({ ok: true, profile: body });
}
