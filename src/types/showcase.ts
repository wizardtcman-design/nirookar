/**
 * مدل‌های ویترین عمومی نصاب‌ها (گام ۴ بخش اول — 0.1.4).
 *
 * ⚠️ قانون ضد تبانی: در هیچ‌کدام از این مدل‌ها شماره تماس، آدرس یا کد ملی نصاب
 * وجود ندارد؛ شماره فقط پس از ثبت سفارش و پرداخت امانی باز می‌شود.
 */

/** کارت نصاب در جدول رقابت ستاره‌ای و لیست منتخب‌ها */
export interface ShowcaseInstallerCard {
  id: string;
  fullName: string;
  /** کلیدهای تخصص (SPECIALTIES) */
  specialties: string[];
  rating: number;
  ratingCount: number;
  completedJobs: number;
  /** نشان طلایی «دارای ضمانت سفته در انبار» */
  collateralVerified: boolean;
  /** نام فروشگاه وابسته برای برچسب «نصاب منتخب ...» */
  affiliatedShopName: string | null;
  experienceYears: number | null;
  bio: string | null;
}

export interface ShowcasePortfolioItemData {
  id: string;
  title: string;
  description: string;
}

export interface ShowcaseReviewData {
  id: string;
  authorName: string;
  rating: number;
  text: string;
}

/** پروفایل عمومی کامل نصاب (مودال/صفحه پروفایل) */
export interface ShowcaseInstallerProfile {
  id: string;
  fullName: string;
  specialties: string[];
  rating: number;
  ratingCount: number;
  completedJobs: number;
  collateralVerified: boolean;
  affiliatedShopName: string | null;
  experienceYears: number | null;
  bio: string | null;
  workHistory: string;
  portfolio: ShowcasePortfolioItemData[];
  reviews: ShowcaseReviewData[];
  /** گارانتی نصب — خوانده‌شده از تنظیمات ادمین برای دسته‌های این نصاب */
  warrantyEnabled: boolean;
  warrantyMonths: number | null;
  /** برچسب پویای شهر — هرگز شهر خاصی هاردکد نمی‌شود */
  cityLabel: string;
}

/** پاسخ کیف پول و اعتبار اقساطی مشتری — پویا از تنظیمات ادمین */
export interface CustomerWalletData {
  balance: number;
  bnpl: {
    enabled: boolean;
    installments: number;
    label: string;
    approved: boolean;
  };
}
