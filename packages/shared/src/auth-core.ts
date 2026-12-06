/**
 * بیلد 026 — هسته مشترک احراز هویت (OTP)، پیامک، منوی کشویی، صفحات قانونی
 * و زیرساخت پنل مستقل وانت بار.
 *
 * قانون طلایی وب/موبایل: تمام اعداد، سقف‌ها و رفتارها از PlatformSettings
 * خوانده می‌شود و هیچ مقدار تجاری در این فایل یا کد UI هاردکد نیست.
 * مقادیر این فایل فقط «پیش‌فرض‌های اولیه» هستند که ادمین می‌تواند از پنل
 * تغییر دهد و تغییرش بلافاصله (بدون دیپلوی) در وب و موبایل اعمال می‌شود.
 *
 * امنیت: کلیدهای سرویس پیامک هرگز در دیتابیس یا خروجی API نیستند —
 * فقط از متغیرهای محیطی (SMS_API_KEY, SMS_PROVIDER) خوانده می‌شوند.
 */

import type { TradeKind } from "./trades";

/* ────────────────────────────────────────────────
 * ۱) تنظیمات احراز هویت (PlatformSettings.auth)
 * ──────────────────────────────────────────────── */

/** هدف کد تأیید — ثبت‌نام / ورود / بازیابی رمز / تغییر شماره */
export type OtpPurpose = "SIGNUP" | "LOGIN" | "RECOVERY" | "PHONE_CHANGE";

export const OTP_PURPOSES: readonly OtpPurpose[] = ["SIGNUP", "LOGIN", "RECOVERY", "PHONE_CHANGE"];

export const OTP_PURPOSE_FA: Record<OtpPurpose, string> = {
  SIGNUP: "ثبت‌نام",
  LOGIN: "ورود",
  RECOVERY: "بازیابی رمز عبور",
  PHONE_CHANGE: "تغییر شماره موبایل",
};

/** روش بازیابی رمز عبور — کد ملی | پیامکی | هر دو */
export type RecoveryMethod = "NATIONAL_ID" | "OTP" | "BOTH";

export const RECOVERY_METHOD_FA: Record<RecoveryMethod, string> = {
  NATIONAL_ID: "کد ملی",
  OTP: "کد تأیید پیامکی",
  BOTH: "کد ملی یا کد پیامکی",
};

export interface AuthSettings {
  /** سوئیچ سراسری کد تأیید پیامکی */
  otpEnabled: boolean;
  /** OTP در ثبت‌نام */
  signupOtpEnabled: boolean;
  /** OTP در ورود */
  loginOtpEnabled: boolean;
  /** OTP در بازیابی رمز */
  recoveryOtpEnabled: boolean;
  /** روش بازیابی رمز — کد ملی | OTP | هر دو */
  recoveryMethod: RecoveryMethod;
  /** طول کد تأیید — پیش‌فرض ۵ */
  otpLength: number;
  /** مهلت اعتبار کد به ثانیه — پیش‌فرض ۱۲۰ */
  otpTtlSeconds: number;
  /** فاصله ارسال مجدد به ثانیه — پیش‌فرض ۶۰ */
  resendCooldownSeconds: number;
  /** حداکثر تلاش ناموفق برای هر کد — پیش‌فرض ۵ */
  maxAttempts: number;
  /** حداکثر ارسال در ساعت برای هر شماره — پیش‌فرض ۵ */
  maxPerHourPerPhone: number;
  /** حداکثر ارسال در روز برای هر شماره — پیش‌فرض ۱۰ */
  maxPerDayPerPhone: number;
  /** حداکثر ارسال در ساعت برای هر IP — پیش‌فرض ۲۰ */
  maxPerHourPerIp: number;
  /** مدت قفل موقت به دقیقه پس از تمام شدن تلاش‌ها — پیش‌فرض ۳۰ */
  lockoutMinutes: number;
  /** تیک پذیرش قوانین در ثبت‌نام اجباری باشد؟ */
  requireTermsAcceptance: boolean;
  /** پس از بازیابی رمز، همه نشست‌های قبلی باطل شود؟ */
  forceLogoutAllSessionsOnReset: boolean;
}

/** تنظیمات سرویس پیامک (PlatformSettings.sms) — کلید API هرگز اینجا نیست */
export type SmsMode = "SANDBOX" | "LIVE";

export type SmsProviderId = "NONE" | "SANDBOX" | "KAVENEGAR" | "SMSIR" | "FARAZSMS" | "CUSTOM";

export const SMS_PROVIDER_FA: Record<SmsProviderId, string> = {
  NONE: "غیرفعال",
  SANDBOX: "حالت آزمایشی",
  KAVENEGAR: "کاوه‌نگار",
  SMSIR: "اسمس‌آی‌آر",
  FARAZSMS: "فراز اس‌ام‌اس",
  CUSTOM: "سرویس سفارشی",
};

/** وضعیت خواندنی-only پیکربندی سرویس پیامک — در پنل ادمین نمایش داده می‌شود */
export type SmsProviderStatus = "UNCONFIGURED" | "READY" | "SANDBOX";

export const SMS_PROVIDER_STATUS_FA: Record<SmsProviderStatus, string> = {
  UNCONFIGURED: "پیکربندی نشده — کلید API در متغیرهای محیطی نیست",
  READY: "آماده — کلید API از متغیرهای محیطی خوانده شد",
  SANDBOX: "حالت آزمایشی — کد در لاگ سرور چاپ می‌شود",
};

export interface SmsSettings {
  /** حالت پیامک — SANDBOX کد ثابت آزمایشی | LIVE ارسال واقعی */
  smsMode: SmsMode;
  /** سرویس پیامک انتخابی ادمین */
  provider: SmsProviderId;
  /** شماره فرستنده */
  senderNumber: string;
  /** شناسه قالب کد تأیید (otpTemplateId) — بسته به سرویس */
  otpTemplateId: string;
  /** وضعیت فقط-خواندنی (در sanitize سرور بر اساس env تنظیم می‌شود) */
  providerStatus: SmsProviderStatus;
}

/* ────────────────────────────────────────────────
 * ۲) پاسخ‌های عمومی ضد-شمارش (Anti-Enumeration)
 * ──────────────────────────────────────────────── */

/**
 * پاسخ عمومی درخواست OTP — هیچ‌گاه تعداد حساب‌های یک شماره را لو نمی‌دهد.
 */
export const OTP_GENERIC_SENT_MESSAGE = "اگر شماره معتبر باشد، کد ارسال شد";

/** بنر حالت آزمایشی پیامک — همگام وب و موبایل */
export const OTP_SANDBOX_BANNER = "حالت آزمایشی پیامک — کد ثابت نمایشی";

/* ────────────────────────────────────────────────
 * ۳) زیرساخت پنل مستقل وانت بار — بیلد 026 فاز اول
 * ──────────────────────────────────────────────── */

/** نوع داشبورد هر نقش — NAV_REGISTRY به‌ازای هر نوع جداگانه است */
export type DashboardType = "CUSTOMER" | "INSTALLER" | "VANETBAR" | "SHOP" | "ADMIN";

export interface PanelContext {
  role: string;
  providerKind: TradeKind;
  dashboardType: DashboardType;
  /** قابلیت‌های فعال این کاربر — برای رندر شرطی منو */
  capabilities: string[];
}

/* ────────────────────────────────────────────────
 * ۴) رجیستری منوی کشویی (NAV_REGISTRY)
 * ──────────────────────────────────────────────── */

/** دسته‌های منوی کشویی — یکسان در همه پنل‌ها (دستور مالک) */
export type NavCategoryId =
  | "account"
  | "orders"
  | "revenue"
  | "settings"
  | "finance"
  | "communications"
  | "ads"
  | "inventory"
  | "ratings"
  | "complaints"
  | "legal"
  | "about"
  | "logout";

export const NAV_CATEGORY_FA: Record<NavCategoryId, string> = {
  account: "حساب من",
  orders: "سفارش‌ها و درخواست‌ها",
  revenue: "درآمد و آمار",
  settings: "تنظیمات",
  finance: "مالی و کیف پول",
  communications: "ارتباطات و اعلان‌ها",
  ads: "تبلیغات من",
  inventory: "انبار",
  ratings: "امتیازها",
  complaints: "شکایات و پشتیبانی",
  legal: "قوانین و حریم خصوصی",
  about: "درباره و نسخه",
  logout: "خروج",
};

/** کلیدهای بج قابل نمایش روی آیتم‌های منو */
export type NavBadgeKey =
  | "unreadMessages"
  | "unreadNotifications"
  | "openOrders"
  | "openComplaints"
  | "pendingProposals";

/** نوع نمایش منو — وب و موبایل از همین رجیستری رندر می‌کنند */
export interface NavItem {
  /** شناسه پایدار آیتم */
  id: string;
  /** برچسب فارسی */
  labelFa: string;
  /** ایموجی آیکن — بدون وابستگی جدید؛ وب آیکن Lucide متناظر دارد، موبایل همین ایموجی */
  icon: string;
  /** مسیر ناوبری — وب: hash route؛ موبایل: route اکسپو (بدون اسلش ابتدایی) */
  route: string;
  /** بج تعداد اختیاری */
  badgeKey?: NavBadgeKey;
  /** نمایش فقط وقتی capability فعال باشد (مثلاً inventory برای فروشگاه با انبار) */
  capability?: string;
}

export interface NavCategory {
  id: NavCategoryId;
  items: readonly NavItem[];
}

/**
 * رجیستری منوی کشویی به‌ازای هر DashboardType.
 * قانون همگام‌سازی: هر آیتمی در یک پلتفرم باشد باید در دیگری هم باشد —
 * رندر هر دو پلتفرم از همین آرایه انجام می‌شود.
 */
export const NAV_REGISTRY: Record<DashboardType, readonly NavCategory[]> = {
  CUSTOMER: [
    {
      id: "account",
      items: [
        { id: "profile", labelFa: "پروفایل و مدارک", icon: "👤", route: "panel/customer" },
        { id: "wallet", labelFa: "کیف پول", icon: "💳", route: "panel/customer?tab=wallet" },
        { id: "addresses", labelFa: "آدرس‌ها و ارجاع فروشگاه", icon: "📍", route: "panel/customer?tab=referral" },
      ],
    },
    {
      id: "orders",
      items: [
        { id: "orders", labelFa: "سفارش‌های من", icon: "📦", route: "panel/customer?tab=orders", badgeKey: "openOrders" },
        { id: "new-order", labelFa: "ثبت سفارش جدید", icon: "➕", route: "home" },
        { id: "posts", labelFa: "آگهی‌های من", icon: "📝", route: "panel/customer?tab=posts" },
      ],
    },
    {
      id: "finance",
      items: [{ id: "wallet", labelFa: "کیف پول من", icon: "💳", route: "panel/customer?tab=wallet" }],
    },
    {
      id: "communications",
      items: [
        { id: "chats", labelFa: "گفتگوها", icon: "💬", route: "panel/customer?tab=chats", badgeKey: "unreadMessages" },
        { id: "notifications", labelFa: "اعلان‌ها", icon: "🔔", route: "notifications", badgeKey: "unreadNotifications" },
        /* بیلد 028 — مرکز اعلان‌ها: تنظیمات + راهنما */
        { id: "notify-settings", labelFa: "تنظیمات اعلان‌ها", icon: "⚙️", route: "notify-settings" },
        { id: "notify-guide", labelFa: "راهنمای اعلان", icon: "📖", route: "notify-guide" },
      ],
    },
    {
      id: "ads",
      items: [{ id: "posts", labelFa: "آگهی‌های من", icon: "📝", route: "panel/customer?tab=posts" }],
    },
    {
      id: "ratings",
      items: [{ id: "my-ratings", labelFa: "امتیازهای من", icon: "⭐", route: "panel/customer?tab=orders" }],
    },
    {
      id: "complaints",
      items: [
        { id: "complaint-new", labelFa: "ثبت شکایت جدید", icon: "📣", route: "panel/customer?tab=complaints" },
        { id: "complaint-list", labelFa: "پیگیری شکایت‌ها", icon: "🗂️", route: "panel/customer?tab=complaints", badgeKey: "openComplaints" },
        { id: "complaint-chat", labelFa: "گفتگو با پشتیبانی", icon: "💬", route: "panel/customer?tab=complaints" },
      ],
    },
    {
      id: "legal",
      items: [
        { id: "legal-terms", labelFa: "قوانین و شرایط", icon: "📜", route: "legal/terms" },
        { id: "legal-privacy", labelFa: "حریم خصوصی", icon: "🔒", route: "legal/privacy" },
        { id: "legal-returns", labelFa: "شرایط بازگشت کالا", icon: "↩️", route: "legal/returns" },
        { id: "legal-faq", labelFa: "پرسش‌های متداول", icon: "❓", route: "legal/faq" },
      ],
    },
    {
      id: "about",
      items: [
        { id: "about", labelFa: "درباره نیروکار و نسخه", icon: "ℹ️", route: "about" },
        { id: "status", labelFa: "وضعیت توسعه", icon: "📈", route: "status" },
        /* بیلد 028 — تبلیغ در نیروکار (S4) */
        { id: "advertise", labelFa: "تبلیغ در نیروکار", icon: "📢", route: "advertise" },
      ],
    },
    {
      id: "logout",
      items: [{ id: "logout", labelFa: "خروج از حساب", icon: "🚪", route: "logout" }],
    },
  ],
  INSTALLER: [
    {
      id: "account",
      items: [
        { id: "profile", labelFa: "پروفایل و مدارک", icon: "👤", route: "panel/installer" },
        { id: "portfolio", labelFa: "نمونه‌کارها", icon: "🖼️", route: "panel/installer?tab=portfolio" },
        { id: "calendar", labelFa: "تقویم ظرفیت", icon: "📅", route: "panel/installer?tab=calendar" },
      ],
    },
    {
      id: "orders",
      items: [
        { id: "inbox", labelFa: "درخواست‌ها و سفارش‌ها", icon: "📦", route: "panel/installer?tab=orders", badgeKey: "openOrders" },
        { id: "proposals", labelFa: "پیشنهادهای قیمت", icon: "🏷️", route: "panel/installer?tab=orders", badgeKey: "pendingProposals" },
      ],
    },
    {
      id: "finance",
      items: [{ id: "wallet", labelFa: "کیف پول و تسویه", icon: "💳", route: "panel/installer?tab=wallet" }],
    },
    {
      id: "communications",
      items: [
        { id: "chats", labelFa: "گفتگوها", icon: "💬", route: "panel/installer?tab=chats", badgeKey: "unreadMessages" },
        { id: "notifications", labelFa: "اعلان‌ها", icon: "🔔", route: "notifications", badgeKey: "unreadNotifications" },
        /* بیلد 028 — تنظیمات و راهنمای اعلان‌ها */
        { id: "notify-settings", labelFa: "تنظیمات اعلان‌ها", icon: "⚙️", route: "notify-settings" },
        { id: "notify-guide", labelFa: "راهنمای اعلان", icon: "📖", route: "notify-guide" },
      ],
    },
    {
      id: "ads",
      items: [
        { id: "showcase", labelFa: "ویترین من", icon: "🏪", route: "panel/installer?tab=portfolio" },
        /* بیلد 028 — تبلیغات من (S3): خرید/کمپین/آمار/سوالات */
        { id: "ads-buy", labelFa: "خرید تبلیغ جدید", icon: "📣", route: "ads-center?tab=buy" },
        { id: "ads-campaigns", labelFa: "کمپین‌های من", icon: "📋", route: "ads-center?tab=campaigns" },
        { id: "ads-stats", labelFa: "آمار و کلیک‌ها", icon: "📊", route: "ads-center?tab=stats" },
        { id: "ads-faq", labelFa: "سوالات متداول تبلیغات", icon: "❓", route: "ads-center?tab=faq" },
      ],
    },
    {
      id: "ratings",
      items: [{ id: "ratings", labelFa: "امتیازها", icon: "⭐", route: "panel/installer?tab=ratings" }],
    },
    {
      id: "complaints",
      items: [
        { id: "complaint-list", labelFa: "شکایات و پشتیبانی", icon: "🗂️", route: "panel/installer?tab=complaints", badgeKey: "openComplaints" },
        { id: "complaint-chat", labelFa: "گفتگو با پشتیبانی", icon: "💬", route: "panel/installer?tab=complaints" },
      ],
    },
    {
      id: "legal",
      items: [
        { id: "legal-terms", labelFa: "قوانین و شرایط", icon: "📜", route: "legal/terms" },
        { id: "legal-privacy", labelFa: "حریم خصوصی", icon: "🔒", route: "legal/privacy" },
        { id: "legal-faq", labelFa: "پرسش‌های متداول", icon: "❓", route: "legal/faq" },
      ],
    },
    {
      id: "about",
      items: [
        { id: "about", labelFa: "درباره نیروکار و نسخه", icon: "ℹ️", route: "about" },
        { id: "status", labelFa: "وضعیت توسعه", icon: "📈", route: "status" },
        /* بیلد 028 — تبلیغ در نیروکار (S4) */
        { id: "advertise", labelFa: "تبلیغ در نیروکار", icon: "📢", route: "advertise" },
      ],
    },
    {
      id: "logout",
      items: [{ id: "logout", labelFa: "خروج از حساب", icon: "🚪", route: "logout" }],
    },
  ],
  /* پنل مستقل وانت بار — بیلد 027: پنل صددرصد جدا از نصاب با مسیرهای خودش */
  VANETBAR: [
    {
      id: "account",
      items: [
        { id: "profile", labelFa: "حساب من", icon: "👤", route: "panel/vanetbar" },
        { id: "vehicle", labelFa: "پروفایل نقلیه و مدارک", icon: "🚚", route: "panel/vanetbar?tab=profile" },
        { id: "calendar", labelFa: "تقویم سفرها", icon: "📅", route: "panel/vanetbar?tab=calendar" },
        /* بیلد 028 — اعلان‌ها و راهنما (همهٔ نقش‌ها) */
        { id: "notifications", labelFa: "اعلان‌ها", icon: "🔔", route: "notifications", badgeKey: "unreadNotifications" },
        { id: "notify-settings", labelFa: "تنظیمات اعلان‌ها", icon: "⚙️", route: "notify-settings" },
        { id: "notify-guide", labelFa: "راهنمای اعلان", icon: "📖", route: "notify-guide" },
      ],
    },
    {
      id: "revenue",
      items: [
        { id: "revenue", labelFa: "درآمد و آمار", icon: "📈", route: "panel/vanetbar?tab=home" },
        { id: "trips", labelFa: "درخواست‌های حمل", icon: "📦", route: "panel/vanetbar?tab=trips", badgeKey: "openOrders" },
      ],
    },
    {
      id: "finance",
      items: [{ id: "wallet", labelFa: "کیف پول و تسویه", icon: "💳", route: "panel/vanetbar?tab=wallet" }],
    },
    {
      id: "ratings",
      items: [{ id: "ratings", labelFa: "امتیازها", icon: "⭐", route: "panel/vanetbar?tab=ratings" }],
    },
    {
      id: "complaints",
      items: [
        { id: "complaint-list", labelFa: "شکایات و پشتیبانی", icon: "🗂️", route: "panel/vanetbar?tab=complaints", badgeKey: "openComplaints" },
        { id: "complaint-chat", labelFa: "گفتگو با پشتیبانی", icon: "💬", route: "panel/vanetbar?tab=complaints" },
      ],
    },
    {
      id: "ads",
      items: [
        /* بیلد 028 — تبلیغات من (S3) */
        { id: "ads-buy", labelFa: "خرید تبلیغ جدید", icon: "📣", route: "ads-center?tab=buy" },
        { id: "ads-campaigns", labelFa: "کمپین‌های من", icon: "📋", route: "ads-center?tab=campaigns" },
        { id: "ads-stats", labelFa: "آمار و کلیک‌ها", icon: "📊", route: "ads-center?tab=stats" },
        { id: "ads-faq", labelFa: "سوالات متداول تبلیغات", icon: "❓", route: "ads-center?tab=faq" },
      ],
    },
    {
      id: "settings",
      items: [{ id: "settings", labelFa: "تنظیمات", icon: "⚙️", route: "panel/vanetbar?tab=profile" }],
    },
    {
      id: "legal",
      items: [
        { id: "legal-terms", labelFa: "قوانین و شرایط", icon: "📜", route: "legal/terms" },
        { id: "legal-privacy", labelFa: "حریم خصوصی", icon: "🔒", route: "legal/privacy" },
      ],
    },
    {
      id: "about",
      items: [
        { id: "about", labelFa: "درباره نیروکار و نسخه", icon: "ℹ️", route: "about" },
        /* بیلد 028 — تبلیغ در نیروکار (S4) */
        { id: "advertise", labelFa: "تبلیغ در نیروکار", icon: "📢", route: "advertise" },
      ],
    },
    {
      id: "logout",
      items: [{ id: "logout", labelFa: "خروج از حساب", icon: "🚪", route: "logout" }],
    },
  ],
  SHOP: [
    {
      id: "account",
      items: [
        { id: "profile", labelFa: "پروفایل فروشگاه", icon: "🏪", route: "panel/shop" },
        { id: "products", labelFa: "محصولات", icon: "🛏️", route: "panel/shop?tab=products" },
      ],
    },
    {
      id: "orders",
      items: [{ id: "orders", labelFa: "سفارش‌های محصول", icon: "📦", route: "panel/shop?tab=orders", badgeKey: "openOrders" }],
    },
    {
      id: "inventory",
      items: [{ id: "inventory", labelFa: "انبار و کاردکس", icon: "🏬", route: "panel/shop?tab=inventory", capability: "inventory" }],
    },
    {
      id: "finance",
      items: [{ id: "wallet", labelFa: "کیف پول و اجاره غرفه", icon: "💳", route: "panel/shop?tab=wallet" }],
    },
    {
      id: "communications",
      items: [
        { id: "chats", labelFa: "گفتگوها", icon: "💬", route: "panel/shop?tab=chats", badgeKey: "unreadMessages" },
        { id: "notifications", labelFa: "اعلان‌ها", icon: "🔔", route: "notifications", badgeKey: "unreadNotifications" },
        /* بیلد 028 — تنظیمات و راهنمای اعلان‌ها */
        { id: "notify-settings", labelFa: "تنظیمات اعلان‌ها", icon: "⚙️", route: "notify-settings" },
        { id: "notify-guide", labelFa: "راهنمای اعلان", icon: "📖", route: "notify-guide" },
      ],
    },
    {
      id: "ads",
      items: [
        { id: "discounts", labelFa: "تخفیف‌های من", icon: "🏷️", route: "panel/shop?tab=products" },
        /* بیلد 028 — تبلیغات من (S3) + پیام مستقیم به مشتریان (S11) */
        { id: "ads-buy", labelFa: "خرید تبلیغ جدید", icon: "📣", route: "ads-center?tab=buy" },
        { id: "ads-campaigns", labelFa: "کمپین‌های من", icon: "📋", route: "ads-center?tab=campaigns" },
        { id: "ads-stats", labelFa: "آمار و کلیک‌ها", icon: "📊", route: "ads-center?tab=stats" },
        { id: "ads-faq", labelFa: "سوالات متداول تبلیغات", icon: "❓", route: "ads-center?tab=faq" },
        { id: "merchant-push", labelFa: "ارسال پیام مستقیم", icon: "✉️", route: "merchant-push" },
      ],
    },
    {
      id: "ratings",
      items: [{ id: "ratings", labelFa: "امتیازها", icon: "⭐", route: "panel/shop?tab=ratings" }],
    },
    {
      id: "complaints",
      items: [
        { id: "complaint-list", labelFa: "شکایات و پشتیبانی", icon: "🗂️", route: "panel/shop?tab=complaints", badgeKey: "openComplaints" },
      ],
    },
    {
      id: "legal",
      items: [
        { id: "legal-terms", labelFa: "قوانین و شرایط", icon: "📜", route: "legal/terms" },
        { id: "legal-returns", labelFa: "شرایط بازگشت کالا", icon: "↩️", route: "legal/returns" },
        { id: "legal-privacy", labelFa: "حریم خصوصی", icon: "🔒", route: "legal/privacy" },
      ],
    },
    {
      id: "about",
      items: [
        { id: "about", labelFa: "درباره نیروکار و نسخه", icon: "ℹ️", route: "about" },
        { id: "status", labelFa: "وضعیت توسعه", icon: "📈", route: "status" },
        /* بیلد 028 — تبلیغ در نیروکار (S4) */
        { id: "advertise", labelFa: "تبلیغ در نیروکار", icon: "📢", route: "advertise" },
      ],
    },
    {
      id: "logout",
      items: [{ id: "logout", labelFa: "خروج از حساب", icon: "🚪", route: "logout" }],
    },
  ],
  /* پنل ادمین — دسکتاپ سایدبار می‌ماند؛ موبایل همین Drawer */
  ADMIN: [
    {
      id: "account",
      items: [{ id: "overview", labelFa: "نمای کلی", icon: "📊", route: "admin" }],
    },
    {
      id: "orders",
      items: [{ id: "orders", labelFa: "سفارش‌ها", icon: "📦", route: "admin?section=orders", badgeKey: "openOrders" }],
    },
    {
      id: "finance",
      items: [{ id: "finance", labelFa: "مالی و کیف پول", icon: "💳", route: "admin?section=finance" }],
    },
    {
      id: "communications",
      items: [{ id: "broadcasts", labelFa: "اعلان گروهی", icon: "📣", route: "admin?section=broadcasts" }],
    },
    {
      id: "ratings",
      items: [{ id: "ratings", labelFa: "امتیازدهی", icon: "⭐", route: "admin?section=ratings" }],
    },
    {
      id: "complaints",
      items: [{ id: "violations", labelFa: "شکایات و تخلفات", icon: "🛡️", route: "admin?section=violations", badgeKey: "openComplaints" }],
    },
    {
      id: "legal",
      items: [{ id: "legal-pages", labelFa: "صفحات قانونی", icon: "📜", route: "admin?section=settings" }],
    },
    {
      id: "about",
      items: [{ id: "about", labelFa: "درباره و نسخه", icon: "ℹ️", route: "about" }],
    },
    {
      id: "logout",
      items: [{ id: "logout", labelFa: "خروج از حساب", icon: "🚪", route: "logout" }],
    },
  ],
};

/* ────────────────────────────────────────────────
 * ۵) صفحات قانونی (LegalPage) — بیلد 026
 * ──────────────────────────────────────────────── */

/** slugهای مجاز صفحات قانونی — هرگز از ورودی کاربر پذیرفته نمی‌شود */
export const LEGAL_PAGE_SLUGS: readonly string[] = ["terms", "privacy", "returns", "about", "faq"];

export const LEGAL_PAGE_TITLE_FA: Record<string, string> = {
  terms: "قوانین و شرایط استفاده",
  privacy: "حریم خصوصی",
  returns: "شرایط بازگشت کالا",
  about: "درباره نیروکار",
  faq: "پرسش‌های متداول",
};

/** متن اولیه صفحات قانونی — پیش‌نویس تا تکمیل توسط مدیریت */
export const LEGAL_DRAFT_BODY = "پیش‌نویس — متن نهایی بعداً توسط مدیریت تکمیل می‌شود.";

/** نسخه فعلی قوانین برای ثبت پذیرش کاربر */
export const CURRENT_TERMS_VERSION = "1.0.0-draft";

/* ────────────────────────────────────────────────
 * ۶) Helperهای مشترک اعتبارسنجی OTP (وب/موبایل یکسان)
 * ──────────────────────────────────────────────── */

/** نرمال‌سازی شماره موبایل ایران — خروجی استاندارد 09xxxxxxxxx */
export function normalizeIranPhone(raw: string): string {
  return (raw ?? "")
    .trim()
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/\D/g, "")
    .replace(/^98/, "0")
    .replace(/^9(?=\d{9}$)/, "0");
}

/** اعتبارسنجی شماره موبایل ایران */
export function isValidIranPhone(raw: string): boolean {
  return /^09\d{9}$/.test(normalizeIranPhone(raw));
}
