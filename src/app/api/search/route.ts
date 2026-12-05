import { NextResponse } from "next/server";
import {
  buildEmptyQuerySuggestion,
  buildFuzzyMatchQuery,
  buildStrictMatchQuery,
} from "@shared/search-indexer";
import { isAvailableTradeKey } from "@shared/trades";
import { getShopCategoryLabel } from "@shared/shop-categories";
import { db } from "@/lib/db";
import { ensureSeed } from "@/server/seed";
import { loadPlatformSettings, membershipFromCreatedAt, parseSecondaryTrades, ratingForProfile } from "@/server/installer-view";
import { getSessionUser } from "@/server/session";
import { logSearchQuery, type SearchLogRole } from "@/server/search-indexer";

/**
 * GET /api/search — موتور جستجوی متحد نصاب‌ها و فروشگاه‌ها — بیلد ۰۱۹.
 *
 * پارامترها:
 * - q: عبارت جستجو (اختیاری — خالی = حالت «برگزیده»)
 * - type: all | installers | shops (پیش‌فرض all)
 * - categoryCode: اگر type=installers → کلید شغل از TRADES_REGISTRY؛
 *   اگر type=shops → کد دسته از SHOP_CATEGORIES_REGISTRY
 * - sort: relevance | rating | completedJobs | newest | collateral
 *   (پیش‌فرض: relevance اگر q باشد وگرنه rating)
 * - page / pageSize (سقف pageSize از settings.search.maxPageSize)
 *
 * منطق FTS5: متن کوئری و ردیف‌های ایندکس هر دو با نرمال‌ساز مشترک فارسی
 * پردازش شده‌اند؛ MATCH تطابق پیشوندی با رتبه bm25. اگر تطابق سخت خالی بود و
 * settings.search.emptyQuerySuggestion روشن بود، تطابق نرم (OR) اجرا می‌شود و
 * پیشنهاد «شاید منظورتان این بود؟» برمی‌گردد.
 *
 * خروجی هرگز شامل داده تماسی نیست (قانون ضد زد و بند)؛ شماره و آدرس فقط پس
 * از ثبت سفارش/پرداخت امانی باز می‌شود.
 */

const CACHE_HEADER_FEATURED = "public, max-age=60, stale-while-revalidate=600";
/** سقف خواندن ردیف‌های FTS برای هر کوئری — محافظ هزینه روی داده بزرگ */
const MAX_FTS_CANDIDATES = 200;

export type SearchSortId = "relevance" | "rating" | "completedJobs" | "newest" | "collateral";

export interface SearchInstallerCard {
  id: string;
  name: string;
  mainTrade: string | null;
  secondaryTrades: string[];
  rating: number;
  ratingCount: number;
  completedJobs: number;
  collateralVerified: boolean;
  affiliatedShopName: string | null;
  membershipDays: number;
  portfolioCoverUrl: string | null;
}

export interface SearchShopCard {
  id: string;
  name: string;
  categoryCode: string;
  categoryTitle: string;
  description: string;
  logoUrl: string | null;
  membershipDays: number;
  affiliatedInstallersCount: number;
  /** بیلد ۰۲۰ — ویترین محصولات؛ این بیلد همیشه صفر است (صادقانه) */
  productCount: number;
}

export interface SearchApiResponse {
  ok: true;
  mode: "featured" | "search";
  installers: SearchInstallerCard[];
  shops: SearchShopCard[];
  totalInstallers: number;
  totalShops: number;
  page: number;
  pageSize: number;
  cityLabel: string;
  /** پیشنهاد «شاید منظورتان این بود؟» — فقط وقتی تطابق سخت خالی بود */
  suggestion?: string;
  sort: SearchSortId;
}

function safeInt(value: string | null, fallback: number, min: number, max: number): number {
  // پارامتر غایب یا خالی → مقدار پیش‌فرض (توجه: Number("") === 0 و finite است)
  if (value === null || value.trim() === "") return fallback;
  const parsed = Math.round(Number(value));
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export async function GET(request: Request) {
  await ensureSeed();

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim();
  const typeParam = (searchParams.get("type") ?? "all").trim();
  const type = ["all", "installers", "shops"].includes(typeParam) ? typeParam : "all";
  const categoryCode = (searchParams.get("categoryCode") ?? "").trim();
  const sortParam = (searchParams.get("sort") ?? "").trim();
  const page = safeInt(searchParams.get("page"), 1, 1, 1000);

  const settings = await loadPlatformSettings();
  const pageSize = safeInt(searchParams.get("pageSize"), 20, 1, settings.search.maxPageSize);

  const validSorts: SearchSortId[] = ["relevance", "rating", "completedJobs", "newest", "collateral"];
  const sort: SearchSortId = validSorts.includes(sortParam as SearchSortId)
    ? (sortParam as SearchSortId)
    : q
      ? "relevance"
      : "rating";

  const session = await getSessionUser();
  const roleUpper = session ? String(session.role).toUpperCase() : "GUEST";
  const logRole: SearchLogRole =
    roleUpper === "CUSTOMER" || roleUpper === "SHOP" || roleUpper === "INSTALLER"
      ? (roleUpper as SearchLogRole)
      : roleUpper === "GUEST"
        ? "GUEST"
        : "ADMIN";

  /* ─────────── حالت برگزیده (بدون کوئری) ─────────── */

  if (!q) {
    const featuredCount = settings.search.featuredCount;
    const includeInstallers = type === "all" || type === "installers";
    const includeShops = type === "all" || type === "shops";

    // بیلد ۰۱۹ — در حالت برگزیده هم فیلتر دسته/شغل چیپ‌ها اعمال می‌شود
    const installerProfiles = includeInstallers
      ? (await db.installerProfile.findMany({
          where: { status: "ACTIVE" },
          orderBy: [{ rating: "desc" }, { completedJobs: "desc" }],
          include: {
            user: { select: { createdAt: true } },
            portfolioItems: { orderBy: { sortOrder: "asc" }, take: 1, select: { imageUrl: true } },
          },
        }))
          .map((profile) => buildInstallerCard(profile, settings))
          .filter((card) => matchesCategoryForInstaller(card, categoryCode))
      : [];
    const totalInstallers = installerProfiles.length;
    const featuredInstallers = sortInstallerCards(
      installerProfiles.slice(0, Math.max(featuredCount, 10)),
      sort,
    ).slice(0, featuredCount);

    const shopProfiles = includeShops
      ? await db.shopProfile.findMany({
          where: { status: "ACTIVE", ...(categoryCode && categoryCode !== "all" ? { categoryCode } : {}) },
          orderBy: { createdAt: "desc" },
          include: { user: { select: { createdAt: true } } },
        })
      : [];
    const totalShops = shopProfiles.length;
    const featuredShops = (await Promise.all(shopProfiles.slice(0, 50).map(buildShopCard))).slice(0, featuredCount);

    const response: SearchApiResponse = {
      ok: true,
      mode: "featured",
      installers: featuredInstallers,
      shops: featuredShops,
      totalInstallers,
      totalShops,
      page: 1,
      pageSize: featuredCount,
      cityLabel: settings.cities[0] ?? "شهر شما",
      sort,
    };

    return NextResponse.json(response, { headers: { "Cache-Control": CACHE_HEADER_FEATURED } });
  }

  /* ─────────── حالت جستجو ─────────── */

  const matchStrict = buildStrictMatchQuery(q);
  const includeInstallers = type === "all" || type === "installers";
  const includeShops = type === "all" || type === "shops";

  let installers: SearchInstallerCard[] = [];
  let shops: SearchShopCard[] = [];
  let suggestion: string | undefined;
  let fuzzyFallback = false;

  if (matchStrict) {
    if (includeInstallers) {
      const matches = (await db.$queryRawUnsafe<Array<{ installerId: string; rank: number }>>(
        `SELECT installerId, bm25(installer_search) AS rank FROM installer_search WHERE installer_search MATCH ? ORDER BY rank LIMIT ${MAX_FTS_CANDIDATES}`,
        matchStrict,
      )) ?? [];
      const ids = matches.map((row) => row.installerId);
      const rankMap = new Map(matches.map((row) => [row.installerId, row.rank]));

      if (ids.length > 0) {
        const profiles = await db.installerProfile.findMany({
          where: { id: { in: ids }, status: "ACTIVE" },
          include: {
            user: { select: { createdAt: true } },
            portfolioItems: { orderBy: { sortOrder: "asc" }, take: 1, select: { imageUrl: true } },
          },
        });

        const cards = profiles
          .map((profile) => buildInstallerCard(profile, settings))
          .filter((card) => matchesCategoryForInstaller(card, categoryCode));

        installers = sortInstallerCards(cards, sort, rankMap);
      }
    }

    if (includeShops) {
      const matches = (await db.$queryRawUnsafe<Array<{ shopId: string; rank: number }>>(
        `SELECT shopId, bm25(shop_search) AS rank FROM shop_search WHERE shop_search MATCH ? ORDER BY rank LIMIT ${MAX_FTS_CANDIDATES}`,
        matchStrict,
      )) ?? [];
      const ids = matches.map((row) => row.shopId);
      const rankMap = new Map(matches.map((row) => [row.shopId, row.rank]));

      if (ids.length > 0) {
        const profiles = await db.shopProfile.findMany({
          where: { id: { in: ids }, status: "ACTIVE" },
          include: { user: { select: { createdAt: true } } },
        });
        const cards = await Promise.all(profiles.map(buildShopCard));
        shops = sortShopCards(
          cards.filter((card) => !categoryCode || card.categoryCode === categoryCode),
          sort,
          rankMap,
        );
      }
    }
  }

  // ── تطابق نرم برای پیشنهاد «شاید منظورتان این بود؟» (دستور مالک، بخش ۳.۲)
  if (installers.length === 0 && shops.length === 0 && settings.search.emptyQuerySuggestion) {
    const fuzzy = buildFuzzyMatchQuery(q);
    if (fuzzy && fuzzy !== matchStrict) {
      fuzzyFallback = true;
      const matchedTexts: string[] = [];
      if (includeInstallers) {
        const textRows = (await db.$queryRawUnsafe<Array<{
          name: string;
          tradeTitles: string;
          bio: string;
          affiliatedShopName: string;
        }>>(
          `SELECT name, tradeTitles, bio, affiliatedShopName FROM installer_search WHERE installer_search MATCH ? ORDER BY bm25(installer_search) LIMIT 12`,
          fuzzy,
        )) ?? [];
        for (const row of textRows) {
          matchedTexts.push(row.name, row.tradeTitles, row.bio, row.affiliatedShopName);
        }
        const ids = (await db.$queryRawUnsafe<Array<{ installerId: string; rank: number }>>(
          `SELECT installerId, bm25(installer_search) AS rank FROM installer_search WHERE installer_search MATCH ? ORDER BY rank LIMIT ${MAX_FTS_CANDIDATES}`,
          fuzzy,
        )) ?? [];
        if (ids.length > 0) {
          const profiles = await db.installerProfile.findMany({
            where: {
              id: { in: ids.map((row) => row.installerId) },
              status: "ACTIVE",
            },
            include: {
              user: { select: { createdAt: true } },
              portfolioItems: { orderBy: { sortOrder: "asc" }, take: 1, select: { imageUrl: true } },
            },
          });
          const rankMap = new Map(ids.map((row) => [row.installerId, row.rank]));
          installers = sortInstallerCards(
            profiles.map((profile) => buildInstallerCard(profile, settings)).filter((card) =>
              matchesCategoryForInstaller(card, categoryCode),
            ),
            sort,
            rankMap,
          );
        }
      }
      if (includeShops) {
        const shopTextRows = (await db.$queryRawUnsafe<Array<{ name: string; categoryTitle: string; description: string }>>(
          `SELECT name, categoryTitle, description FROM shop_search WHERE shop_search MATCH ? ORDER BY bm25(shop_search) LIMIT 12`,
          fuzzy,
        )) ?? [];
        for (const row of shopTextRows) {
          matchedTexts.push(row.name, row.categoryTitle, row.description);
        }
        const shopIds = (await db.$queryRawUnsafe<Array<{ shopId: string; rank: number }>>(
          `SELECT shopId, bm25(shop_search) AS rank FROM shop_search WHERE shop_search MATCH ? ORDER BY rank LIMIT ${MAX_FTS_CANDIDATES}`,
          fuzzy,
        )) ?? [];
        if (shopIds.length > 0) {
          const profiles = await db.shopProfile.findMany({
            where: { id: { in: shopIds.map((row) => row.shopId) }, status: "ACTIVE" },
            include: { user: { select: { createdAt: true } } },
          });
          const rankMap = new Map(shopIds.map((row) => [row.shopId, row.rank]));
          const cards = await Promise.all(profiles.map(buildShopCard));
          shops = sortShopCards(
            cards.filter((card) => !categoryCode || card.categoryCode === categoryCode),
            sort,
            rankMap,
          );
        }
      }
      suggestion = buildEmptyQuerySuggestion(q, matchedTexts) ?? undefined;
    }
  }

  // صفحه‌بندی در سمت سرور
  const pagedInstallers = installers.slice((page - 1) * pageSize, (page - 1) * pageSize + pageSize);
  const pagedShops = shops.slice((page - 1) * pageSize, (page - 1) * pageSize + pageSize);

  const totalResults = installers.length + shops.length;

  // ثبت در لاگ جستجو — فقط برای کوئری واقعی (نه featured)
  void logSearchQuery({
    userId: session?.id ?? null,
    role: logRole,
    query: q,
    type,
    resultCount: totalResults,
  });

  const response: SearchApiResponse = {
    ok: true,
    mode: "search",
    installers: pagedInstallers,
    shops: pagedShops,
    totalInstallers: installers.length,
    totalShops: shops.length,
    page,
    pageSize,
    cityLabel: settings.cities[0] ?? "شهر شما",
    sort,
    ...(suggestion && fuzzyFallback ? { suggestion } : {}),
  };

  return NextResponse.json(response);
}

/* ─────────── سازندگان کارت‌ها و مرتب‌سازی ─────────── */

type InstallerProfileWithRelations = {
  id: string;
  fullName: string;
  mainTrade: string | null;
  secondaryTrades: string | null;
  rating: number | null;
  ratingCount: number | null;
  completedJobs: number | null;
  collateralVerified: boolean;
  affiliatedShopName: string | null;
  punctualityScore: number | null;
  satisfactionScore: number | null;
  qualityScore: number | null;
  user: { createdAt: Date };
  portfolioItems: { imageUrl: string | null }[];
};

function buildInstallerCard(
  profile: InstallerProfileWithRelations,
  settings: Awaited<ReturnType<typeof loadPlatformSettings>>,
): SearchInstallerCard {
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
}

type ShopProfileWithRelations = {
  id: string;
  shopName: string;
  categoryCode: string;
  bio: string | null;
  logoUrl: string | null;
  user: { createdAt: Date };
};

async function buildShopCard(profile: ShopProfileWithRelations): Promise<SearchShopCard> {
  // تعداد نصاب‌های وابسته — همان قاعده پنل فروشگاه (نام فروشگاه روی پرونده نصاب)
  const affiliatedInstallersCount = await db.installerProfile.count({
    where: { affiliatedShopName: profile.shopName, status: "ACTIVE" },
  });

  return {
    id: profile.id,
    name: profile.shopName,
    categoryCode: profile.categoryCode,
    categoryTitle: getShopCategoryLabel(profile.categoryCode),
    description: profile.bio ?? "",
    logoUrl: profile.logoUrl,
    membershipDays: membershipFromCreatedAt(profile.user.createdAt).totalDays,
    affiliatedInstallersCount,
    productCount: 0, // بیلد ۰۲۰ — ویترین محصولات؛ این بیلد صادقانه صفر
  };
}

/** فیلتر دسته برای نصاب: شغل اصلی یا شغل فرعی باید برابر کلید باشد */
function matchesCategoryForInstaller(card: SearchInstallerCard, tradeCode: string): boolean {
  if (!tradeCode || tradeCode === "all") return true;
  if (!isAvailableTradeKey(tradeCode)) return true; // کلید ناشناخته → فیلتر اعمال نمی‌شود تا ویترین خالی نشود
  return card.mainTrade === tradeCode || card.secondaryTrades.includes(tradeCode);
}

function sortInstallerCards(
  cards: SearchInstallerCard[],
  sort: SearchSortId,
  rankMap?: Map<string, number>,
): SearchInstallerCard[] {
  const sorted = [...cards];
  switch (sort) {
    case "rating":
      sorted.sort((a, b) => b.rating - a.rating || b.completedJobs - a.completedJobs);
      break;
    case "completedJobs":
      sorted.sort((a, b) => b.completedJobs - a.completedJobs || b.rating - a.rating);
      break;
    case "newest":
      // جدیدترین عضویت — روزشمار کمتر یعنی جدیدتر
      sorted.sort((a, b) => a.membershipDays - b.membershipDays);
      break;
    case "collateral":
      sorted.sort((a, b) => Number(b.collateralVerified) - Number(a.collateralVerified) || b.rating - a.rating);
      break;
    case "relevance":
    default:
      if (rankMap && rankMap.size > 0) {
        sorted.sort((a, b) => (rankMap.get(a.id) ?? 0) - (rankMap.get(b.id) ?? 0));
      } else {
        sorted.sort((a, b) => b.rating - a.rating || b.completedJobs - a.completedJobs);
      }
      break;
  }
  return sorted;
}

function sortShopCards(
  cards: SearchShopCard[],
  sort: SearchSortId,
  rankMap?: Map<string, number>,
): SearchShopCard[] {
  const sorted = [...cards];
  switch (sort) {
    case "newest":
      sorted.sort((a, b) => a.membershipDays - b.membershipDays);
      break;
    case "rating":
    case "collateral":
      // فروشگاه در این بیلد ستاره اختصاصی ندارد — ترتیب با تعداد نصاب وابسته
      sorted.sort((a, b) => b.affiliatedInstallersCount - a.affiliatedInstallersCount);
      break;
    case "relevance":
    default:
      if (rankMap && rankMap.size > 0) {
        sorted.sort((a, b) => (rankMap.get(a.id) ?? 0) - (rankMap.get(b.id) ?? 0));
      } else {
        sorted.sort((a, b) => b.affiliatedInstallersCount - a.affiliatedInstallersCount);
      }
      break;
  }
  return sorted;
}
