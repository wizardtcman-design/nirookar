/**
 * مدل‌های صفحه «کشف و جستجو» مشتری — بیلد ۰۱۹.
 *
 * ⚠️ قانون ضد تبانی: هیچ مدل جستجو داده تماسی (شماره/آدرس/کد ملی) ندارد —
 * تماس فقط پس از ثبت سفارش و پرداخت امانی باز می‌شود.
 */

export type SearchTypeId = "all" | "installers" | "shops";

export type SearchSortId = "relevance" | "rating" | "completedJobs" | "newest" | "collateral";

export const SEARCH_SORT_OPTIONS: readonly { value: SearchSortId; label: string }[] = [
  { value: "relevance", label: "پیشنهاد نیروکار" },
  { value: "rating", label: "بالاترین امتیاز" },
  { value: "completedJobs", label: "بیشترین نصب موفق" },
  { value: "newest", label: "جدیدترین" },
  { value: "collateral", label: "دارای نشان ضمانت" },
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
