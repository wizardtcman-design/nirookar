/**
 * ویترین نصاب‌ها و فروشگاه‌های دکوراسیون — منبع مشترک وب و موبایل (نسخه 0.1.4).
 *
 * گام ۴ بخش اول — دستور مالک: داده‌های پایه (Seed) نصاب‌های نمونه با امتیاز،
 * تعداد کار موفق، نشان «تأیید قرارداد و سفته حضوری» و نام فروشگاه وابسته.
 *
 * بیلد 013 (دستور مالک) — هم‌ترازی با رجیستری مشاغل ساختمانی:
 * - همه نصاب‌های Seed به ۴ شغل فعال (کناف‌کار، کاغذدیواری، نصاب پرده،
 *   نصاب دیوار تی‌وی) متصل شدند — شغل اصلی + شغل فرعی از TRADES_REGISTRY؛
 * - سه شاخص اعتبار (خوش‌قولی/رضایت/کیفیت) برای موتور ستاره؛
 * - تاریخ عضویت (joinedAt) برای روزشمار عضویت؛
 * - فیلتر ویترین از SHOWCASE_FILTER_CATEGORIES (شغل‌های فعال) خوانده می‌شود؛
 * - نمونه‌کارها شغل مرتبط دارند؛ تصویر واقعی با آپلود فشرده‌ساز ۲۰۰KB می‌آید.
 *
 * ⚠️ قانون شهر: نام شهر هرگز روی شهر خاصی هاردکد نمی‌شود؛ در UI از
 *    CITY_FALLBACK_LABEL («شهر شما») استفاده می‌شود یا شهر واقعی کاربر/تنظیمات.
 *
 * ⚠️ قانون ضد تبانی (Anti-Collusion): در داده‌های ویترین هیچ شماره تماس و
 *    آدرسی وجود ندارد؛ شماره نصاب فقط پس از ثبت سفارش و پرداخت امانی باز می‌شود.
 */

import { AVAILABLE_TRADES } from "./trades";
import type { TradeDefinition } from "./trades";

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

/* ─────────── فیلتر ویترین — از رجیستری مشاغل فعال (بیلد 013) ─────────── */

export interface ShowcaseFilterCategory {
  key: string;
  label: string;
  emoji?: string;
}

/**
 * نوار فیلتر ویترین مشتری — «همه خدمات» همیشه اول است و بعد شغل‌های فعال
 * از TRADES_REGISTRY. اگر ادمین فردا شغل جدیدی فعال کند، بدون هیچ تغییر کد
 * در همین نوار ظاهر می‌شود.
 */
export const SHOWCASE_FILTER_CATEGORIES: readonly ShowcaseFilterCategory[] = [
  { key: "all", label: "همه خدمات", emoji: "✨" },
  ...AVAILABLE_TRADES.map((trade: TradeDefinition) => ({
    key: trade.key,
    label: trade.label,
    emoji: trade.emoji,
  })),
];

/* ─────────── مدل داده ویترین (بدون هیچ داده تماسی) ─────────── */

export interface ShowcasePortfolioItem {
  title: string;
  description: string;
  /** شغل مرتبط از TRADES_REGISTRY — بیلد 013 */
  tradeId?: string | null;
  /** تصویر فشرده‌شده (dataURL ≤۲۰۰KB) — Seed بدون تصویر است و جای‌نگهدار نمایش داده می‌شود */
  imageUrl?: string | null;
  /** حجم نهایی تصویر (KB) برای نمایش شفاف */
  imageKb?: number | null;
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
  /** تخصص‌های قدیمی (SPECIALTIES) — برای گارانتی دسته‌ای حفظ شده است */
  specialties: readonly string[];
  /** شغل اصلی از TRADES_REGISTRY — بیلد 013 */
  mainTrade: string;
  /** تا ۲ شغل فرعی از TRADES_REGISTRY — بیلد 013 */
  secondaryTrades: readonly string[];
  /** امتیاز ستاره‌ای نمایشی ۰ تا ۵ (مقدار اولیه Seed؛ نسخه واقعی با موتور رتبه‌بندی محاسبه می‌شود) */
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
  /** سه شاخص اعتبار ۰ تا ۱۰۰ — موتور ستاره (بیلد 013) */
  punctualityScore: number;
  satisfactionScore: number;
  qualityScore: number;
  /** تاریخ عضویت (ISO) — روزشمار عضویت (بیلد 013) */
  joinedAt: string;
  portfolio: readonly ShowcasePortfolioItem[];
  reviews: readonly ShowcaseReview[];
}

export interface ShowcaseShop {
  shopId: string;
  shopName: string;
  description: string;
  /** فروشگاه‌ها هم بدون آدرس و شماره در ویترین عمومی */
}

/* ─────────── داده پایه نصاب‌های نمونه (Seed — هم‌تراز با ۴ شغل فعال) ─────────── */

export const SEED_SHOWCASE_INSTALLERS: readonly ShowcaseInstaller[] = [
  {
    showcaseId: "showcase-reza-karimi",
    fullName: "رضا کریمی",
    specialties: ["knauf"],
    mainTrade: "tv_wall_installer",
    secondaryTrades: ["knauf_worker"],
    rating: 4.9,
    ratingCount: 132,
    completedJobs: 186,
    collateralVerified: true,
    affiliatedShopName: "انبار مرکزی دکوراسیون",
    experienceYears: 12,
    bio: "نصاب رسمی دیوار تی‌وی با بیش از یک دهه اجرای پانل ام‌دی‌اف، ماربل‌شیت و کناف نور مخفی. متخصص ترازبندی دقیق، براکتی ایمن برای تلویزیون‌های سنگین و مسیردهی مخفی سیم‌ها.",
    punctualityScore: 96,
    satisfactionScore: 94,
    qualityScore: 92,
    joinedAt: "2025-04-12",
    portfolio: [
      { title: "دیوار تی‌وی ام‌دی‌اف هایگلاس", description: "اجرا ۹ متر طول پانل ام‌دی‌اف با نور خطی و براکت مخفی.", tradeId: "tv_wall_installer" },
      { title: "دیوار تی‌وی کناف با نور مخفی", description: "کناف دو سطح با جعبه برق تعبیه‌شده و مسیر سیم نامرئی.", tradeId: "tv_wall_installer" },
      { title: "دیوار تی‌وی آینه‌ای سالن", description: "ترکیب آینه و ماربل‌شیت با بست ایمن.", tradeId: "tv_wall_installer" },
    ],
    reviews: [
      { authorName: "م. احمدی", rating: 5, text: "کار کاملاً تمیز و دقیق بود؛ تراز دیوار عالی درآمد." },
      { authorName: "س. رحیمی", rating: 5, text: "سر وقت آمد و بعد از نصب هم همه را تمیز کرد." },
      { authorName: "ن. کاظمی", rating: 4, text: "کیفیت کار خوب بود، فقط کمی دیرتر از زمان قرار رسید." },
    ],
  },
  {
    showcaseId: "showcase-majid-sadeghi",
    fullName: "مجید صادقی",
    specialties: ["punch_curtain"],
    mainTrade: "curtain_installer",
    secondaryTrades: [],
    rating: 4.8,
    ratingCount: 97,
    completedJobs: 143,
    collateralVerified: true,
    affiliatedShopName: "گالری پرده و دکور رز",
    experienceYears: 9,
    bio: "متخصص نصب پرده پانچ، پرده رومانی و ریل سقفی. ترازبندی دقیق ریل و برش سایز بدون افتادگی، تخصص اصلی من است.",
    punctualityScore: 95,
    satisfactionScore: 93,
    qualityScore: 90,
    joinedAt: "2025-05-03",
    portfolio: [
      { title: "پرده پانچ سالن", description: "نصب ریل سقفی و پرده پانچ دوطرف برای پذیرایی ۳۵ متری.", tradeId: "curtain_installer" },
      { title: "پرده رومانی اتاق خواب", description: "ریل کف‌خواب و پرده بلک‌اوت دو لایه.", tradeId: "curtain_installer" },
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
    mainTrade: "knauf_worker",
    secondaryTrades: [],
    rating: 4.7,
    ratingCount: 84,
    completedJobs: 121,
    collateralVerified: true,
    affiliatedShopName: null,
    experienceYears: 11,
    bio: "اجرای سقف کناف، تیغه خشک و تایل سقفی با نقشه اجرایی دقیق. متخصص نور مخفی هماهنگ با نقشه برق ساختمان.",
    punctualityScore: 92,
    satisfactionScore: 90,
    qualityScore: 88,
    joinedAt: "2025-04-28",
    portfolio: [
      { title: "سقف کناف پذیرایی", description: "کناف دو سطح با نور مخفی و بازدید تاسیسات.", tradeId: "knauf_worker" },
      { title: "تایل سقفی اداری", description: "اجرا ۲۰۰ متر تایل ۶۰۶۰ با اسکلت فرنیچر.", tradeId: "knauf_worker" },
      { title: "تیغه خشک جداکننده", description: "تیغه کناف با عایق صوتی برای مطب.", tradeId: "knauf_worker" },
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
    mainTrade: "tv_wall_installer",
    secondaryTrades: ["knauf_worker"],
    rating: 4.9,
    ratingCount: 76,
    completedJobs: 98,
    collateralVerified: true,
    affiliatedShopName: "انبار مرکزی دکوراسیون",
    experienceYears: 7,
    bio: "اجرای دیوار تی‌وی با ماربل‌شیت و ترمووال و درزگیری نامرئی. تمرکز من روی هم‌ترازی دقیق با ستون‌ها و گوشه‌های دیوار است.",
    punctualityScore: 94,
    satisfactionScore: 92,
    qualityScore: 95,
    joinedAt: "2025-06-15",
    portfolio: [
      { title: "دیوار تی‌وی ماربل‌شیت", description: "اجرا ۱۲ متر مربع پانل ماربل‌شیت با نور خطی.", tradeId: "tv_wall_installer" },
      { title: "دیوار تی‌وی ترمووال بدنسازی", description: "پوشش کامل دیوار تلویزیون باشگاه با پنل ترمووال.", tradeId: "tv_wall_installer" },
    ],
    reviews: [
      { authorName: "پ. صالحی", rating: 5, text: "درزها اصلاً دیده نمی‌شوند؛ واقعاً حرفه‌ای بود." },
      { authorName: "ر. امیری", rating: 5, text: "قبل از نصب نمونه رنگ نشان داد و نظر گرفتم." },
    ],
  },
  {
    showcaseId: "showcase-mahdi-akbari",
    fullName: "مهدی اکبری",
    specialties: ["knauf", "lighting"],
    mainTrade: "knauf_worker",
    secondaryTrades: ["tv_wall_installer"],
    rating: 4.6,
    ratingCount: 118,
    completedJobs: 210,
    collateralVerified: false,
    affiliatedShopName: null,
    experienceYears: 15,
    bio: "اجرای سقف کناف با نورپردازی مخفی دکوراتیو؛ هالوژن، نور خطی و جعبه تقسیم استاندارد همراه با دیوار تی‌وی کناف.",
    punctualityScore: 88,
    satisfactionScore: 85,
    qualityScore: 86,
    joinedAt: "2025-03-20",
    portfolio: [
      { title: "کناف کافی‌شاپ با نور قابل تنظیم", description: "سقف کناف با هالوژن و درایور مخفی.", tradeId: "knauf_worker" },
      { title: "دیوار تی‌وی کناف سالن", description: "اجرا کناف با نور خطی و جعبه تقسیم استاندارد.", tradeId: "tv_wall_installer" },
    ],
    reviews: [
      { authorName: "ب. کریمیان", rating: 5, text: "سیم‌کشی و نور مخفی کاملاً استاندارد انجام شد." },
      { authorName: "ل. یزدانی", rating: 4, text: "قیمتش کمی بالاتر بود ولی کیفیت کارش در همین حد است." },
    ],
  },
  {
    showcaseId: "showcase-saeed-ghasemi",
    fullName: "سعید قاسمی",
    specialties: ["punch_curtain", "wallpaper"],
    mainTrade: "curtain_installer",
    secondaryTrades: ["wallpaper_worker"],
    rating: 4.5,
    ratingCount: 59,
    completedJobs: 77,
    collateralVerified: true,
    affiliatedShopName: "گالری پرده و دکور رز",
    experienceYears: 8,
    bio: "نصب پرده پانچ و کاغذدیاری هماهنگ؛ قبل از نصب، تراز دیوار را با لیزر چک می‌کنم تا پرده و کاغذدیواری روی هم دقیق بنشینند.",
    punctualityScore: 86,
    satisfactionScore: 84,
    qualityScore: 83,
    joinedAt: "2025-07-01",
    portfolio: [
      { title: "پرده پانچ واحد ۹۰ متری", description: "ریل سقفی سراسری با پرده بلک‌اوت.", tradeId: "curtain_installer" },
      { title: "کاغذدیاری هماهنگ پذیرایی", description: "کاغذدیواری با پانل سه‌بعدی پشت پرده.", tradeId: "wallpaper_worker" },
    ],
    reviews: [
      { authorName: "ک. صابری", rating: 5, text: "پرده و کاغذدیواری خیلی هماهنگ اجرا شد." },
      { authorName: "د. پناهی", rating: 4, text: "کار خوبی بود؛ زمان‌بندی دقیق." },
    ],
  },
  {
    showcaseId: "showcase-amir-tavakoli",
    fullName: "امیر توکلی",
    specialties: ["wallpaper", "punch_curtain"],
    mainTrade: "wallpaper_worker",
    secondaryTrades: ["curtain_installer"],
    rating: 4.7,
    ratingCount: 48,
    completedJobs: 64,
    collateralVerified: true,
    affiliatedShopName: null,
    experienceYears: 6,
    bio: "کاغذدیاری با تراز افقی بی‌نقص؛ متخصص کاغذدیاری سه‌بعدی و پنل‌های دیوار برای اتاق کودک و فضاهای اداری.",
    punctualityScore: 90,
    satisfactionScore: 89,
    qualityScore: 87,
    joinedAt: "2025-08-10",
    portfolio: [
      { title: "کاغذدیاری اتاق کودک", description: "پنل سه‌بعدی با طرح جنگل برای اتاق ۱۲ متری.", tradeId: "wallpaper_worker" },
      { title: "کاغذدیاری دفتر کار", description: "اجرای ۱۴۰ متر کاغذدیاری با درز نامرئی.", tradeId: "wallpaper_worker" },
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
    mainTrade: "knauf_worker",
    secondaryTrades: ["tv_wall_installer"],
    rating: 4.4,
    ratingCount: 31,
    completedJobs: 52,
    collateralVerified: false,
    affiliatedShopName: null,
    experienceYears: 5,
    bio: "اجرای کناف و دیوار تی‌وی با تمرکز بر پروژه‌های بازسازی آپارتمان؛ هماهنگ کامل با کابینت‌ساز و نقاش.",
    punctualityScore: 82,
    satisfactionScore: 80,
    qualityScore: 78,
    joinedAt: "2025-09-05",
    portfolio: [
      { title: "بازسازی سقف پذیرایی", description: "کناف با بازدید تاسیسات و هالوژن فرینگ.", tradeId: "knauf_worker" },
      { title: "دیوار تی‌وی بازسازی", description: "پانل کناف با براکت تقویت‌شده.", tradeId: "tv_wall_installer" },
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
    mainTrade: "tv_wall_installer",
    secondaryTrades: ["wallpaper_worker"],
    rating: 4.8,
    ratingCount: 63,
    completedJobs: 88,
    collateralVerified: true,
    affiliatedShopName: "انبار مرکزی دکوراسیون",
    experienceYears: 9,
    bio: "اجرای دیوار تی‌وی آینه‌ای و ماربل‌شیت با بست‌های مخفی ایمن؛ متخصص آینه‌های سنگین سالن و قاب‌های دکوراتیو تلویزیون.",
    punctualityScore: 93,
    satisfactionScore: 92,
    qualityScore: 91,
    joinedAt: "2025-05-22",
    portfolio: [
      { title: "دیوار تی‌وی آینه سالن غذاخوری", description: "آینه ۸ میل با بست ایمن و لبه‌فرز ایمنی.", tradeId: "tv_wall_installer" },
      { title: "دیوار تی‌وی ماربل‌شیت لابی", description: "پوشش کامل دیوار تلویزیون لابی ساختمان.", tradeId: "tv_wall_installer" },
    ],
    reviews: [
      { authorName: "غ. عبدی", rating: 5, text: "آینه‌ها کاملاً محکم و تراز نصب شدند." },
      { authorName: "م. راستی", rating: 5, text: "کیفیت درزگیری عالی بود." },
    ],
  },
  {
    showcaseId: "showcase-kaveh-rahimi",
    fullName: "کاوه رحیمی",
    specialties: ["ceiling_tile", "knauf"],
    mainTrade: "knauf_worker",
    secondaryTrades: [],
    rating: 4.3,
    ratingCount: 22,
    completedJobs: 41,
    collateralVerified: false,
    affiliatedShopName: null,
    experienceYears: 4,
    bio: "نصب تایل سقفی و کناف برای پروژه‌های اداری و مسکونی؛ سرعت اجرای بالا با حفظ کیفیت درزها.",
    punctualityScore: 78,
    satisfactionScore: 76,
    qualityScore: 75,
    joinedAt: "2025-10-14",
    portfolio: [
      { title: "تایل سقفی دفتر کار", description: "اجرا ۱۴۰ متر تایل با نورپردازی هماهنگ.", tradeId: "knauf_worker" },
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
  warrantyCategories?: readonly { months: number; extraDays: number }[];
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
