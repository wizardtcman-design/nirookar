/**
 * ویترین نصاب‌ها و فروشگاه‌های دکوراسیون — منبع مشترک وب و موبایل (نسخه 0.1.4).
 *
 * گام ۴ بخش اول — دستور مالک:
 * ۱) داده‌های پایه (Seed) نصاب‌های نمونه با تخصص‌های واقعی دکوراسیون، امتیاز
 *    ستاره‌ای، تعداد کار موفق، نشان «تأیید قرارداد و سفته حضوری» و نام فروشگاه
 *    وابسته + نمونه‌کار و نظرات.
 * ۲) دسته‌بندی‌های فیلتر صفحه خانه (نوار دسته‌بندی خدمات).
 * ۳) بنر شرایط ویژه مشتری — کاملاً پویا از تنظیمات ادمین (بدون هیچ عدد هاردکد).
 *
 * ⚠️ قانون شهر: نام شهر هرگز روی شهر خاصی هاردکد نمی‌شود؛ در UI از
 *    CITY_FALLBACK_LABEL («شهر شما») استفاده می‌شود یا شهر واقعی کاربر/تنظیمات.
 *
 * ⚠️ قانون ضد تبانی (Anti-Collusion): در داده‌های ویترین هیچ شماره تماس و
 *    آدرسی وجود ندارد؛ شماره نصاب فقط پس از ثبت سفارش و پرداخت امانی باز می‌شود
 *    (متن قفل: COLLUSION_LOCK_MESSAGE).
 */

import type { WarrantyCategoryConfig } from "./platform-settings";

/* ─────────── ثابت‌های نمایشی مشترک ─────────── */

/** برچسب پویای شهر — جای هر نام هاردکدشده شهر می‌نشیند */
export const CITY_FALLBACK_LABEL = "شهر شما";

/** متن قفل ضد تبانی در پروفایل عمومی نصاب — وب و موبایل یکی */
export const COLLUSION_LOCK_MESSAGE =
  "شماره تماس نصاب جهت حفظ امنیت و گارانتی کار، پس از ثبت سفارش و پرداخت امانی باز می‌شود";

/** برچسب نشان طلایی ضمانت سفته */
export const COLLATERAL_BADGE_LABEL = "دارای ضمانت سفته در انبار";

/** برچسب پیشوند نصاب وابسته به فروشگاه */
export const AFFILIATED_BADGE_PREFIX = "نصاب منتخب";

/* ─────────── دسته‌بندی‌های فیلتر صفحه خانه ─────────── */

export interface DecorServiceCategory {
  key: string;
  label: string;
  /** کلیدهای تخصص مرتبط (از SPECIALTIES) که این دسته را می‌سازند */
  specialtyKeys: readonly string[];
}

/** نوار دسته‌بندی خدمات صفحه خانه — «همه خدمات» همیشه اول است */
export const DECOR_SERVICE_CATEGORIES: readonly DecorServiceCategory[] = [
  { key: "all", label: "همه خدمات", specialtyKeys: [] },
  { key: "curtain", label: "پرده پانچ", specialtyKeys: ["punch_curtain"] },
  { key: "knauf_ceiling", label: "کناف و تایل سقفی", specialtyKeys: ["knauf", "ceiling_tile"] },
  { key: "marble_thermo", label: "ماربل‌شیت و ترمووال", specialtyKeys: ["marble_sheet", "thermowall"] },
  { key: "mdf_cabinet", label: "ام‌دی‌اف و کابینت", specialtyKeys: ["cabinet", "wall_closet"] },
  { key: "electric", label: "برق و تأسیسات", specialtyKeys: ["lighting", "steam_sauna"] },
] as const;

/* ─────────── مدل داده ویترین (بدون هیچ داده تماسی) ─────────── */

export interface ShowcasePortfolioItem {
  title: string;
  description: string;
}

export interface ShowcaseReview {
  authorName: string;
  /** امتیاز ۱ تا ۵ */
  rating: number;
  text: string;
}

export interface ShowcaseInstaller {
  /** شناسه پایدار — در وب همان id پرونده در دیتابیس است؛ در داده پایه برای موبایل کلید ثابت */
  showcaseId: string;
  fullName: string;
  /** تخصص‌ها — کلیدهای SPECIALTIES */
  specialties: readonly string[];
  /** امتیاز ستاره‌ای ۰ تا ۵ */
  rating: number;
  ratingCount: number;
  /** تعداد نصب موفق */
  completedJobs: number;
  /** تأیید قرارداد و سفته حضوری (نشان طلایی) */
  collateralVerified: boolean;
  /** نام فروشگاه وابسته — بدون هاردکد */
  affiliatedShopName: string | null;
  /** سابقه کار به سال */
  experienceYears: number;
  /** بیوگرافی کوتاه */
  bio: string;
  portfolio: readonly ShowcasePortfolioItem[];
  reviews: readonly ShowcaseReview[];
}

export interface ShowcaseShop {
  shopId: string;
  shopName: string;
  description: string;
  /** فروشگاه‌ها هم بدون آدرس و شماره در ویترین عمومی */
}

/* ─────────── داده پایه نصاب‌های نمونه (Seed) ─────────── */

export const SEED_SHOWCASE_INSTALLERS: readonly ShowcaseInstaller[] = [
  {
    showcaseId: "showcase-reza-karimi",
    fullName: "رضا کریمی",
    specialties: ["cabinet", "wall_closet"],
    rating: 4.9,
    ratingCount: 132,
    completedJobs: 186,
    collateralVerified: true,
    affiliatedShopName: "انبار مرکزی دکوراسیون",
    experienceYears: 12,
    bio: "نصاب رسمی کابینت و کمد دیواری با بیش از یک دهه همکاری با فروشگاه‌های معتبر دکوراسیون. متخصص نصب دقیق لولا و یراق‌آلات و تنظیم درب‌های ریلی بدون صدای اضافی.",
    portfolio: [
      { title: "کابینت آشپزخانه MDF هایگلاس", description: "نصب کامل ۱۲ متر طول کابینت با صفحه کورین و هود مخفی." },
      { title: "کمد دیواری اتاق خواب", description: "کمد چهاردره ریلی با آینه و نور مخفی داخلی." },
      { title: "کابینت اداری", description: "نصب کابینت‌های فضای اداری با یراق ضد ضربه." },
    ],
    reviews: [
      { authorName: "م. احمدی", rating: 5, text: "کار کاملاً تمیز و دقیق بود؛ تنظیم درب‌ها عالی انجام شد." },
      { authorName: "س. رحیمی", rating: 5, text: "سر وقت آمد و بعد از نصب هم همه را تمیز کرد." },
      { authorName: "ن. کاظمی", rating: 4, text: "کیفیت کار خوب بود، فقط کمی دیرتر از زمان قرار رسید." },
    ],
  },
  {
    showcaseId: "showcase-majid-sadeghi",
    fullName: "مجید صادقی",
    specialties: ["punch_curtain"],
    rating: 4.8,
    ratingCount: 97,
    completedJobs: 143,
    collateralVerified: true,
    affiliatedShopName: "گالری پرده و دکور رز",
    experienceYears: 9,
    bio: "متخصص نصب پرده پانچ، پرده رومانی و کرکره برقی. ترازبندی دقیق ریل و برش سایز بدون افتادگی، تخصص اصلی من است.",
    portfolio: [
      { title: "پرده پانچ سالن", description: "نصب ریل سقفی و پرده پانچ دوطرف برای پذیرایی ۳۵ متری." },
      { title: "کرکره برقی ویترین", description: "نصب و راه‌اندازی موتور کرکره برقی مغازه." },
    ],
    reviews: [
      { authorName: "ف. موسوی", rating: 5, text: "پرده‌ها صددرصد تراز نصب شدند، خیلی مرتب کار کرد." },
      { authorName: "ح. نیک‌پور", rating: 4, text: "نصب سریع و تمیز؛ قیمت منصفانه." },
    ],
  },
  {
    showcaseId: "showcase-hossein-rostami",
    fullName: "حسین رستمی",
    specialties: ["knauf", "ceiling_tile"],
    rating: 4.7,
    ratingCount: 84,
    completedJobs: 121,
    collateralVerified: true,
    affiliatedShopName: null,
    experienceYears: 11,
    bio: "اجرای سقف کناف، تیغه خشک و تایل سقفی با نقشه اجرایی دقیق. متخصص نور مخفی هماهنگ با نقشه برق ساختمان.",
    portfolio: [
      { title: "سقف کناف پذیرایی", description: "کناف دو سطح با نور مخفی و بازدید تاسیسات." },
      { title: "تایل سقفی اداری", description: "اجرا ۲۰۰ متر تایل ۶۰۶۰ با اسکلت فرنیچر." },
      { title: "تیغه خشک جداکننده", description: "تیغه کناف با عایق صوتی برای مطب." },
    ],
    reviews: [
      { authorName: "ا. شریعت", rating: 5, text: "سقف کناف دقیقاً طبق نقشه اجرا شد؛ جوی هول درست کار می‌کند." },
      { authorName: "ز. فتحی", rating: 4, text: "کار خوب بود؛ گرد و خاک اجرا طبیعی بود ولی تمیز کرد." },
    ],
  },
  {
    showcaseId: "showcase-ali-najafi",
    fullName: "علی نجفی",
    specialties: ["marble_sheet", "thermowall"],
    rating: 4.9,
    ratingCount: 76,
    completedJobs: 98,
    collateralVerified: true,
    affiliatedShopName: "انبار مرکزی دکوراسیون",
    experienceYears: 7,
    bio: "نصب ماربل‌شیت، ترمووال و پنل‌های دکوراتیو دیوار با درزگیری نامرئی. تمرکز من روی هم‌ترازی وفق ستون‌ها و گوشه‌هاست.",
    portfolio: [
      { title: "دیوار تلویزیون ماربل‌شیت", description: "اجرا ۱۲ متر مربع ماربل‌شیت با نور خطی." },
      { title: "ترمووال بدنسازی", description: "پوشش کامل دیوارهای باشگاه با پنل ترمووال." },
    ],
    reviews: [
      { authorName: "پ. صالحی", rating: 5, text: "درزها اصلاً دیده نمی‌شوند؛ واقعاً حرفه‌ای بود." },
      { authorName: "ر. امیری", rating: 5, text: "قبل از نصب نمونه رنگ نشان داد و نظر گرفتم." },
    ],
  },
  {
    showcaseId: "showcase-mahdi-akbari",
    fullName: "مهدی اکبری",
    specialties: ["lighting", "steam_sauna"],
    rating: 4.6,
    ratingCount: 118,
    completedJobs: 210,
    collateralVerified: false,
    affiliatedShopName: null,
    experienceYears: 15,
    bio: "برق‌کار ساختمان با گرایش نورپردازی دکوراتیو؛ هالوژن، هالوژن خطی و لوسترهای سنگین با جعبه تقسیم استاندارد.",
    portfolio: [
      { title: "نورپردازی کافی‌شاپ", description: "اجرا هالوژن قابل تنظیم با درایور مخفی." },
      { title: "لوستر سنگین سالن", description: "نصب فلک‌باکس تقویت‌شده و لوستر ۲۵ کیلوگرمی." },
    ],
    reviews: [
      { authorName: "ب. کریمیان", rating: 5, text: "سیم‌کشی کاملاً استاندارد و بدون مشکل انجام شد." },
      { authorName: "ل. یزدانی", rating: 4, text: "قیمتش کمی بالاتر بود ولی کیفیت کارش در همین حد است." },
    ],
  },
  {
    showcaseId: "showcase-saeed-ghasemi",
    fullName: "سعید قاسمی",
    specialties: ["cabinet", "parquet_flooring"],
    rating: 4.5,
    ratingCount: 59,
    completedJobs: 77,
    collateralVerified: true,
    affiliatedShopName: "فروشگاه آریا دکور",
    experienceYears: 8,
    bio: "نصب کابینت و کف‌پوش لمینت و SPC؛ تراز بودن کف قبل از نصب را با تراز لیزری چک می‌کنم تا صدای قدم پارکت نماند.",
    portfolio: [
      { title: "کف‌پوش SPC واحد ۹۰ متری", description: "اجرا با زیرسازی و فوم عایق صدا." },
      { title: "کابینت کوچک آشپزخانه", description: "بهینه‌سازی آشپزخانه ۶ متری با کابینت تا سقف." },
    ],
    reviews: [
      { authorName: "ک. صابری", rating: 5, text: "پارکت بدون هیچ درز باز اجرا شد." },
      { authorName: "د. پناهی", rating: 4, text: "کار خوبی بود؛ زمان‌بندی دقیق." },
    ],
  },
  {
    showcaseId: "showcase-amir-tavakoli",
    fullName: "امیر توکلی",
    specialties: ["punch_curtain", "wallpaper"],
    rating: 4.7,
    ratingCount: 48,
    completedJobs: 64,
    collateralVerified: true,
    affiliatedShopName: "گالری پرده و دکور رز",
    experienceYears: 6,
    bio: "نصب پرده پانچ و کاغذدیاری با تراز افقی بی‌نقص؛ متخصص کاغذدیاری سه‌بعدی و پنل‌های دیوار برای اتاق کودک.",
    portfolio: [
      { title: "کاغذدیاری اتاق کودک", description: "پنل سه‌بعدی با طرح جنگل برای اتاق ۱۲ متری." },
      { title: "پرده پانچ اتاق خواب", description: "ریل کف‌خواب و پرده بلک‌اوت دو لایه." },
    ],
    reviews: [
      { authorName: "ش. مرادی", rating: 5, text: "بند کاغذها اصلاً معلوم نیست؛ خیلی دقیق بود." },
      { authorName: "ی. سلطانی", rating: 4, text: "خوش قول و مرتب بود." },
    ],
  },
  {
    showcaseId: "showcase-farhad-sharifi",
    fullName: "فرهاد شریفی",
    specialties: ["knauf", "lighting"],
    rating: 4.4,
    ratingCount: 31,
    completedJobs: 52,
    collateralVerified: false,
    affiliatedShopName: null,
    experienceYears: 5,
    bio: "اجراکننده کناف و نورپردازی مخفی با تمرکز بر پروژه‌های بازسازی آپارتمان؛ هماهنگ کامل با کابینت‌ساز و نقاش.",
    portfolio: [
      { title: "بازسازی سقف پذیرایی", description: "کناف با بازدید تاسیسات و هالوژن فرینگ." },
    ],
    reviews: [
      { authorName: "م. دلیری", rating: 5, text: "هماهنگی با بقیه استادکارها را خوب مدیریت کرد." },
      { authorName: "ط. هدایی", rating: 4, text: "قیمت مناسب، کار قابل قبول." },
    ],
  },
  {
    showcaseId: "showcase-behnam-mousavi",
    fullName: "بهنام موسوی",
    specialties: ["marble_sheet", "mirror_decor"],
    rating: 4.8,
    ratingCount: 63,
    completedJobs: 88,
    collateralVerified: true,
    affiliatedShopName: "انبار مرکزی دکوراسیون",
    experienceYears: 9,
    bio: "آینه‌کاری و اجرای ماربل‌شیت با بست‌های مخفی ایمن؛ متخصص آینه‌های سنگین سالن و قاب‌های دکوراتیو.",
    portfolio: [
      { title: "دیوار آینه سالن غذاخوری", description: "آینه ۸ میل با بست ایمن و لبه‌فرز ایمنی." },
      { title: "ماربل‌شیت لابی", description: "اجرا پوشش کامل دیوار لابی ساختمان." },
    ],
    reviews: [
      { authorName: "غ. عبدی", rating: 5, text: "آینه‌ها کاملاً محکم و تراز نصب شدند." },
      { authorName: "م. راستی", rating: 5, text: "کیفیت درزگیری عالی بود." },
    ],
  },
  {
    showcaseId: "showcase-kaveh-rahimi",
    fullName: "کاوه رحیمی",
    specialties: ["ceiling_tile", "parquet_flooring"],
    rating: 4.3,
    ratingCount: 22,
    completedJobs: 41,
    collateralVerified: false,
    affiliatedShopName: null,
    experienceYears: 4,
    bio: "نصب تایل سقفی و کف‌پوش برای پروژه‌های اداری و مسکونی؛ سرعت اجرای بالا با حفظ کیفیت درزها.",
    portfolio: [
      { title: "تایل سقفی دفتر کار", description: "اجرا ۱۴۰ متر تایل با نورپردازی هماهنگ." },
    ],
    reviews: [
      { authorName: "و. جلالی", rating: 4, text: "سریع و منظم کار کرد." },
      { authorName: "ه. آبادی", rating: 5, text: "نتیجه از انتظارم بهتر بود." },
    ],
  },
] as const;

/* ─────────── داده پایه فروشگاه‌ها / انبارهای دکوراسیون (Seed) ─────────── */

export const SEED_SHOWCASE_SHOPS: readonly ShowcaseShop[] = [
  {
    shopId: "showshop-central-decor-warehouse",
    shopName: "انبار مرکزی دکوراسیون",
    description: "انبار تخصصی متریال دکوراسیون داخلی: ماربل‌شیت، ترمووال، یراق کابینت و تجهیزات نصب با پشتیبانی فنی برای نصاب‌های همکار.",
  },
  {
    shopId: "showshop-rose-curtain-gallery",
    shopName: "گالری پرده و دکور رز",
    description: "تولید و نصب انواع پرده پانچ، رومانی و کرکره برقی همراه با تیم نصاب منتخب خود.",
  },
  {
    shopId: "showshop-aria-decor-shop",
    shopName: "فروشگاه آریا دکور",
    description: "عرضه کف‌پوش، پارکت و کابینت با خدمات نصب و مقطوع‌کاری شفاف.",
  },
] as const;

/* ─────────── بنر شرایط ویژه مشتری — صددرصد پویا از تنظیمات ادمین ─────────── */

export interface CustomerPromoBanner {
  visible: boolean;
  text: string;
}

/**
 * ساخت متن بنر شرایط ویژه مشتری از تنظیمات پویا.
 * ورودی حداقلی است تا هم وب (از API) و هم موبایل (از DEFAULT_PLATFORM_SETTINGS)
 * بتوانند بدون وابستگی به ساختار کامل تنظیمات صدا بزنند.
 * - اگر bnplEnabled فعال باشد: بخش پرداخت اقساطی (تعداد اقساط از تنظیمات).
 * - اگر warrantyEnabled فعال باشد: بخش گارانتی نصب (مدت ماه‌ها از
 *   warrantyMaxMonths یا حداکثر دسته‌های گارانتی؛ اگر هیچ‌کدام نباشد فقط
 *   عبارت عمومی گارانتی نمایش داده می‌شود — بدون هاردکد عدد).
 * - اگر هیچ‌کدام فعال نباشد: بنر مخفی می‌شود (visible=false).
 */
export function buildCustomerPromoBanner(settings: {
  bnplEnabled: boolean;
  bnplInstallments: number;
  warrantyEnabled: boolean;
  warrantyCategories?: readonly WarrantyCategoryConfig[];
  warrantyMaxMonths?: number | null;
}): CustomerPromoBanner {
  const parts: string[] = [];

  if (settings.bnplEnabled && settings.bnplInstallments > 0) {
    parts.push(`امکان پرداخت اقساطی ${toPersianDigits(settings.bnplInstallments)} ماهه بدون ضامن`);
  }

  if (settings.warrantyEnabled) {
    const categoriesMonths = settings.warrantyCategories?.length
      ? Math.max(...settings.warrantyCategories.map((category) => category.months))
      : null;
    const months = settings.warrantyMaxMonths ?? categoriesMonths;
    parts.push(months && months > 0 ? `گارانتی نصب ${toPersianDigits(months)} ماهه` : "گارانتی نصب");
  }

  if (parts.length === 0) {
    return { visible: false, text: "" };
  }

  return { visible: true, text: `✨ ${parts.join(" + ")}` };
}

/* ─────────── کمک‌تابع‌های نمایش مشترک ─────────── */

/** تبدیل ارقام لاتین به فارسی برای نمایش (اعداد امتیاز، رتبه و ...) */
export function toPersianDigits(value: number | string): string {
  const persian = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];
  return String(value).replace(/\d/g, (digit) => persian[Number(digit)]);
}

/**
 * فرمول رتبه‌بندی جدول رقابت ستاره‌ای:
 * اول امتیاز بالاتر، سپس تعداد کار موفق بیشتر.
 */
export function sortShowcaseInstallers<T extends Pick<ShowcaseInstaller, "rating" | "completedJobs">>(
  installers: readonly T[],
): T[] {
  return [...installers].sort((a, b) => {
    if (b.rating !== a.rating) return b.rating - a.rating;
    return b.completedJobs - a.completedJobs;
  });
}
