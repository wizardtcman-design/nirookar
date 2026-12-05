/**
 * لایه انتزاعی درگاه پرداخت — بیلد 017 (دستور مالک).
 *
 * هیچ درگاه واقعی ساخته نمی‌شود؛ فقط قرارداد مشترک تا بعداً با Credentials
 * واقعی جایگزین شود. درگاه فعال از PlatformSettings.payment خوانده می‌شود
 * (قانون «صفر درصد هاردکد» — mode/gateway/merchantId/callbackBaseUrl همه پویا).
 */

import type { PaymentGatewayId } from "@shared/platform-settings";

/** نتیجه درخواست پرداخت — authority برای verify و redirectUrl برای هدایت کاربر */
export interface PaymentGatewayRequestResult {
  authority: string;
  redirectUrl: string;
}

/** نتیجه تأیید پرداخت */
export interface PaymentGatewayVerifyResult {
  success: boolean;
  refId: string | null;
  cardMask: string | null;
}

/** قرارداد مشترک همه درگاه‌ها — سندباکس و واقعی */
export interface PaymentGateway {
  readonly id: PaymentGatewayId;
  /** باز کردن تراکنش — مبلغ به تومان */
  request(amount: number, callbackUrl: string, metadata: Record<string, unknown>): Promise<PaymentGatewayRequestResult>;
  /** تأیید پرداخت پس از بازگشت کاربر / callback درگاه */
  verify(authority: string, amount: number): Promise<PaymentGatewayVerifyResult>;
  /** بازگشت وجه — در سندباکس همیشه true */
  refund(refId: string, amount: number): Promise<boolean>;
}

/** خطای «درگاه پیکربندی نشده» — stub درگاه‌های واقعی بدون Credentials */
export class GatewayNotConfiguredError extends Error {
  constructor() {
    super("درگاه پیکربندی نشده");
    this.name = "GatewayNotConfiguredError";
  }
}
