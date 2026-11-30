import { NextResponse } from "next/server";
import {
  CITY_FALLBACK_LABEL,
  DECOR_SERVICE_CATEGORIES,
  sortShowcaseInstallers,
} from "@shared/installer-catalog";
import { db } from "@/lib/db";
import { ensureSeed } from "@/server/seed";
import type { ShowcaseInstallerCard } from "@/types/showcase";

/**
 * GET /api/showcase/installers?specialty=KEY — ویترین عمومی نصاب‌ها.
 *
 * جدول رقابت ستاره‌ای: فقط پرونده‌های ACTIVE نمایشی، مرتب بر اساس امتیاز و
 * سپس تعداد کار موفق. پاسخ فاقد هر داده تماسی است (شماره/آدرس/کد ملی) —
 * قانون ضد تبانی. فیلتر اختیاری: کلید تخصص مستقیم (مثل punch_curtain) یا
 * کلید دسته‌بندی صفحه خانه (مثل curtain که به چند تخصص ترجمه می‌شود).
 */
export async function GET(request: Request) {
  await ensureSeed();

  const { searchParams } = new URL(request.url);
  const specialty = searchParams.get("specialty")?.trim() ?? "";

  // کلید دسته‌بندی → مجموعه کلیدهای تخصص آن دسته (از هسته مشترک)
  const category = DECOR_SERVICE_CATEGORIES.find((entry) => entry.key === specialty);
  const filterKeys =
    specialty && specialty !== "all"
      ? new Set<string>(category ? category.specialtyKeys : [specialty])
      : null;

  const profiles = await db.installerProfile.findMany({
    where: { status: "ACTIVE", isShowcase: true },
    orderBy: [{ rating: "desc" }, { completedJobs: "desc" }],
  });

  const cards: ShowcaseInstallerCard[] = [];

  for (const profile of profiles) {
    let specialties: string[] = [];
    try {
      const parsed: unknown = JSON.parse(profile.specialties);
      if (Array.isArray(parsed)) specialties = parsed.map(String);
    } catch {
      specialties = [];
    }

    // فیلتر: کلید تخصص مستقیم یا کلیدهای تخصصِ دسته‌بندی انتخاب‌شده
    if (filterKeys && !specialties.some((key) => filterKeys.has(key))) {
      continue;
    }

    cards.push({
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
    });
  }

  return NextResponse.json({
    ok: true,
    cityLabel: CITY_FALLBACK_LABEL,
    installers: sortShowcaseInstallers(cards),
  });
}
