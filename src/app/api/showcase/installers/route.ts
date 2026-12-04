import { NextResponse } from "next/server";
import {
  CITY_FALLBACK_LABEL,
  SHOWCASE_FILTER_CATEGORIES,
  sortShowcaseInstallers,
} from "@shared/installer-catalog";
import { isAvailableTradeKey } from "@shared/trades";
import { db } from "@/lib/db";
import { ensureSeed } from "@/server/seed";
import {
  loadPlatformSettings,
  membershipFromCreatedAt,
  parseSecondaryTrades,
  parseSpecialties,
  ratingForProfile,
} from "@/server/installer-view";
import type { ShowcaseInstallerCard } from "@/types/showcase";

/**
 * GET /api/showcase/installers?trade=KEY — ویترین عمومی نصاب‌ها.
 *
 * بیلد 013: فیلتر از رجیستری مشاغل ساختمانی (TRADES_REGISTRY) می‌آید؛
 * کلید مستقیم شغل (مثل curtain_installer) یا «all». ستاره هر نصاب با موتور
 * مشترک (calculateInstallerRating) از سه شاخص اعتبار و وزن‌های تنظیمات ادمین
 * محاسبه می‌شود و روزشمار عضویت از تاریخ ساخت حساب می‌آید.
 * جدول رقابت: فقط پرونده‌های ACTIVE نمایشی، مرتب بر اساس امتیاز و کار موفق.
 * پاسخ فاقد هر داده تماسی است (شماره/آدرس/کد ملی) — قانون ضد تبانی.
 * پارامتر قدیمی specialty برای سازگاری حفظ شده است.
 */
export async function GET(request: Request) {
  await ensureSeed();

  const { searchParams } = new URL(request.url);
  const trade = searchParams.get("trade")?.trim() ?? "";
  const legacySpecialty = searchParams.get("specialty")?.trim() ?? "";

  const settings = await loadPlatformSettings();

  // کلید شغل فعال یا «all» — کلید ناشناخته هم «همه» محسوب می‌شود تا ویترین خالی نشود
  const tradeFilter =
    trade && trade !== "all" && isAvailableTradeKey(trade) ? trade : null;
  const specialtyFilter = legacySpecialty && legacySpecialty !== "all" ? legacySpecialty : null;

  const profiles = await db.installerProfile.findMany({
    where: { status: "ACTIVE", isShowcase: true },
    orderBy: [{ rating: "desc" }, { completedJobs: "desc" }],
    include: { user: { select: { createdAt: true } } },
  });

  const cards: ShowcaseInstallerCard[] = [];

  for (const profile of profiles) {
    const specialties = parseSpecialties(profile.specialties);

    // فیلتر شغل اصلی یا شغل فرعی (فعال‌شدن شغل جدید بدون تغییر کد کار می‌کند)
    if (tradeFilter) {
      const secondary = parseSecondaryTrades(profile.secondaryTrades);
      const trades = [profile.mainTrade, ...secondary].filter(Boolean);
      if (!trades.includes(tradeFilter)) continue;
    }
    if (specialtyFilter && !specialties.includes(specialtyFilter)) continue;

    const rating = ratingForProfile(profile, settings);
    const membership = membershipFromCreatedAt(profile.user.createdAt);

    cards.push({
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
    });
  }

  return NextResponse.json({
    ok: true,
    cityLabel: CITY_FALLBACK_LABEL,
    filterCategories: SHOWCASE_FILTER_CATEGORIES,
    installers: sortShowcaseInstallers(cards),
  });
}
