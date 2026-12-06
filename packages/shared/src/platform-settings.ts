/**
 * مدل تنظیمات پویا (Dynamic Platform Config) — قانون «صفر درصد هاردکد».
 *
 * هیچ عدد مالی یا زمانی مجاز به هاردکد شدن در کد نیست؛ همه‌ی مقادیر تجاری
 * از این مدل خوانده می‌شوند که در پنل مدیریت به‌صورت زنده قابل ویرایش است و
 * در پایگاه داده ذخیره می‌شود. مقادیر پیش‌فرض فقط «مقدار اولیه» هستند.
 *
 * قوانین تجاری ثبت‌شده (دستور مالک — فاز ۲):
 * ۱) مدل درآمد از نصاب: درصدی (پیش‌فرض ۱۵٪) / مبلغ ثابت / اشتراک ماهانه
 * ۲) سهم فروشگاه معرف: پیش‌فرض ۵٪ — از محل کارمزد پلتفرم کسر می‌شود نه سهم نصاب
 * ۳) مدل درآمد از غرفه فروشگاه‌ها: رایگان / اشتراک ماهانه / درصدی از فروش
 * ۴) گارانتی نصب: فعال/غیرفعال + مدت برای هر دسته شغلی
 * ۵) اولویت نصاب وابسته به فروشگاه: پیش‌فرض ۲ ساعت (قانون ۲۴ ساعت قبلی حذف شد)
 * ۶) مهلت تأیید کار توسط مشتری: پیش‌فرض ۲۴ ساعت + تسویه با نصاب ظرف ۲۴ ساعت
 * ۷) احراز هویت: سوئیچ otpEnabled — تا زمان خرید پنل پیامکی، ورود/ثبت‌نام پیش‌فرض
 *    با «شماره موبایل + کد ملی + رمز عبور» انجام می‌شود و OTP فقط با فعال‌سازی
 *    همین سوئیچ از پنل مدیریت روشن می‌شود (دستور مالک — نسخه 0.1.2).
 */

import { TRADES_REGISTRY } from "./trades";
import type { ComplaintPriority } from "./complaint-core";
import type { ReportRange } from "./report-core";
import type { ChatSettings } from "./censor";
import type { AuthSettings, RecoveryMethod, SmsProviderId, SmsSettings } from "./auth-core";
import type { RevenueInstallerSettings } from "./commission-core";
import { REVENUE_INSTALLER_DEFAULT } from "./commission-core";
import type { ShopBillingSettings, RentSuspendBehavior } from "./rent-core";
import { SHOP_BILLING_DEFAULT, SHOP_BILLING_LIMITS } from "./rent-core";
import { TRANSPORT_LOAD_TYPES_DEFAULT, VEHICLE_TYPES_DEFAULT } from "./vanetbar-core";
import type { AdDurationTier } from "./ads-core";
import type { PushProviderId } from "./push-core";
export type { AuthSettings, RecoveryMethod, SmsProviderId, SmsSettings } from "./auth-core";
export type { RevenueInstallerSettings, CommissionMode, CommissionRounding, CommissionChargeOn } from "./commission-core";
export type { ShopBillingSettings, RentSuspendBehavior } from "./rent-core";

/* ── بیلد 028 — بخش تبلیغات (S14 سند مادر) ── */
export interface AdsSettings {
  /** کلید سراسری تبلیغات — خاموش → اسلایدر فقط بنر legacy */
  enabled: boolean;
  /** تأیید ادمین پیش از فعال شدن کمپین سلف‌سرویس */
  requireApproval: boolean;
  /** حداکثر اسلاید قابل نمایش در یک چرخهٔ اسلایدر خانه */
  sliderMaxSlides: number;
  /** فاصلهٔ autoplay اسلایدر خانه (ثانیه) */
  sliderAutoplaySeconds: number;
  /** نسبت ابعاد تصویر — «16:9» یا «4:3» یا «3:2» */
  imageAspectRatio: string;
  /** حداکثر حجم تصویر کمپین (KB) */
  maxImageSizeKb: number;
  /** حداکثر طول عنوان (کاراکتر) */
  maxTitleLength: number;
  /** حداکثر طول زیرعنوان (کاراکتر) */
  maxSubtitleLength: number;
  /** سقف نمایش یک کمپین به هر کاربر در روز */
  frequencyCapPerDay: number;
  /** حداقل ثانیه‌های در دید برای شمردن ایمپرشن */
  minVisibleSeconds: number;
  /** حداکثر کمپین فعال هم‌زمان برای هر تبلیغ‌دهنده */
  maxActiveCampaignsPerAdvertiser: number;
  /** اجازهٔ پرداخت از کیف پول */
  allowWalletPayment: boolean;
  /** اجازهٔ پرداخت از درگاه (سندباکس/زرین‌پال) */
  allowGatewayPayment: boolean;
  /** سیاست بازگشت وجه لغو پس از شروع */
  refundPolicyOnCancelMidRun: "NO_REFUND" | "PRORATED_REFUND" | "FULL_REFUND";
  /** نگه‌داری AdEvent (روز) — پاک‌سازی در sweep */
  eventRetentionDays: number;
  /** تضمین حداقل نمایش برای کمپین‌های محروم‌مانده */
  maintainFloorExposure: boolean;
  /** لایه‌های تخفیف چنده‌روزه */
  durationDiscountTiers: AdDurationTier[];
  /** اجازهٔ کمپین رایگان پلتفرمی */
  platformFreeAdAllowed: boolean;
  /** سقف استعلام روزانه هر IP در /advertise */
  inquiryMaxPerIpPerDay: number;
  /** سقف خرید تبلیغ روزانه هر کاربر */
  purchaseMaxPerUserPerDay: number;
  /** سقف انصراف روزانه هر کاربر */
  cancelMaxPerUserPerDay: number;
}

/* ── بیلد 028 — بخش پوش نوتیفیکیشن (S14 سند مادر) ── */
export interface PushSettings {
  /** کلید سراسری پوش — خاموش → فقط اعلان درون‌برنامه‌ای */
  pushEnabled: boolean;
  /** درخواست اجازه در اولین اجرای اپ */
  askPermissionOnFirstLaunch: boolean;
  /** پرسیدن دوباره پس از رد (روز) */
  reaskAfterDays: number;
  /** سقف پوش ادمین در روز */
  adminBroadcastMaxPerDay: number;
  /** بالای این تعداد گیرنده → تأیید دوم SUPER_ADMIN الزامی */
  requireConfirmationOver: number;
  /** سقف پوش PROMO بازرگان در روز */
  merchantPromoMaxPerDay: number;
  /** سقف پوش PROMO بازرگان در هفته */
  merchantPromoMaxPerWeek: number;
  /** سقف گیرندهٔ هر پوش بازرگان */
  merchantPromoMaxRecipients: number;
  /** بالای این تعداد گیرندهٔ بازرگان → نیاز به تأیید ادمین */
  merchantPromoRequiresApprovalOver: number;
  /** کلید ساعات آرام */
  quietHoursEnabled: boolean;
  /** شروع ساعات آرام «HH:MM» */
  quietHoursStart: string;
  /** پایان ساعات آرام «HH:MM» */
  quietHoursEnd: string;
  /** TTL پوش (ثانیه) */
  pushTtlSeconds: number;
  /** حداکثر طول عنوان پوش */
  maxTitleLength: number;
  /** حداکثر طول بدنهٔ پوش */
  maxBodyLength: number;
  /** بررسی رسیدهای اکسپو */
  receiptCheckEnabled: boolean;
  /** بررسی رسید پس از X دقیقه */
  receiptCheckAfterMinutes: number;
  /** حداکثر توکن در هر درخواست اکسپو */
  batchSize: number;
  /** خاموشی محترمانه FCM وقتی پیکربندی نیست */
  disableFCMGracefully: boolean;
  /** حداکثر پوش چت در هر thread در ۱۵ دقیقه */
  maxPerThreadPer15Min: number;
  /** غیرفعال‌سازی توکن بعد از X روز بی‌فعالیت */
  tokenIdleDeactivateDays: number;
}

/** مدل درآمد پلتفرم از نصاب‌ها */
export type InstallerRevenueModel = "PERCENTAGE" | "FIXED" | "SUBSCRIPTION";

/** مدل درآمد پلتفرم از غرفه فروشگاه‌ها */
export type ShopBoothModel = "FREE" | "SUBSCRIPTION" | "SALES_PERCENTAGE";

/** سه روش قیمت‌گذاری سفارش (ضد تبانی — بازدید حضوری رایگان ممنوع است) */
export type PricingMethodId = "SMART_CALCULATOR" | "PHOTO_VIDEO_VISIT" | "ON_SITE_DEPOSIT";

/** واحد قیمت‌گذاری ماشین‌حساب هر شغل — بیلد 015 + بیلد 018: km (وانت بار) */
export type CalculatorUnitType = "m2" | "meter" | "count" | "km";

/** یک آیتم اضافه‌ء قیمت ماشین‌حساب — مبلغ «به‌ازای هر واحد» اضافه می‌شود */
export interface CalculatorExtra {
  label: string;
  priceDelta: number;
}

/** پیکربندی قیمت‌گذاری ماشین‌حساب یک شغل — قابل ویرایش زنده از پنل ادمین */
export interface CalculatorTradePricing {
  unitType: CalculatorUnitType;
  /** قیمت پایه هر واحد به تومان */
  basePrice: number;
  /**
   * بیلد 018 — وانت بار: قیمت هر کیلومتر مسافت به تومان.
   * اگر ست شده باشد (حالت perKm)، فرمول: total = basePrice + perKmPrice×کیلومتر
   * و extras به‌صورت «مبلغ ثابت» (نه به‌ازای هر واحد) جمع می‌شود.
   */
  perKmPrice?: number;
  extras: CalculatorExtra[];
}

/** تنظیمات خدمت وانت بار — بیلد 018 + گسترش کامل بیلد 027 (S13 سند مادر) */
export interface VanetbarSettings {
  /** شعاع پوشش سرویس وانت بار به کیلومتر — از تنظیمات خوانده می‌شود */
  coverageRadiusKm: number;

  // ── بیلد 027 — پنل مستقل وانت بار ──
  /** کلید سراسری خدمت حمل — خاموش = کارت‌ها و پنل مخفی با پیام روشن */
  enabled: boolean;
  /** روش قیمت‌گذاری پیش‌فرض سفارش حمل */
  defaultPricingMethod: "PROPOSAL" | "CALCULATOR";
  /** امکان انتخاب روش CALCULATOR توسط مشتری */
  allowCalculator: boolean;
  /** پیکربندی محاسبه‌گر کرایه — بدون نقشه و بدون API خارجی */
  calculator: {
    baseFare: number;
    distanceBands: { maxKm: number; price: number }[];
    freeFloors: number;
    floorSurchargePerFloor: number;
    helperFee: number;
    nightSurchargePercent: number;
    nightStartHour: number;
    nightEndHour: number;
    bulkySurchargePercent: number;
  };
  /** حداکثر عکس بار سفارش حمل */
  maxPhotos: number;
  /** سقف حجم هر عکس پس از فشرده‌سازی — کیلوبایت */
  photoMaxKb: number;
  /** بدون تأیید ادمین وانت بار در جستجو/پیشنهاد نمایش داده نشود */
  requireVehicleVerification: boolean;
  /** اعتبار ساعت پیشنهاد وانت بار */
  proposalValidityHours: number;
  /** سقف پیشنهاد فعال هم‌زمان روی هر سفارش حمل */
  maxActiveProposalsPerOrder: number;
  /** سقف اسلات روزانه تقویم وانت بار */
  calendarMaxSlotsPerDay: number;
  /** انقضای بیمه/معاینه فنی پذیرش سفارش جدید را مسدود کند */
  insuranceExpiryBlocksOrders: boolean;
  /** چند روز پیش از انقضای بیمه/معاینه هشدار نمایش داده شود */
  expiryWarningDaysBefore: number;
  /** درصد هزینهٔ لغو سفر پس از پرداخت امانی — از مشتری کسر و در ledger ثبت می‌شود */
  cancelFeePercentAfterHeld: number;
  /** سقف ثبت سفارش حمل روزانه هر مشتری — rate limit */
  maxOrdersPerCustomerPerDay: number;
  /** سقف پیشنهاد روزانه هر وانت بار — rate limit */
  maxProposalsPerProviderPerDay: number;
  /** سقف ارسال مدارک نقلیه روزانه — rate limit */
  maxDocSubmissionsPerDay: number;
  /** فهرست محله‌های شهر — از ادمین مدیریت می‌شود؛ مبنا انتخاب مبدأ/مقصد و محدودهٔ کاری */
  serviceAreas: string[];
  /** رجیستری انواع بار — رونویسی پیش‌فرض vanetbar-core */
  loadTypes: { key: string; labelFa: string; isActive: boolean }[];
  /** رجیستری انواع خودرو — رونویسی پیش‌فرض */
  vehicleTypes: string[];
  /** انواع بار مشمول درصد بار حجیم */
  bulkyLoadTypes: string[];
}

/** تنظیمات جستجو و کشف — بیلد 019 (FTS5 + صفحه کشف مشتری؛ صفر هاردکد) */
export interface SearchSettings {
  /** بیشینه اندازه صفحه نتایج جستجو — پیش‌فرض ۲۰ */
  maxPageSize: number;
  /** تعداد آیتم‌های «برگزیده» در حالت بدون کوئری — پیش‌فرض ۶ */
  featuredCount: number;
  /** نمایش کارت ویژه «وانت بار دارم» در صفحه کشف */
  showVanetbarCard: boolean;
  /** پیشنهاد «شاید منظورتان این بود؟» در حالت بدون نتیجه (از تطابق نرم FTS5) */
  emptyQuerySuggestion: boolean;
  /** مدت نگهداری لاگ جستجوها به روز — پیش‌فرض ۹۰ (پاک‌سازی خودکار) */
  logRetentionDays: number;
  /** آخرین زمان بازسازی موفق ایندکس جستجو (ISO) — توسط endpoint بازسازی نوشته می‌شود، در UI ادمین فقط خوانده می‌شود */
  lastIndexRebuildAt: string | null;
  /** بیلد 020 — وزن گروه‌ها در رتبه‌بندی سرچ یکپارچه (blended) — بین ۰ تا ۲ */
  blendingWeights: SearchBlendingWeights;
}

/** وزن گروه‌های نتیجه در سرچ یکپارچه — بیلد 020، توسعه بیلد 022: + products */
export interface SearchBlendingWeights {
  posts: number;
  installers: number;
  shops: number;
  /** بیلد 022 — وزن محصولات در سرچ ترکیبی — پیش‌فرض ۰٫۹ */
  products: number;
}

/* ─────────── بیلد 020 — اسلایدشو تبلیغات (بنرها) ─────────── */

/** نوع لینک هر بنر */
export type BannerLinkType = "EXTERNAL" | "SHOP" | "INSTALLER" | "POST" | "NONE";

/** یک بنر اسلایدشو — ذخیره در PlatformSettings.banners (بدون مدل DB — همان JSON) */
export interface BannerItem {
  id: string;
  title: string;
  subtitle: string | null;
  /** عکس بنر — dataURL فشرده مشترک ۲۰۰KB یا URL */
  imageUrl: string;
  linkType: BannerLinkType;
  /** شناسه مقصد (فروشگاه/نصاب/آگهی) یا URL خارجی — برای NONE خالی */
  linkTarget: string | null;
  sortOrder: number;
  isActive: boolean;
  /** بازه نمایش اختیاری (ISO) — خارج از بازه بنر حذف می‌شود */
  startDate: string | null;
  endDate: string | null;
}

/* ─────────── بیلد 020 — خانه مشتری (Rich Home) ─────────── */

/** تنظیمات خانه مشتری — همه سکشن‌ها با سوئیچ روشن/خاموش از پنل ادمین */
export interface CustomerHomeSettings {
  showBanners: boolean;
  showVanetbar: boolean;
  showFeaturedInstallers: boolean;
  showFeaturedShops: boolean;
  showRecentPosts: boolean;
  /** تعداد آیتم هر سکشن — پیش‌فرض ۶ */
  featuredCount: number;
}

/* ─────────── بیلد 020 — آگهی مشتری ─────────── */

/** تنظیمات آگهی مشتری — همه سقف‌ها زنده از پنل ادمین */
export interface CustomerPostsSettings {
  /** حداکثر آگهی فعال همزمان برای هر مشتری — پیش‌فرض ۳ */
  maxActivePerCustomer: number;
  /** حداکثر عکس هر آگهی — پیش‌فرض ۵ */
  maxPhotosPerPost: number;
  /** الزام بودجه — پیش‌فرض false */
  requireBudget: boolean;
}

/* ─────────── بیلد 021 — آمار خودکار (Telemetry) + اعلان گروهی (Broadcast) ─────────── */

/** تنظیمات آمار خودکار پلتفرم — پاک‌سازی خودکار و تازه‌سازی داشبورد */
export interface AnalyticsSettings {
  /** مدت نگهداری رویدادهای AppEvent به روز — بعد از آن در پاک‌سازی ۲۴ ساعته حذف می‌شوند — پیش‌فرض ۳۶۵ */
  retentionDays: number;
  /** فاصله تازه‌سازی خودکار داشبورد ادمین به ثانیه — پیش‌فرض ۶۰ */
  autoRefreshSeconds: number;
}

/** تنظیمات اعلان گروهی — همه سقف‌ها زنده از پنل ادمین */
export interface BroadcastSettings {
  /** حداکثر مخاطب هر ارسال — پیش‌فرض ۱۰٬۰۰۰ */
  maxRecipientsPerSend: number;
  /** حداکثر حجم عکس اعلان به کیلوبایت — پیش‌فرض ۲۰۰، سقف ۵۰۰ */
  maxImageSizeKb: number;
  /** بالای این تعداد مخاطب، تأیید دوگانه الزامی است — پیش‌فرض ۵٬۰۰۰ */
  requireConfirmationOver: number;
}

/** تنظیمات موتور قیمت‌گذاری سفارش — بیلد 015 (دستور مالک، صفر هاردکد) */
export interface OrderPricingSettings {
  /** پیکربندی ماشین‌حساب به‌ازای کلید شغل (TRADES_REGISTRY) */
  calculator: Record<string, CalculatorTradePricing>;
  /** بازدید تصویری رایگان — حداکثر عکس و طول ویدئو */
  photoVisit: { enabled: boolean; maxPhotos: number; maxVideoSeconds: number };
  /** بازدید حضوری — بازه بیعانه و تقسیم بیعانه سوخته */
  inPersonVisit: {
    enabled: boolean;
    depositMin: number;
    depositMax: number;
    depositSplitOnForfeit: { platform: number; installer: number };
  };
}

/** تنظیمات خرید اقساطی — بیلد 015؛ تسویه واقعی در گام ۹ متصل می‌شود */
export interface BnplSettings {
  enabled: boolean;
  installmentsCount: number;
  minAmount: number;
  maxAmount: number;
  label: string;
}

/** تنظیمات قانون ۲ ساعته اولویت فروشگاه — بیلد 016 (دستور مالک) */
export interface OrderPrioritySettings {
  /** پنجره اولویت فروشگاه به دقیقه — پیش‌فرض ۱۲۰ (طبق سند مادر) */
  shopPriorityMinutes: number;
  /**
   * اگر true شد، مشتری می‌تواند بلافاصله کاری از نصاب غیروابسته هم قبول کند
   * (سایر پیشنهادها قفل پنجره ۲ ساعته نمی‌مانند). پیش‌فرض false.
   */
  customerCanOverridePriority: boolean;
}

/** تنظیمات پیشنهاد قیمت جایگزین (Counter-Offer) — بیلد 016 */
export interface ProposalSettings {
  /** کل موتور پیشنهاد روشن/خاموش — پیش‌فرض روشن */
  enabled: boolean;
  /** حداکثر پیشنهاد فعال روی هر سفارش — پیش‌فرض ۱۰ */
  maxActivePerOrder: number;
  /** مدت اعتبار هر پیشنهاد به ساعت — پیش‌فرض ۲۴ */
  validityHours: number;
  /**
   * حداقل اختلاف قیمت نسبت به پایین‌ترین پیشنهاد فعال (درصد) — ضد قیمت‌شکنی؛
   * پیش‌فرض ۰ یعنی آزاد. اگر ۵ شود، نصاب نمی‌تواند کمتر از ۵٪ پایین‌تر بدهد.
   */
  minAmountSpreadPercent: number;
}

/** تنظیمات تقویم ظرفیت نصاب — بیلد 016 */
export interface AvailabilitySettings {
  /** حداکثر شیفت در هر روز — پیش‌فرض ۴ */
  maxSlotsPerDay: number;
  /** مدت هر شیفت به دقیقه — پیش‌فرض ۱۲۰ */
  slotDurationMinutes: number;
  /** حداکثر روزهای قابل تعریف شیفت در آینده — پیش‌فرض ۳۰ */
  advanceBookingDays: number;
}

/* ═══════════ بیلد 017 — پرداخت امانی، درگاه پرداخت، گارانتی ═══════════ */

/** شناسه درگاه پرداخت — سندباکس پیش‌فرض؛ درگاه‌های واقعی با Credentials فعال می‌شوند */
export type PaymentGatewayId = "SANDBOX" | "ZARINPAL" | "IDPAY" | "NEXTPAY";

/** تنظیمات درگاه پرداخت — بیلد 017 (لایه انتزاعی؛ تا Credentials واقعی فقط سندباکس) */
export interface PaymentSettings {
  /** SANDBOX = همه پرداخت‌ها شبیه‌سازی‌شده | LIVE = درگاه واقعی (تا پیکربندی غیرفعال) */
  mode: "SANDBOX" | "LIVE";
  gateway: PaymentGatewayId;
  /** شناسه پذیرندگی — خالی تا پیکربندی واقعی */
  merchantId: string;
  /** پایه آدرس callback — خالی؛ از NEXT_PUBLIC_APP_URL پر می‌شود */
  callbackBaseUrl: string;
  /** انقضای نیت پرداخت به دقیقه — بدون هاردکد */
  intentExpiryMinutes: number;
}

/** تنظیمات پرداخت امانی — بیلد 017 (صفر هاردکد) */
export interface EscrowSettings {
  /** تقسیم بیعانه سوخته در لغو مشتری (روش بازدید حضوری) — درصد */
  forfeitSplitOnCancel: { platform: number; installer: number };
  /** پنجره تأیید خودکار مشتری به ساعت — پیش‌فرض ۲۴ */
  approvalWindowHours: number;
  /** حداقل تعداد عکس قبل/بعد */
  photoRequirements: { beforeMin: number; afterMin: number };
  /** سقف فاکتور متمم فعال روی هر سفارش — پیش‌فرض ۲ */
  maxSupplementaryInvoices: number;
  /** آستانه جریمه لغو نصاب در ۳۰ روز — اجرای واقعی در بیلد 020 */
  installerCancelPenaltyThreshold: number;
}

/** تنظیمات گارانتی نصب — بیلد 017؛ مدت به‌ازای کلید شغل TRADES_REGISTRY */
export interface WarrantySettings {
  enabled: boolean;
  perTradeMonths: Record<string, number>;
  /** پیشوند سریال گواهی — پیش‌فرض NK-WRT */
  serialPrefix: string;
}

/** تنظیمات تسویه شبا — بیلد 023 (صفر هاردکد؛ همه از پنل ادمین) */
export interface WithdrawalSettings {
  /** خاموشی کل قابلیت تسویه — پیش‌فرض روشن */
  enabled: boolean;
  /** حداقل مبلغ برداشت به تومان — پیش‌فرض ۱۰۰٬۰۰۰ */
  minAmount: number;
  /** مضرب گرد کردن مبلغ به تومان — پیش‌فرض ۱٬۰۰۰ */
  roundToToman: number;
  /** حداکثر مبلغ هر برداشت به تومان — پیش‌فرض ۵۰٬۰۰۰٬۰۰۰ */
  maxPerRequest: number;
  /** متن زمان پرداخت به کاربر — پیش‌فرض «۲ تا ۵ روز کاری» */
  processingDays: string;
  /** حداکثر درخواست در انتظار به‌ازای هر کاربر — پیش‌فرض ۱ */
  maxPendingPerUser: number;
}

/** تنظیمات لینک معرف ۳۰ روزه فروشگاه — بیلد 023 */
export interface ReferralSettings {
  enabled: boolean;
  /** پنجره اعتبار انتساب به روز — پیش‌فرض ۳۰ */
  windowDays: number;
  /** عمر کوکی nr_ref به روز — پیش‌فرض ۳۰ */
  cookieDays: number;
  /** سهم فروشگاه معرف از کمیسیون پلتفرم به درصد — پیش‌فرض ۵ */
  shopCommissionSharePercent: number;
  /** پایه آدرس لینک معرف */
  linkBaseUrl: string;
}

/** رفتار محصول ناموجود در ویترین — بیلد 024 (صفر هاردکد) */
export type OutOfStockBehavior = "SHOW_BADGE" | "HIDE_FROM_SHOWCASE";

/** انبار اختیاری فروشگاه — بیلد 024 (تمام کلیدها از پنل ادمین قابل تغییر زنده) */
export interface ShopInventorySettings {
  /** کلید سراسری — خاموش → انبار برای همه پنهان و بدون اعمال محدودیت خرید؛ داده‌ها حفظ می‌شوند */
  enabled: boolean;
  /** پیش‌فرض inventoryEnabled فروشگاه‌های جدید */
  defaultShopInventoryEnabled: boolean;
  /** پیش‌فرض trackStock محصولات جدید فروشگاه انباردار */
  defaultTrackStock: boolean;
  /** آستانه پیش‌فرض هشدار کم‌موجودی — وقتی فروشگاه و محصول آستانه اختصاصی نداشته باشند */
  defaultLowStockThreshold: number;
  /** SHOW_BADGE (نمایش بج ناموجود) | HIDE_FROM_SHOWCASE (حذف از ویترین/جستجو با لینک مستقیم روشن) */
  outOfStockBehavior: OutOfStockBehavior;
  /** نمایش «تنها X عدد باقی مانده» به مشتری */
  showLowStockCount: boolean;
  /** رزرو موجودی هنگام چک‌اوت سفارش محصول */
  reservationEnabled: boolean;
  /** عمر رزرو تا انقضای خودکار (دقیقه) — با lazy sweep آزاد می‌شود */
  reservationExpiryMinutes: number;
  /** بازگشت موجودی هنگام لغو سفارش پرداخت‌شده */
  restockOnCancel: boolean;
  /** بازگشت موجودی هنگام تأیید مرجوعی توسط ادمین */
  restockOnApprovedReturn: boolean;
  /** اجازه مقدار اصلاح کمتر از رزروشده/منفی در اصلاح دستی */
  allowNegativeStock: boolean;
  /** فاصله حداقلی بین دو هشدار LOW_STOCK برای یک محصول (ساعت) */
  lowStockAlertThrottleHours: number;
  /** سقف اقلام ورود گروهی */
  bulkAdjustMaxItems: number;
  /** نگه‌داری حرکات کاردکس به روز — ۰ = نامحدود */
  movementRetentionDays: number;
  /** گارد داخلی مهاجرت idempotent (نمایش در پنل ادمین فقط برای اطمینان) */
  inventoryMigrationDone: boolean;
}

/** پیکربندی گارانتی برای یک دسته شغلی */
export interface WarrantyCategoryConfig {
  /** کلید دسته شغلی — همان کلیدهای تخصص‌ها (specialties) */
  categoryKey: string;
  /** مدت گارانتی به ماه */
  months: number;
  /** مدت گارانتی اضافی به روز (برای تنظیم دقیق) */
  extraDays: number;
}

/** مدل درآمد پلتفرم از فروش محصولات فروشگاه — بیلد 022 (سند مادر) */
export type ShopRevenueModelMode = "PRODUCT_COMMISSION" | "FREE" | "SUBSCRIPTION";

export interface ShopRevenueModelSettings {
  /** PRODUCT_COMMISSION (درصدی از هر فروش) | FREE | SUBSCRIPTION */
  mode: ShopRevenueModelMode;
  /** درصد کارمزد محصول در مدل PRODUCT_COMMISSION — پیش‌فرض ۱۰ */
  percent: number;
  /** مبلغ کارمزد ثابت هر سفارش محصول (اگر مدل ثابت انتخاب شود) */
  fixedAmount: number;
}

/** سقف‌ها و قوانین محصولات فروشگاه — بیلد 022 (صفر هاردکد) */
export interface ProductSettings {
  maxPhotosPerProduct: number;
  maxPhotoSizeKb: number;
  featuredMaxPerShop: number;
  maxActivePerShop: number;
  lowStockThreshold: number;
  maxDiscountPercent: number;
  /** مهلت ارسال فروشگاه به ساعت — سپری شدن → تحویل خودکار (بیلد 023 lazy) */
  deliveryWindowHours: number;
  /** مهلت مرجوعی پس از تحویل به ساعت */
  returnWindowHours: number;
}

/** قوانین سبد خرید مشتری — بیلد 022 */
export interface CartSettings {
  maxQuantityPerItem: number;
  maxItems: number;
  /** اقلام قدیمی‌تر از این تعداد روز پاک‌سازی می‌شوند */
  expiryDays: number;
}

/** هزینه ارسال مرسوله — بیلد 022 (درگاه واقعی در بیلد 023) */
export interface ShippingSettings {
  /** هزینه پیش‌فرض ارسال هر سفارش محصول — تومان */
  defaultCost: number;
  /** بالای این مبلغ سبد، ارسال رایگان */
  freeMinSpend: number;
}

/** وزن‌های سه شاخص اعتبار در مدل رتبه‌بندی نصاب — بیلد 013 (هیچ عددی هاردکد نیست) */
export interface RatingWeights {
  /** وزن خوش‌قولی — پیش‌فرض ۰٫۴ */
  punctuality: number;
  /** وزن رضایت مشتری — پیش‌فرض ۰٫۴ */
  satisfaction: number;
  /** وزن کیفیت کار — پیش‌فرض ۰٫۲ */
  quality: number;
}

/** آستانه‌های برچسب اعتبار ستاره نصاب (بر مبنای امتیاز ۰ تا ۱۰۰) */
export interface RatingStarThresholds {
  /** «عالی» از این امتیاز به بالا */
  excellent: number;
  /** «خوب» از این امتیاز به بالا */
  good: number;
  /** «قابل قبول» از این امتیاز به بالا */
  fair: number;
}

/** مدل کامل تنظیمات پلتفرم — منبع یگانه اعداد تجاری */
export interface PlatformSettings {
  // ── درآمد از نصاب ──
  installerRevenueModel: InstallerRevenueModel;
  /** درصد کارمزد (اگر مدل PERCENTAGE) — پیش‌فرض ۱۵ */
  installerRevenuePercentage: number;
  /** مبلغ ثابت به تومان (اگر مدل FIXED) */
  installerRevenueFixedAmount: number;
  /** اشتراک ماهانه نصاب به تومان (اگر مدل SUBSCRIPTION) */
  installerSubscriptionMonthly: number;

  // ── سهم فروشگاه معرف ──
  /** درصد سهم فروشگاه معرف — از محل کارمزد پلتفرم پرداخت می‌شود (پیش‌فرض ۵) */
  referrerShopSharePercentage: number;

  // ── غرفه فروشگاه ──
  shopBoothModel: ShopBoothModel;
  shopBoothSubscriptionMonthly: number;
  shopBoothSalesPercentage: number;

  // ── بیعانه بازدید حضوری (قانون ضد تبانی) ──
  /** حداقل مبلغ بیعانه به تومان (پیش‌فرض ۵۰۰٬۰۰۰) */
  visitDepositMin: number;
  /** حداکثر مبلغ بیعانه به تومان (پیش‌فرض ۱٬۰۰۰٬۰۰۰) */
  visitDepositMax: number;
  /** مبلغ پیش‌فرض بیعانه که در اپ نمایش داده می‌شود */
  visitDepositDefault: number;
  /** سهم پلتفرم از بیعانه سوخته (درصد) — باقی با نصاب */
  visitDepositBurnPlatformShare: number;

  // ── گارانتی نصب ──
  warrantyEnabled: boolean;
  warrantyCategories: readonly WarrantyCategoryConfig[];

  // ── زمان‌بندی‌ها (ساعت) ──
  /** اولویت نصاب وابسته به فروشگاه — پیش‌فرض ۲ ساعت */
  affiliatedInstallerPriorityHours: number;
  /** مهلت تأیید کار توسط مشتری پس از آپلود عکس پایان کار — پیش‌فرض ۲۴ ساعت */
  customerApprovalDeadlineHours: number;
  /** مهلت تسویه‌حساب با نصاب پس از تأیید — پیش‌فرض ۲۴ ساعت */
  settlementDeadlineHours: number;
  /** حداکثر طول ویدئوی بازدید تصویری به ثانیه — پیش‌فرض ۱۵ */
  videoMaxSeconds: number;

  // ── روش‌های قیمت‌گذاری (روشن/خاموش هر روش) ──
  pricingMethodsEnabled: Record<PricingMethodId, boolean>;

  // ── خرید اقساطی (BNPL) ──
  bnplEnabled: boolean;
  /** تعداد اقساط — پیش‌فرض ۴ */
  bnplInstallments: number;
  /** برچسب نمایشی اقساط */
  bnplLabel: string;

  // ── پلیس خودکار چت (ضد خروج تراکنش از اپ) ──
  /** فیلد قدیمی — برای سازگاری UI همیشه با chat.censorEnabled همگام می‌ماند */
  chatPoliceEnabled: boolean;

  // ── چت امن با پلیس سانسور — بیلد 018 ──
  /** تنظیمات چت امن: سانسور شماره/آیدی، آستانه هشدار، آزادسازی با امانی */
  chat: ChatSettings;

  // ── خدمت وانت بار — بیلد 018 ──
  /** شعاع پوشش وانت بار و پیکربندی حمل */
  vanetbar: VanetbarSettings;

  // ── جستجو و کشف — بیلد 019 (FTS5) ──
  /** پیکربندی صفحه کشف مشتری و موتور جستجوی متحد */
  search: SearchSettings;

  // ── بیلد 020 — اسلایدشو تبلیغات ──
  /** بنرهای اسلایدشو — ذخیره در همین JSON (بدون جدول DB) */
  banners: BannerItem[];

  // ── بیلد 020 — خانه مشتری (Rich Home) ──
  /** سکشن‌های خانه مشتری و تعداد آیتم هر سکشن */
  customerHome: CustomerHomeSettings;

  // ── بیلد 020 — آگهی مشتری ──
  /** سقف‌های آگهی مشتری */
  customerPosts: CustomerPostsSettings;

  // ── بیلد 021 — آمار خودکار (Telemetry) ──
  /** پاک‌سازی خودکار رویدادها و تازه‌سازی داشبورد */
  analytics: AnalyticsSettings;

  // ── بیلد 021 — اعلان گروهی (Broadcast) ──
  /** سقف‌های ارسال اعلان گروهی */
  broadcast: BroadcastSettings;

  // ── بیلد 022 — بازار باسلامی (محصولات/سبد/ارسال/مدل درآمد فروشگاه) ──
  /** مدل درآمد پلتفرم از فروش محصولات */
  shopRevenueModel: ShopRevenueModelSettings;
  /** سقف‌ها و قوانین محصولات */
  product: ProductSettings;
  /** قوانین سبد خرید */
  cart: CartSettings;
  /** هزینه ارسال مرسوله */
  shipping: ShippingSettings;

  // ── احراز هویت ──
  /**
   * بیلد 025 و قبل — فیلد قدیمی برای سازگاری؛ با auth.otpEnabled همگام می‌ماند.
   * بیلد 026 — تنظیمات کامل احراز هویت در بخش auth.
   */
  otpEnabled: boolean;

  // ── بیلد 026 — احراز هویت OTP + سرویس پیامک ──
  /** سوئیچ‌ها، سقف‌ها و قفل‌های OTP — همه از ادمین */
  auth: AuthSettings;
  /** سرویس پیامک — کلید API فقط از env؛ هرگز در دیتابیس یا خروجی API نیست */
  sms: SmsSettings;

  // ── شهرهای فعال پلتفرم (قابل تعریف از پنل — بدون هاردکد شهر) ──
  cities: readonly string[];

  // ── مدل رتبه‌بندی نصاب (Trust Score Engine) — بیلد 013 ──
  /** وزن سه شاخص اعتبار (خوش‌قولی/رضایت/کیفیت) در محاسبه ستاره */
  ratingWeights: RatingWeights;
  /** آستانه برچسب اعتبار (عالی/خوب/قابل قبول) */
  ratingStarThresholds: RatingStarThresholds;
  /** ستاره بیشینه نمایشی — پیش‌فرض ۵ */
  ratingStarsMax: number;
  /** حداکثر تعداد نمونه‌کار هر نصاب — پیش‌فرض ۱۲ */
  maxPortfolioItems: number;

  // ── موتور قیمت‌گذاری سفارش و BNPL — بیلد 015 (گام ۵) ──
  /** پیکربندی سه روش قیمت‌گذاری — ماشین‌حساب/بازدید تصویری/بازدید حضوری */
  pricing: OrderPricingSettings;
  /** خرید اقساطی — در این بیلد فقط ثبت درخواست مشتری؛ تسویه واقعی گام ۹ */
  bnpl: BnplSettings;

  // ── قانون ۲ ساعته + پیشنهاد قیمت + تقویم ظرفیت — بیلد 016 (گام ۶) ──
  /** قانون ۲ ساعته اولویت فروشگاه */
  orderPriority: OrderPrioritySettings;
  /** پیشنهاد قیمت جایگزین (Counter-Offer) برای بازدید تصویری */
  proposal: ProposalSettings;
  /** تقویم ظرفیت خالی نصاب */
  availability: AvailabilitySettings;

  // ── بیلد 017 — پرداخت امانی + درگاه + گارانتی ──
  /** درگاه پرداخت (سندباکس تا پیکربندی واقعی) */
  payment: PaymentSettings;
  /** پرداخت امانی */
  escrow: EscrowSettings;
  /** گارانتی نصب به‌ازای هر شغل */
  warranty: WarrantySettings;

  // ── بیلد 023 — کیف پول یکپارچه + تسویه شبا + لینک معرف ──
  /** تسویه شبا با تأیید ادمین */
  withdrawal: WithdrawalSettings;
  /** لینک معرف ۳۰ روزه فروشگاه */
  referral: ReferralSettings;

  // ── بیلد 024 — انبار اختیاری فروشگاه ──
  /** انبار اختیاری فروشگاه + قوانین رزرو و هشدار */
  shopInventory: ShopInventorySettings;

  // ── بیلد 025 — امتیازدهی چندمعیاره ──
  /** پنجره‌ها، سقف نظر، وزن معیارها و حداقل تعداد برای نمایش عمومی */
  rating: RatingSettings;

  // ── بیلد 025 — شکایات و داوری ──
  /** سقف‌ها، SLA، اقدام مالی و تأیید دوم */
  complaints: ComplaintsSettings;

  // ── بیلد 025 — گزارش‌های جامع ──
  /** سقف بازه، سقف خروجی CSV و نگه‌داری */
  reports: ReportsSettings;

  // ── بیلد 026 — صفحات قانونی (CMS) ──
  /** درخواست پذیرش مجدد قوانین پس از تغییر نسخه در ورود بعدی */
  requireTermsReAcceptanceOnVersionChange: boolean;

  // ── بیلد 027 — موتور کمیسیون نصاب و وانت بار (S6) ──
  /** mode، درصد هر حرفه، وانت بار، ثابت، رایگان، حد/سقف و گرد کردن — همه از ادمین */
  revenueInstaller: RevenueInstallerSettings;

  // ── بیلد 027 — اجارهٔ غرفه فروشگاه (S7) ──
  /** کلید سراسری، دورهٔ رایگان، grace، تعلیق و رفتار تعلیق — همه از ادمین */
  shopBilling: ShopBillingSettings;

  // ── بیلد 028 — تبلیغات (S1–S7) ──
  /** کلیدهای بخش تبلیغات — همه از ادمین با اثر فوری روی کمپین‌های جدید */
  ads: AdsSettings;

  // ── بیلد 028 — پوش نوتیفیکیشن (S8–S13) ──
  /** کلیدهای بخش پوش — همه از ادمین */
  push: PushSettings;

  // ── بیلد 028 — ارائه‌دهندهٔ پوش ──
  /** NOOP | SANDBOX | EXPO | CUSTOM — بدون google-services.json عملاً NOOP */
  pushProvider: PushProviderId;
}

/** بخش امتیازدهی چندمعیاره — همه پنجره‌ها و سقف‌ها از ادمین قابل تغییر */
export interface RatingSettings {
  /** کلید سراسری — خاموش → دکمه امتیاز غیرفعال با پیام روشن */
  enabled: boolean;
  /** پنجره ثبت امتیاز از زمان تکمیل سفارش (روز) */
  submitWindowDays: number;
  /** پنجره ویرایش امتیاز توسط مشتری پس از ثبت (ساعت) — بعد از آن فقط ادمین */
  editWindowHours: number;
  /** پنجره پاسخ نصاب/فروشگاه به امتیاز (روز) — فقط یک‌بار */
  replyWindowDays: number;
  /** حداکثر طول نظر متنی (کاراکتر) */
  commentMaxLength: number;
  /** اجازه امتیاز ناشناس — نام مشتری در خروجی عمومی نمی‌آید */
  isAnonymousAllowed: boolean;
  /** وزن هر معیار در محاسبه نمره — کلید کد معیار؛ نرمال‌سازی خودکار */
  criteriaWeights: Record<string, number>;
  /** حداقل تعداد امتیاز برای نمایش عدد عمومی — کمتر از آن: «امتیاز کافی ثبت نشده» */
  minRatingsToDisplay: number;
  /** یادآوری یک‌بار امتیازدهی، X روز پس از تکمیل سفارش — ۰ = بدون یادآوری */
  reminderAfterDays: number;
}

/** بخش شکایات و داوری — SLA و اقدام مالی همه از ادمین */
export interface ComplaintsSettings {
  /** کلید سراسری — خاموش → دکمه ثبت شکایت پنهان؛ پرونده‌های موجود حفظ می‌شوند */
  enabled: boolean;
  /** سقف شکایت باز هم‌زمان هر کاربر */
  maxOpenPerUser: number;
  /** SLA حل بر اساس اولویت (ساعت) — محاسبه lazy روی خواندن */
  slaHours: Record<ComplaintPriority, number>;
  /** مبالغ بالای این سقف (تومان) نیاز به تأیید دوم مدیر ارشد دارند */
  dualApprovalAmount: number;
  /** قفل escrow سفارش تا حل شکایت — پیش‌فرض روشن */
  freezeEscrowOnOpen: boolean;
  /** اجازه ثبت بدهی منفی در کیف پول طرف مقابل وقتی موجودی کافی نیست */
  allowNegativeRecovery: boolean;
  /** مقصد جریمه: واریز به کیف پول مشتری یا پلتفرم */
  penaltyRecipient: "CUSTOMER" | "PLATFORM";
  /** مدت نمایش برچسب هشدار روی پروفایل پس از جریمه (روز) */
  penaltyVisibilityDays: number;
  /** حداکثر تعداد پیوست برای هر پرونده */
  attachmentMaxCount: number;
  /** حداکثر طول هر پیام گفتگو (کاراکتر) */
  messageMaxLength: number;
}

/** بخش گزارش‌های جامع — سقف‌ها همه از ادمین */
export interface ReportsSettings {
  /** سقف بازه «همه دوره» به روز — ضد کوئری بی‌کران */
  maxRangeDays: number;
  /** سقف سطرهای خروجی CSV */
  maxExportRows: number;
  /** بازه پیش‌فرض گزارش‌ها */
  defaultRange: ReportRange;
  /** نگه‌داری داده گزارش به روز — ۰ = نامحدود */
  retentionDays: number;
}

/** مقادیر پیش‌فرض — فقط مقدار اولیه سیستم؛ ادمین می‌تواند همه را زنده تغییر دهد */
export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  installerRevenueModel: "PERCENTAGE",
  installerRevenuePercentage: 15,
  installerRevenueFixedAmount: 0,
  installerSubscriptionMonthly: 0,

  referrerShopSharePercentage: 5,

  shopBoothModel: "FREE",
  shopBoothSubscriptionMonthly: 0,
  shopBoothSalesPercentage: 0,

  visitDepositMin: 500_000,
  visitDepositMax: 1_000_000,
  visitDepositDefault: 500_000,
  visitDepositBurnPlatformShare: 30,

  warrantyEnabled: true,
  warrantyCategories: [],

  affiliatedInstallerPriorityHours: 2,
  customerApprovalDeadlineHours: 24,
  settlementDeadlineHours: 24,
  videoMaxSeconds: 15,

  pricingMethodsEnabled: {
    SMART_CALCULATOR: true,
    PHOTO_VIDEO_VISIT: true,
    ON_SITE_DEPOSIT: true,
  },

  bnplEnabled: true,
  bnplInstallments: 4,
  bnplLabel: "امکان پرداخت در ۴ قسط بدون چک و ضامن",

  chatPoliceEnabled: true,

  // ── بیلد 018 — چت امن با پلیس سانسور؛ همه اعداد از پنل ادمین زنده قابل تغییرند ──
  chat: {
    chatEnabled: true,
    censorEnabled: true,
    censorWarningThreshold: 3,
    unlockOnEscrow: true,
    maxMessageLength: 2000,
    maxAttachmentKb: 200,
    pollIntervalSeconds: 3,
  },

  // ── بیلد 018 — خدمت وانت بار + بیلد 027 — پنل مستقل (همهٔ اعداد از ادمین) ──
  vanetbar: {
    coverageRadiusKm: 50,
    enabled: true,
    defaultPricingMethod: "PROPOSAL",
    allowCalculator: true,
    calculator: {
      baseFare: 200_000,
      distanceBands: [
        { maxKm: 5, price: 200_000 },
        { maxKm: 10, price: 350_000 },
        { maxKm: 20, price: 550_000 },
        { maxKm: 999, price: 800_000 },
      ],
      freeFloors: 1,
      floorSurchargePerFloor: 50_000,
      helperFee: 100_000,
      nightSurchargePercent: 20,
      nightStartHour: 21,
      nightEndHour: 6,
      bulkySurchargePercent: 15,
    },
    maxPhotos: 5,
    photoMaxKb: 200,
    requireVehicleVerification: true,
    proposalValidityHours: 24,
    maxActiveProposalsPerOrder: 10,
    calendarMaxSlotsPerDay: 4,
    insuranceExpiryBlocksOrders: true,
    expiryWarningDaysBefore: 14,
    cancelFeePercentAfterHeld: 5,
    maxOrdersPerCustomerPerDay: 10,
    maxProposalsPerProviderPerDay: 30,
    maxDocSubmissionsPerDay: 5,
    serviceAreas: ["مرکز شهر", "شمال شهر", "جنوب شهر", "شرق شهر", "غرب شهر"],
    loadTypes: [...TRANSPORT_LOAD_TYPES_DEFAULT],
    vehicleTypes: [...VEHICLE_TYPES_DEFAULT],
    bulkyLoadTypes: ["moving", "building_materials", "knauf_panels", "large_appliances"],
  },

  // ── بیلد 027 — موتور کمیسیون + اجارهٔ غرفه (پیش‌فرض‌ها از هستهٔ مشترک) ──
  revenueInstaller: { ...REVENUE_INSTALLER_DEFAULT, percentByTrade: {}, fixedByTrade: {}, freeTrades: [] },

  // ── بیلد 028 — تبلیغات + پوش (پیش‌فرض‌ها طبق سند مادر؛ همه از ادمین زنده قابل تغییر) ──
  ads: {
    enabled: true,
    requireApproval: true,
    sliderMaxSlides: 6,
    sliderAutoplaySeconds: 5,
    imageAspectRatio: "16:9",
    maxImageSizeKb: 200,
    maxTitleLength: 40,
    maxSubtitleLength: 60,
    frequencyCapPerDay: 5,
    minVisibleSeconds: 1,
    maxActiveCampaignsPerAdvertiser: 3,
    allowWalletPayment: true,
    allowGatewayPayment: true,
    refundPolicyOnCancelMidRun: "NO_REFUND",
    eventRetentionDays: 90,
    maintainFloorExposure: true,
    durationDiscountTiers: [
      { minDays: 3, percent: 10 },
      { minDays: 7, percent: 20 },
      { minDays: 30, percent: 30 },
    ],
    platformFreeAdAllowed: true,
    inquiryMaxPerIpPerDay: 3,
    purchaseMaxPerUserPerDay: 10,
    cancelMaxPerUserPerDay: 20,
  },
  push: {
    pushEnabled: true,
    askPermissionOnFirstLaunch: true,
    reaskAfterDays: 7,
    adminBroadcastMaxPerDay: 5,
    requireConfirmationOver: 5000,
    merchantPromoMaxPerDay: 1,
    merchantPromoMaxPerWeek: 3,
    merchantPromoMaxRecipients: 500,
    merchantPromoRequiresApprovalOver: 200,
    quietHoursEnabled: true,
    quietHoursStart: "08:00",
    quietHoursEnd: "22:00",
    pushTtlSeconds: 86_400,
    maxTitleLength: 60,
    maxBodyLength: 200,
    receiptCheckEnabled: true,
    receiptCheckAfterMinutes: 60,
    batchSize: 100,
    disableFCMGracefully: true,
    maxPerThreadPer15Min: 3,
    tokenIdleDeactivateDays: 90,
  },
  pushProvider: "EXPO",
  shopBilling: {
    ...SHOP_BILLING_DEFAULT,
    reminderDaysBeforeDue: [...SHOP_BILLING_DEFAULT.reminderDaysBeforeDue],
  },

  // ── بیلد 019 — جستجو و کشف (FTS5) ──
  search: {
    maxPageSize: 20,
    featuredCount: 6,
    showVanetbarCard: true,
    emptyQuerySuggestion: true,
    logRetentionDays: 90,
    lastIndexRebuildAt: null,
    // ── بیلد 020 — وزن گروه‌ها در سرچ یکپارچه ──
    blendingWeights: { posts: 0.8, installers: 1.0, shops: 1.0, products: 0.9 },
  },

  // ── بیلد 020 — اسلایدشو تبلیغات (ادمین از پنل بنر اضافه می‌کند) ──
  banners: [],

  // ── بیلد 020 — خانه مشتری ──
  customerHome: {
    showBanners: true,
    showVanetbar: true,
    showFeaturedInstallers: true,
    showFeaturedShops: true,
    showRecentPosts: true,
    featuredCount: 6,
  },

  // ── بیلد 020 — آگهی مشتری ──
  customerPosts: {
    maxActivePerCustomer: 3,
    maxPhotosPerPost: 5,
    requireBudget: false,
  },

  // ── بیلد 021 — آمار خودکار ──
  analytics: {
    retentionDays: 365,
    autoRefreshSeconds: 60,
  },

  // ── بیلد 021 — اعلان گروهی ──
  broadcast: {
    maxRecipientsPerSend: 10_000,
    maxImageSizeKb: 200,
    requireConfirmationOver: 5_000,
  },

  // ── بیلد 022 — بازار باسلامی (هیچ عددی در کد هاردکد نیست) ──
  shopRevenueModel: { mode: "PRODUCT_COMMISSION", percent: 10, fixedAmount: 0 },
  product: {
    maxPhotosPerProduct: 5,
    maxPhotoSizeKb: 200,
    featuredMaxPerShop: 6,
    maxActivePerShop: 500,
    lowStockThreshold: 5,
    maxDiscountPercent: 90,
    deliveryWindowHours: 72,
    returnWindowHours: 48,
  },
  cart: {
    maxQuantityPerItem: 20,
    maxItems: 50,
    expiryDays: 30,
  },
  shipping: {
    defaultCost: 50_000,
    freeMinSpend: 500_000,
  },

  otpEnabled: false,

  // ── شهرهای فعال پلتفرم — بیلد 010 (دستور مالک): شهر شروع = بم؛ افزودن
  //    شهرهای جدید فقط از پنل مدیریت (بخش تنظیمات → «شهرهای فعال پلتفرم»)
  //    یا همین آرایه انجام می‌شود و هیچ شهری در کد هاردکد نشده است.
  cities: ["بم"],

  // ── مدل رتبه‌بندی نصاب — بیلد 013 (دستور مالک): ستاره از میانگین وزن‌دار
  //    سه شاخص اعتبار محاسبه می‌شود؛ همه وزن‌ها/آستانه‌ها از پنل ادمین
  //    قابل ویرایش زنده‌اند (packages/shared/src/rating.ts).
  ratingWeights: { punctuality: 0.4, satisfaction: 0.4, quality: 0.2 },
  ratingStarThresholds: { excellent: 85, good: 70, fair: 50 },
  ratingStarsMax: 5,
  maxPortfolioItems: 12,

  // ── بیلد 015 — پیکربندی اولیه سه روش قیمت‌گذاری برای ۴ شغل فعال؛ ادمین
  //    همه را زنده از پنل (تنظیمات → مدل قیمت‌گذاری و BNPL) تغییر می‌دهد.
  pricing: {
    calculator: DEFAULT_CALCULATOR_PRICING(),
    photoVisit: { enabled: true, maxPhotos: 5, maxVideoSeconds: 15 },
    inPersonVisit: {
      enabled: true,
      depositMin: 500_000,
      depositMax: 1_000_000,
      depositSplitOnForfeit: { platform: 50, installer: 50 },
    },
  },
  bnpl: {
    enabled: true,
    installmentsCount: 4,
    minAmount: 2_000_000,
    maxAmount: 100_000_000,
    label: "۴ قسط بدون چک و ضامن",
  },

  // ── بیلد 016 — قانون ۲ ساعته + پیشنهاد قیمت + تقویم ظرفیت (گام ۶)؛
  //    همه از پنل ادمین زنده قابل ویرایش‌اند (صفر هاردکد).
  orderPriority: { shopPriorityMinutes: 120, customerCanOverridePriority: false },
  proposal: { enabled: true, maxActivePerOrder: 10, validityHours: 24, minAmountSpreadPercent: 0 },
  availability: { maxSlotsPerDay: 4, slotDurationMinutes: 120, advanceBookingDays: 30 },

  // ── بیلد 017 — پرداخت امانی + درگاه سندباکس + گارانتی؛ ادمین همه را زنده
  //    از پنل (تنظیمات → درگاه پرداخت / پرداخت امانی و گارانتی) تغییر می‌دهد.
  payment: {
    mode: "SANDBOX",
    gateway: "SANDBOX",
    merchantId: "",
    callbackBaseUrl: "",
    intentExpiryMinutes: 60,
  },
  escrow: {
    forfeitSplitOnCancel: { platform: 50, installer: 50 },
    approvalWindowHours: 24,
    photoRequirements: { beforeMin: 1, afterMin: 1 },
    maxSupplementaryInvoices: 2,
    installerCancelPenaltyThreshold: 3,
  },
  warranty: {
    enabled: true,
    perTradeMonths: {
      knauf_worker: 6,
      wallpaper_worker: 3,
      curtain_installer: 6,
      tv_wall_installer: 3,
    },
    serialPrefix: "NK-WRT",
  },

  // ── بیلد 023 — تسویه شبا با تأیید ادمین (صفر هاردکد) ──
  withdrawal: {
    enabled: true,
    minAmount: 100_000,
    roundToToman: 1_000,
    maxPerRequest: 50_000_000,
    processingDays: "۲ تا ۵ روز کاری",
    maxPendingPerUser: 1,
  },
  // ── بیلد 023 — لینک معرف ۳۰ روزه فروشگاه ──
  referral: {
    enabled: true,
    windowDays: 30,
    cookieDays: 30,
    shopCommissionSharePercent: 5,
    linkBaseUrl: "https://app.nirookar.ir",
  },

  // ── بیلد 024 — انبار اختیاری فروشگاه ──
  shopInventory: {
    enabled: true,
    defaultShopInventoryEnabled: false,
    defaultTrackStock: false,
    defaultLowStockThreshold: 5,
    outOfStockBehavior: "SHOW_BADGE",
    showLowStockCount: true,
    reservationEnabled: true,
    reservationExpiryMinutes: 30,
    restockOnCancel: true,
    restockOnApprovedReturn: true,
    allowNegativeStock: false,
    lowStockAlertThrottleHours: 24,
    bulkAdjustMaxItems: 500,
    movementRetentionDays: 0,
    inventoryMigrationDone: false,
  },

  // ── بیلد 025 — امتیازدهی چندمعیاره ──
  rating: {
    enabled: true,
    submitWindowDays: 30,
    editWindowHours: 24,
    replyWindowDays: 14,
    commentMaxLength: 500,
    isAnonymousAllowed: true,
    criteriaWeights: {
      punctuality: 1,
      satisfaction: 1,
      quality: 1,
      product_quality: 1,
      shipping_speed: 1,
      responsiveness: 1,
    },
    minRatingsToDisplay: 3,
    reminderAfterDays: 7,
  },

  // ── بیلد 025 — شکایات و داوری ──
  complaints: {
    enabled: true,
    maxOpenPerUser: 3,
    slaHours: { LOW: 96, NORMAL: 48, HIGH: 24, URGENT: 8 },
    dualApprovalAmount: 5_000_000,
    freezeEscrowOnOpen: true,
    allowNegativeRecovery: false,
    penaltyRecipient: "CUSTOMER",
    penaltyVisibilityDays: 90,
    attachmentMaxCount: 5,
    messageMaxLength: 2000,
  },

  // ── بیلد 025 — گزارش‌های جامع ──
  reports: {
    maxRangeDays: 365,
    maxExportRows: 10_000,
    defaultRange: "30d",
    retentionDays: 90,
  },

  // ── بیلد 026 — احراز هویت OTP ──
  auth: {
    otpEnabled: false,
    signupOtpEnabled: false,
    loginOtpEnabled: false,
    recoveryOtpEnabled: false,
    recoveryMethod: "BOTH",
    otpLength: 5,
    otpTtlSeconds: 120,
    resendCooldownSeconds: 60,
    maxAttempts: 5,
    maxPerHourPerPhone: 5,
    maxPerDayPerPhone: 10,
    maxPerHourPerIp: 20,
    lockoutMinutes: 30,
    requireTermsAcceptance: true,
    forceLogoutAllSessionsOnReset: true,
  },

  // ── بیلد 026 — سرویس پیامک (کلید API فقط از env) ──
  sms: {
    smsMode: "SANDBOX",
    provider: "SANDBOX",
    senderNumber: "",
    otpTemplateId: "",
    providerStatus: "SANDBOX",
  },

  // ── بیلد 026 — صفحات قانونی ──
  requireTermsReAcceptanceOnVersionChange: true,
};

/**
 * پیکربندی اولیه ماشین‌حساب ۴ شغل فعال — بیلد 015 (دستور مالک).
 * هر extra «به‌ازای هر واحد» اضافه می‌شود (packages/shared/order-core.ts).
 * این فقط «مقدار اولیه» است و ادمین هر عدد را زنده تغییر می‌دهد.
 */
export function DEFAULT_CALCULATOR_PRICING(): Record<string, CalculatorTradePricing> {
  return {
    knauf_worker: {
      unitType: "m2",
      basePrice: 280_000,
      extras: [
        { label: "با عایق صوتی", priceDelta: 60_000 },
        { label: "دو جداره", priceDelta: 45_000 },
        { label: "نور مخفی", priceDelta: 85_000 },
      ],
    },
    wallpaper_worker: {
      unitType: "meter",
      basePrice: 150_000,
      extras: [
        { label: "دور چسب", priceDelta: 18_000 },
        { label: "وارگ", priceDelta: 28_000 },
        { label: "کاغذ پریمیوم", priceDelta: 55_000 },
      ],
    },
    curtain_installer: {
      unitType: "meter",
      basePrice: 90_000,
      extras: [
        { label: "نصب ریل", priceDelta: 45_000 },
        { label: "پرده برقی", priceDelta: 180_000 },
        { label: "پانچ دوبل", priceDelta: 22_000 },
      ],
    },
    tv_wall_installer: {
      unitType: "count",
      basePrice: 3_200_000,
      extras: [
        { label: "بدون نور", priceDelta: 0 },
        { label: "با نور RGB", priceDelta: 1_150_000 },
        { label: "طبقه/پله", priceDelta: 850_000 },
      ],
    },

    // ── بیلد 018 — وانت بار: قیمت پایه شروع + قیمت هر کیلومتر + extras ثابت ──
    pickup_truck_driver: {
      unitType: "km",
      basePrice: 180_000,
      perKmPrice: 14_000,
      extras: [
        { label: "طبقه/پله", priceDelta: 90_000 },
        { label: "حمل با کمک‌کار", priceDelta: 220_000 },
        { label: "زمان شب", priceDelta: 120_000 },
        { label: "بار حجیم (دکوراسیون و صفحه)", priceDelta: 180_000 },
      ],
    },
  };
}

/** برچسب‌های فارسی مدل درآمد نصاب */
export const INSTALLER_REVENUE_MODEL_FA: Record<InstallerRevenueModel, string> = {
  PERCENTAGE: "درصدی از هر سفارش",
  FIXED: "مبلغ ثابت هر سفارش",
  SUBSCRIPTION: "اشتراک ماهانه",
};

/** برچسب‌های فارسی مدل غرفه فروشگاه */
export const SHOP_BOOTH_MODEL_FA: Record<ShopBoothModel, string> = {
  FREE: "کاملاً رایگان",
  SUBSCRIPTION: "اشتراک ماهانه",
  SALES_PERCENTAGE: "درصدی از فروش",
};

/** برچسب‌های فارسی سه روش قیمت‌گذاری + توضیح صادقانه هر روش */
export const PRICING_METHOD_FA: Record<PricingMethodId, { title: string; description: string }> = {
  SMART_CALCULATOR: {
    title: "محاسبه هوشمند (متراژ/تعداد)",
    description:
      "مشتری متراژ یا تعداد را وارد می‌کند و قیمت دقیق نصب لحظه‌ای محاسبه می‌شود.",
  },
  PHOTO_VIDEO_VISIT: {
    title: "بازدید تصویری رایگان",
    description:
      "مشتری عکس و ویدئوی کوتاه می‌فرستد و نصاب‌ها قیمت می‌دهند؛ شماره تماس و آدرس دقیق تا قبل از پرداخت قفل است.",
  },
  ON_SITE_DEPOSIT: {
    title: "بازدید حضوری با بیعانه اجباری",
    description:
      "مشتری بیعانه بازدید را پرداخت امانی می‌کند تا آدرس باز شود؛ در صورت ثبت سفارش اصلی، بیعانه از فاکتور نهایی کسر می‌شود و در صورت لغو برای کار خارج از اپ، سوخت و بین پلتفرم و نصاب تقسیم می‌شود.",
  },
};

/** قواعد اعتبارسنجی مقادیر تنظیمات (سمت پنل و سرور یکی است) */
export const PLATFORM_SETTINGS_LIMITS = {
  percentage: { min: 0, max: 100 },
  fixedAmount: { min: 0, max: 10_000_000_000 },
  deposit: { min: 0, max: 100_000_000 },
  hours: { min: 0.5, max: 720 },
  videoSeconds: { min: 5, max: 120 },
  bnplInstallments: { min: 2, max: 12 },
  warrantyMonths: { min: 0, max: 120 },
  warrantyExtraDays: { min: 0, max: 365 },
  ratingWeight: { min: 0, max: 1 },
  ratingThreshold: { min: 0, max: 100 },
  ratingStarsMax: { min: 1, max: 10 },
  maxPortfolioItems: { min: 1, max: 36 },
  // ── بیلد 015 — موتور قیمت‌گذاری ──
  maxPhotos: { min: 1, max: 10 },
  calculatorBasePrice: { min: 0, max: 1_000_000_000 },
  /** مبلغ extra می‌تواند تخفیف (منفی) هم باشد */
  calculatorPriceDelta: { min: -100_000_000, max: 100_000_000 },
  bnplAmount: { min: 0, max: 10_000_000_000 },
  calculatorQuantity: { min: 1, max: 100_000 },
  photoDescriptionLength: { min: 1, max: 500 },
  // ── بیلد 016 — اولویت فروشگاه / پیشنهاد قیمت / تقویم ظرفیت ──
  shopPriorityMinutes: { min: 15, max: 2880 },
  proposalMaxActivePerOrder: { min: 1, max: 50 },
  proposalValidityHours: { min: 1, max: 168 },
  proposalMinAmountSpreadPercent: { min: 0, max: 50 },
  maxSlotsPerDay: { min: 1, max: 12 },
  slotDurationMinutes: { min: 30, max: 600 },
  advanceBookingDays: { min: 1, max: 90 },
  proposalAmount: { min: 0, max: 10_000_000_000 },
  proposalDurationMinutes: { min: 15, max: 2880 },
  proposalIntroLength: { min: 0, max: 300 },
  // ── بیلد 017 — پرداخت امانی / درگاه / گارانتی ──
  intentExpiryMinutes: { min: 5, max: 1440 },
  maxSupplementaryInvoices: { min: 0, max: 10 },
  photoMinCount: { min: 0, max: 5 },
  approvalWindowHoursEscrow: { min: 1, max: 720 },
  installerCancelPenaltyThreshold: { min: 1, max: 20 },
  serialPrefixMaxLen: 24,
  // ── بیلد 018 — چت امن و وانت بار ──
  censorWarningThreshold: { min: 1, max: 20 },
  chatMaxMessageLength: { min: 100, max: 4000 },
  chatMaxAttachmentKb: { min: 50, max: 500 },
  chatPollIntervalSeconds: { min: 2, max: 30 },
  vanetbarCoverageRadiusKm: { min: 5, max: 2000 },
  vanetbarPerKmPrice: { min: 0, max: 1_000_000 },
  // ── بیلد 027 — وانت بار / کمیسیون / اجارهٔ غرفه ──
  vanetbarBaseFare: { min: 0, max: 1_000_000_000 },
  vanetbandBandKm: { min: 1, max: 5000 },
  vanetbarFloors: { min: 0, max: 50 },
  vanetbarSurchargePercent: { min: 0, max: 200 },
  vanetbarNightHour: { min: 0, max: 23 },
  vanetbarPhotosMax: { min: 0, max: 10 },
  vanetbarPhotoKb: { min: 50, max: 500 },
  vanetbarValidityHours: { min: 1, max: 168 },
  vanetbarActiveProposals: { min: 1, max: 50 },
  vanetbarExpiryWarningDays: { min: 0, max: 180 },
  vanetbarCancelFeePercent: { min: 0, max: 50 },
  vanetbarRateLimitPerDay: { min: 1, max: 200 },
  vanetbarServiceAreasMax: 200,
  vanetbarServiceAreaLength: { min: 2, max: 60 },
  commissionPercent: { min: 0, max: 100 },
  commissionFixed: { min: 0, max: 1_000_000_000 },
  commissionMinMax: { min: 0, max: 1_000_000_000 },
  rentTrialMonths: SHOP_BILLING_LIMITS.freeTrialMonths,
  rentMonthlyAmount: SHOP_BILLING_LIMITS.monthlyAmount,
  rentGraceDays: SHOP_BILLING_LIMITS.graceDays,
  rentBillingDay: SHOP_BILLING_LIMITS.billingDay,
  rentReminderDay: SHOP_BILLING_LIMITS.reminderDays,
  // ── بیلد 019 — جستجو و کشف ──
  searchMaxPageSize: { min: 5, max: 100 },
  searchFeaturedCount: { min: 3, max: 20 },
  searchLogRetentionDays: { min: 7, max: 365 },
  // ── بیلد 020 — سرچ یکپارچه / خانه مشتری / آگهی / بنر ──
  blendingWeight: { min: 0, max: 2 },
  customerHomeFeaturedCount: { min: 3, max: 20 },
  customerPostsMaxActive: { min: 1, max: 20 },
  customerPostsMaxPhotos: { min: 0, max: 5 },
  bannersMaxCount: 10,
  bannerSortOrder: { min: 0, max: 999 },
  // ── بیلد 021 — آمار خودکار / اعلان گروهی ──
  analyticsRetentionDays: { min: 30, max: 730 },
  analyticsAutoRefreshSeconds: { min: 15, max: 600 },
  broadcastMaxRecipients: { min: 1, max: 100_000 },
  broadcastMaxImageSizeKb: { min: 50, max: 500 },
  broadcastRequireConfirmationOver: { min: 1, max: 100_000 },
  // ── بیلد 022 — بازار باسلامی ──
  productMaxPhotosPerProduct: { min: 1, max: 10 },
  productMaxPhotoSizeKb: { min: 50, max: 500 },
  productFeaturedMaxPerShop: { min: 0, max: 50 },
  productMaxActivePerShop: { min: 1, max: 5_000 },
  productLowStockThreshold: { min: 1, max: 100 },
  productMaxDiscountPercent: { min: 10, max: 100 },
  productDeliveryWindowHours: { min: 1, max: 720 },
  productReturnWindowHours: { min: 1, max: 720 },
  cartMaxQuantityPerItem: { min: 1, max: 100 },
  cartMaxItems: { min: 1, max: 200 },
  cartExpiryDays: { min: 1, max: 180 },
  shippingDefaultCost: { min: 0, max: 10_000_000 },
  shippingFreeMinSpend: { min: 0, max: 1_000_000_000 },
  shopRevenuePercent: { min: 0, max: 50 },
  // ── بیلد 023 — تسویه شبا / لینک معرف ──
  withdrawalMinAmount: { min: 10_000, max: 10_000_000 },
  withdrawalRoundToToman: { min: 1_000, max: 100_000 },
  withdrawalMaxPerRequest: { min: 100_000, max: 1_000_000_000 },
  withdrawalMaxPendingPerUser: { min: 1, max: 10 },
  withdrawalProcessingDaysMaxLen: 80,
  referralWindowDays: { min: 1, max: 365 },
  referralCookieDays: { min: 1, max: 365 },
  referralSharePercent: { min: 0, max: 50 },
  // ── بیلد 024 — انبار اختیاری فروشگاه ──
  shopInventoryDefaultLowStockThreshold: { min: 1, max: 500 },
  shopInventoryReservationExpiryMinutes: { min: 5, max: 1440 },
  shopInventoryLowStockAlertThrottleHours: { min: 1, max: 168 },
  shopInventoryBulkAdjustMaxItems: { min: 1, max: 2000 },
  shopInventoryMovementRetentionDays: { min: 0, max: 3650 },
  // ── بیلد 025 — امتیازدهی / شکایات / گزارش‌ها ──
  ratingSubmitWindowDays: { min: 1, max: 365 },
  ratingEditWindowHours: { min: 1, max: 720 },
  ratingReplyWindowDays: { min: 1, max: 365 },
  ratingCommentMaxLength: { min: 0, max: 2000 },
  ratingMinRatingsToDisplay: { min: 1, max: 100 },
  ratingReminderAfterDays: { min: 0, max: 90 },
  ratingCriteriaWeight: { min: 0, max: 100 },
  complaintsMaxOpenPerUser: { min: 1, max: 50 },
  complaintsSlaHours: { min: 1, max: 720 },
  complaintsDualApprovalAmount: { min: 0, max: 10_000_000_000 },
  complaintsPenaltyVisibilityDays: { min: 0, max: 3650 },
  complaintsAttachmentMaxCount: { min: 0, max: 10 },
  complaintsMessageMaxLength: { min: 100, max: 8000 },
  reportsMaxRangeDays: { min: 7, max: 3650 },
  reportsMaxExportRows: { min: 100, max: 100_000 },
  reportsRetentionDays: { min: 0, max: 3650 },
  // ── بیلد 026 — احراز هویت OTP ──
  authOtpLength: { min: 4, max: 8 },
  authOtpTtlSeconds: { min: 30, max: 600 },
  authResendCooldownSeconds: { min: 15, max: 300 },
  authMaxAttempts: { min: 2, max: 10 },
  authMaxPerHourPerPhone: { min: 1, max: 20 },
  authMaxPerDayPerPhone: { min: 2, max: 50 },
  authMaxPerHourPerIp: { min: 5, max: 100 },
  authLockoutMinutes: { min: 1, max: 1440 },
  // ── بیلد 028 — تبلیغات / پوش ──
  adsSliderMaxSlides: { min: 1, max: 12 },
  adsAutoplaySeconds: { min: 2, max: 30 },
  adsMaxImageSizeKb: { min: 50, max: 500 },
  adsMaxTitleLength: { min: 10, max: 120 },
  adsMaxSubtitleLength: { min: 0, max: 200 },
  adsFrequencyCap: { min: 1, max: 50 },
  adsMinVisibleSeconds: { min: 0, max: 10 },
  adsMaxActiveCampaigns: { min: 1, max: 50 },
  adsEventRetentionDays: { min: 7, max: 730 },
  adsInquiryPerDay: { min: 1, max: 50 },
  adsPurchasePerDay: { min: 1, max: 100 },
  adsCancelPerDay: { min: 1, max: 100 },
  adsDiscountPercent: { min: 0, max: 90 },
  adsDiscountMinDays: { min: 1, max: 90 },
  pushReaskDays: { min: 1, max: 90 },
  pushBroadcastPerDay: { min: 1, max: 100 },
  pushConfirmationOver: { min: 1, max: 500_000 },
  pushMerchantMaxPerDay: { min: 1, max: 50 },
  pushMerchantMaxPerWeek: { min: 1, max: 100 },
  pushMerchantMaxRecipients: { min: 1, max: 100_000 },
  pushQuietHour: { min: 0, max: 23 },
  pushTtlSeconds: { min: 300, max: 604_800 },
  pushMaxTitleLength: { min: 20, max: 120 },
  pushMaxBodyLength: { min: 50, max: 500 },
  pushReceiptAfterMinutes: { min: 5, max: 720 },
  pushBatchSize: { min: 10, max: 100 },
  pushMaxPerThread: { min: 1, max: 20 },
  pushTokenIdleDays: { min: 30, max: 365 },
} as const;

/** محدود کردن عدد ورودی به بازه مجاز — در پنل ادمین و سرور یکسان استفاده می‌شود */
export function clampToRange(value: number, range: { min: number; max: number }): number {
  if (Number.isNaN(value)) return range.min;
  return Math.min(range.max, Math.max(range.min, value));
}

/**
 * پاک‌سازی و اعتبارسنجی شیء تنظیمات ورودی از پنل ادمین.
 * هر فیلد نامعتبر به مقدار مجاز clamp می‌شود تا تنظیمات همیشه سازگار بماند.
 */
export function sanitizePlatformSettings(input: Partial<PlatformSettings>): PlatformSettings {
  const base = DEFAULT_PLATFORM_SETTINGS;
  const limits = PLATFORM_SETTINGS_LIMITS;

  const depositMin = clampToRange(Number(input.visitDepositMin ?? base.visitDepositMin), limits.deposit);
  const depositMax = clampToRange(Number(input.visitDepositMax ?? base.visitDepositMax), limits.deposit);

  return {
    installerRevenueModel:
      input.installerRevenueModel && ["PERCENTAGE", "FIXED", "SUBSCRIPTION"].includes(input.installerRevenueModel)
        ? input.installerRevenueModel
        : base.installerRevenueModel,
    installerRevenuePercentage: clampToRange(
      Number(input.installerRevenuePercentage ?? base.installerRevenuePercentage),
      limits.percentage,
    ),
    installerRevenueFixedAmount: clampToRange(
      Number(input.installerRevenueFixedAmount ?? base.installerRevenueFixedAmount),
      limits.fixedAmount,
    ),
    installerSubscriptionMonthly: clampToRange(
      Number(input.installerSubscriptionMonthly ?? base.installerSubscriptionMonthly),
      limits.fixedAmount,
    ),

    referrerShopSharePercentage: clampToRange(
      Number(input.referrerShopSharePercentage ?? base.referrerShopSharePercentage),
      limits.percentage,
    ),

    shopBoothModel:
      input.shopBoothModel && ["FREE", "SUBSCRIPTION", "SALES_PERCENTAGE"].includes(input.shopBoothModel)
        ? input.shopBoothModel
        : base.shopBoothModel,
    shopBoothSubscriptionMonthly: clampToRange(
      Number(input.shopBoothSubscriptionMonthly ?? base.shopBoothSubscriptionMonthly),
      limits.fixedAmount,
    ),
    shopBoothSalesPercentage: clampToRange(
      Number(input.shopBoothSalesPercentage ?? base.shopBoothSalesPercentage),
      limits.percentage,
    ),

    visitDepositDefault: clampToRange(
      Number(input.visitDepositDefault ?? base.visitDepositDefault),
      limits.deposit,
    ),

    warrantyEnabled: Boolean(input.warrantyEnabled ?? base.warrantyEnabled),
    warrantyCategories: Array.isArray(input.warrantyCategories)
      ? input.warrantyCategories.map((category) => ({
          categoryKey: String(category.categoryKey ?? ""),
          months: clampToRange(Number(category.months ?? 0), limits.warrantyMonths),
          extraDays: clampToRange(Number(category.extraDays ?? 0), limits.warrantyExtraDays),
        }))
      : base.warrantyCategories,

    affiliatedInstallerPriorityHours: clampToRange(
      Number(input.affiliatedInstallerPriorityHours ?? base.affiliatedInstallerPriorityHours),
      limits.hours,
    ),
    customerApprovalDeadlineHours: clampToRange(
      Number(input.customerApprovalDeadlineHours ?? base.customerApprovalDeadlineHours),
      limits.hours,
    ),
    settlementDeadlineHours: clampToRange(
      Number(input.settlementDeadlineHours ?? base.settlementDeadlineHours),
      limits.hours,
    ),
    /* chatPoliceEnabled بیلد ۰۱۸ — در sanitizeBuild018Settings با chat.censorEnabled همگام می‌شود */

    // ── بیلد 026 — احراز هویت OTP + پیامک (otpEnabled با auth.otpEnabled همگام می‌شود) ──
    ...sanitizeBuild026Settings(input, base),

    cities:
      Array.isArray(input.cities) && input.cities.length > 0
        ? input.cities.map((city) => String(city).trim()).filter(Boolean).slice(0, 100)
        : base.cities,

    ratingWeights: sanitizeRatingWeights(input.ratingWeights, base.ratingWeights),
    ratingStarThresholds: sanitizeRatingThresholds(input.ratingStarThresholds, base.ratingStarThresholds),
    ratingStarsMax: clampToRange(
      Math.round(Number(input.ratingStarsMax ?? base.ratingStarsMax)),
      limits.ratingStarsMax,
    ),
    maxPortfolioItems: clampToRange(
      Math.round(Number(input.maxPortfolioItems ?? base.maxPortfolioItems)),
      limits.maxPortfolioItems,
    ),

    // ── بیلد 015 — موتور قیمت‌گذاری و BNPL: شیء تودرتو مرجع است و فیلدهای
    //    قدیمی تخت (bnplEnabled، videoMaxSeconds، visitDeposit* و
    //    pricingMethodsEnabled) برای سازگاری با UIهای موجود از همان‌ها همگام می‌شوند.
    ...sanitizeOrderEngine(input, base),

    // ── بیلد 016 — قانون ۲ ساعته + پیشنهاد قیمت + تقویم ظرفیت ──
    ...sanitizeBuild016Settings(input, base),

    // ── بیلد 017 — درگاه پرداخت + امانی + گارانتی ──
    ...sanitizeBuild017Settings(input, base),

    // ── بیلد 018 — چت امن + وانت بار ──
    ...sanitizeBuild018Settings(input, base),

    // ── بیلد 019 — جستجو و کشف ──
    ...sanitizeBuild019Settings(input, base),

    // ── بیلد 020 — اسلایدشو + خانه مشتری + آگهی ──
    ...sanitizeBuild020Settings(input, base),

    // ── بیلد 021 — آمار خودکار + اعلان گروهی ──
    ...sanitizeBuild021Settings(input, base),

    // ── بیلد 022 — بازار باسلامی ──
    ...sanitizeBuild022Settings(input, base),

    // ── بیلد 023 — تسویه شبا + لینک معرف ──
    ...sanitizeBuild023Settings(input, base),

    // ── بیلد 024 — انبار اختیاری فروشگاه ──
    ...sanitizeBuild024Settings(input, base),

    // ── بیلد 025 — امتیازدهی چندمعیاره + شکایات و داوری + گزارش‌ها ──
    ...sanitizeBuild025Settings(input, base),

    // ── بیلد 026 — درخواست پذیرش مجدد قوانین ──
    requireTermsReAcceptanceOnVersionChange: Boolean(
      input.requireTermsReAcceptanceOnVersionChange ?? base.requireTermsReAcceptanceOnVersionChange,
    ),

    // ── بیلد 027 — موتور کمیسیون نصاب/وانت بار + اجارهٔ غرفه ──
    ...sanitizeBuild027Settings(input, base),

    // ── بیلد 028 — تبلیغات + پوش نوتیفیکیشن ──
    ...sanitizeBuild028Settings(input, base),
  };
}

/**
 * پاک‌سازی تنظیمات بیلد 028 — تبلیغات (ads) + پوش (push) + ارائه‌دهندهٔ پوش.
 * تغییر قیمت/سقف روی کمپین‌های فعال اثر ندارد — snapshot در خود رکورد کمپین.
 */
function sanitizeBuild028Settings(
  input: Partial<PlatformSettings>,
  base: PlatformSettings,
): Pick<PlatformSettings, "ads" | "push" | "pushProvider"> {
  const limits = PLATFORM_SETTINGS_LIMITS;

  const rawAds = (input.ads ?? base.ads) as Partial<AdsSettings>;
  const rawTiers = Array.isArray(rawAds.durationDiscountTiers) ? rawAds.durationDiscountTiers : base.ads.durationDiscountTiers;
  const durationDiscountTiers = rawTiers
    .map((tier) => ({
      minDays: clampToRange(Math.round(Number(tier?.minDays) || 0), limits.adsDiscountMinDays),
      percent: clampToRange(Math.round(Number(tier?.percent) || 0), limits.adsDiscountPercent),
    }))
    .filter((tier) => Number.isFinite(tier.minDays) && Number.isFinite(tier.percent))
    .sort((a, b) => a.minDays - b.minDays)
    .slice(0, 8);

  const aspectRatio = /^(3:2|4:3|16:9|1:1)$/.test(String(rawAds.imageAspectRatio ?? ""))
    ? String(rawAds.imageAspectRatio)
    : base.ads.imageAspectRatio;

  const ads: AdsSettings = {
    enabled: Boolean(rawAds.enabled ?? base.ads.enabled),
    requireApproval: Boolean(rawAds.requireApproval ?? base.ads.requireApproval),
    sliderMaxSlides: clampToRange(Math.round(Number(rawAds.sliderMaxSlides ?? base.ads.sliderMaxSlides)), limits.adsSliderMaxSlides),
    sliderAutoplaySeconds: clampToRange(Math.round(Number(rawAds.sliderAutoplaySeconds ?? base.ads.sliderAutoplaySeconds)), limits.adsAutoplaySeconds),
    imageAspectRatio: aspectRatio,
    maxImageSizeKb: clampToRange(Math.round(Number(rawAds.maxImageSizeKb ?? base.ads.maxImageSizeKb)), limits.adsMaxImageSizeKb),
    maxTitleLength: clampToRange(Math.round(Number(rawAds.maxTitleLength ?? base.ads.maxTitleLength)), limits.adsMaxTitleLength),
    maxSubtitleLength: clampToRange(Math.round(Number(rawAds.maxSubtitleLength ?? base.ads.maxSubtitleLength)), limits.adsMaxSubtitleLength),
    frequencyCapPerDay: clampToRange(Math.round(Number(rawAds.frequencyCapPerDay ?? base.ads.frequencyCapPerDay)), limits.adsFrequencyCap),
    minVisibleSeconds: clampToRange(Math.round(Number(rawAds.minVisibleSeconds ?? base.ads.minVisibleSeconds)), limits.adsMinVisibleSeconds),
    maxActiveCampaignsPerAdvertiser: clampToRange(
      Math.round(Number(rawAds.maxActiveCampaignsPerAdvertiser ?? base.ads.maxActiveCampaignsPerAdvertiser)),
      limits.adsMaxActiveCampaigns,
    ),
    allowWalletPayment: Boolean(rawAds.allowWalletPayment ?? base.ads.allowWalletPayment),
    allowGatewayPayment: Boolean(rawAds.allowGatewayPayment ?? base.ads.allowGatewayPayment),
    refundPolicyOnCancelMidRun: ["NO_REFUND", "PRORATED_REFUND", "FULL_REFUND"].includes(
      String(rawAds.refundPolicyOnCancelMidRun),
    )
      ? (rawAds.refundPolicyOnCancelMidRun as AdsSettings["refundPolicyOnCancelMidRun"])
      : base.ads.refundPolicyOnCancelMidRun,
    eventRetentionDays: clampToRange(Math.round(Number(rawAds.eventRetentionDays ?? base.ads.eventRetentionDays)), limits.adsEventRetentionDays),
    maintainFloorExposure: Boolean(rawAds.maintainFloorExposure ?? base.ads.maintainFloorExposure),
    durationDiscountTiers,
    platformFreeAdAllowed: Boolean(rawAds.platformFreeAdAllowed ?? base.ads.platformFreeAdAllowed),
    inquiryMaxPerIpPerDay: clampToRange(Math.round(Number(rawAds.inquiryMaxPerIpPerDay ?? base.ads.inquiryMaxPerIpPerDay)), limits.adsInquiryPerDay),
    purchaseMaxPerUserPerDay: clampToRange(Math.round(Number(rawAds.purchaseMaxPerUserPerDay ?? base.ads.purchaseMaxPerUserPerDay)), limits.adsPurchasePerDay),
    cancelMaxPerUserPerDay: clampToRange(Math.round(Number(rawAds.cancelMaxPerUserPerDay ?? base.ads.cancelMaxPerUserPerDay)), limits.adsCancelPerDay),
  };

  const rawPush = (input.push ?? base.push) as Partial<PushSettings>;
  const parseQuietHour = (value: string, fallback: string): string => {
    const match = /^(\d{1,2}):(\d{2})$/.exec(String(value ?? ""));
    if (!match || Number(match[1]) < 0 || Number(match[1]) > 23 || Number(match[2]) < 0 || Number(match[2]) > 59) {
      return fallback;
    }
    return `${String(Number(match[1])).padStart(2, "0")}:${match[2]}`;
  };

  const push: PushSettings = {
    pushEnabled: Boolean(rawPush.pushEnabled ?? base.push.pushEnabled),
    askPermissionOnFirstLaunch: Boolean(rawPush.askPermissionOnFirstLaunch ?? base.push.askPermissionOnFirstLaunch),
    reaskAfterDays: clampToRange(Math.round(Number(rawPush.reaskAfterDays ?? base.push.reaskAfterDays)), limits.pushReaskDays),
    adminBroadcastMaxPerDay: clampToRange(Math.round(Number(rawPush.adminBroadcastMaxPerDay ?? base.push.adminBroadcastMaxPerDay)), limits.pushBroadcastPerDay),
    requireConfirmationOver: clampToRange(Math.round(Number(rawPush.requireConfirmationOver ?? base.push.requireConfirmationOver)), limits.pushConfirmationOver),
    merchantPromoMaxPerDay: clampToRange(Math.round(Number(rawPush.merchantPromoMaxPerDay ?? base.push.merchantPromoMaxPerDay)), limits.pushMerchantMaxPerDay),
    merchantPromoMaxPerWeek: clampToRange(Math.round(Number(rawPush.merchantPromoMaxPerWeek ?? base.push.merchantPromoMaxPerWeek)), limits.pushMerchantMaxPerWeek),
    merchantPromoMaxRecipients: clampToRange(
      Math.round(Number(rawPush.merchantPromoMaxRecipients ?? base.push.merchantPromoMaxRecipients)),
      limits.pushMerchantMaxRecipients,
    ),
    merchantPromoRequiresApprovalOver: clampToRange(
      Math.round(Number(rawPush.merchantPromoRequiresApprovalOver ?? base.push.merchantPromoRequiresApprovalOver)),
      limits.pushConfirmationOver,
    ),
    quietHoursEnabled: Boolean(rawPush.quietHoursEnabled ?? base.push.quietHoursEnabled),
    quietHoursStart: parseQuietHour(rawPush.quietHoursStart ?? base.push.quietHoursStart, base.push.quietHoursStart),
    quietHoursEnd: parseQuietHour(rawPush.quietHoursEnd ?? base.push.quietHoursEnd, base.push.quietHoursEnd),
    pushTtlSeconds: clampToRange(Math.round(Number(rawPush.pushTtlSeconds ?? base.push.pushTtlSeconds)), limits.pushTtlSeconds),
    maxTitleLength: clampToRange(Math.round(Number(rawPush.maxTitleLength ?? base.push.maxTitleLength)), limits.pushMaxTitleLength),
    maxBodyLength: clampToRange(Math.round(Number(rawPush.maxBodyLength ?? base.push.maxBodyLength)), limits.pushMaxBodyLength),
    receiptCheckEnabled: Boolean(rawPush.receiptCheckEnabled ?? base.push.receiptCheckEnabled),
    receiptCheckAfterMinutes: clampToRange(Math.round(Number(rawPush.receiptCheckAfterMinutes ?? base.push.receiptCheckAfterMinutes)), limits.pushReceiptAfterMinutes),
    batchSize: clampToRange(Math.round(Number(rawPush.batchSize ?? base.push.batchSize)), limits.pushBatchSize),
    disableFCMGracefully: Boolean(rawPush.disableFCMGracefully ?? base.push.disableFCMGracefully),
    maxPerThreadPer15Min: clampToRange(Math.round(Number(rawPush.maxPerThreadPer15Min ?? base.push.maxPerThreadPer15Min)), limits.pushMaxPerThread),
    tokenIdleDeactivateDays: clampToRange(Math.round(Number(rawPush.tokenIdleDeactivateDays ?? base.push.tokenIdleDeactivateDays)), limits.pushTokenIdleDays),
  };

  const providerRaw = String(input.pushProvider ?? base.pushProvider);
  const pushProvider = (["NOOP", "SANDBOX", "EXPO", "CUSTOM"] as const).includes(providerRaw as PushProviderId)
    ? (providerRaw as PushProviderId)
    : base.pushProvider;

  return { ads, push, pushProvider };
}

/**
 * پاک‌سازی تنظیمات بیلد 027 — کمیسیون (revenue.installer) + اجارهٔ غرفه (shopBilling).
 * همهٔ اعداد clamp به محدوده‌های مجاز؛ نقشه‌های percentByTrade/fixedByTrade فقط
 * مقادیر عددی معتبر نگه می‌دارند و حرفه‌های ناشناخته حذف می‌شوند.
 */
function sanitizeBuild027Settings(
  input: Partial<PlatformSettings>,
  base: PlatformSettings,
): Pick<PlatformSettings, "revenueInstaller" | "shopBilling"> {
  const limits = PLATFORM_SETTINGS_LIMITS;

  const sanitizeTradeMap = (
    raw: unknown,
    fallback: Record<string, number>,
    range: { min: number; max: number },
  ): Record<string, number> => {
    const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : fallback;
    const out: Record<string, number> = {};
    const knownKeys = new Set(TRADES_REGISTRY.map((t) => t.key));
    for (const [key, value] of Object.entries(source)) {
      if (!knownKeys.has(key)) continue;
      out[key] = clampToRange(Math.round(Number(value) || 0), range);
    }
    return out;
  };

  const rawRevenue = (input.revenueInstaller ?? base.revenueInstaller) as RevenueInstallerSettings;
  const mode = ["PERCENT", "FIXED", "SUBSCRIPTION", "FREE"].includes(String(rawRevenue?.mode))
    ? (rawRevenue.mode as RevenueInstallerSettings["mode"])
    : base.revenueInstaller.mode;

  const revenueInstaller: RevenueInstallerSettings = {
    mode,
    defaultPercent: clampToRange(Math.round(Number(rawRevenue?.defaultPercent ?? base.revenueInstaller.defaultPercent)), limits.commissionPercent),
    vanetbarPercent: clampToRange(Math.round(Number(rawRevenue?.vanetbarPercent ?? base.revenueInstaller.vanetbarPercent)), limits.commissionPercent),
    percentByTrade: sanitizeTradeMap(rawRevenue?.percentByTrade, base.revenueInstaller.percentByTrade, limits.commissionPercent),
    fixedByTrade: sanitizeTradeMap(rawRevenue?.fixedByTrade, base.revenueInstaller.fixedByTrade, limits.commissionFixed),
    fixedDefault: clampToRange(Math.round(Number(rawRevenue?.fixedDefault ?? base.revenueInstaller.fixedDefault)), limits.commissionFixed),
    freeTrades: Array.isArray(rawRevenue?.freeTrades)
      ? rawRevenue.freeTrades
          .map((t) => String(t).trim())
          .filter((t) => TRADES_REGISTRY.some((r) => r.key === t))
          .slice(0, 50)
      : base.revenueInstaller.freeTrades,
    minCommission: clampToRange(Math.round(Number(rawRevenue?.minCommission ?? base.revenueInstaller.minCommission)), limits.commissionMinMax),
    maxCommission: clampToRange(Math.round(Number(rawRevenue?.maxCommission ?? base.revenueInstaller.maxCommission)), limits.commissionMinMax),
    rounding: ["NEAREST_1000", "NEAREST_10000", "EXACT"].includes(String(rawRevenue?.rounding))
      ? (rawRevenue.rounding as RevenueInstallerSettings["rounding"])
      : base.revenueInstaller.rounding,
    chargeOn: rawRevenue?.chargeOn === "HOLD" ? "HOLD" : "RELEASE",
  };

  const rawBilling = (input.shopBilling ?? base.shopBilling) as ShopBillingSettings;
  const reminderSource = Array.isArray(rawBilling?.reminderDaysBeforeDue) && rawBilling.reminderDaysBeforeDue.length > 0
    ? rawBilling.reminderDaysBeforeDue
    : base.shopBilling.reminderDaysBeforeDue;
  const reminders = [...new Set(reminderSource.map((d) => clampToRange(Math.round(Number(d) || 0), limits.rentReminderDay)))].sort((a, b) => b - a).slice(0, 6);

  const shopBilling: ShopBillingSettings = {
    enabled: Boolean(input.shopBilling?.enabled ?? rawBilling?.enabled ?? base.shopBilling.enabled),
    defaultFreeTrialMonths: clampToRange(Math.round(Number(rawBilling?.defaultFreeTrialMonths ?? base.shopBilling.defaultFreeTrialMonths)), limits.rentTrialMonths),
    defaultMonthlyAmount: clampToRange(Math.round(Number(rawBilling?.defaultMonthlyAmount ?? base.shopBilling.defaultMonthlyAmount)), limits.rentMonthlyAmount),
    graceDays: clampToRange(Math.round(Number(rawBilling?.graceDays ?? base.shopBilling.graceDays)), limits.rentGraceDays),
    autoSuspendOnOverdue: Boolean(rawBilling?.autoSuspendOnOverdue ?? base.shopBilling.autoSuspendOnOverdue),
    suspendBehavior: ["HIDE_PRODUCTS", "READ_ONLY", "FULL_BLOCK"].includes(String(rawBilling?.suspendBehavior))
      ? (rawBilling.suspendBehavior as RentSuspendBehavior)
      : base.shopBilling.suspendBehavior,
    reminderDaysBeforeDue: reminders,
    allowWalletPayment: Boolean(rawBilling?.allowWalletPayment ?? base.shopBilling.allowWalletPayment),
    allowGatewayPayment: Boolean(rawBilling?.allowGatewayPayment ?? base.shopBilling.allowGatewayPayment),
    prorationEnabled: Boolean(rawBilling?.prorationEnabled ?? base.shopBilling.prorationEnabled),
    freeForeverAllowed: Boolean(rawBilling?.freeForeverAllowed ?? base.shopBilling.freeForeverAllowed),
  };

  return { revenueInstaller, shopBilling };
}

/**
 * پاک‌سازی تنظیمات بیلد 026 — احراز هویت OTP + سرویس پیامک (صفر هاردکد).
 * کلید API سرویس پیامک هرگز اینجا نیست (فقط env)؛ providerStatus در سرور
 * بر اساس وجود env به‌روزرسانی می‌شود و در دیتابیس فقط وضعیت نمایشی است.
 */
function sanitizeBuild026Settings(
  input: Partial<PlatformSettings>,
  base: PlatformSettings,
): Pick<PlatformSettings, "otpEnabled" | "auth" | "sms"> {
  const limits = PLATFORM_SETTINGS_LIMITS;

  const rawAuth = (input.auth ?? {}) as Partial<AuthSettings>;
  const recoveryRaw = String(rawAuth.recoveryMethod ?? base.auth.recoveryMethod);
  const recoveryMethod = (["NATIONAL_ID", "OTP", "BOTH"] as const).includes(recoveryRaw as RecoveryMethod)
    ? (recoveryRaw as RecoveryMethod)
    : base.auth.recoveryMethod;

  const otpEnabled = Boolean(rawAuth.otpEnabled ?? base.auth.otpEnabled);

  const auth: AuthSettings = {
    otpEnabled,
    signupOtpEnabled: otpEnabled && Boolean(rawAuth.signupOtpEnabled ?? base.auth.signupOtpEnabled),
    loginOtpEnabled: otpEnabled && Boolean(rawAuth.loginOtpEnabled ?? base.auth.loginOtpEnabled),
    recoveryOtpEnabled: otpEnabled && Boolean(rawAuth.recoveryOtpEnabled ?? base.auth.recoveryOtpEnabled),
    recoveryMethod,
    otpLength: clampToRange(Math.round(Number(rawAuth.otpLength ?? base.auth.otpLength)), limits.authOtpLength),
    otpTtlSeconds: clampToRange(Math.round(Number(rawAuth.otpTtlSeconds ?? base.auth.otpTtlSeconds)), limits.authOtpTtlSeconds),
    resendCooldownSeconds: clampToRange(
      Math.round(Number(rawAuth.resendCooldownSeconds ?? base.auth.resendCooldownSeconds)),
      limits.authResendCooldownSeconds,
    ),
    maxAttempts: clampToRange(Math.round(Number(rawAuth.maxAttempts ?? base.auth.maxAttempts)), limits.authMaxAttempts),
    maxPerHourPerPhone: clampToRange(
      Math.round(Number(rawAuth.maxPerHourPerPhone ?? base.auth.maxPerHourPerPhone)),
      limits.authMaxPerHourPerPhone,
    ),
    maxPerDayPerPhone: clampToRange(
      Math.round(Number(rawAuth.maxPerDayPerPhone ?? base.auth.maxPerDayPerPhone)),
      limits.authMaxPerDayPerPhone,
    ),
    maxPerHourPerIp: clampToRange(
      Math.round(Number(rawAuth.maxPerHourPerIp ?? base.auth.maxPerHourPerIp)),
      limits.authMaxPerHourPerIp,
    ),
    lockoutMinutes: clampToRange(Math.round(Number(rawAuth.lockoutMinutes ?? base.auth.lockoutMinutes)), limits.authLockoutMinutes),
    requireTermsAcceptance: Boolean(rawAuth.requireTermsAcceptance ?? base.auth.requireTermsAcceptance),
    forceLogoutAllSessionsOnReset: Boolean(
      rawAuth.forceLogoutAllSessionsOnReset ?? base.auth.forceLogoutAllSessionsOnReset,
    ),
  };

  const providerRaw = String(input.sms?.provider ?? base.sms.provider);
  const provider = (["NONE", "SANDBOX", "KAVENEGAR", "SMSIR", "FARAZSMS", "CUSTOM"] as const).includes(
    providerRaw as SmsProviderId,
  )
    ? (providerRaw as SmsProviderId)
    : base.sms.provider;
  const smsMode = input.sms?.smsMode === "LIVE" ? "LIVE" : "SANDBOX";

  const sms: SmsSettings = {
    smsMode,
    provider,
    senderNumber: String(input.sms?.senderNumber ?? base.sms.senderNumber).slice(0, 24),
    otpTemplateId: String(input.sms?.otpTemplateId ?? base.sms.otpTemplateId).slice(0, 64),
    providerStatus: base.sms.providerStatus,
  };

  return { otpEnabled, auth, sms };
}

/** پاک‌سازی تنظیمات بیلد 025 — امتیازدهی / شکایات / گزارش‌ها (صفر هاردکد) */
function sanitizeBuild025Settings(
  input: Partial<PlatformSettings>,
  base: PlatformSettings,
): Pick<PlatformSettings, "rating" | "complaints" | "reports"> {
  const limits = PLATFORM_SETTINGS_LIMITS;

  const weightsInput = (input.rating?.criteriaWeights ?? {}) as Record<string, unknown>;
  const criteriaWeights: Record<string, number> = {};
  for (const [code, value] of Object.entries(weightsInput)) {
    criteriaWeights[code] = clampToRange(
      Math.round(Number(value ?? 1) || 0),
      limits.ratingCriteriaWeight,
    );
  }
  if (Object.keys(criteriaWeights).length === 0) {
    for (const [code, value] of Object.entries(base.rating.criteriaWeights)) {
      criteriaWeights[code] = value;
    }
  }

  const slaInput = (input.complaints?.slaHours ?? {}) as Partial<Record<ComplaintPriority, unknown>>;
  const slaHours: Record<ComplaintPriority, number> = {
    LOW: clampToRange(Math.round(Number(slaInput.LOW ?? base.complaints.slaHours.LOW)), limits.complaintsSlaHours),
    NORMAL: clampToRange(Math.round(Number(slaInput.NORMAL ?? base.complaints.slaHours.NORMAL)), limits.complaintsSlaHours),
    HIGH: clampToRange(Math.round(Number(slaInput.HIGH ?? base.complaints.slaHours.HIGH)), limits.complaintsSlaHours),
    URGENT: clampToRange(Math.round(Number(slaInput.URGENT ?? base.complaints.slaHours.URGENT)), limits.complaintsSlaHours),
  };

  const defaultRangeRaw = String(input.reports?.defaultRange ?? base.reports.defaultRange);
  const defaultRange = (["7d", "30d", "90d", "all"] as const).includes(defaultRangeRaw as ReportRange)
    ? (defaultRangeRaw as ReportRange)
    : base.reports.defaultRange;

  const rating: RatingSettings = {
    enabled: Boolean(input.rating?.enabled ?? base.rating.enabled),
    submitWindowDays: clampToRange(
      Math.round(Number(input.rating?.submitWindowDays ?? base.rating.submitWindowDays)),
      limits.ratingSubmitWindowDays,
    ),
    editWindowHours: clampToRange(
      Math.round(Number(input.rating?.editWindowHours ?? base.rating.editWindowHours)),
      limits.ratingEditWindowHours,
    ),
    replyWindowDays: clampToRange(
      Math.round(Number(input.rating?.replyWindowDays ?? base.rating.replyWindowDays)),
      limits.ratingReplyWindowDays,
    ),
    commentMaxLength: clampToRange(
      Math.round(Number(input.rating?.commentMaxLength ?? base.rating.commentMaxLength)),
      limits.ratingCommentMaxLength,
    ),
    isAnonymousAllowed: Boolean(input.rating?.isAnonymousAllowed ?? base.rating.isAnonymousAllowed),
    criteriaWeights,
    minRatingsToDisplay: clampToRange(
      Math.round(Number(input.rating?.minRatingsToDisplay ?? base.rating.minRatingsToDisplay)),
      limits.ratingMinRatingsToDisplay,
    ),
    reminderAfterDays: clampToRange(
      Math.round(Number(input.rating?.reminderAfterDays ?? base.rating.reminderAfterDays)),
      limits.ratingReminderAfterDays,
    ),
  };

  const complaints: ComplaintsSettings = {
    enabled: Boolean(input.complaints?.enabled ?? base.complaints.enabled),
    maxOpenPerUser: clampToRange(
      Math.round(Number(input.complaints?.maxOpenPerUser ?? base.complaints.maxOpenPerUser)),
      limits.complaintsMaxOpenPerUser,
    ),
    slaHours,
    dualApprovalAmount: clampToRange(
      Math.round(Number(input.complaints?.dualApprovalAmount ?? base.complaints.dualApprovalAmount)),
      limits.complaintsDualApprovalAmount,
    ),
    freezeEscrowOnOpen: Boolean(input.complaints?.freezeEscrowOnOpen ?? base.complaints.freezeEscrowOnOpen),
    allowNegativeRecovery: Boolean(input.complaints?.allowNegativeRecovery ?? base.complaints.allowNegativeRecovery),
    penaltyRecipient: input.complaints?.penaltyRecipient === "PLATFORM" ? "PLATFORM" : "CUSTOMER",
    penaltyVisibilityDays: clampToRange(
      Math.round(Number(input.complaints?.penaltyVisibilityDays ?? base.complaints.penaltyVisibilityDays)),
      limits.complaintsPenaltyVisibilityDays,
    ),
    attachmentMaxCount: clampToRange(
      Math.round(Number(input.complaints?.attachmentMaxCount ?? base.complaints.attachmentMaxCount)),
      limits.complaintsAttachmentMaxCount,
    ),
    messageMaxLength: clampToRange(
      Math.round(Number(input.complaints?.messageMaxLength ?? base.complaints.messageMaxLength)),
      limits.complaintsMessageMaxLength,
    ),
  };

  const reports: ReportsSettings = {
    maxRangeDays: clampToRange(
      Math.round(Number(input.reports?.maxRangeDays ?? base.reports.maxRangeDays)),
      limits.reportsMaxRangeDays,
    ),
    maxExportRows: clampToRange(
      Math.round(Number(input.reports?.maxExportRows ?? base.reports.maxExportRows)),
      limits.reportsMaxExportRows,
    ),
    defaultRange,
    retentionDays: clampToRange(
      Math.round(Number(input.reports?.retentionDays ?? base.reports.retentionDays)),
      limits.reportsRetentionDays,
    ),
  };

  return { rating, complaints, reports };
}

/** پاک‌سازی تنظیمات بیلد 024 — انبار اختیاری فروشگاه (صفر هاردکد) */
function sanitizeBuild024Settings(
  input: Partial<PlatformSettings>,
  base: PlatformSettings,
): { shopInventory: ShopInventorySettings } {
  const limits = PLATFORM_SETTINGS_LIMITS;
  const si = input.shopInventory;
  const behavior: OutOfStockBehavior =
    si?.outOfStockBehavior === "HIDE_FROM_SHOWCASE" || si?.outOfStockBehavior === "SHOW_BADGE"
      ? si.outOfStockBehavior
      : base.shopInventory.outOfStockBehavior;

  const shopInventory: ShopInventorySettings = {
    enabled: Boolean(si?.enabled ?? base.shopInventory.enabled),
    defaultShopInventoryEnabled: Boolean(si?.defaultShopInventoryEnabled ?? base.shopInventory.defaultShopInventoryEnabled),
    defaultTrackStock: Boolean(si?.defaultTrackStock ?? base.shopInventory.defaultTrackStock),
    defaultLowStockThreshold: clampToRange(
      Math.round(Number(si?.defaultLowStockThreshold ?? base.shopInventory.defaultLowStockThreshold)),
      limits.shopInventoryDefaultLowStockThreshold,
    ),
    outOfStockBehavior: behavior,
    showLowStockCount: Boolean(si?.showLowStockCount ?? base.shopInventory.showLowStockCount),
    reservationEnabled: Boolean(si?.reservationEnabled ?? base.shopInventory.reservationEnabled),
    reservationExpiryMinutes: clampToRange(
      Math.round(Number(si?.reservationExpiryMinutes ?? base.shopInventory.reservationExpiryMinutes)),
      limits.shopInventoryReservationExpiryMinutes,
    ),
    restockOnCancel: Boolean(si?.restockOnCancel ?? base.shopInventory.restockOnCancel),
    restockOnApprovedReturn: Boolean(si?.restockOnApprovedReturn ?? base.shopInventory.restockOnApprovedReturn),
    allowNegativeStock: Boolean(si?.allowNegativeStock ?? base.shopInventory.allowNegativeStock),
    lowStockAlertThrottleHours: clampToRange(
      Math.round(Number(si?.lowStockAlertThrottleHours ?? base.shopInventory.lowStockAlertThrottleHours)),
      limits.shopInventoryLowStockAlertThrottleHours,
    ),
    bulkAdjustMaxItems: clampToRange(
      Math.round(Number(si?.bulkAdjustMaxItems ?? base.shopInventory.bulkAdjustMaxItems)),
      limits.shopInventoryBulkAdjustMaxItems,
    ),
    movementRetentionDays: clampToRange(
      Math.round(Number(si?.movementRetentionDays ?? base.shopInventory.movementRetentionDays)),
      limits.shopInventoryMovementRetentionDays,
    ),
    inventoryMigrationDone: Boolean(si?.inventoryMigrationDone ?? base.shopInventory.inventoryMigrationDone),
  };

  return { shopInventory };
}

/** پاک‌سازی تنظیمات بیلد 023 — تسویه شبا با تأیید ادمین + لینک معرف */
function sanitizeBuild023Settings(
  input: Partial<PlatformSettings>,
  base: PlatformSettings,
): { withdrawal: WithdrawalSettings; referral: ReferralSettings } {
  const limits = PLATFORM_SETTINGS_LIMITS;

  const withdrawal: WithdrawalSettings = {
    enabled: Boolean(input.withdrawal?.enabled ?? base.withdrawal.enabled),
    minAmount: clampToRange(
      Math.round(Number(input.withdrawal?.minAmount ?? base.withdrawal.minAmount)),
      limits.withdrawalMinAmount,
    ),
    roundToToman: clampToRange(
      Math.round(Number(input.withdrawal?.roundToToman ?? base.withdrawal.roundToToman)),
      limits.withdrawalRoundToToman,
    ),
    maxPerRequest: clampToRange(
      Math.round(Number(input.withdrawal?.maxPerRequest ?? base.withdrawal.maxPerRequest)),
      limits.withdrawalMaxPerRequest,
    ),
    processingDays: String(input.withdrawal?.processingDays ?? base.withdrawal.processingDays)
      .trim()
      .slice(0, limits.withdrawalProcessingDaysMaxLen) || base.withdrawal.processingDays,
    maxPendingPerUser: clampToRange(
      Math.round(Number(input.withdrawal?.maxPendingPerUser ?? base.withdrawal.maxPendingPerUser)),
      limits.withdrawalMaxPendingPerUser,
    ),
  };

  const referral: ReferralSettings = {
    enabled: Boolean(input.referral?.enabled ?? base.referral.enabled),
    windowDays: clampToRange(
      Math.round(Number(input.referral?.windowDays ?? base.referral.windowDays)),
      limits.referralWindowDays,
    ),
    cookieDays: clampToRange(
      Math.round(Number(input.referral?.cookieDays ?? base.referral.cookieDays)),
      limits.referralCookieDays,
    ),
    shopCommissionSharePercent: clampToRange(
      Math.round(Number(input.referral?.shopCommissionSharePercent ?? base.referral.shopCommissionSharePercent)),
      limits.referralSharePercent,
    ),
    linkBaseUrl: String(input.referral?.linkBaseUrl ?? base.referral.linkBaseUrl).trim().slice(0, 200) || base.referral.linkBaseUrl,
  };

  return { withdrawal, referral };
}

/** پاک‌سازی تنظیمات بیلد 022 — بازار باسلامی (صفر هاردکد) */
function sanitizeBuild022Settings(
  input: Partial<PlatformSettings>,
  base: PlatformSettings,
): {
  shopRevenueModel: ShopRevenueModelSettings;
  product: ProductSettings;
  cart: CartSettings;
  shipping: ShippingSettings;
} {
  const limits = PLATFORM_SETTINGS_LIMITS;

  const shopRevenueModelMode: ShopRevenueModelMode =
    input.shopRevenueModel?.mode && ["PRODUCT_COMMISSION", "FREE", "SUBSCRIPTION"].includes(input.shopRevenueModel.mode)
      ? input.shopRevenueModel.mode
      : base.shopRevenueModel.mode;

  const shopRevenueModel: ShopRevenueModelSettings = {
    mode: shopRevenueModelMode,
    percent: clampToRange(
      Number(input.shopRevenueModel?.percent ?? base.shopRevenueModel.percent),
      limits.shopRevenuePercent,
    ),
    fixedAmount: clampToRange(
      Number(input.shopRevenueModel?.fixedAmount ?? base.shopRevenueModel.fixedAmount),
      limits.fixedAmount,
    ),
  };

  const product: ProductSettings = {
    maxPhotosPerProduct: clampToRange(
      Math.round(Number(input.product?.maxPhotosPerProduct ?? base.product.maxPhotosPerProduct)),
      limits.productMaxPhotosPerProduct,
    ),
    maxPhotoSizeKb: clampToRange(
      Math.round(Number(input.product?.maxPhotoSizeKb ?? base.product.maxPhotoSizeKb)),
      limits.productMaxPhotoSizeKb,
    ),
    featuredMaxPerShop: clampToRange(
      Math.round(Number(input.product?.featuredMaxPerShop ?? base.product.featuredMaxPerShop)),
      limits.productFeaturedMaxPerShop,
    ),
    maxActivePerShop: clampToRange(
      Math.round(Number(input.product?.maxActivePerShop ?? base.product.maxActivePerShop)),
      limits.productMaxActivePerShop,
    ),
    lowStockThreshold: clampToRange(
      Math.round(Number(input.product?.lowStockThreshold ?? base.product.lowStockThreshold)),
      limits.productLowStockThreshold,
    ),
    maxDiscountPercent: clampToRange(
      Math.round(Number(input.product?.maxDiscountPercent ?? base.product.maxDiscountPercent)),
      limits.productMaxDiscountPercent,
    ),
    deliveryWindowHours: clampToRange(
      Math.round(Number(input.product?.deliveryWindowHours ?? base.product.deliveryWindowHours)),
      limits.productDeliveryWindowHours,
    ),
    returnWindowHours: clampToRange(
      Math.round(Number(input.product?.returnWindowHours ?? base.product.returnWindowHours)),
      limits.productReturnWindowHours,
    ),
  };

  const cart: CartSettings = {
    maxQuantityPerItem: clampToRange(
      Math.round(Number(input.cart?.maxQuantityPerItem ?? base.cart.maxQuantityPerItem)),
      limits.cartMaxQuantityPerItem,
    ),
    maxItems: clampToRange(
      Math.round(Number(input.cart?.maxItems ?? base.cart.maxItems)),
      limits.cartMaxItems,
    ),
    expiryDays: clampToRange(
      Math.round(Number(input.cart?.expiryDays ?? base.cart.expiryDays)),
      limits.cartExpiryDays,
    ),
  };

  const shipping: ShippingSettings = {
    defaultCost: clampToRange(
      Math.round(Number(input.shipping?.defaultCost ?? base.shipping.defaultCost)),
      limits.shippingDefaultCost,
    ),
    freeMinSpend: clampToRange(
      Math.round(Number(input.shipping?.freeMinSpend ?? base.shipping.freeMinSpend)),
      limits.shippingFreeMinSpend,
    ),
  };

  return { shopRevenueModel, product, cart, shipping };
}

/** پاک‌سازی تنظیمات بیلد 020 — بنرها/خانه مشتری/آگهی/وزن‌های blending */
function sanitizeBuild020Settings(
  input: Partial<PlatformSettings>,
  base: PlatformSettings,
): { banners: BannerItem[]; customerHome: CustomerHomeSettings; customerPosts: CustomerPostsSettings } {
  const limits = PLATFORM_SETTINGS_LIMITS;

  /* بنرها — حداکثر ۱۰ بنر؛ فیلد ناقص → بنر حذف می‌شود */
  const banners: BannerItem[] = (Array.isArray(input.banners) ? input.banners : base.banners)
    .slice(0, limits.bannersMaxCount)
    .map((banner) => {
      const candidate = banner as Partial<BannerItem>;
      const linkType: BannerLinkType =
        candidate.linkType && ["EXTERNAL", "SHOP", "INSTALLER", "POST", "NONE"].includes(candidate.linkType)
          ? candidate.linkType
          : "NONE";
      return {
        id: typeof candidate.id === "string" && candidate.id ? candidate.id : "",
        title: String(candidate.title ?? "").trim().slice(0, 120),
        subtitle: candidate.subtitle ? String(candidate.subtitle).trim().slice(0, 200) : null,
        imageUrl: String(candidate.imageUrl ?? ""),
        linkType,
        linkTarget: linkType === "NONE" ? null : candidate.linkTarget ? String(candidate.linkTarget).trim().slice(0, 500) : null,
        sortOrder: clampToRange(Math.round(Number(candidate.sortOrder ?? 0)), limits.bannerSortOrder),
        isActive: Boolean(candidate.isActive ?? true),
        startDate: typeof candidate.startDate === "string" && candidate.startDate ? candidate.startDate : null,
        endDate: typeof candidate.endDate === "string" && candidate.endDate ? candidate.endDate : null,
      };
    })
    .filter((banner) => banner.id && banner.imageUrl && banner.title);

  const customerHome: CustomerHomeSettings = {
    showBanners: Boolean(input.customerHome?.showBanners ?? base.customerHome.showBanners),
    showVanetbar: Boolean(input.customerHome?.showVanetbar ?? base.customerHome.showVanetbar),
    showFeaturedInstallers: Boolean(input.customerHome?.showFeaturedInstallers ?? base.customerHome.showFeaturedInstallers),
    showFeaturedShops: Boolean(input.customerHome?.showFeaturedShops ?? base.customerHome.showFeaturedShops),
    showRecentPosts: Boolean(input.customerHome?.showRecentPosts ?? base.customerHome.showRecentPosts),
    featuredCount: clampToRange(
      Math.round(Number(input.customerHome?.featuredCount ?? base.customerHome.featuredCount)),
      limits.customerHomeFeaturedCount,
    ),
  };

  const customerPosts: CustomerPostsSettings = {
    maxActivePerCustomer: clampToRange(
      Math.round(Number(input.customerPosts?.maxActivePerCustomer ?? base.customerPosts.maxActivePerCustomer)),
      limits.customerPostsMaxActive,
    ),
    maxPhotosPerPost: clampToRange(
      Math.round(Number(input.customerPosts?.maxPhotosPerPost ?? base.customerPosts.maxPhotosPerPost)),
      limits.customerPostsMaxPhotos,
    ),
    requireBudget: Boolean(input.customerPosts?.requireBudget ?? base.customerPosts.requireBudget),
  };

  return { banners, customerHome, customerPosts };
}

/** پاک‌سازی تنظیمات بیلد 021 — آمار خودکار + اعلان گروهی (صفر هاردکد) */
function sanitizeBuild021Settings(
  input: Partial<PlatformSettings>,
  base: PlatformSettings,
): { analytics: AnalyticsSettings; broadcast: BroadcastSettings } {
  const limits = PLATFORM_SETTINGS_LIMITS;

  const analytics: AnalyticsSettings = {
    retentionDays: clampToRange(
      Math.round(Number(input.analytics?.retentionDays ?? base.analytics.retentionDays)),
      limits.analyticsRetentionDays,
    ),
    autoRefreshSeconds: clampToRange(
      Math.round(Number(input.analytics?.autoRefreshSeconds ?? base.analytics.autoRefreshSeconds)),
      limits.analyticsAutoRefreshSeconds,
    ),
  };

  const broadcast: BroadcastSettings = {
    maxRecipientsPerSend: clampToRange(
      Math.round(Number(input.broadcast?.maxRecipientsPerSend ?? base.broadcast.maxRecipientsPerSend)),
      limits.broadcastMaxRecipients,
    ),
    maxImageSizeKb: clampToRange(
      Math.round(Number(input.broadcast?.maxImageSizeKb ?? base.broadcast.maxImageSizeKb)),
      limits.broadcastMaxImageSizeKb,
    ),
    requireConfirmationOver: clampToRange(
      Math.round(Number(input.broadcast?.requireConfirmationOver ?? base.broadcast.requireConfirmationOver)),
      limits.broadcastRequireConfirmationOver,
    ),
  };

  return { analytics, broadcast };
}

/** پاک‌سازی تنظیمات بیلد 019 — جستجو و کشف (صفر هاردکد) */
function sanitizeBuild019Settings(
  input: Partial<PlatformSettings>,
  base: PlatformSettings,
): { search: SearchSettings } {
  const limits = PLATFORM_SETTINGS_LIMITS;

  const search: SearchSettings = {
    maxPageSize: clampToRange(
      Math.round(Number(input.search?.maxPageSize ?? base.search.maxPageSize)),
      limits.searchMaxPageSize,
    ),
    featuredCount: clampToRange(
      Math.round(Number(input.search?.featuredCount ?? base.search.featuredCount)),
      limits.searchFeaturedCount,
    ),
    showVanetbarCard: Boolean(input.search?.showVanetbarCard ?? base.search.showVanetbarCard),
    emptyQuerySuggestion: Boolean(input.search?.emptyQuerySuggestion ?? base.search.emptyQuerySuggestion),
    logRetentionDays: clampToRange(
      Math.round(Number(input.search?.logRetentionDays ?? base.search.logRetentionDays)),
      limits.searchLogRetentionDays,
    ),
    // آخرین زمان بازسازی فقط توسط endpoint بازسازی نوشته می‌شود؛ در پاک‌سازی
    // عمومی ورودی پنل نادیده گرفته می‌شود تا مقدار معتبر از بین نرود.
    lastIndexRebuildAt:
      typeof input.search?.lastIndexRebuildAt === "string" && input.search.lastIndexRebuildAt
        ? input.search.lastIndexRebuildAt
        : (base.search.lastIndexRebuildAt ?? null),
    // ── بیلد 020 — وزن‌های سرچ یکپارچه ──
    blendingWeights: {
      posts: clampToRange(
        Number(input.search?.blendingWeights?.posts ?? base.search.blendingWeights.posts),
        limits.blendingWeight,
      ),
      installers: clampToRange(
        Number(input.search?.blendingWeights?.installers ?? base.search.blendingWeights.installers),
        limits.blendingWeight,
      ),
      shops: clampToRange(
        Number(input.search?.blendingWeights?.shops ?? base.search.blendingWeights.shops),
        limits.blendingWeight,
      ),
      // ── بیلد 022 — وزن محصولات ──
      products: clampToRange(
        Number(input.search?.blendingWeights?.products ?? base.search.blendingWeights.products),
        limits.blendingWeight,
      ),
    },
  };

  return { search };
}

/** پاک‌سازی تنظیمات بیلد 018 — چت امن + وانت بار (صفر هاردکد) */
function sanitizeBuild018Settings(
  input: Partial<PlatformSettings>,
  base: PlatformSettings,
): { chat: ChatSettings; vanetbar: VanetbarSettings } & Pick<PlatformSettings, "chatPoliceEnabled"> {
  const limits = PLATFORM_SETTINGS_LIMITS;

  const chat: ChatSettings = {
    chatEnabled: Boolean(input.chat?.chatEnabled ?? base.chat.chatEnabled),
    censorEnabled: Boolean(input.chat?.censorEnabled ?? input.chatPoliceEnabled ?? base.chat.censorEnabled),
    censorWarningThreshold: clampToRange(
      Math.round(Number(input.chat?.censorWarningThreshold ?? base.chat.censorWarningThreshold)),
      limits.censorWarningThreshold,
    ),
    unlockOnEscrow: Boolean(input.chat?.unlockOnEscrow ?? base.chat.unlockOnEscrow),
    maxMessageLength: clampToRange(
      Math.round(Number(input.chat?.maxMessageLength ?? base.chat.maxMessageLength)),
      limits.chatMaxMessageLength,
    ),
    maxAttachmentKb: clampToRange(
      Math.round(Number(input.chat?.maxAttachmentKb ?? base.chat.maxAttachmentKb)),
      limits.chatMaxAttachmentKb,
    ),
    pollIntervalSeconds: clampToRange(
      Math.round(Number(input.chat?.pollIntervalSeconds ?? base.chat.pollIntervalSeconds)),
      limits.chatPollIntervalSeconds,
    ),
  };

  const vanetbar: VanetbarSettings = {
    coverageRadiusKm: clampToRange(
      Math.round(Number(input.vanetbar?.coverageRadiusKm ?? base.vanetbar.coverageRadiusKm)),
      limits.vanetbarCoverageRadiusKm,
    ),
    // ── بیلد 027 — پنل مستقل وانت بار (S13 سند مادر) ──
    enabled: Boolean(input.vanetbar?.enabled ?? base.vanetbar.enabled),
    defaultPricingMethod: input.vanetbar?.defaultPricingMethod === "CALCULATOR" ? "CALCULATOR" : "PROPOSAL",
    allowCalculator: Boolean(input.vanetbar?.allowCalculator ?? base.vanetbar.allowCalculator),
    calculator: {
      baseFare: clampToRange(
        Math.round(Number(input.vanetbar?.calculator?.baseFare ?? base.vanetbar.calculator.baseFare)),
        limits.vanetbarBaseFare,
      ),
      distanceBands: sanitizeDistanceBands(input.vanetbar?.calculator?.distanceBands, base.vanetbar.calculator.distanceBands),
      freeFloors: clampToRange(
        Math.round(Number(input.vanetbar?.calculator?.freeFloors ?? base.vanetbar.calculator.freeFloors)),
        limits.vanetbarFloors,
      ),
      floorSurchargePerFloor: clampToRange(
        Math.round(Number(input.vanetbar?.calculator?.floorSurchargePerFloor ?? base.vanetbar.calculator.floorSurchargePerFloor)),
        limits.vanetbarBaseFare,
      ),
      helperFee: clampToRange(
        Math.round(Number(input.vanetbar?.calculator?.helperFee ?? base.vanetbar.calculator.helperFee)),
        limits.vanetbarBaseFare,
      ),
      nightSurchargePercent: clampToRange(
        Math.round(Number(input.vanetbar?.calculator?.nightSurchargePercent ?? base.vanetbar.calculator.nightSurchargePercent)),
        limits.vanetbarSurchargePercent,
      ),
      nightStartHour: clampToRange(
        Math.round(Number(input.vanetbar?.calculator?.nightStartHour ?? base.vanetbar.calculator.nightStartHour)),
        limits.vanetbarNightHour,
      ),
      nightEndHour: clampToRange(
        Math.round(Number(input.vanetbar?.calculator?.nightEndHour ?? base.vanetbar.calculator.nightEndHour)),
        limits.vanetbarNightHour,
      ),
      bulkySurchargePercent: clampToRange(
        Math.round(Number(input.vanetbar?.calculator?.bulkySurchargePercent ?? base.vanetbar.calculator.bulkySurchargePercent)),
        limits.vanetbarSurchargePercent,
      ),
    },
    maxPhotos: clampToRange(
      Math.round(Number(input.vanetbar?.maxPhotos ?? base.vanetbar.maxPhotos)),
      limits.vanetbarPhotosMax,
    ),
    photoMaxKb: clampToRange(
      Math.round(Number(input.vanetbar?.photoMaxKb ?? base.vanetbar.photoMaxKb)),
      limits.vanetbarPhotoKb,
    ),
    requireVehicleVerification: Boolean(input.vanetbar?.requireVehicleVerification ?? base.vanetbar.requireVehicleVerification),
    proposalValidityHours: clampToRange(
      Math.round(Number(input.vanetbar?.proposalValidityHours ?? base.vanetbar.proposalValidityHours)),
      limits.vanetbarValidityHours,
    ),
    maxActiveProposalsPerOrder: clampToRange(
      Math.round(Number(input.vanetbar?.maxActiveProposalsPerOrder ?? base.vanetbar.maxActiveProposalsPerOrder)),
      limits.vanetbarActiveProposals,
    ),
    calendarMaxSlotsPerDay: clampToRange(
      Math.round(Number(input.vanetbar?.calendarMaxSlotsPerDay ?? base.vanetbar.calendarMaxSlotsPerDay)),
      limits.maxSlotsPerDay,
    ),
    insuranceExpiryBlocksOrders: Boolean(input.vanetbar?.insuranceExpiryBlocksOrders ?? base.vanetbar.insuranceExpiryBlocksOrders),
    expiryWarningDaysBefore: clampToRange(
      Math.round(Number(input.vanetbar?.expiryWarningDaysBefore ?? base.vanetbar.expiryWarningDaysBefore)),
      limits.vanetbarExpiryWarningDays,
    ),
    cancelFeePercentAfterHeld: clampToRange(
      Math.round(Number(input.vanetbar?.cancelFeePercentAfterHeld ?? base.vanetbar.cancelFeePercentAfterHeld)),
      limits.vanetbarCancelFeePercent,
    ),
    maxOrdersPerCustomerPerDay: clampToRange(
      Math.round(Number(input.vanetbar?.maxOrdersPerCustomerPerDay ?? base.vanetbar.maxOrdersPerCustomerPerDay)),
      limits.vanetbarRateLimitPerDay,
    ),
    maxProposalsPerProviderPerDay: clampToRange(
      Math.round(Number(input.vanetbar?.maxProposalsPerProviderPerDay ?? base.vanetbar.maxProposalsPerProviderPerDay)),
      limits.vanetbarRateLimitPerDay,
    ),
    maxDocSubmissionsPerDay: clampToRange(
      Math.round(Number(input.vanetbar?.maxDocSubmissionsPerDay ?? base.vanetbar.maxDocSubmissionsPerDay)),
      limits.vanetbarRateLimitPerDay,
    ),
    serviceAreas: sanitizeServiceAreas(input.vanetbar?.serviceAreas, base.vanetbar.serviceAreas),
    loadTypes: sanitizeLoadTypes(input.vanetbar?.loadTypes, base.vanetbar.loadTypes),
    vehicleTypes: sanitizeStringList(input.vanetbar?.vehicleTypes, base.vanetbar.vehicleTypes, 40, limits.vanetbarServiceAreaLength.max),
    bulkyLoadTypes: sanitizeStringList(input.vanetbar?.bulkyLoadTypes, base.vanetbar.bulkyLoadTypes, 40, 60),
  };

  return { chat, vanetbar, chatPoliceEnabled: chat.censorEnabled };
}

/** پاک‌سازی باندهای فاصلهٔ محاسبه‌گر — مرتب‌شده بر اساس maxKm و کلمپ مبلغ */
function sanitizeDistanceBands(
  raw: unknown,
  fallback: readonly { maxKm: number; price: number }[],
): { maxKm: number; price: number }[] {
  const source = Array.isArray(raw) && raw.length > 0 ? raw : fallback;
  const out = source
    .map((band) => {
      const b = band as Record<string, unknown>;
      return {
        maxKm: clampToRange(Math.round(Number(b?.maxKm ?? 0)), PLATFORM_SETTINGS_LIMITS.vanetbandBandKm),
        price: clampToRange(Math.round(Number(b?.price ?? 0)), PLATFORM_SETTINGS_LIMITS.vanetbarBaseFare),
      };
    })
    .filter((b) => b.maxKm > 0)
    .sort((a, b) => a.maxKm - b.maxKm)
    .slice(0, 10);
  return out.length > 0 ? out : [...fallback].slice(0, 10);
}

/** پاک‌سازی فهرست رشته‌ای عمومی — حذف تکراری، خالی و طول خارج از محدوده */
function sanitizeStringList(
  raw: unknown,
  fallback: readonly string[],
  maxItems: number,
  maxLength: number,
): string[] {
  const source = Array.isArray(raw) ? raw : fallback;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of source) {
    const value = String(item ?? "").trim().slice(0, maxLength);
    if (!value || seen.has(value)) continue;
    seen.add(value);
    out.push(value);
    if (out.length >= maxItems) break;
  }
  return out.length > 0 ? out : [...fallback].slice(0, maxItems);
}

/** پاک‌سازی فهرست محله‌ها — از ادمین؛ خالی شدن کامل = پیش‌فرض حفظ می‌شود */
function sanitizeServiceAreas(raw: unknown, fallback: readonly string[]): string[] {
  const list = sanitizeStringList(
    raw,
    fallback,
    PLATFORM_SETTINGS_LIMITS.vanetbarServiceAreasMax,
    PLATFORM_SETTINGS_LIMITS.vanetbarServiceAreaLength.max,
  );
  return list.length > 0
    ? list
    : sanitizeStringList(fallback, ["مرکز شهر", "شمال شهر"], PLATFORM_SETTINGS_LIMITS.vanetbarServiceAreasMax, PLATFORM_SETTINGS_LIMITS.vanetbarServiceAreaLength.max);
}

/** پاک‌سازی رجیستری انواع بار — کلید انگلیسی یکتا + برچسب فارسی */
function sanitizeLoadTypes(
  raw: unknown,
  fallback: readonly { key: string; labelFa: string; isActive: boolean }[],
): { key: string; labelFa: string; isActive: boolean }[] {
  const source = Array.isArray(raw) && raw.length > 0 ? raw : fallback;
  const seen = new Set<string>();
  const out: { key: string; labelFa: string; isActive: boolean }[] = [];
  for (const item of source) {
    const t = item as Record<string, unknown>;
    const key = String(t?.key ?? "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 40);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      key,
      labelFa: String(t?.labelFa ?? key).trim().slice(0, 60) || key,
      isActive: Boolean(t?.isActive ?? true),
    });
    if (out.length >= 20) break;
  }
  return out.length > 0 ? out : [...fallback];
}

/** پاک‌سازی تنظیمات بیلد 017 — درگاه پرداخت، امانی، گارانتی (صفر هاردکد) */
function sanitizeBuild017Settings(
  input: Partial<PlatformSettings>,
  base: PlatformSettings,
): { payment: PaymentSettings; escrow: EscrowSettings; warranty: WarrantySettings } {
  const limits = PLATFORM_SETTINGS_LIMITS;

  const payment: PaymentSettings = {
    mode: input.payment?.mode === "LIVE" ? "LIVE" : "SANDBOX",
    gateway:
      input.payment?.gateway && ["SANDBOX", "ZARINPAL", "IDPAY", "NEXTPAY"].includes(input.payment.gateway)
        ? input.payment.gateway
        : base.payment.gateway,
    merchantId: String(input.payment?.merchantId ?? base.payment.merchantId ?? "").trim().slice(0, 128),
    callbackBaseUrl: String(input.payment?.callbackBaseUrl ?? base.payment.callbackBaseUrl ?? "")
      .trim()
      .slice(0, 300),
    intentExpiryMinutes: clampToRange(
      Math.round(Number(input.payment?.intentExpiryMinutes ?? base.payment.intentExpiryMinutes)),
      limits.intentExpiryMinutes,
    ),
  };

  const split = input.escrow?.forfeitSplitOnCancel ?? base.escrow.forfeitSplitOnCancel;
  const platformSplit = clampToRange(Number(split.platform), limits.percentage);
  const escrow: EscrowSettings = {
    forfeitSplitOnCancel: {
      platform: platformSplit,
      installer: clampToRange(Number(split.installer), limits.percentage),
    },
    approvalWindowHours: clampToRange(
      Number(input.escrow?.approvalWindowHours ?? base.escrow.approvalWindowHours),
      limits.approvalWindowHoursEscrow,
    ),
    photoRequirements: {
      beforeMin: clampToRange(
        Math.round(Number(input.escrow?.photoRequirements?.beforeMin ?? base.escrow.photoRequirements.beforeMin)),
        limits.photoMinCount,
      ),
      afterMin: clampToRange(
        Math.round(Number(input.escrow?.photoRequirements?.afterMin ?? base.escrow.photoRequirements.afterMin)),
        limits.photoMinCount,
      ),
    },
    maxSupplementaryInvoices: clampToRange(
      Math.round(Number(input.escrow?.maxSupplementaryInvoices ?? base.escrow.maxSupplementaryInvoices)),
      limits.maxSupplementaryInvoices,
    ),
    installerCancelPenaltyThreshold: clampToRange(
      Math.round(Number(input.escrow?.installerCancelPenaltyThreshold ?? base.escrow.installerCancelPenaltyThreshold)),
      limits.installerCancelPenaltyThreshold,
    ),
  };

  const perTradeMonths: Record<string, number> = {};
  const monthsInput = input.warranty?.perTradeMonths ?? base.warranty.perTradeMonths;
  for (const trade of TRADES_REGISTRY) {
    const raw = Number(monthsInput?.[trade.key] ?? base.warranty.perTradeMonths[trade.key] ?? 0);
    perTradeMonths[trade.key] = clampToRange(Math.round(raw), limits.warrantyMonths);
  }
  const warranty: WarrantySettings = {
    enabled: Boolean(input.warranty?.enabled ?? base.warranty.enabled),
    perTradeMonths,
    serialPrefix:
      String(input.warranty?.serialPrefix ?? base.warranty.serialPrefix ?? "NK-WRT")
        .trim()
        .slice(0, limits.serialPrefixMaxLen) || "NK-WRT",
  };

  return { payment, escrow, warranty };
}

/** پاک‌سازی سه بلوک تنظیمات بیلد 016 — همه اعداد clamp به بازه مجاز */
function sanitizeBuild016Settings(
  input: Partial<PlatformSettings>,
  base: PlatformSettings,
): Pick<PlatformSettings, "orderPriority" | "proposal" | "availability"> {
  const limits = PLATFORM_SETTINGS_LIMITS;
  const orderPriority: OrderPrioritySettings = {
    shopPriorityMinutes: Math.round(
      clampToRange(Number(input.orderPriority?.shopPriorityMinutes ?? base.orderPriority.shopPriorityMinutes), limits.shopPriorityMinutes),
    ),
    customerCanOverridePriority: Boolean(input.orderPriority?.customerCanOverridePriority ?? base.orderPriority.customerCanOverridePriority),
  };
  const proposal: ProposalSettings = {
    enabled: Boolean(input.proposal?.enabled ?? base.proposal.enabled),
    maxActivePerOrder: Math.round(
      clampToRange(Number(input.proposal?.maxActivePerOrder ?? base.proposal.maxActivePerOrder), limits.proposalMaxActivePerOrder),
    ),
    validityHours: Math.round(
      clampToRange(Number(input.proposal?.validityHours ?? base.proposal.validityHours), limits.proposalValidityHours),
    ),
    minAmountSpreadPercent: Math.round(
      clampToRange(Number(input.proposal?.minAmountSpreadPercent ?? base.proposal.minAmountSpreadPercent), limits.proposalMinAmountSpreadPercent),
    ),
  };
  const availability: AvailabilitySettings = {
    maxSlotsPerDay: Math.round(
      clampToRange(Number(input.availability?.maxSlotsPerDay ?? base.availability.maxSlotsPerDay), limits.maxSlotsPerDay),
    ),
    slotDurationMinutes: Math.round(
      clampToRange(Number(input.availability?.slotDurationMinutes ?? base.availability.slotDurationMinutes), limits.slotDurationMinutes),
    ),
    advanceBookingDays: Math.round(
      clampToRange(Number(input.availability?.advanceBookingDays ?? base.availability.advanceBookingDays), limits.advanceBookingDays),
    ),
  };
  return { orderPriority, proposal, availability };
}

/**
 * پاک‌سازی موتور قیمت‌گذاری + BNPL و همگام‌سازی دوسویه با فیلدهای قدیمی تخت.
 * - اگر شیء تودرتو ارسال شده باشد مرجع است؛ در غیر این‌صورت فیلد تخت قدیمی.
 * - روشن/خاموش هر روش هم در pricing.* و هم در pricingMethodsEnabled همگام می‌ماند.
 */
function sanitizeOrderEngine(
  input: Partial<PlatformSettings>,
  base: PlatformSettings,
): { pricing: OrderPricingSettings; bnpl: BnplSettings } & Pick<
  PlatformSettings,
  "bnplEnabled" | "bnplInstallments" | "bnplLabel" | "videoMaxSeconds" | "visitDepositMin" | "visitDepositMax" | "visitDepositBurnPlatformShare" | "pricingMethodsEnabled"
> {
  const limits = PLATFORM_SETTINGS_LIMITS;

  /* ── BNPL: شیء تودرتو مرجع، فیلد تخت به‌عنوان جایگزین قدیمی ── */
  const bnpl: BnplSettings = {
    enabled: Boolean(input.bnpl?.enabled ?? input.bnplEnabled ?? base.bnpl.enabled),
    installmentsCount: clampToRange(
      Math.round(Number(input.bnpl?.installmentsCount ?? input.bnplInstallments ?? base.bnpl.installmentsCount)),
      limits.bnplInstallments,
    ),
    minAmount: clampToRange(Number(input.bnpl?.minAmount ?? base.bnpl.minAmount), limits.bnplAmount),
    maxAmount: clampToRange(Number(input.bnpl?.maxAmount ?? base.bnpl.maxAmount), limits.bnplAmount),
    label:
      (input.bnpl?.label ?? input.bnplLabel ?? base.bnpl.label).trim().slice(0, 120) || base.bnpl.label,
  };
  const bnplFinal: BnplSettings = { ...bnpl, maxAmount: Math.max(bnpl.minAmount, bnpl.maxAmount) };

  /* ── بازدید حضوری: بیعانه و تقسیم — همگام با visitDeposit* قدیمی ── */
  const depositMin = clampToRange(
    Number(input.pricing?.inPersonVisit?.depositMin ?? input.visitDepositMin ?? base.visitDepositMin),
    limits.deposit,
  );
  const depositMax = clampToRange(
    Number(input.pricing?.inPersonVisit?.depositMax ?? input.visitDepositMax ?? base.visitDepositMax),
    limits.deposit,
  );
  const splitPlatform = clampToRange(
    Number(
      input.pricing?.inPersonVisit?.depositSplitOnForfeit?.platform ??
        input.visitDepositBurnPlatformShare ??
        base.visitDepositBurnPlatformShare,
    ),
    limits.percentage,
  );

  /* ── بازدید تصویری — همگام با videoMaxSeconds قدیمی ── */
  const maxVideoSeconds = clampToRange(
    Number(input.pricing?.photoVisit?.maxVideoSeconds ?? input.videoMaxSeconds ?? base.videoMaxSeconds),
    limits.videoSeconds,
  );
  const maxPhotos = clampToRange(
    Math.round(Number(input.pricing?.photoVisit?.maxPhotos ?? base.pricing.photoVisit.maxPhotos)),
    limits.maxPhotos,
  );

  /* ── روشن/خاموش روش‌ها — تودرتو مرجع است؛ کلید قدیمی جایگزین ── */
  const photoVisitEnabled = Boolean(
    input.pricing?.photoVisit?.enabled ?? input.pricingMethodsEnabled?.PHOTO_VIDEO_VISIT ?? base.pricing.photoVisit.enabled,
  );
  const inPersonVisitEnabled = Boolean(
    input.pricing?.inPersonVisit?.enabled ?? input.pricingMethodsEnabled?.ON_SITE_DEPOSIT ?? base.pricing.inPersonVisit.enabled,
  );
  const calculatorEnabled = Boolean(
    input.pricingMethodsEnabled?.SMART_CALCULATOR ?? base.pricingMethodsEnabled.SMART_CALCULATOR,
  );

  return {
    pricing: {
      calculator: sanitizeCalculatorPricing(input.pricing?.calculator, base.pricing.calculator),
      photoVisit: { enabled: photoVisitEnabled, maxPhotos, maxVideoSeconds },
      inPersonVisit: {
        enabled: inPersonVisitEnabled,
        depositMin,
        depositMax: Math.max(depositMin, depositMax),
        depositSplitOnForfeit: { platform: splitPlatform, installer: 100 - splitPlatform },
      },
    },
    bnpl: bnplFinal,
    // فیلدهای تخت قدیمی — همگام با مرجع تودرتو تا UIهای قبلی ناتوان نمانند
    bnplEnabled: bnplFinal.enabled,
    bnplInstallments: bnplFinal.installmentsCount,
    bnplLabel: bnplFinal.label,
    videoMaxSeconds: maxVideoSeconds,
    visitDepositMin: depositMin,
    visitDepositMax: Math.max(depositMin, depositMax),
    visitDepositBurnPlatformShare: splitPlatform,
    pricingMethodsEnabled: {
      SMART_CALCULATOR: calculatorEnabled,
      PHOTO_VIDEO_VISIT: photoVisitEnabled,
      ON_SITE_DEPOSIT: inPersonVisitEnabled,
    },
  };
}

/** پاک‌سازی پیکربندی ماشین‌حساب — فقط کلیدهای معتبر رجیستری مشاغل پذیرفته می‌شوند */
function sanitizeCalculatorPricing(
  inputCalc: Record<string, Partial<CalculatorTradePricing>> | undefined,
  baseCalc: Record<string, CalculatorTradePricing>,
): Record<string, CalculatorTradePricing> {
  const limits = PLATFORM_SETTINGS_LIMITS;
  const out: Record<string, CalculatorTradePricing> = {};
  const keys = new Set<string>([...Object.keys(baseCalc ?? {}), ...Object.keys(inputCalc ?? {})]);
  for (const key of keys) {
    if (!TRADES_REGISTRY.some((trade) => trade.key === key)) continue;
    const fallback = baseCalc?.[key];
    const entry = inputCalc?.[key];
    const unitType: CalculatorUnitType =
      entry?.unitType && ["m2", "meter", "count", "km"].includes(entry.unitType)
        ? entry.unitType
        : (fallback?.unitType ?? "m2");
    /** بیلد 018 — قیمت هر کیلومتر (فقط وانت بار) — می‌تواند صفر یا حذف باشد */
    const perKmPrice = clampToRange(Number(entry?.perKmPrice ?? fallback?.perKmPrice ?? 0), limits.vanetbarPerKmPrice);
    const basePrice = clampToRange(
      Number(entry?.basePrice ?? fallback?.basePrice ?? 0),
      limits.calculatorBasePrice,
    );
    const extrasRaw = Array.isArray(entry?.extras) ? (entry?.extras as CalculatorExtra[]) : (fallback?.extras ?? []);
    const extras = extrasRaw
      .slice(0, 12)
      .map((extra) => ({
        label: String(extra?.label ?? "").trim().slice(0, 80),
        priceDelta: clampToRange(Number(extra?.priceDelta ?? 0), limits.calculatorPriceDelta),
      }))
      .filter((extra) => extra.label.length > 0);
    out[key] = perKmPrice > 0 ? { unitType, basePrice, perKmPrice, extras } : { unitType, basePrice, extras };
  }
  return out;
}

/** پاک‌سازی وزن‌های رتبه‌بندی — هر وزن ۰ تا ۱؛ اگر همه صفر بودند پیش‌فرض بازمی‌گردد */
function sanitizeRatingWeights(
  input: Partial<RatingWeights> | undefined,
  base: RatingWeights,
): RatingWeights {
  const sanitized: RatingWeights = {
    punctuality: clampToRange(Number(input?.punctuality ?? base.punctuality), limits_ratingWeight()),
    satisfaction: clampToRange(Number(input?.satisfaction ?? base.satisfaction), limits_ratingWeight()),
    quality: clampToRange(Number(input?.quality ?? base.quality), limits_ratingWeight()),
  };
  const total = sanitized.punctuality + sanitized.satisfaction + sanitized.quality;
  return total > 0 ? sanitized : { ...base };
}

/** پاک‌سازی آستانه‌های برچسب اعتبار — مرتب‌سازی تضمینی fair ≤ good ≤ excellent */
function sanitizeRatingThresholds(
  input: Partial<RatingStarThresholds> | undefined,
  base: RatingStarThresholds,
): RatingStarThresholds {
  const fair = clampToRange(Number(input?.fair ?? base.fair), PLATFORM_SETTINGS_LIMITS.ratingThreshold);
  const good = clampToRange(Number(input?.good ?? base.good), PLATFORM_SETTINGS_LIMITS.ratingThreshold);
  const excellent = clampToRange(Number(input?.excellent ?? base.excellent), PLATFORM_SETTINGS_LIMITS.ratingThreshold);
  return {
    fair,
    good: Math.max(fair, good),
    excellent: Math.max(Math.max(fair, good), excellent),
  };
}

function limits_ratingWeight(): { min: number; max: number } {
  return PLATFORM_SETTINGS_LIMITS.ratingWeight;
}

/**
 * محاسبه مبلغ هر قسط BNPL — یک‌چهارم (یا یک‌n‌اُم) مبلغ کل، گرد شده به پایین.
 * بدون هاردکد: تعداد اقساط از تنظیمات پویا خوانده می‌شود.
 */
export function calculateInstallment(totalAmount: number, installments: number): number {
  if (!totalAmount || totalAmount <= 0 || installments <= 0) return 0;
  return Math.floor(totalAmount / installments);
}

/** برچسب فارسی سه شاخص اعتبار — پنل ادمین و پروفایل‌ها */
export const RATING_WEIGHT_FA = {
  punctuality: "خوش‌قولی",
  satisfaction: "رضایت مشتری",
  quality: "کیفیت کار",
} as const;
