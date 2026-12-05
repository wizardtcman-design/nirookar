/**
 * پلیس سانسور چت امن — بیلد 018 (دستور مالک، گام ۸).
 *
 * قانون سخت (عیناً طبق دستور مالک): تا پیش از پرداخت امانی، خروج تراکنش از
 * اپ ممنوع است. هر پیام چت پیش از ذخیره از این موتور عبور می‌کند و «متن پس
 * از سانسور» در DB ذخیره می‌شود — یعنی هرگز متن اصلی به شکل قابل‌خواندن برای
 * طرف مقابل باقی نمی‌ماند. فقط ادمین در «پیام‌های سانسورشده» پیش‌نمایش محدود
 * می‌بیند (برای پایش تخلف).
 *
 * تشخیص‌ها:
 *  ۱) شماره موبایل ایران — ۱۱ رقم با ۰۹ / ۹ / +۹۸ / ۰۰۹۸ و همه ارقام
 *     فارسی/عربی/انگلیسی + جداکننده‌های فاصله/خط‌تیره/نقطه/زیرخط بین ارقام
 *     + نوشتار حرف‌به‌حرف («صفر نه یک دو ...» حداقل ۱۱ رقم پی‌درپی)
 *  ۲) آیدی شبکه‌های اجتماعی — @username، t.me/، telegram.me/، wa.me/،
 *     whatsapp.com/، instagram.com/، instagr.am/، rubika.ir/، splus.ir/،
 *     eitaa.com/، ig.me/ + کلمات فارسی «تلگرامم/واتساپم/اینستام/آیدیم/آی‌دی من/پیجم»
 *     + «تلگرام: myid» و مشابه
 *  ۳) ایمیل‌ها (@x.x) و آدرس فیزیکی (خیابان/کوچه/پلاک + ادامه عبارت)
 *
 * حالت «آزاد»: وقتی thread.unlockedAt ست شده باشد (پرداخت امانی HELD/RELEASED)
 * یا settings.chat.unlockOnEscrow=false باشد، censorEnabled اثری ندارد و
 * پیام مستقیم ذخیره می‌شود. سوئیچ خاموش/روشن کلی هم censorEnabled ادمین است.
 *
 * این فایل «تنها منبع حقیقت» سانسور برای وب، موبایل و سرور است.
 */

/* ─────────── نرمال‌سازی ارقام ─────────── */

/** تبدیل همه ارقام فارسی/عربی به انگلیسی — طول متن تغییری نمی‌کند (ایندکس‌ها می‌مانند) */
export function normalizeDigitsFaArToEn(text: string): string {
  return text
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}

/* ─────────── الگوهای شماره موبایل ─────────── */

/** جداکننده‌های مجاز بین ارقام شماره */
const MOBILE_SEPARATOR = "[\\s.\\-_]";
/**
 * الگوی شماره موبایل ایران پس از نرمال‌سازی ارقام:
 * +98/0098 + ۹ رقم | ۰۹ + ۹ رقم | ۹ + ۹ رقم (۱۰ رقمی بدون صفر)
 */
const MOBILE_PATTERN_SOURCE =
  "(?:\\+?98|0098)" + MOBILE_SEPARATOR + "{0,2}9(?:[0-9]" + MOBILE_SEPARATOR + "{0,2}){9}" +
  "|09" + MOBILE_SEPARATOR + "{0,2}[0-9](?:" + MOBILE_SEPARATOR + "{0,2}[0-9]){8}" +
  "|(?:^|[^A-Za-z0-9])9" + MOBILE_SEPARATOR + "{0,2}[0-9](?:" + MOBILE_SEPARATOR + "{0,2}[0-9]){8}";

/**
 * نوشتار حرف‌به‌حرف ارقام فارسی: «صفر نه یک دو سه چهار پنج شش هفت هشت نه»
 * حداقل ۱۱ رقم پی‌درپی با کلمات ارقام — ضد دور زدن با حروف.
 */
const SPOKEN_DIGITS_MAP: Record<string, string> = {
  "صفر": "0", "یک": "1", "دو": "2", "سه": "3", "چهار": "4", "چار": "4",
  "پنج": "5", "پنچ": "5", "شش": "6", "هفت": "7", "هشت": "8", "نه": "9",
};

/* ─────────── الگوهای آیدی شبکه اجتماعی ─────────── */

/** @username */
const AT_HANDLE_PATTERN = /@[A-Za-z0-9_\u200c.\-]{3,}/g;

/** لینک‌های مستقیم شبکه‌های اجتماعی رایج ایران و جهان */
const SOCIAL_LINK_PATTERN =
  /(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me|wa\.me|whatsapp\.com|instagram\.com|instagr\.am|rubika\.ir|splus\.ir|eitaa\.com|ig\.me|gap\.im|bale\.ai)\/[A-Za-z0-9_\u200c.\-@?+=]{2,}/gi;

/** ایمیل‌ها — @x.x */
const EMAIL_PATTERN = /[A-Za-z0-9._\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g;

/**
 * نام برند + جداکننده + آیدی — «تلگرام: ali_78» / «اینستا: user.name».
 * جداکننده الزامی است (حداقل یک کاراکتر) تا «توی تلگرام پیام بده» اشتباه گرفته نشود.
 * کلمات با پسوند مالکیت («تلگرامم») در الگوی برند هم پوشش داده می‌شوند و اگر
 * آیدی نداشته باشند در MY_HANDLE_WORDS جداگانه سانسور می‌شوند.
 */
const SOCIAL_BRAND_HANDLE_SOURCE =
  "(تلگرامم|تلگرام|تلگرم|واتساپم|واتساپ|واتس\\u200cاپم|واتس\\u200cاپ|اینستاگرامم|اینستاگرام|اینستام|اینستا|" +
  "ایتا|Eitaa|روبیکا|Rubika|اسپلاس|Splus|بیپ|Bale|گپ|Gap|آیدیم|ای\\u200cدیم|آی\\u200cدی\\s*من|آیدی\\s*من|پیجم|پیج\\s*من)" +
  "[\\s.:：\\-=@]+" +
  "[A-Za-z0-9_@.\\-]{3,}";

const BRAND_HANDLE_PATTERN = new RegExp(SOCIAL_BRAND_HANDLE_SOURCE, "gi");

/**
 * کلمات فارسی «آیدی من» بدون آیدی پس از آن — خود واژه سانسور می‌شود.
 * فقط اشکال مالکیتی (تلگرامم/واتساپم/اینستام/آیدیم/پیجم/...) — واژه ساده
 * «تلگرام» بدون آیدی سانسور نمی‌شود تا جملات عادی خراب نشوند.
 */
const MY_HANDLE_WORDS_PATTERN =
  /(تلگرامم|واتساپم|واتس\u200cاپم|اینستام|اینستاگرامم|آیدیم|ای\u200cدیم|آی\u200cدی\s*من|آیدی\s*من|پیجم|پیج\s*من)/g;

/* ─────────── آدرس فیزیکی ─────────── */

/** کلیدواژه‌های آدرس فیزیکی — پیدا شدن هرکدام یعنی «عبارت آدرس» سانسور کامل شود */
const ADDRESS_KEYWORDS = [
  "خیابان", "خ\u200c", "کوچه", "پلاک", "طبقه", "واحد", "بلوار", "میدان",
  "محله", "فلکه", "بن\u200cبست", "جنب", "روبه\u200cروی", "نبش", "انتهای", "ابتدای",
] as const;

/* ─────────── برچسب‌های جایگزین ─────────── */

/** برچسب جایگزین شماره — عیناً طبق دستور مالک */
export const CENSOR_PHONE_REPLACEMENT = "[🔒 شماره حذف شد]";
/** برچسب جایگزین آیدی اجتماعی/ایمیل */
export const CENSOR_SOCIAL_REPLACEMENT = "[🔒 آیدی حذف شد]";
/** برچسب جایگزین آدرس فیزیکی */
export const CENSOR_ADDRESS_REPLACEMENT = "[🔒 آدرس حذف شد]";

export type CensorStatus = "CLEAN" | "CENSORED_NUMBER" | "CENSORED_SOCIAL" | "BLOCKED";

/** نتیجه سانسور یک پیام — ورودی ذخیره در ChatMessage */
export interface CensorResult {
  /** متن پس از سانسور — همان چیزی که در DB ذخیره می‌شود */
  body: string;
  status: CensorStatus;
  /** متادیتا برای ادمین — متن اصلی هرگز برای کاربران نمی‌رود */
  meta: {
    /** پیش‌نمایش کوتاه متن اصلی — فقط ادمین (با احتیاط) */
    originalPreview: string;
    /** الگوهایی که خورده‌اند */
    matchedPatterns: string[];
  };
}

/** پیش‌نمایش متن اصلی برای ادمین — حداکثر ۱۲۰ کاراکتر */
function originalPreview(text: string, maxLen: number = 120): string {
  const trimmed = text.trim();
  return trimmed.length > maxLen ? `${trimmed.slice(0, maxLen)}…` : trimmed;
}

/** جایگزینی همه رخدادهای یک رشته — بدون regex خاص برای escape راحت */
function replaceAll(haystack: string, needle: string, replacement: string): string {
  if (!needle) return haystack;
  return haystack.split(needle).join(replacement);
}

/** شمارش ارقام حرف‌به‌حرف متوالی و بازگرداندن بازه — null اگر کمتر از حداقل */
function findSpokenNumberSequence(text: string, minDigits: number): { start: number; end: number; digits: string } | null {
  const tokens: { digit: string | null; start: number; end: number }[] = [];
  const tokenRegex = /[^\s،,.]+/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(text)) !== null) {
    const word = match[0].replace(/\u200c/g, "");
    tokens.push({
      digit: SPOKEN_DIGITS_MAP[word] ?? null,
      start: match.index,
      end: match.index + match[0].length,
    });
  }

  let runStart = -1;
  let digits = "";
  let lastEnd = -1;
  for (let i = 0; i <= tokens.length; i++) {
    const token = tokens[i];
    if (token && token.digit !== null) {
      if (runStart < 0) runStart = token.start;
      digits += token.digit;
      lastEnd = token.end;
    } else {
      if (runStart >= 0 && digits.length >= minDigits) {
        return { start: runStart, end: lastEnd, digits };
      }
      runStart = -1;
      digits = "";
    }
  }
  return null;
}

/** کوتاه کردن جداکننده‌های انتهایی یک بازه — تا فاصله بعد از شماره حذف نشود */
function trimTrailingSeparators(normalized: string, start: number, end: number): number {
  let endAdjusted = end;
  while (endAdjusted > start && /[\s.\-_]/.test(normalized[endAdjusted - 1])) {
    endAdjusted--;
  }
  return endAdjusted;
}

/** پیدا کردن «عبارت آدرس» از کلیدواژه تا پایان جمله/تا سقف کاراکتر */
const ADDRESS_PHRASE_MAX_LEN = 80;
const ADDRESS_END_CHARS = new Set([".", "!", "؟", "?", "،", "\n", ";", "؛"]);

function findAddressPhrase(text: string, keywordStart: number): number {
  let end = keywordStart;
  const limit = Math.min(text.length, keywordStart + ADDRESS_PHRASE_MAX_LEN);
  while (end < limit) {
    const ch = text[end];
    if (ADDRESS_END_CHARS.has(ch)) break;
    end++;
  }
  return end;
}

/**
 * موتور سانسور چت — ورودی متن خام کاربر، خروجی متن امن + متادیتا.
 *
 * @param raw متن خام پیام
 * @param options.maxBodyLength سقف طول پیام (settings.chat.maxMessageLength) — پیش از سانسور بریده می‌شود
 * @param options.minSpokenDigits حداقل ارقام حرف‌به‌حرف برای تشخیص شماره (پیش‌فرض ۱۱ طبق دستور مالک)
 * @param options.enabled سانسور روشن است؟ (settings.chat.censorEnabled و حالت آزاد thread) — false یعنی عبور کامل
 */
export function censorChatMessage(
  raw: string,
  options: {
    maxBodyLength?: number;
    minSpokenDigits?: number;
    enabled?: boolean;
  } = {},
): CensorResult {
  const maxLen = Math.max(1, Math.floor(options.maxBodyLength ?? 2000));
  const minSpoken = Math.max(4, Math.floor(options.minSpokenDigits ?? 11));
  const enabled = options.enabled !== false;

  const input = String(raw ?? "").trim().slice(0, maxLen * 3);
  if (!enabled) {
    return {
      body: input.slice(0, maxLen),
      status: "CLEAN",
      meta: { originalPreview: "", matchedPatterns: [] },
    };
  }

  const matchedPatterns: string[] = [];
  let censored = input;

  /* ۱) لینک‌های مستقیم شبکه اجتماعی — t.me/... و مشابه */
  for (const link of censored.match(SOCIAL_LINK_PATTERN) ?? []) {
    censored = replaceAll(censored, link, CENSOR_SOCIAL_REPLACEMENT);
    matchedPatterns.push("social_link");
  }

  /* ۲) ایمیل‌ها */
  for (const email of censored.match(EMAIL_PATTERN) ?? []) {
    censored = replaceAll(censored, email, CENSOR_SOCIAL_REPLACEMENT);
    matchedPatterns.push("email");
  }

  /* ۳) نام برند + جداکننده + آیدی — «تلگرام: ali_78» / «آی‌دی من install_pro» */
  BRAND_HANDLE_PATTERN.lastIndex = 0;
  for (const brandMatch of censored.match(BRAND_HANDLE_PATTERN) ?? []) {
    censored = replaceAll(censored, brandMatch, CENSOR_SOCIAL_REPLACEMENT);
    matchedPatterns.push("brand_handle");
  }

  /* ۴) کلمات مالکیتی بدون آیدی — «تلگرامم»، «آیدیم»، «پیجم» و مشابه */
  MY_HANDLE_WORDS_PATTERN.lastIndex = 0;
  for (const word of censored.match(MY_HANDLE_WORDS_PATTERN) ?? []) {
    censored = replaceAll(censored, word, CENSOR_SOCIAL_REPLACEMENT);
    matchedPatterns.push("my_handle_word");
  }

  /* ۵) @username — پس از برندها تا آیدی‌های دارای @ دوبار خورده نشوند */
  for (const handle of censored.match(AT_HANDLE_PATTERN) ?? []) {
    censored = replaceAll(censored, handle, CENSOR_SOCIAL_REPLACEMENT);
    matchedPatterns.push("at_handle");
  }

  /* ۶+۷) شماره موبایل + نوشتار حرف‌به‌حرف ارقام — روی متن نرمال‌شده (طول برابر)
     پیدا و به‌صورت segment از انتها به ابتدا جایگزین می‌شود */
  const normalized = normalizeDigitsFaArToEn(censored);
  const segments: { start: number; end: number }[] = [];

  const mobileRegex = new RegExp(MOBILE_PATTERN_SOURCE, "g");
  let mobileMatch: RegExpExecArray | null;
  while ((mobileMatch = mobileRegex.exec(normalized)) !== null) {
    let matchText = mobileMatch[0];
    let start = mobileMatch.index;
    /* الگوی فرم ۱۰ رقمی یک کاراکتر مرزی اضافه می‌گیرد — حذف مرز پیشین */
    if (matchText.startsWith("9") && start > 0 && !/[\s.\-_9]/.test(normalized[start - 1])) {
      // مرز غیررقمی — خود کاراکتر مرزی جزو شماره نیست
      start += 1;
      matchText = matchText.slice(1);
    }
    if (matchText.replace(/[\s.\-_]/g, "").length < 9) continue;
    const end = trimTrailingSeparators(normalized, start, start + matchText.length);
    if (end - start >= 9) {
      segments.push({ start, end });
      mobileMatch.index += mobileMatch[0].length - 1;
    }
  }

  const spoken = findSpokenNumberSequence(normalized, minSpoken);
  if (spoken) {
    segments.push({ start: spoken.start, end: spoken.end });
    matchedPatterns.push(`spoken_digits(${spoken.digits.length})`);
  }

  if (segments.length > 0) {
    matchedPatterns.push("mobile_number");
    /* جایگزینی از انتها به ابتدا تا ایندکس‌ها جابه‌جا نشوند */
    segments.sort((a, b) => b.start - a.start);
    for (const seg of segments) {
      censored = censored.slice(0, seg.start) + CENSOR_PHONE_REPLACEMENT + censored.slice(seg.end);
    }
  }

  /* ۸) آدرس فیزیکی — کلیدواژه تا پایان عبارت کامل سانسور می‌شود (یک‌جا جمع و از انتها) */
  const addressSpans: { start: number; end: number }[] = [];
  for (const keyword of ADDRESS_KEYWORDS) {
    let searchFrom = 0;
    for (;;) {
      const idx = censored.indexOf(keyword, searchFrom);
      if (idx < 0) break;
      searchFrom = idx + keyword.length;
      /* کلیدواژه جزو کلمه بزرگ‌تر نباشد (مثلاً «کوچه» داخل واژه دیگر) */
      const before = idx > 0 ? censored[idx - 1] : " ";
      const after = censored[idx + keyword.length] ?? " ";
      const isWordBoundary = /[\s،,.!؟?\u200c]|^|$/.test(before) && (after === undefined || /[\s،,.!؟?\u200c]|$/.test(after) || after === ":");
      if (!isWordBoundary) continue;
      if (addressSpans.some((span) => idx >= span.start && idx < span.end)) continue;
      const end = findAddressPhrase(censored, idx);
      addressSpans.push({ start: idx, end });
    }
  }

  if (addressSpans.length > 0) {
    matchedPatterns.push("address");
    addressSpans.sort((a, b) => b.start - a.start);
    for (const span of addressSpans) {
      censored = censored.slice(0, span.start) + CENSOR_ADDRESS_REPLACEMENT + censored.slice(span.end);
    }
  }

  /* بریدن نهایی به سقف طول — سانسور ممکن است طول را کمی تغییر داده باشد */
  censored = censored.slice(0, maxLen);

  /* تعیین وضعیت نهایی */
  const hasNumber = matchedPatterns.some((p) => p === "mobile_number" || p.startsWith("spoken_digits"));
  const hasSocial = matchedPatterns.some(
    (p) => p === "social_link" || p === "at_handle" || p === "brand_handle" || p === "email" || p === "my_handle_word",
  );
  const hasAddress = matchedPatterns.includes("address");
  const contactCount = (hasNumber ? 1 : 0) + (hasSocial ? 1 : 0) + (hasAddress ? 1 : 0);
  const status: CensorStatus =
    contactCount >= 2 ? "BLOCKED" : hasNumber ? "CENSORED_NUMBER" : hasSocial || hasAddress ? "CENSORED_SOCIAL" : "CLEAN";

  return {
    body: censored,
    status,
    meta: {
      originalPreview: status === "CLEAN" ? "" : originalPreview(input),
      matchedPatterns: [...new Set(matchedPatterns)],
    },
  };
}

/** آیا این وضعیت یعنی پیام چیزی از آن حذف شده؟ */
export function isCensoredStatus(status: string): boolean {
  return status === "CENSORED_NUMBER" || status === "CENSORED_SOCIAL" || status === "BLOCKED";
}

/** برچسب فارسی وضعیت سانسور — پنل ادمین */
export const CENSOR_STATUS_FA: Record<CensorStatus, string> = {
  CLEAN: "پاک",
  CENSORED_NUMBER: "حذف شماره",
  CENSORED_SOCIAL: "حذف آیدی",
  BLOCKED: "حذف شماره و آیدی",
};

/* ─────────── تنظیمات چت امن (منبع اعداد) ─────────── */

/**
 * اعداد چت امن — همه از PlatformSettings.chat خوانده می‌شود (صفر هاردکد).
 * این مقادیر فقط «پیش‌فرض اولیه» هستند و ادمین زنده تغییرشان می‌دهد.
 */
export interface ChatSettings {
  /** کل چت پلتفرم روشن باشد؟ */
  chatEnabled: boolean;
  /** پلیس سانسور روشن؟ */
  censorEnabled: boolean;
  /** با چند پیام سانسورشده به کاربر هشدار بدهیم؟ */
  censorWarningThreshold: number;
  /** با پرداخت امانی چت آزاد شود؟ (false = سانسور همیشه فعال می‌ماند) */
  unlockOnEscrow: boolean;
  /** حداکثر طول هر پیام به کاراکتر */
  maxMessageLength: number;
  /** حداکثر حجم پیوست به کیلوبایت (فشرده‌ساز ۲۰۰KB مشترک) */
  maxAttachmentKb: number;
  /** فاصله polling چت به ثانیه — پیش‌فرض ۳ طبق دستور مالک */
  pollIntervalSeconds: number;
}
