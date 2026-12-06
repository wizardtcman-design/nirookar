/**
 * بیلد 028 — رویدادهای دیپ‌لینک پوش موبایل (S10 همگام با وب).
 * push-client دیپ‌لینک را منتشر می‌کند و صفحهٔ ریشه (index) مسیریابی می‌کند.
 */

type Listener = (deepLink: string) => void;

const listeners = new Set<Listener>();

export function emitDeepLink(deepLink: string): void {
  for (const listener of listeners) {
    listener(deepLink);
  }
}

export function subscribeDeepLink(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
