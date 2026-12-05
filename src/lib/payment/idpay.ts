/**
 * Stub درگاه آیدی‌پی (IDPay) — بیلد 017. مانند زارین‌پال: زیرساخت آماده،
 * تا Credentials از پنل ادمین خطای «درگاه پیکربندی نشده».
 */

import { GatewayNotConfiguredError, type PaymentGateway, type PaymentGatewayRequestResult, type PaymentGatewayVerifyResult } from "./gateway";

export class IdPayGateway implements PaymentGateway {
  readonly id = "IDPAY" as const;

  constructor(private readonly merchantId: string) {}

  private assertConfigured(): void {
    if (!this.merchantId) throw new GatewayNotConfiguredError();
  }

  async request(): Promise<PaymentGatewayRequestResult> {
    this.assertConfigured();
    throw new Error("اتصال واقعی آیدی‌پی پس از تکمیل Credentials فعال می‌شود — فعلاً از درگاه سندباکس استفاده کنید.");
  }

  async verify(): Promise<PaymentGatewayVerifyResult> {
    this.assertConfigured();
    throw new Error("اتصال واقعی آیدی‌پی پس از تکمیل Credentials فعال می‌شود.");
  }

  async refund(): Promise<boolean> {
    this.assertConfigured();
    throw new Error("اتصال واقعی آیدی‌پی پس از تکمیل Credentials فعال می‌شود.");
  }
}
