/**
 * Stub درگاه زارین‌پال — بیلد 017.
 * زیرساخت آماده است؛ تا ورود Merchant ID از پنل ادمین (تنظیمات → درگاه پرداخت)
 * هر متد خطای «درگاه پیکربندی نشده» می‌دهد. اتصال واقعی پس از دریافت
 * Credentials و تأیید مالک فعال می‌شود — هیچ عدد یا آدرس هاردکد نیست.
 */

import { GatewayNotConfiguredError, type PaymentGateway, type PaymentGatewayRequestResult, type PaymentGatewayVerifyResult } from "./gateway";

export class ZarinpalGateway implements PaymentGateway {
  readonly id = "ZARINPAL" as const;

  constructor(private readonly merchantId: string) {}

  private assertConfigured(): void {
    if (!this.merchantId) throw new GatewayNotConfiguredError();
  }

  async request(): Promise<PaymentGatewayRequestResult> {
    this.assertConfigured();
    throw new Error("اتصال واقعی زارین‌پال پس از تکمیل Credentials فعال می‌شود — فعلاً از درگاه سندباکس استفاده کنید.");
  }

  async verify(): Promise<PaymentGatewayVerifyResult> {
    this.assertConfigured();
    throw new Error("اتصال واقعی زارین‌پال پس از تکمیل Credentials فعال می‌شود.");
  }

  async refund(): Promise<boolean> {
    this.assertConfigured();
    throw new Error("اتصال واقعی زارین‌پال پس از تکمیل Credentials فعال می‌شود.");
  }
}
