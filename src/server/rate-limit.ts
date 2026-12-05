/**
 * Rate Limit + Idempotency حافظه محلی — بیلد 023 (بخش ۸ دستور مالک).
 *
 * پشته پروژه: کش حافظه محلی بدون middleware اضافه (بدون Redis). این guard
 * برای endpointهای مالی حساس استفاده می‌شود:
 *  - POST /api/wallet/withdrawals → ۳ درخواست در روز
 *  - PATCH /api/wallet/sheba → ۵ درخواست در روز
 *  - GET /r/[code] → ۱۰۰ در دقیقه به‌ازای هر IP (ضد click spam)
 *  - POST /api/wallet/withdrawals → X-Idempotency-Key با نگه‌داری ۵ دقیقه
 * هر ری‌استارت سرور کش صفر می‌شود — برای این فاز کافی و صادقانه است.
 */

interface BucketEntry {
  count: number;
  resetAt: number;
}

/** کش فرایند محلی — بدون وابستگی خارجی */
const rateBuckets = new Map<string, BucketEntry>();
const idempotencyCache = new Map<string, { status: number; body: Record<string, unknown>; createdAt: number }>();

function sweep(now: number): void {
  for (const [key, entry] of rateBuckets) {
    if (entry.resetAt <= now) rateBuckets.delete(key);
  }
  for (const [key, entry] of idempotencyCache) {
    if (entry.createdAt + 5 * 60_000 <= now) idempotencyCache.delete(key);
  }
}

/** چک سهمیه — true = مجاز؛ false = سهمیه پر شده */
export function consumeRateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  sweep(now);
  const entry = rateBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= limit) return false;
  entry.count += 1;
  return true;
}

/** استخراج IP تقریبی از هدرها — برای rate limit per-IP */
export function clientIpFromHeaders(headers: Headers): string {
  return (
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headers.get("x-real-ip") ||
    "unknown"
  );
}

/**
 * ثبت/خواندن نتیجه Idempotency — همان X-Idempotency-Key پاسخ همان برمی‌گردد
 * تا دوبار ثبت درخواست تسویه با double-submit ممکن نشود.
 */
export function consumeIdempotency(key: string): { status: number; body: Record<string, unknown> } | null {
  const now = Date.now();
  sweep(now);
  const hit = idempotencyCache.get(key);
  if (hit) return { status: hit.status, body: hit.body };
  return null;
}

export function rememberIdempotency(key: string, status: number, body: Record<string, unknown>): void {
  idempotencyCache.set(key, { status, body, createdAt: Date.now() });
}
