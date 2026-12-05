/**
 * درگاه سندباکس — بیلد 017.
 * هر تراکنش را موفق برمی‌گرداند و refId شبیه‌سازی‌شده می‌سازد.
 * redirectUrl به صفحه تأیید شبیه‌سازی درون وب‌اپ اشاره می‌کند
 * (نمای hash «#/sandbox-payment/[intentId]» — تک‌مسیر بودن UI).
 */

import type { PaymentGateway, PaymentGatewayRequestResult, PaymentGatewayVerifyResult } from "./gateway";

/** ساخت mask شماره کارت شبیه‌سازی‌شده — نمایشی فقط */
function sandboxCardMask(): string {
  const last4 = String(1000 + Math.floor(Math.random() * 9000));
  return `۶۰۳۷-****-****-${last4.replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)])}`;
}

export class SandboxGateway implements PaymentGateway {
  readonly id = "SANDBOX" as const;

  async request(_amount: number, _callbackUrl: string, metadata: Record<string, unknown>): Promise<PaymentGatewayRequestResult> {
    const intentId = String(metadata.intentId ?? "");
    return {
      authority: `SBX-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 10).toUpperCase()}`,
      // صفحه تأیید شبیه‌سازی — دو دکمه «موفق» و «ناموفق»
      redirectUrl: `/payments/sandbox/${encodeURIComponent(intentId)}`,
    };
  }

  async verify(authority: string, _amount: number): Promise<PaymentGatewayVerifyResult> {
    if (!authority.startsWith("SBX-")) {
      return { success: false, refId: null, cardMask: null };
    }
    const refId = `SBX${Math.floor(100_000 + Math.random() * 900_000)}`;
    return { success: true, refId, cardMask: sandboxCardMask() };
  }

  async refund(_refId: string, _amount: number): Promise<boolean> {
    // سندباکس: بازگشت وجه همیشه موفق ثبت می‌شود (رسید شبیه‌سازی)
    return true;
  }
}
