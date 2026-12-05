import { NextResponse } from "next/server";
import { CITY_FALLBACK_LABEL } from "@shared/installer-catalog";
import { db } from "@/lib/db";
import { ensureSeed } from "@/server/seed";
import {
  loadPlatformSettings,
  membershipFromCreatedAt,
  parseSecondaryTrades,
  parseSpecialties,
  ratingForProfile,
} from "@/server/installer-view";
import type { ShowcaseInstallerProfile } from "@/types/showcase";

/**
 * GET /api/showcase/installers/[id] — پروفایل عمومی نصاب.
 *
 * شامل بیوگرافی، سابقه، شغل اصلی/فرعی از رجیستری مشاغل، سه شاخص اعتبار با
 * ستاره محاسبه‌شده موتور مشترک، روزشمار عضویت، گالری نمونه‌کار (تصاویر
 * فشرده ۲۰۰KB)، نظرات و گارانتی نصب (خوانده‌شده از تنظیمات پویا ادمین).
 * ⚠️ شماره تماس و آدرس هرگز در پاسخ نیست — قفل ضد تبانی: فقط پس از ثبت
 * سفارش و پرداخت امانی باز می‌شود.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  await ensureSeed();

  const { id } = await context.params;

  const profile = await db.installerProfile.findUnique({
    where: { id },
    include: {
      user: { select: { createdAt: true } },
      portfolioItems: { orderBy: { sortOrder: "asc" } },
      reviews: { orderBy: { createdAt: "desc" } },
    },
  });

  if (!profile || profile.status !== "ACTIVE" || !profile.isShowcase) {
    return NextResponse.json({ ok: false, error: "پروفایل نصاب یافت نشد." }, { status: 404 });
  }

  const settings = await loadPlatformSettings();
  const specialties = parseSpecialties(profile.specialties);
  const rating = ratingForProfile(profile, settings);
  const membership = membershipFromCreatedAt(profile.user.createdAt);

  // گارانتی نصب — پویا از تنظیمات ادمین: حداکثر مدت بین دسته‌های تخصصی این نصاب
  let warrantyMonths: number | null = null;
  const warrantyEnabled = settings.warrantyEnabled;
  if (warrantyEnabled && settings.warrantyCategories.length > 0) {
    const matched = settings.warrantyCategories
      .filter((category) => specialties.includes(category.categoryKey) && category.months > 0)
      .map((category) => category.months);
    if (matched.length > 0) {
      warrantyMonths = Math.max(...matched);
    }
  }

  const body: ShowcaseInstallerProfile = {
    id: profile.id,
    /** بیلد ۰۱۸ — userId برای شروع گفتگو (peerId چت امن) */
    userId: profile.userId,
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
    memberSince: {
      jalaliDate: membership.jalaliDate,
      durationText: membership.durationText,
      totalDays: membership.totalDays,
    },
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
      tradeId: item.tradeId,
      imageUrl: item.imageUrl,
      imageKb: item.imageKb,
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
