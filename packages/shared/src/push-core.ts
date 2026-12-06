/**
 * هستهٔ پوش نوتیفیکیشن — بیلد 028 (S8 تا S13 سند مادر).
 *
 * قوانین سند مادر:
 *  - تنها وابستگی مجاز موبایل: expo-notifications؛ سرور فقط fetch به
 *    https://exp.host/--/api/v2/push/send — بدون SDK سروری.
 *  - اگر google-services.json موجود نباشد → provider عملاً NOOP با پیام روشن
 *    در لاگ؛ /api/push/status مقدار { ready:false, reason:'FCM پیکربندی نشده' }.
 *  - همهٔ ارسال‌ها از صف داخلی DB (جدول Notification با pushStatus=QUEUED)
 *    با flushPendingPush() در ابتدای مسیرهای اعلان اجرا می‌شوند.
 *  - پس از ۳ خطای متوالی روی یک توکن → isActive=false.
 *  - دسته‌های اعلان: SYSTEM | ORDER | CHAT | PROMO | SECURITY | TRANSPORT.
 *  - SYSTEM و SECURITY قابل غیرفعال‌سازی توسط کاربر نیستند.
 *  - پوش ORDER و CHAT هرگز به ساعات آرام محدود نیست (تراکنشی)؛ PROMO محدود است.
 *  - چت: حداکثر maxPerThreadPer15Min پوش در هر thread در ۱۵ دقیقه؛ بعدی فقط
 *    اعلان درون‌برنامه‌ای می‌شود.
 */

export type PushCategory = "SYSTEM" | "ORDER" | "CHAT" | "PROMO" | "SECURITY" | "TRANSPORT";
export type PushPlatform = "ANDROID" | "IOS" | "WEB";
export type PushProviderId = "NOOP" | "SANDBOX" | "EXPO" | "CUSTOM";
export type PushStatus = "NOT_SENT" | "QUEUED" | "SENT" | "FAILED";

export const PUSH_CATEGORY_FA: Record<PushCategory, string> = {
  SYSTEM: "سیستم",
  ORDER: "سفارش",
  CHAT: "گفتگو",
  PROMO: "تبلیغات و پیشنهادها",
  SECURITY: "امنیت",
  TRANSPORT: "حمل",
};

export const PUSH_CATEGORY_HELP_FA: Record<PushCategory, string> = {
  SYSTEM: "اطلاع‌رسانی‌های عمومی پلتفرم — همیشه روشن",
  ORDER: "وضعیت سفارش، پیشنهاد قیمت، پرداخت امانی و تکمیل کار",
  CHAT: "پیام‌های تازهٔ گفتگو — خلاصهٔ کوتاه بدون محتوای کامل",
  PROMO: "پیشنهادهای ویژه و پیام مستقیم کسب‌وکارها — قابل خاموش‌کردن",
  SECURITY: "هشدارهای امنیتی حساب — همیشه روشن",
  TRANSPORT: "درخواست‌های حمل، پذیرش پیشنهاد و وضعیت سفر",
};

/** دسته‌هایی که کاربر اجازهٔ خاموش‌کردن ندارد (S15) */
export const PUSH_LOCKED_CATEGORIES: PushCategory[] = ["SYSTEM", "SECURITY"];

export function isCategoryLocked(category: PushCategory): boolean {
  return PUSH_LOCKED_CATEGORIES.includes(category);
}

/* ────────────────────────────────────────────────
 * Payload پوش — فقط متن ملایم و کوتاه؛ بدون شماره/آدرس/محتوای کامل (S15)
 * ──────────────────────────────────────────────── */

export interface PushPayload {
  title: string;
  body: string;
  data: {
    deepLink: string;
    category: PushCategory;
    notificationId?: string;
    campaignId?: string;
  };
  /** TTL از notifications.pushTtlSeconds */
  ttlSeconds: number;
}

export interface PushTokenSendResult {
  token: string;
  ok: boolean;
  receiptId?: string;
  error?: string;
}

/** قرارداد مشترک آداپترها — S8 types.ts معادل */
export interface PushSendBatch {
  tokens: string[];
  payload: PushPayload;
}

export interface PushAdapter {
  readonly id: PushProviderId;
  readonly ready: boolean;
  readonly readyReason?: string;
  send(batch: PushSendBatch): Promise<PushTokenSendResult[]>;
}

/* ────────────────────────────────────────────────
 * ساعات آرام — S11/S14
 * ──────────────────────────────────────────────── */

/** پارس «HH:MM» به دقیقهٔ شبانه‌روز؛ ورودی نامعتبر → null */
function parseHHMM(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value ?? "").trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return hour * 60 + minute;
}

/**
 * بررسی داخل بودن ساعت فعلی در بازهٔ ساعات آرام.
 * با تی‌زون Asia/Tehran محاسبه می‌شود (محصول ایران است — قانون سند مادر).
 * بازهٔ عبوری از نیمه‌شب (مثل 22 تا 8) هم پشتیبانی می‌شود.
 */
export function isInQuietHours(startHHMM: string, endHHMM: string, now: Date = new Date()): boolean {
  const start = parseHHMM(startHHMM);
  const end = parseHHMM(endHHMM);
  if (start === null || end === null) return false;
  const tehranMinute =
    Number(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Tehran",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
        .format(now)
        .replace(":", ""),
    ) || 0;
  if (start === end) return false;
  if (start < end) return tehranMinute >= start && tehranMinute < end;
  /* بازهٔ عبوری از نیمه‌شب */
  return tehranMinute >= start || tehranMinute < end;
}

/** متن قفل ساعات آرام — پیام روشن کاربر */
export const QUIET_HOURS_NOTICE_FA =
  "ارسال پیام‌های تبلیغاتی در ساعات آرام انجام نمی‌شود؛ پیام شما تا شروع بازهٔ مجاز در صف می‌ماند.";

/* ────────────────────────────────────────────────
 * متن‌های فارسی آنبوردینگ — S9
 * ──────────────────────────────────────────────── */

export const PUSH_ONBOARDING_FA = {
  sheetTitle: "اجازهٔ اعلان",
  sheetBody: "برای اینکه از سفارش‌ها، پیام‌ها و پیشنهادهای ویژه باخبر شوید، اجازهٔ اعلان بدهید.",
  allow: "اجازه می‌دهم",
  later: "بعداً",
  updatedBody:
    "سفارش شما ثبت شد. برای اطلاع سریع از وضعیت سفارش و پیام‌ها، اجازهٔ اعلان بدهید.",
  notReadyBanner: "اعلان‌های فوری در این نصب فعال نیستند",
  notReadyDetail: "برای فعال‌سازی اعلان فوری، Firebase پروژه باید پیکربندی شود.",
} as const;

/** آستانهٔ خلاصهٔ پیام چت — S13 */
export function chatPushSummary(body: string, maxLength: number): string {
  const text = String(body ?? "").trim();
  if (text.length <= maxLength) return text;
  return `${text.slice(0, Math.max(0, maxLength - 1))}…`;
}

/** برچسب فارسی وضعیت پوش کمپین اعلان */
export const PUSH_STATUS_FA: Record<PushStatus, string> = {
  NOT_SENT: "ارسال نشده",
  QUEUED: "در صف",
  SENT: "ارسال‌شده",
  FAILED: "ناموفق",
};

/** کلید تنظیم پیش‌فرض دستهٔ اعلان — همه روشن */
export function defaultPushPreferences(): Record<PushCategory, { pushEnabled: boolean; inAppEnabled: boolean }> {
  return {
    SYSTEM: { pushEnabled: true, inAppEnabled: true },
    ORDER: { pushEnabled: true, inAppEnabled: true },
    CHAT: { pushEnabled: true, inAppEnabled: true },
    PROMO: { pushEnabled: true, inAppEnabled: true },
    SECURITY: { pushEnabled: true, inAppEnabled: true },
    TRANSPORT: { pushEnabled: true, inAppEnabled: true },
  };
}
