import { NextResponse } from "next/server";
import { AVAILABLE_TRADES } from "@shared/trades";
import { db } from "@/lib/db";
import { ensureSeed } from "@/server/seed";
import { getSessionUser } from "@/server/session";
import { loadPlatformSettings, membershipFromCreatedAt, parseSecondaryTrades, ratingForProfile } from "@/server/installer-view";
import { serializeCustomerPostCard, type CustomerPostCard } from "@/server/customer-posts";
import { getShopCategoryLabel } from "@shared/shop-categories";

/**
 * GET /api/customer/home — خانه Rich مشتری با «یک درخواست» — بیلد 020
 * (دستور مالک، بخش ۴.۲).
 *
 * خروجی: { banners[], chipTrades[], featuredInstallers[], featuredShops[],
 *          vanetbarCard, recentPosts[], greeting: { name }, config }
 * همه اعداد/سکشن‌ها از PlatformSettings.customerHome (صفر هاردکد):
 *   showBanners / showVanetbar / showFeaturedInstallers / showFeaturedShops /
 *   showRecentPosts / featuredCount
 * هر سکشن خاموش → آرایه خالی یا false — سکشن در UI مخفی می‌شود (نه placeholder خالی).
 * قانون ضد زد و بند: هیچ داده تماسی در این خروجی نیست.
 */

const CACHE_HEADER = "private, max-age=30";

export async function GET() {
  await ensureSeed();
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای دیدن خانه باید وارد شوید." }, { status: 401 });
  }

  const settings = await loadPlatformSettings();
  const home = settings.customerHome;
  const featuredCount = home.featuredCount;

  const now = Date.now();
  const banners = home.showBanners
    ? settings.banners
        .filter((banner) => {
          if (!banner.isActive) return false;
          if (banner.startDate && Number.isFinite(Date.parse(banner.startDate)) && Date.parse(banner.startDate) > now) return false;
          if (banner.endDate && Number.isFinite(Date.parse(banner.endDate)) && Date.parse(banner.endDate) < now) return false;
          return true;
        })
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .slice(0, 6)
        .map((banner) => ({
          id: banner.id,
          title: banner.title,
          subtitle: banner.subtitle,
          imageUrl: banner.imageUrl,
          linkType: banner.linkType,
          linkTarget: banner.linkTarget,
        }))
    : [];

  /* چیپ‌های دسته‌بندی — فقط شغل‌های فعال رجیستری مشترک (صفر هاردکد) */
  const chipTrades = AVAILABLE_TRADES.map((trade) => ({
    key: trade.key,
    label: trade.label,
    emoji: trade.emoji,
  }));

  /* برترین نصاب‌ها — بیشترین امتیاز/نصب موفق */
  const installerProfiles = home.showFeaturedInstallers
    ? await db.installerProfile.findMany({
        where: { status: "ACTIVE" },
        orderBy: [{ rating: "desc" }, { completedJobs: "desc" }],
        take: Math.max(featuredCount, 10),
        include: {
          user: { select: { createdAt: true } },
          portfolioItems: { orderBy: { sortOrder: "asc" }, take: 1, select: { imageUrl: true } },
        },
      })
    : [];

  const featuredInstallers = installerProfiles.slice(0, featuredCount).map((profile) => {
    const rating = ratingForProfile(profile, settings);
    return {
      id: profile.id,
      name: profile.fullName,
      mainTrade: profile.mainTrade,
      secondaryTrades: parseSecondaryTrades(profile.secondaryTrades),
      rating: rating.stars,
      ratingCount: profile.ratingCount ?? 0,
      completedJobs: profile.completedJobs ?? 0,
      collateralVerified: profile.collateralVerified,
      affiliatedShopName: profile.affiliatedShopName,
      membershipDays: membershipFromCreatedAt(profile.user.createdAt).totalDays,
      portfolioCoverUrl: profile.portfolioItems[0]?.imageUrl ?? null,
    };
  });

  /* فروشگاه‌های منتخب — تازه‌ترین پرونده‌های فعال */
  const shopRows = home.showFeaturedShops
    ? await db.shopProfile.findMany({
        where: { status: "ACTIVE" },
        orderBy: { createdAt: "desc" },
        take: featuredCount,
        include: { user: { select: { createdAt: true } } },
      })
    : [];

  const featuredShops = await Promise.all(
    shopRows.map(async (profile) => ({
      id: profile.id,
      name: profile.shopName,
      categoryCode: profile.categoryCode,
      categoryTitle: getShopCategoryLabel(profile.categoryCode),
      description: profile.bio ?? "",
      logoUrl: profile.logoUrl,
      membershipDays: membershipFromCreatedAt(profile.user.createdAt).totalDays,
      affiliatedInstallersCount: await db.installerProfile.count({
        where: { affiliatedShopName: profile.shopName, status: "ACTIVE" },
      }),
    })),
  );

  /* تازه‌ترین آگهی‌های مشتریان — ۴ کارت + «مشاهده همه» (بیلد 020) */
  const postRows = home.showRecentPosts
    ? await db.customerPost.findMany({
        where: { status: "OPEN" },
        orderBy: { createdAt: "desc" },
        take: 4,
        include: { customer: { select: { displayName: true } } },
      })
    : [];
  const recentPosts: CustomerPostCard[] = postRows.map((row) => serializeCustomerPostCard(row as never));

  return NextResponse.json(
    {
      ok: true,
      greeting: { name: session.displayName },
      banners,
      chipTrades,
      featuredInstallers,
      featuredShops,
      /* کارت وانت بار — همگرادی دو تنظیم (خانه مشتری + کشف) */
      vanetbarCard: home.showVanetbar && settings.search.showVanetbarCard,
      recentPosts,
      config: { ...home },
      cityLabel: settings.cities[0] ?? "شهر شما",
    },
    { headers: { "Cache-Control": CACHE_HEADER } },
  );
}
