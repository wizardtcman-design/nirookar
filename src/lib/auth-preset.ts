/**
 * بیلد 026 — پیش‌انتخاب حرفه ثبت‌نام نصاب از کارت وانت بار صفحه خانه.
 * مقدار بین ناوبری خانه → صفحه ورود نگه داشته می‌شود (ماژول ساده؛ بدون دیتابیس).
 */

/** حرفه از پیش انتخاب‌شده (کلید TRADES_REGISTRY) — مصرف یک‌بار */
let presetTrade: string | null = null;

export function setPresetRegisterTrade(trade: string | null): void {
  presetTrade = trade;
}

export function consumePresetRegisterTrade(): string | null {
  const value = presetTrade;
  presetTrade = null;
  return value;
}
