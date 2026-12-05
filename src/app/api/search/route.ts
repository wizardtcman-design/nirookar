import { NextResponse } from "next/server";
import {
  buildEmptyQuerySuggestion,
  buildFuzzyMatchQuery,
  buildStrictMatchQuery,
} from "@shared/search-indexer";
import { isAvailableTradeKey } from "@shared/trades";
import { getShopCategoryLabel } from "@shared/shop-categories";
import { availabilityFor, availabilityLabel, sweepExpiredReservations } from "@/server/inventory";
import {
  buildPostAgeLabel,
  buildPostExcerpt,
  customerInitialFromName,
  parseCustomerPostPhotos,
  parseCustomerPostTags,
  getCustomerPostTagLabel,
} from "@shared/customer-posts";
import { db } from "@/lib/db";
import { ensureSeed } from "@/server/seed";
import { loadPlatformSettings, membershipFromCreatedAt, parseSecondaryTrades, ratingForProfile } from "@/server/installer-view";
import { getSessionUser } from "@/server/session";
import { logSearchQuery, type SearchLogRole } from "@/server/search-indexer";

/**
 * GET /api/search — موتور جستجوی متحد آگهی‌ها + نصاب‌ها + فروشگاه‌ها — بیلد 020.
 *
 * پارامترها:
 * - q: عبارت جستجو (اختیاری — خالی = حالت «برگزیده»)
 * - type: all | installers | shops | posts | blended (پیش‌فرض all)
 *   · all: سه گروه جدا (اگر includePost=true — پیش‌فرض)
 *   · blended: هر سه گروه با رتبه‌بندی ترکیبی از نرمال‌سازی bm25 × وزن تنظیمات
 * - includePost: پیش‌فرض true — false یعنی رفتار قدیمی بیلد ۰۱۹ (فقط نصاب/فروشگاه)
 * - categoryCode: اگر type=installers → کلید شغل؛ اگر type=shops/posts → کد دسته/تگ
 * - sort: relevance | rating | completedJobs | newest | collateral | budgetHigh
 * - page / pageSize (سقف pageSize از settings.search.maxPageSize)
 *
 * منطق FTS5: متن کوئری و ردیف‌های ایندکس هر دو با نرمال‌ساز مشترک فارسی
 * پردازش شده‌اند؛ MATCH تطابق پیشوندی با رتبه bm25. اگر تطابق سخت خالی بود و
 * settings.search.emptyQuerySuggestion روشن بود، تطابق نرم (OR) اجرا می‌شود.
 *
 * فرمول blending (دستور مالک، بخش ۳.۱): هر رتبه bm25 گروه به بازه ۰..۱ نرمال
 * می‌شود (بهترین = ۱) و در weight گروه از settings.search.blendingWeights ضرب
 * می‌شود؛ ترتیب هر سکشن با نمره نهایی.
 *
 * خروجی هرگز شامل داده تماسی نیست (قانون ضد زد و بند).
 */

const CACHE_HEADER_FEATURED = "public, max-age=60, stale-while-revalidate=600";
/** سقف خواندن ردیف‌های FTS برای هر کوئری — محافظ هزینه روی داده بزرگ */
const MAX_FTS_CANDIDATES = 200;
/** سقف هر گروه در حالت ترکیبی (all/blended) — دستور مالک: ۱۰ */
const COMBINED_GROUP_LIMIT = 10;

export type SearchSortId = "relevance" | "rating" | "completedJobs" | "newest" | "collateral" | "budgetHigh";
export type SearchTypeId = "all" | "installers" | "shops" | "posts" | "products" | "blended";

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

/** کارت آگهی مشتری در نتایج سرچ — دقیقاً طبق دستور مالک بخش ۳.۱ */
/** کارت محصول در نتایج سرچ — بیلد 022 (بازار باسلامی) + انبار 024 */
export interface SearchProductCard {
  id: string;
  title: string;
  price: number;
  comparePrice: number | null;
  /** درصد تخفیف نمایشی (از comparePrice یا تخفیف فعال محاسبه می‌شود — اینجا فقط comparePrice) */
  photoCover: string | null;
  /** بیلد 024 — وضعیت از helper مشترک هسته؛ فیلد قدیمی stock حذف شد */
  availability: {
    status: string;
    available: number | null;
    label: string;
  };
  purchasable: boolean;
  salesCount: number;
  /** شناسه فروشگاه = userId مالک — برای لینک ویترین */
  shopId: string;
  shopName: string;
  categoryCode: string;
  categoryTitle: string;
  isFeatured: boolean;
}

export interface SearchPostCard {
  id: string;
  title: string;
  /** توضیحات بریده‌شده ۸۰ کاراکتر */
  excerpt: string;
  tags: { type: "trade" | "shopCategory"; code: string; title: string }[];
  budget: number | null;
  city: string;
  photoCover: string | null;
  /** حرف اول نام مشتری — بدون داده تماسی */
  customerInitial: string;
  /** «۲ روز پیش» با ارقام فارسی */
  ageLabel: string;
}

export interface SearchApiResponse {
  ok: true;
  mode: "featured" | "search";
  type: SearchTypeId;
  installers: SearchInstallerCard[];
  shops: SearchShopCard[];
  posts: SearchPostCard[];
  /** بیلد 022 — محصولات (بازار باسلامی) */
  products: SearchProductCard[];
  totalInstallers: number;
  totalShops: number;
  totalPosts: number;
  totalProducts: number;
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
  const type = (["all", "installers", "shops", "posts", "products", "blended"] as const).includes(typeParam as SearchTypeId)
    ? (typeParam as SearchTypeId)
    : "all";
  const includePost = (searchParams.get("includePost") ?? "true").trim() !== "false";
  const categoryCode = (searchParams.get("categoryCode") ?? "").trim();
  const sortParam = (searchParams.get("sort") ?? "").trim();
  const page = safeInt(searchParams.get("page"), 1, 1, 1000);

  const settings = await loadPlatformSettings();
  const pageSize = safeInt(searchParams.get("pageSize"), 20, 1, settings.search.maxPageSize);

  const validSorts: SearchSortId[] = ["relevance", "rating", "completedJobs", "newest", "collateral", "budgetHigh"];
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

  const effectiveType: SearchTypeId = type === "posts" && !includePost ? "all" : type;
  const wantsPosts = effectiveType === "posts" || effectiveType === "blended" || (includePost && effectiveType === "all");
  const wantsProducts = effectiveType === "products" || effectiveType === "blended" || effectiveType === "all";
  const wantsInstallers = !["posts", "shops", "products"].includes(effectiveType);
  const wantsShops = !["posts", "installers", "products"].includes(effectiveType);
  const isCombined = effectiveType === "all" || effectiveType === "blended";
  /** سقف هر گروه — ترکیبی ۱۰، فیلترشده pageSize کامل */
  const groupLimit = isCombined ? Math.min(COMBINED_GROUP_LIMIT, pageSize) : pageSize;

  /* ─────────── حالت برگزیده (بدون کوئری) ─────────── */

  if (!q) {
    const featuredCount = settings.search.featuredCount;

    const installerProfiles = wantsInstallers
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
      sort === "budgetHigh" ? "rating" : sort,
    ).slice(0, Math.min(featuredCount, groupLimit));

    const shopProfiles = wantsShops
      ? await db.shopProfile.findMany({
          where: { status: "ACTIVE", ...(categoryCode && categoryCode !== "all" ? { categoryCode } : {}) },
          orderBy: { createdAt: "desc" },
          include: { user: { select: { id: true, createdAt: true } } },
        })
      : [];
    const totalShops = shopProfiles.length;
    const featuredShops = (await Promise.all(shopProfiles.slice(0, 50).map(buildShopCard))).slice(
      0,
      Math.min(featuredCount, groupLimit),
    );

    /* آگهی‌های برگزیده — تازه‌ترین OPEN مطابق فیلتر تگ/شغل (بیلد 020) */
    const postRows = wantsPosts ? await loadFeaturedPostRows(categoryCode, featuredCount) : [];
    const totalPosts = wantsPosts
      ? await db.customerPost.count({
          where: { status: "OPEN", ...(categoryCode && categoryCode !== "all" ? { tags: { contains: `"${categoryCode}"` } } : {}) },
        })
      : 0;

    /* بیلد 022 — محصولات برگزیده: ویژه‌ها + پرفروش‌ها (بدون کوئری) */
    const featuredProducts = wantsProducts
      ? await loadFeaturedProducts(categoryCode, featuredCount)
      : [];
    const totalProducts = wantsProducts
      ? await db.product.count({
          where: productVisibilityWhere(categoryCode),
        })
      : 0;

    const response: SearchApiResponse = {
      ok: true,
      mode: "featured",
      type: effectiveType,
      installers: featuredInstallers,
      shops: featuredShops,
      posts: postRows.map((row) => buildPostCard(row)),
      products: featuredProducts,
      totalInstallers,
      totalShops,
      totalPosts,
      totalProducts,
      page: 1,
      pageSize: featuredCount,
      cityLabel: settings.cities[0] ?? "شهر شما",
      sort,
    };

    return NextResponse.json(response, { headers: { "Cache-Control": CACHE_HEADER_FEATURED } });
  }

  /* ─────────── حالت جستجو ─────────── */

  const matchStrict = buildStrictMatchQuery(q);
  const isBlended = effectiveType === "blended";

  let installers: SearchInstallerCard[] = [];
  let shops: SearchShopCard[] = [];
  let posts: SearchPostCard[] = [];
  let products: SearchProductCard[] = [];
  let suggestion: string | undefined;
  let fuzzyFallback = false;
  let installerRankMap = new Map<string, number>();
  let shopRankMap = new Map<string, number>();
  let postRankMap = new Map<string, number>();
  let productRankMap = new Map<string, number>();

  if (matchStrict) {
    if (wantsInstallers) {
      const matches = (await db.$queryRawUnsafe<Array<{ installerId: string; rank: number }>>(
        `SELECT installerId, bm25(installer_search) AS rank FROM installer_search WHERE installer_search MATCH ? ORDER BY rank LIMIT ${MAX_FTS_CANDIDATES}`,
        matchStrict,
      )) ?? [];
      installerRankMap = new Map(matches.map((row) => [row.installerId, row.rank]));
      const ids = matches.map((row) => row.installerId);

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

        installers = sortInstallerCards(cards, sort === "budgetHigh" ? "relevance" : sort, installerRankMap);
      }
    }

    if (wantsShops) {
      const matches = (await db.$queryRawUnsafe<Array<{ shopId: string; rank: number }>>(
        `SELECT shopId, bm25(shop_search) AS rank FROM shop_search WHERE shop_search MATCH ? ORDER BY rank LIMIT ${MAX_FTS_CANDIDATES}`,
        matchStrict,
      )) ?? [];
      shopRankMap = new Map(matches.map((row) => [row.shopId, row.rank]));
      const ids = matches.map((row) => row.shopId);

      if (ids.length > 0) {
        const profiles = await db.shopProfile.findMany({
          where: { id: { in: ids }, status: "ACTIVE" },
          include: { user: { select: { id: true, createdAt: true } } },
        });
        const cards = await Promise.all(profiles.map(buildShopCard));
        shops = sortShopCards(
          cards.filter((card) => !categoryCode || card.categoryCode === categoryCode),
          sort === "budgetHigh" ? "relevance" : sort,
          shopRankMap,
        );
      }
    }

    if (wantsPosts) {
      const matches = (await db.$queryRawUnsafe<Array<{ postId: string; rank: number }>>(
        `SELECT postId, bm25(customer_post_search) AS rank FROM customer_post_search WHERE customer_post_search MATCH ? ORDER BY rank LIMIT ${MAX_FTS_CANDIDATES}`,
        matchStrict,
      )) ?? [];
      postRankMap = new Map(matches.map((row) => [row.postId, row.rank]));
      const ids = matches.map((row) => row.postId);
      if (ids.length > 0) {
        posts = await loadPostCardsByIds(ids, postRankMap, categoryCode, sort === "budgetHigh" ? "budgetHigh" : "relevance", groupLimit);
      }
    }

    if (wantsProducts) {
      const matches = (await db.$queryRawUnsafe<Array<{ productId: string; rank: number }>>(
        `SELECT productId, bm25(product_search) AS rank FROM product_search WHERE product_search MATCH ? ORDER BY rank LIMIT ${MAX_FTS_CANDIDATES}`,
        matchStrict,
      )) ?? [];
      productRankMap = new Map(matches.map((row) => [row.productId, row.rank]));
      const ids = matches.map((row) => row.productId);
      if (ids.length > 0) {
        products = await loadProductCardsByIds(ids, productRankMap, categoryCode, groupLimit);
      }
    }
  }

  // ── تطابق نرم برای پیشنهاد «شاید منظورتان این بود؟» (دستور مالک، بخش ۳.۲)
  if (installers.length === 0 && shops.length === 0 && posts.length === 0 && products.length === 0 && settings.search.emptyQuerySuggestion) {
    const fuzzy = buildFuzzyMatchQuery(q);
    if (fuzzy && fuzzy !== matchStrict) {
      fuzzyFallback = true;
      const matchedTexts: string[] = [];
      if (wantsInstallers) {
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
          installerRankMap = new Map(ids.map((row) => [row.installerId, row.rank]));
          installers = sortInstallerCards(
            profiles.map((profile) => buildInstallerCard(profile, settings)).filter((card) =>
              matchesCategoryForInstaller(card, categoryCode),
            ),
            sort === "budgetHigh" ? "relevance" : sort,
            installerRankMap,
          );
        }
      }
      if (wantsShops) {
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
            include: { user: { select: { id: true, createdAt: true } } },
          });
          shopRankMap = new Map(shopIds.map((row) => [row.shopId, row.rank]));
          const cards = await Promise.all(profiles.map(buildShopCard));
          shops = sortShopCards(
            cards.filter((card) => !categoryCode || card.categoryCode === categoryCode),
            sort === "budgetHigh" ? "relevance" : sort,
            shopRankMap,
          );
        }
      }
      if (wantsPosts) {
        const postIds = (await db.$queryRawUnsafe<Array<{ postId: string; rank: number }>>(
          `SELECT postId, bm25(customer_post_search) AS rank FROM customer_post_search WHERE customer_post_search MATCH ? ORDER BY rank LIMIT ${MAX_FTS_CANDIDATES}`,
          fuzzy,
        )) ?? [];
        if (postIds.length > 0) {
          postRankMap = new Map(postIds.map((row) => [row.postId, row.rank]));
          posts = await loadPostCardsByIds(
            postIds.map((row) => row.postId),
            postRankMap,
            categoryCode,
            sort === "budgetHigh" ? "budgetHigh" : "relevance",
            groupLimit,
          );
          const postTextRows = (await db.$queryRawUnsafe<Array<{ title: string; description: string }>>(
            `SELECT title, description FROM customer_post_search WHERE customer_post_search MATCH ? ORDER BY bm25(customer_post_search) LIMIT 12`,
            fuzzy,
          )) ?? [];
          for (const row of postTextRows) {
            matchedTexts.push(row.title, row.description);
          }
        }
      }
      if (wantsProducts) {
        const productIds = (await db.$queryRawUnsafe<Array<{ productId: string; rank: number }>>(
          `SELECT productId, bm25(product_search) AS rank FROM product_search WHERE product_search MATCH ? ORDER BY rank LIMIT ${MAX_FTS_CANDIDATES}`,
          fuzzy,
        )) ?? [];
        if (productIds.length > 0) {
          productRankMap = new Map(productIds.map((row) => [row.productId, row.rank]));
          products = await loadProductCardsByIds(
            productIds.map((row) => row.productId),
            productRankMap,
            categoryCode,
            groupLimit,
          );
          const productTextRows = (await db.$queryRawUnsafe<Array<{ title: string; description: string }>>(
            `SELECT title, description FROM product_search WHERE product_search MATCH ? ORDER BY bm25(product_search) LIMIT 12`,
            fuzzy,
          )) ?? [];
          for (const row of productTextRows) {
            matchedTexts.push(row.title, row.description);
          }
        }
      }
      suggestion = buildEmptyQuerySuggestion(q, matchedTexts) ?? undefined;
    }
  }

  /* ── رتبه‌بندی ترکیبی (blended) — نرمال‌سازی bm25 × وزن تنظیمات (بیلد 020) ── */
  if (isBlended) {
    const weights = settings.search.blendingWeights;
    applyBlendedOrder(installers, installerRankMap, weights.installers);
    applyBlendedOrder(shops, shopRankMap, weights.shops);
    applyBlendedOrder(posts, postRankMap, weights.posts);
    applyBlendedOrder(products, productRankMap, weights.products);
  }

  // صفحه‌بندی در سمت سرور — در حالت ترکیبی سقف هر گروه از قبل اعمال شده
  const pagedInstallers = installers.slice((page - 1) * groupLimit, (page - 1) * groupLimit + groupLimit);
  const pagedShops = shops.slice((page - 1) * groupLimit, (page - 1) * groupLimit + groupLimit);
  const pagedPosts = posts.slice((page - 1) * groupLimit, (page - 1) * groupLimit + groupLimit);
  const pagedProducts = products.slice((page - 1) * groupLimit, (page - 1) * groupLimit + groupLimit);

  const totalResults = installers.length + shops.length + posts.length + products.length;

  // ثبت در لاگ جستجو — فقط برای کوئری واقعی (نه featured)
  void logSearchQuery({
    userId: session?.id ?? null,
    role: logRole,
    query: q,
    type: effectiveType,
    resultCount: totalResults,
  });

  const response: SearchApiResponse = {
    ok: true,
    mode: "search",
    type: effectiveType,
    installers: pagedInstallers,
    shops: pagedShops,
    posts: pagedPosts,
    products: pagedProducts,
    totalInstallers: installers.length,
    totalShops: shops.length,
    totalPosts: posts.length,
    totalProducts: products.length,
    page,
    pageSize: groupLimit,
    cityLabel: settings.cities[0] ?? "شهر شما",
    sort,
    ...(suggestion && fuzzyFallback ? { suggestion } : {}),
  };

  return NextResponse.json(response);
}

/* ─────────── آگهی‌ها — خواندن و کارت ─────────── */

type PostRowWithCustomer = {
  id: string;
  title: string;
  description: string;
  tags: string;
  budget: number | null;
  photos: string;
  city: string;
  createdAt: Date;
  customer: { displayName: string } | null;
};

function buildPostCard(row: PostRowWithCustomer): SearchPostCard {
  const tags = parseCustomerPostTags(row.tags);
  const photos = parseCustomerPostPhotos(row.photos);
  return {
    id: row.id,
    title: row.title,
    excerpt: buildPostExcerpt(row.description),
    tags: tags.map((tag) => ({ type: tag.type, code: tag.code, title: getCustomerPostTagLabel(tag) })),
    budget: row.budget ?? null,
    city: row.city,
    photoCover: photos[0] ?? null,
    customerInitial: customerInitialFromName(row.customer?.displayName),
    ageLabel: buildPostAgeLabel(row.createdAt),
  };
}

/* ─────────── محصولات — بیلد 022 (بازار باسلامی) ─────────── */

/** شرط دیده‌شدن محصول در ویترین عمومی — فعال + بدون حذف + فروشگاه ACTIVE */
function productVisibilityWhere(categoryCode: string) {
  return {
    isActive: true,
    deletedAt: null,
    shop: { role: "shop", deletedAt: null, shopProfile: { status: "ACTIVE" } },
    ...(categoryCode && categoryCode !== "all" ? { categoryCode } : {}),
  } as const;
}

/** محصولات برگزیده حالت بدون کوئری — ویژه‌ها اول سپس پرفروش‌ها */
async function loadFeaturedProducts(categoryCode: string, limit: number): Promise<SearchProductCard[]> {
  const settings = await loadPlatformSettings();
  await sweepExpiredReservations();
  const rows = await db.product.findMany({
    where: productVisibilityWhere(categoryCode),
    orderBy: [{ isFeatured: "desc" }, { salesCount: "desc" }, { createdAt: "desc" }],
    take: Math.min(Math.max(limit, 10), 20),
    include: {
      shop: {
        select: { id: true, shopProfile: { select: { shopName: true, inventoryEnabled: true } } },
      },
      inventoryItem: { select: { onHand: true, reserved: true, lowStockThreshold: true } },
    },
  });
  return rows.map((row) => buildProductCard(row, settings));
}

/** ساخت کارت محصول از شناسه‌های رتبه‌دار FTS */
async function loadProductCardsByIds(
  ids: string[],
  rankMap: Map<string, number>,
  categoryCode: string,
  limit: number,
): Promise<SearchProductCard[]> {
  const settings = await loadPlatformSettings();
  await sweepExpiredReservations();
  const rows = await db.product.findMany({
    where: { id: { in: ids }, ...productVisibilityWhere(categoryCode) },
    include: {
      shop: {
        select: { id: true, shopProfile: { select: { shopName: true, inventoryEnabled: true } } },
      },
      inventoryItem: { select: { onHand: true, reserved: true, lowStockThreshold: true } },
    },
  });
  const cards = rows.map((row) => buildProductCard(row, settings));
  cards.sort((a, b) => (rankMap.get(a.id) ?? 0) - (rankMap.get(b.id) ?? 0));
  return cards.slice(0, limit);
}

type ProductRowWithShop = {
  id: string;
  title: string;
  price: number;
  comparePrice: number | null;
  photos: string;
  salesCount: number;
  categoryCode: string;
  isFeatured: boolean;
  trackStock: boolean;
  inventoryItem: { onHand: number; reserved: number; lowStockThreshold: number | null } | null;
  shop: {
    id: string;
    shopProfile: { shopName: string; inventoryEnabled: boolean } | null;
  } | null;
};

function buildProductCard(row: ProductRowWithShop, settings: Awaited<ReturnType<typeof loadPlatformSettings>>): SearchProductCard {
  let photos: string[] = [];
  try {
    const parsed = JSON.parse(row.photos) as unknown;
    if (Array.isArray(parsed)) photos = parsed.map(String).filter(Boolean);
  } catch {
    photos = [];
  }
  /* بیلد 024 — وضعیت از helper مشترک؛ هرگز onHand خام عمومی نمی‌آید */
  const availability = availabilityFor(
    {
      trackStock: row.trackStock,
      shopInventoryEnabled: row.shop?.shopProfile?.inventoryEnabled ?? false,
      onHand: row.inventoryItem?.onHand,
      reserved: row.inventoryItem?.reserved,
      lowStockThreshold: row.inventoryItem?.lowStockThreshold,
    },
    settings,
  );
  return {
    id: row.id,
    title: row.title,
    price: row.price,
    comparePrice: row.comparePrice,
    photoCover: photos[0] ?? null,
    availability: {
      status: availability.status,
      available: availability.available ?? null,
      label: availabilityLabel(availability, settings),
    },
    purchasable: availability.status !== "OUT_OF_STOCK",
    salesCount: row.salesCount,
    shopId: row.shop?.id ?? "",
    shopName: row.shop?.shopProfile?.shopName ?? "فروشگاه نیروکار",
    categoryCode: row.categoryCode,
    categoryTitle: getShopCategoryLabel(row.categoryCode),
    isFeatured: row.isFeatured,
  };
}

/** آگهی‌های برگزیده حالت بدون کوئری — تازه‌ترین OPEN مطابق فیلتر تگ */
async function loadFeaturedPostRows(
  categoryCode: string,
  limit: number,
): Promise<PostRowWithCustomer[]> {
  return db.customerPost.findMany({
    where: {
      status: "OPEN",
      ...(categoryCode && categoryCode !== "all" ? { tags: { contains: `"${categoryCode}"` } } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: Math.min(limit, 20),
    include: { customer: { select: { displayName: true } } },
  }).catch(() => [] as PostRowWithCustomer[]);
}

/** ساخت کارت آگهی از شناسه‌های رتبه‌دار FTS — حفظ ترتیب bm25 یا بودجه */
async function loadPostCardsByIds(
  ids: string[],
  rankMap: Map<string, number>,
  categoryCode: string,
  order: "relevance" | "budgetHigh",
  limit: number,
): Promise<SearchPostCard[]> {
  const rows = await db.customerPost.findMany({
    where: { id: { in: ids }, status: "OPEN" },
    include: { customer: { select: { displayName: true } } },
  });

  const cards = rows
    .filter((row) => {
      /* فیلتر تگ: اگر categoryCode یک شغل/دسته است، آگهی باید همان تگ را داشته باشد */
      if (!categoryCode || categoryCode === "all") return true;
      const tags = parseCustomerPostTags(row.tags);
      return tags.some((tag) => tag.code === categoryCode);
    })
    .map((row) => buildPostCard(row));

  if (order === "budgetHigh") {
    cards.sort((a, b) => (b.budget ?? 0) - (a.budget ?? 0));
  } else {
    cards.sort((a, b) => (rankMap.get(a.id) ?? 0) - (rankMap.get(b.id) ?? 0));
  }
  return cards.slice(0, limit);
}

/**
 * مرتب‌سازی ترکیبی: نرمال‌سازی رتبه bm25 گروه به بازه ۰..۱ (بهترین=۱) × وزن —
 * دستور مالک: «هر نرمال‌شده بین ۰ تا ۱، ضرب در weight.relevance[type]، جمع و sort».
 */
function applyBlendedOrder<T extends { id: string }>(
  cards: T[],
  rankMap: Map<string, number>,
  weight: number,
): void {
  if (cards.length === 0) return;
  const ranks = cards.map((card) => rankMap.get(card.id) ?? Number.MAX_SAFE_INTEGER);
  const min = Math.min(...ranks);
  const max = Math.max(...ranks);
  const span = max - min;
  const scoreById = new Map<string, number>();
  cards.forEach((card, index) => {
    const normalized = span > 0 ? 1 - (ranks[index] - min) / span : 1;
    scoreById.set(card.id, normalized * weight);
  });
  cards.sort((a, b) => (scoreById.get(b.id) ?? 0) - (scoreById.get(a.id) ?? 0));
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
  user: { id?: string; createdAt: Date };
};

async function buildShopCard(profile: ShopProfileWithRelations): Promise<SearchShopCard> {
  // تعداد نصاب‌های وابسته — همان قاعده پنل فروشگاه (نام فروشگاه روی پرونده نصاب)
  const affiliatedInstallersCount = await db.installerProfile.count({
    where: { affiliatedShopName: profile.shopName, status: "ACTIVE" },
  });

  const productCount = await db.product.count({
    where: { shopId: profile.user.id ?? "", isActive: true, deletedAt: null },
  }).catch(() => 0);

  return {
    id: profile.id,
    name: profile.shopName,
    categoryCode: profile.categoryCode,
    categoryTitle: getShopCategoryLabel(profile.categoryCode),
    description: profile.bio ?? "",
    logoUrl: profile.logoUrl,
    membershipDays: membershipFromCreatedAt(profile.user.createdAt).totalDays,
    affiliatedInstallersCount,
    productCount,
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
