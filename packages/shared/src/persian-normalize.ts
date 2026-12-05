/**
 * نرمال‌سازی متن فارسی برای جستجو — بیلد 019 (دستور مالک، بخش ۱.۲).
 *
 * تنها منبع حقیقت «یکسان‌سازی متن» برای موتور جستجوی FTS5:
 * - متن‌ها هنگام درج در جدول مجازی installer_search / shop_search با همین
 *   تابع نرمال می‌شوند و کوئری کاربر هم پیش از MATCH با همین تابع نرمال
 *   می‌شود — تا «ی» عربی با «ی» فارسی، «ك» با «ک» و اعداد فارسی/عربی با
 *   انگلیسی در جستجو برابر باشند.
 *
 * نکته مهم: نرمال‌سازی در «هر دو سمت» (درج و جستجو) اجباری است؛ اگر فقط
 * یکی نرمال شود تطابق FTS5 به‌هم می‌ریزد.
 */

/** تبدیل ارقام فارسی/عربی به انگلیسی */
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/** کاراکترهای تغییر پذیر حروف فارسی/عربی → شکل استاندارد جستجو */
const CHAR_MAP: Readonly<Record<string, string>> = {
  // ی و ک عربی → فارسی
  "ي": "ی",
  "ى": "ی",
  "ئ": "ی",
  "ك": "ک",
  // همزه و آ — برای «سرچ» به ا تبدیل می‌شود (آ→ا طبق دستور مالک)
  "أ": "ا",
  "إ": "ا",
  "آ": "ا",
  "ٱ": "ا",
  // ۀ و ة → ه
  "ۀ": "ه",
  "ة": "ه",
  // نیم‌فاصله‌ها و فاصله‌های خاص → بعداً حذف/فشرده می‌شوند
  "\u200c": " ", // نیم‌فاصله (ZWNJ) → فاصله ساده
  "\u200f": "", // علامت RTL
  "\u200e": "", // علامت LTR
  "\u064b": "", // فتحه
  "\u064c": "", // ضمه
  "\u064d": "", // کسره
  "\u064e": "", // تشدید... (اعراب برداری برای جستجو بهتر است)
  "\u064f": "",
  "\u0650": "",
  "\u0651": "", // تشدید
  "\u0652": "", // سکون
  "\u0653": "",
  "\u0654": "",
  "\u0655": "",
  "\u0670": "", // مد
};

/**
 * تبدیل ارقام فارسی/عربی هر رشته به انگلیسی — بدون تغییر بقیه کاراکترها.
 */
export function persianDigitsToLatin(input: string): string {
  let output = "";
  for (const char of input) {
    const persianIndex = PERSIAN_DIGITS.indexOf(char);
    if (persianIndex >= 0) {
      output += String(persianIndex);
      continue;
    }
    const arabicIndex = ARABIC_DIGITS.indexOf(char);
    if (arabicIndex >= 0) {
      output += String(arabicIndex);
      continue;
    }
    output += char;
  }
  return output;
}

/**
 * نرمال‌سازی کامل برای جستجو:
 * ۱) حذف اعراب و علامت‌های جهت متن
 * ۲) یکسان‌سازی حروف (ي→ی، ك→ک، آ→ا، ۀ→ه، ...)
 * ۳) تبدیل ارقام فارسی/عربی به انگلیسی
 * ۴) نیم‌فاصله → فاصله ساده، فشردگی فاصله‌های تکراری
 * ۵) حذف فاصله ابتدا/انتها + lowercase برای کلمات انگلیسی
 */
export function normalizeForSearch(input: string): string {
  if (!input) return "";
  let text = String(input);

  // اعراب و جهت‌متن‌ها
  text = text.replace(/[\u064b-\u0655\u0670\u200e\u200f]/g, "");

  // یکسان‌سازی حروف
  text = text
    .split("")
    .map((char) => CHAR_MAP[char] ?? char)
    .join("");

  // ارقام
  text = persianDigitsToLatin(text);

  // نیم‌فاصله‌ها و انواع فاصله‌های یونیکد → فاصله ساده
  text = text.replace(/[\u200c\u200d\u00a0\u2000-\u200a]/g, " ");

  // فشردگی فاصله‌های تکراری
  text = text.replace(/\s+/g, " ").trim();

  // lowercase برای لاتین
  return text.toLowerCase();
}

/**
 * برش امن متن برای درج در ستون FTS — طول بیشینه از تنظیمات قابل عبور است؛
 * پیش‌فرض داخلی ۳۰۰ کاراکتر کافی است چون فقط برای تطابق است نه نمایش.
 */
export function truncateForSearchIndex(input: string, maxLength = 300): string {
  const normalized = normalizeForSearch(input);
  if (normalized.length <= maxLength) return normalized;
  return normalized.slice(0, maxLength);
}
