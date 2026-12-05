/**
 * گشودن درگاه فعال از تنظیمات — بیلد 017.
 *
 * قانون: mode = SANDBOX → همیشه سندباکس (هر gateway انتخابی).
 * mode = LIVE و gateway واقعی → نمونه درگاه واقعی ساخته می‌شود؛ اگر
 * merchantId خالی باشد، متدها «درگاه پیکربندی نشده» می‌دهند و در پنل ادمین
 * سوییچ LIVE غیرفعال نمایش داده می‌شود.
 */

import type { PlatformSettings } from "@shared/platform-settings";
import { SandboxGateway } from "./sandbox";
import { ZarinpalGateway } from "./zarinpal";
import { IdPayGateway } from "./idpay";
import { NextPayGateway } from "./nextpay";
import type { PaymentGateway } from "./gateway";

export * from "./gateway";

/**
 * بیلد 023 — تشخیص sandbox زرین‌پال:
 * ۱) env ZARINPAL_SANDBOX (اگر "false" باشد production)؛
 * ۲) پیش‌فرض sandbox=true تا تراکنش واقعی ناخواسته باز نشود.
 */
function isZarinpalSandbox(): boolean {
  return process.env.ZARINPAL_SANDBOX !== "false";
}

export function resolveGateway(settings: PlatformSettings): PaymentGateway {
  const payment = settings.payment;
  if (payment.mode === "SANDBOX" || payment.gateway === "SANDBOX") {
    return new SandboxGateway();
  }
  switch (payment.gateway) {
    case "ZARINPAL":
      /* بیلد 023 — درگاه واقعی زرین‌پال v4؛ sandbox از env (پیش‌فرض true) */
      return new ZarinpalGateway(payment.merchantId, isZarinpalSandbox());
    case "IDPAY":
      return new IdPayGateway(payment.merchantId);
    case "NEXTPAY":
      return new NextPayGateway(payment.merchantId);
    default:
      return new SandboxGateway();
  }
}

/** آیا درگاه فعلی آماده تراکنش واقعی است (برای دکمه «تست درگاه» ادمین) */
export function isGatewayLiveConfigured(settings: PlatformSettings): boolean {
  return settings.payment.mode === "LIVE" && settings.payment.gateway !== "SANDBOX" && settings.payment.merchantId.trim().length > 0;
}
