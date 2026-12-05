/**
 * Telemetry پلتفرم — بیلد 021 (نسخه 0.1.11).
 *
 * ردیابی خودکار رفتار پلتفرم با مدل append-only (هیچ رکوردی ویرایش/حذف نمی‌شود).
 * رویدادها از وب (localStorage deviceId) و موبایل (expo-application.getAndroidId)
 * به POST /api/telemetry/event و /api/telemetry/batch ارسال می‌شوند.
 *
 * قانون صفر هاردکد: هیچ عدد تجاری اینجا نیست — سیاست نگهداری از PlatformSettings
 * (analytics.retentionDays) خوانده می‌شود.
 */

/** پلتفرم مبدأ رویداد */
export type TelemetryPlatform = "WEB" | "ANDROID" | "IOS";

/** انواع رویداد استاندارد پلتفرم — دستور مالک بخش ۱.۱ */
export const APP_EVENT_TYPES = [
  "APP_LAUNCH",
  "APP_FOREGROUND",
  "APP_BACKGROUND",
  "USER_REGISTER",
  "USER_LOGIN",
  "USER_LOGOUT",
  "SCREEN_VIEW",
  "ORDER_CREATED",
  "ORDER_ACCEPTED",
  "ESCROW_HELD",
  "ORDER_COMPLETED",
  "POST_CREATED",
  "PORTFOLIO_UPLOADED",
  "BANNER_CLICKED",
  "NOTIFICATION_OPENED",
  "CHAT_MESSAGE_SENT",
] as const;

export type AppEventType = (typeof APP_EVENT_TYPES)[number];

/** برچسب فارسی هر رویداد — داشبورد ادمین و جدول «آخرین رویدادها» */
export const APP_EVENT_TYPE_FA: Record<AppEventType, { label: string; emoji: string }> = {
  APP_LAUNCH: { label: "اجرای اپ", emoji: "🚀" },
  APP_FOREGROUND: { label: "بازگشت به اپ", emoji: "👁️" },
  APP_BACKGROUND: { label: "مصرف اپ", emoji: "🌙" },
  USER_REGISTER: { label: "ثبت‌نام", emoji: "🆕" },
  USER_LOGIN: { label: "ورود", emoji: "🔑" },
  USER_LOGOUT: { label: "خروج", emoji: "🚪" },
  SCREEN_VIEW: { label: "مشاهده صفحه", emoji: "📱" },
  ORDER_CREATED: { label: "ثبت سفارش", emoji: "📦" },
  ORDER_ACCEPTED: { label: "پذیرش سفارش", emoji: "🤝" },
  ESCROW_HELD: { label: "بلوکه شدن امانی", emoji: "🔐" },
  ORDER_COMPLETED: { label: "پایان سفارش", emoji: "✅" },
  POST_CREATED: { label: "ثبت آگهی", emoji: "📢" },
  PORTFOLIO_UPLOADED: { label: "آپلود نمونه‌کار", emoji: "🖼️" },
  BANNER_CLICKED: { label: "کلیک روی بنر", emoji: "🎯" },
  NOTIFICATION_OPENED: { label: "باز کردن اعلان", emoji: "🔔" },
  CHAT_MESSAGE_SENT: { label: "پیام چت", emoji: "💬" },
};

/** آیا مقدار داده‌شده یک نوع رویداد معتبر است؟ */
export function isAppEventType(value: unknown): value is AppEventType {
  return typeof value === "string" && (APP_EVENT_TYPES as readonly string[]).includes(value);
}

/** پلتفرم معتبر برای ورودی API */
export function isTelemetryPlatform(value: unknown): value is TelemetryPlatform {
  return value === "WEB" || value === "ANDROID" || value === "IOS";
}

/** بدنه استاندارد ارسال یک رویداد از کلاینت */
export interface TelemetryEventInput {
  eventType: AppEventType;
  metadata?: Record<string, unknown>;
  /** شناسه یکتای دستگاه — وب: localStorage uuid، موبایل: AndroidId */
  deviceId?: string;
  platform: TelemetryPlatform;
  appVersion?: string;
  appBuild?: string;
  /** زمان رخ‌داد در کلاینت (ISO) — برای صف آفلاین موبایل */
  clientTimestamp?: string;
  /** sessionId کلاینت — وب: sessionStorage uuid */
  sessionId?: string;
}

/** حداکثر اندازه هر batch موبایل */
export const TELEMETRY_BATCH_MAX = 50;

/** آستانه flush صف موبایل — با رسیدن صف به این تعداد ارسال فوری انجام می‌شود */
export const TELEMETRY_FLUSH_THRESHOLD = 20;

/** فاصله flush دوره‌ای صف موبایل به میلی‌ثانیه — پیش‌فرض ۳۰ ثانیه */
export const TELEMETRY_FLUSH_INTERVAL_MS = 30_000;
