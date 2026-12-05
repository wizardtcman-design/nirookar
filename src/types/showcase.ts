/**
 * مدل‌های ویترین عمومی نصاب‌ها (گام ۴ بخش اول — 0.1.4 + بیلد 013).
 *
 * ⚠️ قانون ضد تبانی: در هیچ‌کدام از این مدل‌ها شماره تماس، آدرس یا کد ملی نصاب
 * وجود ندارد؛ شماره فقط پس از ثبت سفارش و پرداخت امانی باز می‌شود.
 */

/** روزشمار عضویت — بیلد 013 */
export interface MemberSinceData {
  /** تاریخ شمسی ثبت‌نام — «۱۲ مهر ۱۴۰۴» */
  jalaliDate: string;
  /** عبارت پویا — «⏳ عضو نیروکار از ۴۷ روز پیش» */
  durationText: string;
  /** تعداد روز کامل */
  totalDays: number;
}

/** کارت نصاب در جدول رقابت ستاره‌ای و لیست منتخب‌ها */
export interface ShowcaseInstallerCard {
  id: string;
  fullName: string;
  /** کلیدهای تخصص قدیمی (SPECIALTIES) — برای گارانتی دسته‌ای */
  specialties: string[];
  /** شغل اصلی از TRADES_REGISTRY — بیلد 013 */
  mainTrade: string | null;
  /** تا ۲ شغل فرعی — بیلد 013 */
  secondaryTrades: string[];
  /** ستاره محاسبه‌شده موتور رتبه‌بندی (۰ تا ۵) */
  rating: number;
  /** امتیاز نهایی اعتبار ۰ تا ۱۰۰ */
  trustScore: number;
  /** برچسب اعتبار — «عالی» و ... */
  trustLabel: string;
  /** سه شاخص اعتبار خام (null یعنی هنوز ثبت نشده) */
  punctualityScore: number | null;
  satisfactionScore: number | null;
  qualityScore: number | null;
  ratingCount: number;
  completedJobs: number;
  /** نشان طلایی «دارای ضمانت سفته در انبار» */
  collateralVerified: boolean;
  /** نام فروشگاه وابسته برای برچسب «نصاب منتخب ...» */
  affiliatedShopName: string | null;
  experienceYears: number | null;
  bio: string | null;
  /** روزشمار عضویت — بیلد 013 */
  memberSince: MemberSinceData;
}

export interface ShowcasePortfolioItemData {
  id: string;
  title: string;
  description: string;
  /** شغل مرتبط از TRADES_REGISTRY — بیلد 013 */
  tradeId: string | null;
  /** تصویر فشرده‌شده dataURL (≤۲۰۰KB) — null یعنی جای‌نگهدار نمایش داده شود */
  imageUrl: string | null;
  /** حجم نهایی تصویر (KB) */
  imageKb: number | null;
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
  /** بیلد ۰۱۸ — userId کاربر برای شروع گفتگوی چت امن (peerId) */
  userId: string;
  fullName: string;
  specialties: string[];
  mainTrade: string | null;
  secondaryTrades: string[];
  rating: number;
  trustScore: number;
  trustLabel: string;
  punctualityScore: number | null;
  satisfactionScore: number | null;
  qualityScore: number | null;
  /** روزشمار عضویت — بیلد 013 */
  memberSince: MemberSinceData;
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
  /** بیلد 017 — تاریخچه پرداخت‌های سندباکس مشتری */
  payments: {
    id: string;
    orderNumber: string;
    amount: number;
    kind: string;
    status: string;
    gateway: string;
    refId: string | null;
    cardMask: string | null;
    createdAt: string;
    capturedAt: string | null;
  }[];
  totalPaid: number;
  totalRefunded: number;
}
