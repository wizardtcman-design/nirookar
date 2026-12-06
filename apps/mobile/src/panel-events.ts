/**
 * بیلد 026 — رویدادهای پیمایش منوی کشویی موبایل (همگام با وب).
 * Drawer مسیر رجیستری را منتشر می‌کند و پنل‌ها شنونده خود را ثبت می‌کنند.
 */

type Listener = (detail: { tab?: string }) => void;

const listeners = new Set<Listener>();

export function emitPanelTab(tab: string): void {
  for (const listener of listeners) {
    listener({ tab });
  }
}

export function subscribePanelTab(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
