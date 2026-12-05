/**
 * مدل‌های صفحه «کشف و جستجو» مشتری — بیلد ۰۱۹ + گسترش سرچ یکپارچه سه‌ستونی بیلد 020.
 *
 * ⚠️ قانون ضد تبانی: هیچ مدل جستجو داده تماسی (شماره/آدرس/کد ملی) ندارد —
 * تماس فقط پس از ثبت سفارش و پرداخت امانی باز می‌شود.
 */

export type SearchTypeId = "all" | "installers" | "shops" | "posts" | "blended";

export type SearchSortId =
  | "relevance"
  | "rating"
  | "completedJobs"
  | "newest"
  | "collateral"
  | "budgetHigh";

export const SEARCH_SORT_OPTIONS: readonly { value: SearchSortId; label: string }[] = [
  { value: "relevance", label: "مرتبط‌ترین" },
  { value: "newest", label: "جدیدترین" },
  { value: "rating", label: "پرامتیازترین" },
  { value: "completedJobs", label: "پرکارترین" },
  { value: "budgetHigh", label: "بودجه بالاتر" },
];

/** کارت نصاب در نتایج جستجو — سبک‌تر از ویترین کامل */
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

/** کارت فروشگاه در نتایج جستجو */
export interface SearchShopCard {
  id: string;
  name: string;
  categoryCode: string;
  categoryTitle: string;
  description: string;
  logoUrl: string | null;
  membershipDays: number;
  affiliatedInstallersCount: number;
  /** بیلد ۰۲۰ — ویترین محصولات؛ این بیلد همیشه ۰ است (صادقانه) */
  productCount: number;
}

/** کارت آگهی مشتری در نتایج سرچ — دقیقاً طبق دستور مالک بخش ۳.۱ (بیلد 020) */
export interface SearchPostCard {
  id: string;
  title: string;
  excerpt: string;
  tags: { type: "trade" | "shopCategory"; code: string; title: string }[];
  budget: number | null;
  city: string;
  photoCover: string | null;
  customerInitial: string;
  ageLabel: string;
}

export interface SearchApiResponse {
  ok: true;
  mode: "featured" | "search";
  type: SearchTypeId;
  installers: SearchInstallerCard[];
  shops: SearchShopCard[];
  posts: SearchPostCard[];
  totalInstallers: number;
  totalShops: number;
  totalPosts: number;
  page: number;
  pageSize: number;
  cityLabel: string;
  suggestion?: string;
  sort: SearchSortId;
}

/** پاسخ /api/search/recommendations — پیشنهاد فروشگاه مکمل هر شغل */
export interface SearchRecommendationsResponse {
  ok: true;
  tradeCode: string | null;
  categoryCode: string | null;
  complementCategories: {
    code: string;
    title: string;
    icon: string;
    description: string;
    realShopCount: number;
  }[];
  shops: {
    id: string;
    name: string;
    categoryCode: string;
    categoryTitle: string;
    logoUrl: string | null;
    description: string;
    membershipDays: number;
  }[];
  installers: {
    id: string;
    name: string;
    mainTrade: string | null;
    rating: number;
    completedJobs: number;
    collateralVerified: boolean;
    membershipDays: number;
  }[];
  hint: string;
}

/** پروفایل عمومی فروشگاه (نسخه سبک) — بیلد ۰۱۹ */
export interface ShopPublicProfile {
  id: string;
  /** بیلد ۰۱۹ — userId کاربر برای شروع گفتگوی چت امن (peerId) */
  userId: string;
  name: string;
  bio: string;
  logoUrl: string | null;
  categoryCode: string;
  categoryTitle: string;
  membershipDays: number;
  membershipDurationText: string;
  memberSinceJalali: string;
  installersCount: number;
  affiliatedInstallers: {
    id: string;
    name: string;
    mainTrade: string | null;
    mainTradeLabel: string | null;
    secondaryTrades: string[];
    rating: number;
    trustLabel: string;
    completedJobs: number;
    collateralVerified: boolean;
    membershipDays: number;
  }[];
}

export interface ShopPublicProfileResponse {
  ok: true;
  shop: ShopPublicProfile;
  relatedShops: {
    id: string;
    name: string;
    categoryCode: string;
    categoryTitle: string;
    logoUrl: string | null;
  }[];
  /** بیلد ۰۲۰ — بخش محصولات؛ این بیلد فقط بنر صادقانه نمایش می‌دهد */
  upcomingProducts: boolean;
}
