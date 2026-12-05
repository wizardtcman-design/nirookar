import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * کش سبک AsyncStorage — بیلد ۰۱۹ (دستور مالک، بخش ۱۰).
 *
 * برای دسته‌بندی‌ها (trades / shop-categories) و نتایج featured با TTL
 * پنج‌دقیقه‌ای. هیچ داده شخصی در این کش نگه‌داری نمی‌شود — فقط پاسخ‌های
 * عمومی و بدون داده تماسی.
 */

const CACHE_PREFIX = "nirookar_cache_";
const DEFAULT_TTL_MS = 5 * 60 * 1000;

interface CacheEnvelope<T> {
  value: T;
  storedAt: number;
  ttlMs: number;
}

/** خواندن از کش — اگر منقضی یا ناسازگار بود null برمی‌گردد */
export async function cacheGet<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(`${CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const envelope = JSON.parse(raw) as CacheEnvelope<T>;
    if (typeof envelope.storedAt !== "number" || typeof envelope.ttlMs !== "number") return null;
    if (Date.now() - envelope.storedAt > envelope.ttlMs) {
      void AsyncStorage.removeItem(`${CACHE_PREFIX}${key}`).catch(() => undefined);
      return null;
    }
    return envelope.value;
  } catch {
    return null;
  }
}

/** نوشتن در کش با TTL پیش‌فرض ۵ دقیقه — خطا هرگز بالا نمی‌آید */
export async function cacheSet<T>(key: string, value: T, ttlMs: number = DEFAULT_TTL_MS): Promise<void> {
  try {
    const envelope: CacheEnvelope<T> = { value, storedAt: Date.now(), ttlMs };
    await AsyncStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(envelope));
  } catch {
    /* کش صرفاً بهینه‌سازی است — خطا بی‌اهمیت */
  }
}

/** استاندارد «stale-while-revalidate»: اول کش، همزمان شبکه؛ بدون کش خطا عیناً بالا می‌آید (بنر صادقانه) */
export async function cacheGetOrFetch<T>(key: string, fetcher: () => Promise<T>, ttlMs?: number): Promise<T> {
  const cached = await cacheGet<T>(key);
  try {
    const fresh = await fetcher();
    void cacheSet(key, fresh, ttlMs);
    return fresh;
  } catch (error) {
    // خطای شبکه/سرور: با کش موجود «خاموش» ادامه بده؛ بدون کش خطا را همان‌طور
    // که هست پرتاب کن تا بنر صادقانه «اتصال به سرور برقرار نیست» نمایش داده شود.
    if (cached !== null) return cached;
    throw error;
  }
}
