/**
 * Stub درگاه نکست‌پی (NextPay) — بیلد 017. مانند بقیه stubها: تا Credentials
 * خطای «درگاه پیکربندی نشده» — زیرساخت آماده اتصال واقعی.
 */

import { GatewayNotConfiguredError, type PaymentGateway, type PaymentGatewayRequestResult, type PaymentGatewayVerifyResult } from "./gateway";

export class NextPayGateway implements PaymentGateway {
  readonly id = "NEXTPAY" as const;

  constructor(private readonly merchantId: string) {}

  private assertConfigured(): void {
    if (!this.merchantId) throw new GatewayNotConfiguredError();
  }

  async request(): Promise<PaymentGatewayRequestResult> {
    this.assertConfigured();
    throw new Error("اتصال واقعی نکست‌پی پس از تکمیل Credentials فعال می‌شود — فعلاً از درگاه سندباکس استفاده کنید.");
  }

  async verify(): Promise<PaymentGatewayVerifyResult> {
    this.assertConfigured();
    throw new Error("اتصال واقعی نکست‌پی پس از تکمیل Credentials فعال می‌شود.");
  }

  async refund(): Promise<boolean> {
    this.assertConfigured();
    throw new Error("اتصال واقعی نکست‌پی پس از تکمیل Credentials فعال می‌شود.");
  }
}
