/**
 * مدل‌های آگهی مشتری — بیلد 020.
 *
 * ⚠️ قانون ضد تبانی: هیچ مدل آگهی داده تماسی (شماره/آدرس/کد ملی) ندارد —
 * ارتباط با «گفتگو با مشتری» فقط از چت امن بیلد ۰۱۸.
 */

export type CustomerPostStatus = "OPEN" | "CLOSED" | "FULFILLED";

export const CUSTOMER_POST_STATUS_FA: Readonly<Record<CustomerPostStatus, string>> = {
  OPEN: "فعال",
  CLOSED: "بسته‌شده",
  FULFILLED: "انجام‌شده",
};

/** کارت آگهی — هم‌ساخت وب و موبایل (از سرور) */
export interface CustomerPostCard {
  id: string;
  title: string;
  excerpt: string;
  tags: { type: "trade" | "shopCategory"; code: string; title: string }[];
  budget: number | null;
  budgetLabel: string;
  city: string;
  neighborhood: string | null;
  photoCover: string | null;
  customerInitial: string;
  ageLabel: string;
  status: CustomerPostStatus;
  createdAt: string;
}

/** پاسخ GET /api/customer-posts */
export interface CustomerPostsListResponse {
  ok: true;
  posts: CustomerPostCard[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

/** پاسخ GET /api/customer-posts/[id] */
export interface CustomerPostDetailResponse {
  ok: true;
  post: CustomerPostCard;
  description: string;
  photos: string[];
  isOwner: boolean;
}

/** فرم ثبت/ویرایش آگهی — ارسال به POST/PATCH */
export interface CustomerPostFormPayload {
  title: string;
  description: string;
  tags: { type: "trade" | "shopCategory"; code: string }[];
  budget: number | null;
  city: string;
  neighborhood: string | null;
  photos: string[];
}

/** یک بنر اسلایدشو — خروجی GET /api/banners */
export interface BannerCard {
  id: string;
  title: string;
  subtitle: string | null;
  imageUrl: string;
  linkType: "EXTERNAL" | "SHOP" | "INSTALLER" | "POST" | "NONE";
  linkTarget: string | null;
}

/** پاسخ GET /api/banners */
export interface BannersResponse {
  ok: true;
  banners: BannerCard[];
}

/** پاسخ GET /api/customer/home — همه داده خانه مشتری با یک درخواست */
export interface CustomerHomeResponse {
  ok: true;
  greeting: { name: string };
  banners: BannerCard[];
  chipTrades: { key: string; label: string; emoji: string }[];
  featuredInstallers: {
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
  }[];
  featuredShops: {
    id: string;
    name: string;
    categoryCode: string;
    categoryTitle: string;
    description: string;
    logoUrl: string | null;
    membershipDays: number;
    affiliatedInstallersCount: number;
  }[];
  vanetbarCard: boolean;
  recentPosts: CustomerPostCard[];
  config: {
    showBanners: boolean;
    showVanetbar: boolean;
    showFeaturedInstallers: boolean;
    showFeaturedShops: boolean;
    showRecentPosts: boolean;
    featuredCount: number;
  };
  cityLabel: string;
}
