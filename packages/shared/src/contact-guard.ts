/**
 * پلیس ضد تبانی پیام‌ها (Contact Guard) — بیلد 016 (دستور مالک، گام ۶).
 *
 * قانون: در «پیام معرفی» پیشنهاد قیمت (و هر پیام کوتاه بین مشتری و نصاب تا
 * پرداخت امانی در بیلد 017) خروج تراکنش از اپ ممنوع است:
 *  - شماره تلفن (فارسی/انگلیسی/عربی، با جداکننده یا بدون آن) → بلاک
 *  - آیدی شبکه‌های اجتماعی (تلگرام/واتساپ/اینستاگرام/ایتا/روبیکا/...) → بلاک
 *
 * این فیلتر سمت سرور (در ثبت پیشنهاد) و سمت کلاینت (راهنمای لحظه‌ای تایپ)
 * یکسان اعمال می‌شود تا متن تخطی اصلاً ذخیره نشود. سوئیچ خاموش/روشن هم در
 * تنظیمات ادمین (chatPoliceEnabled) هست — ولی پیشنهاد قیمت همیشه فیلتر
 * می‌شود چون مقدمه پرداخت امانی است (قانون ضد تبانی سند مادر).
 */

/** الگوی شماره تلفن — حداقل ۷ رقم متوالی (فارسی/انگلیسی/عربی) با جداکننده‌های رایج */
const PHONE_PATTERN =
  /[0-9\u06F0-\u06F9\u0660-\u0669][0-9\u06F0-\u06F9\u0660-\u0669][\s.\-۰-۹0-9\u06F0-\u06F9\u0660-\u0669]{0,3}[0-9\u06F0-\u06F9\u0660-\u0669]{3,}/g;

/** الگوی آیدی شبکه‌های اجتماعی — @آیدی یا «تلگرام/واتساپ/... : آیدی» */
const HANDLE_PATTERN =
  /@[A-Za-z0-9_\u200c.\-]{4,}|((تلگرام|Telegram|واتساپ|واتس\u200cاپ|WhatsApp|اینستاگرام|Instagram|Insta|ایتا|Eitaa|روبیکا|Rubika|بیپ|Bale|زوم|Gap)\s*[:：=@]\s*[A-Za-z0-9_@.\-]{3,})/gi;

/** نتیجه بررسی متن — صادقانه و مشخص */
export interface ContactGuardResult {
  /** متن از فیلتر عبور می‌کند؟ */
  ok: boolean;
  /** نوع تخطی پیدا شده (برای پیام کاربر) */
  reasons: ("phone" | "handle")[];
  /** پیام فارسی کامل برای نمایش به کاربر */
  message: string;
}

/**
 * بررسی متن پیام از نظر شماره تلفن و آیدی — برای «پیام معرفی» پیشنهاد قیمت
 * و پیام‌های مشترک تا پرداخت امانی. متن نامعتبر باید کامل اصلاح شود
 * (فیلتر جزئی کافی نیست — قانون صفر تبانی).
 */
export function checkContactInfo(text: string): ContactGuardResult {
  const reasons: ContactGuardResult["reasons"] = [];

  /* شماره تلفن — ارقام فارسی/عربی به انگلیسی تبدیل و بررسی */
  const normalized = text
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));

  /* regex بدون پرچم g ساخته می‌شود تا متد test حالت lastIndex نگه ندارد */
  const phoneRegex = new RegExp(PHONE_PATTERN.source);
  const handleRegex = new RegExp(HANDLE_PATTERN.source, "i");

  if (phoneRegex.test(normalized)) reasons.push("phone");
  if (handleRegex.test(text)) reasons.push("handle");

  const message = reasons.includes("phone") && reasons.includes("handle")
    ? "پیام معرفی نباید شماره تلفن یا آیدی شبکه اجتماعی داشته باشد — برای حفظ ضمانت نیروکار، تماس و معامله فقط داخل اپ است."
    : reasons.includes("phone")
      ? "پیام معرفی نباید شماره تلفن داشته باشد — برای حفظ ضمانت نیروکار، تماس فقط داخل اپ است."
      : reasons.includes("handle")
        ? "پیام معرفی نباید آیدی شبکه اجتماعی (تلگرام/واتساپ/اینستاگرام/...) داشته باشد — برای حفظ ضمانت نیروکار، ارتباط فقط داخل اپ است."
        : "";

  return { ok: reasons.length === 0, reasons, message };
}

/**
 * پاک‌سازی نهایی متن پیام معرفی — متن عبوری را trim و به سقف کاراکتر می‌رساند.
 * فیلتر شماره/آیدی در این تابع انجام نمی‌شود (checkContactInfo جداگانه صدا زده شود).
 */
export function sanitizeIntroMessage(text: string, maxLength: number): string {
  return text.trim().slice(0, maxLength);
}
