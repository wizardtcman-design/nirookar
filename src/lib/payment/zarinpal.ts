/**
 * درگاه واقعی زرین‌پال v4 — بیلد 023 (بخش ۳ دستور مالک).
 *
 * پیکربندی از PlatformSettings.payment خوانده می‌شود (صفر هاردکد):
 *  - env: ZARINPAL_MERCHANT_ID / ZARINPAL_CALLBACK_URL / ZARINPAL_SANDBOX
 *  - sandbox → https://sandbox.zarinpal.com/pg/v4/
 *  - production → https://payment.zarinpal.com/pg/v4/
 * مبلغ به ریال تبدیل می‌شود (× 10). Verify code=101 idempotent تلقی می‌شود.
 * refund در v4 وجود ندارد — باید دستی از پنل زرین‌پال توسط ادمین انجام شود.
 */

import {
  GatewayNotConfiguredError,
  type PaymentGateway,
  type PaymentGatewayRequestResult,
  type PaymentGatewayVerifyResult,
} from "./gateway";

const SANDBOX_BASE_URL = "https://sandbox.zarinpal.com/pg/v4";
const PRODUCTION_BASE_URL = "https://payment.zarinpal.com/pg/v4";

/** پاسخ خام v4 زرین‌پال — فقط فیلدهای مصرفی */
interface ZarinpalV4Envelope<T> {
  data?: T | { code: number; message?: string };
  errors?: unknown[] | Record<string, unknown> | { code?: number; message?: string }[];
}

interface ZarinpalRequestData {
  code: number;
  message?: string;
  authority?: string;
  fee?: number;
}

interface ZarinpalVerifyData {
  code: number;
  message?: string;
  ref_id?: number;
  card_pan?: string;
  card_hash?: string;
  fee_type?: string;
  fee?: number;
}

export class ZarinpalGateway implements PaymentGateway {
  readonly id = "ZARINPAL" as const;

  constructor(
    private readonly merchantId: string,
    private readonly sandbox: boolean = false,
  ) {}

  private get baseUrl(): string {
    return this.sandbox ? SANDBOX_BASE_URL : PRODUCTION_BASE_URL;
  }

  private assertConfigured(): void {
    if (!this.merchantId || this.merchantId.trim().length < 8) {
      throw new GatewayNotConfiguredError();
    }
  }

  /** فراخوانی امن endpointهای v4 — خطای شبکه با پیام فارسی */
  private async callV4<T>(path: string, body: Record<string, unknown>): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) {
      throw new Error(`پاسخ نامعتبر از زرین‌پال (کد ${response.status})`);
    }
    const envelope = (await response.json()) as ZarinpalV4Envelope<T>;
    if (envelope.errors) {
      const first = Array.isArray(envelope.errors) ? envelope.errors[0] : envelope.errors;
      const message =
        (first && typeof first === "object" && "message" in first && typeof first.message === "string"
          ? first.message
          : null) ?? "خطای درگاه زرین‌پال";
      throw new Error(`زرین‌پال: ${message}`);
    }
    if (!envelope.data) {
      throw new Error("پاسخ نامعتبر از زرین‌پال — فیلد data یافت نشد.");
    }
    return envelope.data as T;
  }

  /** باز کردن تراکنش — مبلغ ورودی به تومان است و به ریال تبدیل می‌شود */
  async request(amountToman: number, callbackUrl: string, metadata: Record<string, unknown>): Promise<PaymentGatewayRequestResult> {
    this.assertConfigured();
    const amountRial = Math.round(amountToman * 10);
    if (amountRial <= 0) throw new Error("مبلغ پرداخت نامعتبر است.");

    const data = await this.callV4<ZarinpalRequestData>("/payment/request.json", {
      merchant_id: this.merchantId,
      amount: amountRial,
      callback_url: callbackUrl,
      description: String(metadata.description ?? "پرداخت سفارش نیروکار"),
      metadata: {
        mobile: typeof metadata.mobile === "string" ? metadata.mobile : undefined,
        email: typeof metadata.email === "string" ? metadata.email : undefined,
        order_id: typeof metadata.orderId === "string" ? metadata.orderId : undefined,
      },
    });

    if (data.code !== 100 || !data.authority) {
      throw new Error(`شروع پرداخت ناموفق بود (کد ${data.code})${data.message ? `: ${data.message}` : ""}`);
    }

    const payBaseUrl = this.sandbox
      ? "https://sandbox.zarinpal.com/pg/StartPay"
      : "https://payment.zarinpal.com/pg/StartPay";
    return {
      authority: data.authority,
      redirectUrl: `${payBaseUrl}/${data.authority}`,
    };
  }

  /** تأیید تراکنش — code=100 موفق جدید، code=101 قبلاً verify شده (idempotent) */
  async verify(authority: string, amountToman: number): Promise<PaymentGatewayVerifyResult> {
    this.assertConfigured();
    const amountRial = Math.round(amountToman * 10);

    const data = await this.callV4<ZarinpalVerifyData>("/payment/verify.json", {
      merchant_id: this.merchantId,
      amount: amountRial,
      authority,
    });

    if (data.code === 100 || data.code === 101) {
      return {
        success: true,
        refId: data.ref_id != null ? String(data.ref_id) : null,
        cardMask: data.card_pan ?? null,
      };
    }
    return { success: false, refId: null, cardMask: null };
  }

  /**
   * بازگشت وجه — زرین‌پال v4 API refund ندارد؛ قانون بیلد 023:
   * refund فقط از پنل زرین‌پال به‌صورت دستی توسط ادمین انجام می‌شود.
   */
  async refund(): Promise<boolean> {
    throw new Error("رفند باید از پنل زرین‌پال انجام شود");
  }
}

/** تست اتصال ادمین — درخواست ۱۰٬۰۰۰ تومانی dummy بدون نهایی‌سازی */
export async function zarinpalTestConnection(
  merchantId: string,
  sandbox: boolean,
  callbackUrl: string,
): Promise<{ ok: boolean; message: string }> {
  const gateway = new ZarinpalGateway(merchantId, sandbox);
  try {
    const result = await gateway.request(10_000, callbackUrl, { description: "تست اتصال پنل ادمین نیروکار" });
    if (result.authority) {
      return {
        ok: true,
        message: `اتصال موفق بود — Authority آزمایشی: ${result.authority.slice(0, 12)}… (پرداخت نهایی نشد)`,
      };
    }
    return { ok: false, message: "پاسخ بدون Authority دریافت شد." };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "اتصال ناموفق بود." };
  }
}
