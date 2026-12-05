/**
 * آگهی مشتری (CustomerPost) — بیلد 020 — منبع مشترک وب و موبایل.
 *
 * قوانین معماری:
 * - همه سقف‌ها/پیش‌فرض‌ها از PlatformSettings.customerPosts می‌آیند (صفر هاردکد)؛
 *   این ماژول فقط «توابع خالص» است و سقف‌ها را به‌عنوان ورودی می‌گیرد.
 * - تگ‌ها فقط از دو رجیستری مشترک مجازند: TRADES_REGISTRY (فقط available=true)
 *   و SHOP_CATEGORIES_REGISTRY — کلید خارجی هرگز ذخیره/نمایش نمی‌شود.
 * - قانون ضد زد و بند: شماره تماس مشتری در هیچ مدل/خروجی این ماژول وجود ندارد —
 *   ارتباط فقط با «گفتگو با مشتری» (چت امن بیلد ۰۱۸) آغاز می‌شود.
 * - فیلد tags در DB آرایه JSON است:
 *     [{ type: 'trade' | 'shopCategory', code: 'knauf_worker' | 'general_tools' }]
 */

import { isAvailableTradeKey, getTradeLabel } from "./trades";
import { isValidShopCategoryCode, getShopCategoryLabel } from "./shop-categories";
import { normalizeForSearch, truncateForSearchIndex } from "./persian-normalize";
import { toPersianDigits } from "./installer-catalog";

/* ─────────── ثابت‌های ساختاری (حد سیستم — مستقل از تنظیمات ادمین) ─────────── */

/** حد مطلق طول عنوان — ادمین فقط زیر این سقف می‌تواند سقف سخت‌گیرانه‌تر بگذارد */
export const POST_TITLE_ABSOLUTE_MAX = 140;
/** حد مطلق طول توضیحات */
export const POST_DESCRIPTION_ABSOLUTE_MAX = 1000;
/** حد مطلق تعداد تگ */
export const POST_TAGS_ABSOLUTE_MAX = 5;
/** حد مطلق تعداد عکس */
export const POST_PHOTOS_ABSOLUTE_MAX = 5;
/** طول excerpt استاندارد کارت آگهی */
export const POST_EXCERPT_LENGTH = 80;

/** نقش تگ آگهی */
export type CustomerPostTagType = "trade" | "shopCategory";

/** ساختار تگ ذخیره‌شده در DB (آرایه JSON) */
export interface CustomerPostTag {
  type: CustomerPostTagType;
  code: string;
}

/** وضعیت آگهی */
export type CustomerPostStatus = "OPEN" | "CLOSED" | "FULFILLED";

export const CUSTOMER_POST_STATUSES: readonly CustomerPostStatus[] = ["OPEN", "CLOSED", "FULFILLED"];

export const CUSTOMER_POST_STATUS_FA: Readonly<Record<CustomerPostStatus, string>> = {
  OPEN: "فعال",
  CLOSED: "بسته‌شده",
  FULFILLED: "انجام‌شده",
};

/** پارسر امن آرایه تگ‌ها از JSON خام DB/ورودی کاربر */
export function parseCustomerPostTags(raw: unknown): CustomerPostTag[] {
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    const text = raw.trim();
    if (!text || text === "[]" || text === "null") return [];
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  const seen = new Set<string>();
  const tags: CustomerPostTag[] = [];
  for (const item of parsed.slice(0, POST_TAGS_ABSOLUTE_MAX)) {
    const candidate = item as { type?: unknown; code?: unknown };
    const type = candidate?.type === "shopCategory" ? "shopCategory" : candidate?.type === "trade" ? "trade" : null;
    const code = typeof candidate?.code === "string" ? candidate.code.trim() : "";
    if (!type || !code) continue;
    // اعتبارسنجی کلید فقط از رجیستری‌های مشترک (شغل فعال یا دسته فروشگاه)
    const valid = type === "trade" ? isAvailableTradeKey(code) : isValidShopCategoryCode(code);
    if (!valid) continue;
    const dedupeKey = `${type}:${code}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    tags.push({ type, code });
  }
  return tags;
}

/** برچسب فارسی هر تگ از رجیستری مشترک */
export function getCustomerPostTagLabel(tag: CustomerPostTag): string {
  return tag.type === "trade" ? getTradeLabel(tag.code) : getShopCategoryLabel(tag.code);
}

/**
 * اعتبارسنجی تگ‌های ورودی کاربر — خروجی: تگ‌های پاک‌شده یا پیام خطا.
 * حداقل ۱ و حداکثر absoluteMax تگ؛ ترتیب حفظ می‌شود.
 */
export function validateCustomerPostTags(
  input: unknown,
  absoluteMax = POST_TAGS_ABSOLUTE_MAX,
): { ok: true; tags: CustomerPostTag[] } | { ok: false; error: string } {
  const tags = parseCustomerPostTags(input);
  if (tags.length === 0) {
    return { ok: false, error: "حداقل یک تگ خدمات یا فروشگاه انتخاب کنید." };
  }
  if (tags.length > absoluteMax) {
    return {
      ok: false,
      error: `حداکثر ${toPersianDigits(String(absoluteMax))} تگ مجاز است (الان ${toPersianDigits(String(tags.length))} تگ است).`,
    };
  }
  return { ok: true, tags };
}

/** پارسر امن آرایه عکس‌ها (dataURL فشرده مشترک ۲۰۰KB) */
export function parseCustomerPostPhotos(raw: unknown): string[] {
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    const text = raw.trim();
    if (!text || text === "[]" || text === "null") return [];
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  return parsed
    .slice(0, POST_PHOTOS_ABSOLUTE_MAX)
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter((item) => item.startsWith("data:image/") || item.startsWith("http"))
    .slice(0, POST_PHOTOS_ABSOLUTE_MAX);
}

/* ─────────── ردیف ایندکس FTS5 آگهی ─────────── */

/** ردیف جدول مجازی customer_post_search — بیلد 020 */
export interface CustomerPostSearchRow {
  postId: string;
  title: string;
  description: string;
  tagsTitles: string;
}

/** ساخت ردیف نرمال‌شده FTS از داده آگهی — همیشه با normalizeForSearch */
export function buildCustomerPostSearchRow(input: {
  id: string;
  title: string;
  description: string;
  tags: unknown;
}): CustomerPostSearchRow {
  const tags = parseCustomerPostTags(input.tags);
  const tagsTitles = normalizeForSearch(tags.map((tag) => getCustomerPostTagLabel(tag)).join(" "));
  return {
    postId: input.id,
    title: truncateForSearchIndex(input.title ?? ""),
    description: truncateForSearchIndex(input.description ?? ""),
    tagsTitles,
  };
}

/* ─────────── کارت آگهی برای لیست‌ها و نتایج جستجو ─────────── */

/** برچسب نسبی عمر آگهی با ارقام فارسی — «۲ روز پیش» */
export function buildPostAgeLabel(createdAt: string | Date, now: Date = new Date()): string {
  const created = typeof createdAt === "string" ? new Date(createdAt) : createdAt;
  const diffMs = Math.max(0, now.getTime() - created.getTime());
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return "همین حالا";
  if (minutes < 60) return `${toPersianDigits(String(minutes))} دقیقه پیش`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${toPersianDigits(String(hours))} ساعت پیش`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${toPersianDigits(String(days))} روز پیش`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${toPersianDigits(String(months))} ماه پیش`;
  const years = Math.floor(months / 12);
  return `${toPersianDigits(String(years))} سال پیش`;
}

/** excerpt توضیحات با طول استاندارد ۸۰ کاراکتر + بیضی */
export function buildPostExcerpt(description: string, maxLength = POST_EXCERPT_LENGTH): string {
  const clean = (description ?? "").replace(/\s+/g, " ").trim();
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, maxLength).trimEnd()}…`;
}

/** حرف اول نمایشی مشتری (برای آواتار بدون عکس) — با قانون حریم خصوصی فقط یک حرف */
export function customerInitialFromName(displayName: string | null | undefined): string {
  const clean = (displayName ?? "").trim();
  if (!clean) return "م";
  return clean.charAt(0);
}

/** قالب‌بندی بودجه تومان با جداکننده فارسی — null یعنی «توافقی» */
export function formatPostBudget(budget: number | null | undefined): string {
  if (budget === null || budget === undefined || !Number.isFinite(budget) || budget <= 0) return "توافقی";
  const grouped = Math.round(budget)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, "٬");
  return `${toPersianDigits(grouped)} تومان`;
}

/** شناسه کارت اول عکس — dataURL اول یا null */
export function postPhotoCover(photos: string[]): string | null {
  return photos.length > 0 ? photos[0] : null;
}

/* ─────────── اعتبارسنجی فرم آگهی (مشترک وب/موبایل) ─────────── */

export interface CustomerPostFormLimits {
  maxTags: number;
  maxPhotos: number;
  requireBudget: boolean;
  cities: readonly string[];
}

export type CustomerPostFormInput = {
  title: string;
  description: string;
  tags: unknown;
  budget: number | null;
  city: string;
  neighborhood: string | null;
  photos: unknown;
};

export type CustomerPostFormValidation =
  | { ok: true; tags: CustomerPostTag[]; photos: string[]; title: string; description: string }
  | { ok: false; error: string };

/**
 * اعتبارسنجی کامل فرم آگهی — همه سقف‌ها از PlatformSettings.customerPosts.
 * خروجی error فارسی آماده نمایش.
 */
export function validateCustomerPostForm(
  input: CustomerPostFormInput,
  limits: CustomerPostFormLimits,
): CustomerPostFormValidation {
  const title = (input.title ?? "").trim();
  if (!title) return { ok: false, error: "عنوان آگهی الزامی است." };
  if (title.length > POST_TITLE_ABSOLUTE_MAX) {
    return { ok: false, error: `عنوان حداکثر ${toPersianDigits(String(POST_TITLE_ABSOLUTE_MAX))} کاراکتر است.` };
  }

  const description = (input.description ?? "").trim();
  if (!description) return { ok: false, error: "توضیحات آگهی الزامی است." };
  if (description.length > POST_DESCRIPTION_ABSOLUTE_MAX) {
    return {
      ok: false,
      error: `توضیحات حداکثر ${toPersianDigits(String(POST_DESCRIPTION_ABSOLUTE_MAX))} کاراکتر است.`,
    };
  }

  const tagsResult = validateCustomerPostTags(input.tags, limits.maxTags);
  if (!tagsResult.ok) return tagsResult;

  if (limits.requireBudget && (input.budget === null || input.budget === undefined || input.budget <= 0)) {
    return { ok: false, error: "طبق تنظیمات پلتفرم، ثبت بودجه برای آگهی الزامی است." };
  }
  if (input.budget !== null && input.budget !== undefined) {
    const budget = Math.round(Number(input.budget));
    if (!Number.isFinite(budget) || budget < 0) {
      return { ok: false, error: "بودجه باید عددی معتبر باشد." };
    }
    if (budget > 10_000_000_000) {
      return { ok: false, error: "بودجه واردشده بیش از حد مجاز است." };
    }
  }

  const city = (input.city ?? "").trim();
  if (!city) return { ok: false, error: "شهر آگهی الزامی است." };

  const photos = parseCustomerPostPhotos(input.photos);
  if (photos.length > limits.maxPhotos) {
    return {
      ok: false,
      error: `حداکثر ${toPersianDigits(String(limits.maxPhotos))} عکس مجاز است.`,
    };
  }

  const neighborhood = (input.neighborhood ?? "").trim() || null;

  return {
    ok: true,
    tags: tagsResult.tags,
    photos,
    title,
    description,
  };
}
