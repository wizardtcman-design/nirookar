/**
 * هسته کیف پول یکپارچه ۳ نقش — بیلد 023.
 * منطق مشترک وب و موبایل: نقش‌ها، تولید کد معرف، فرمت پول فارسی،
 * قانون‌های ساده تسویه (حداقل/مضرب/حداکثر) — بدون هیچ عدد هاردکد؛
 * همه آستانه‌ها از PlatformSettings.withdrawal خوانده می‌شوند.
 */

import { WALLET_LEDGER_CREDIT_KINDS, type WalletLedgerDirection, type WalletLedgerKind, type WalletRole } from "./order-core";

/** تبدیل نقش سشن به نقش کیف پول — وب و موبایل یکسان */
export function sessionRoleToWalletRole(role: string): WalletRole | null {
  switch (role) {
    case "customer":
      return "CUSTOMER";
    case "installer":
      return "INSTALLER";
    case "shop":
      return "SHOP";
    default:
      return null;
  }
}

/** جهت ردیف دفتر از روی kind — سرور هنگام ثبت ردیف‌ها و UI هنگام نمایش */
export function ledgerDirectionOf(kind: WalletLedgerKind): WalletLedgerDirection {
  return (WALLET_LEDGER_CREDIT_KINDS as readonly string[]).includes(kind) ? "CREDIT" : "DEBIT";
}

/** تولید کد معرف ۸ کاراکتری بدون ابهام (بدون 0/O/1/I) — منبع یگانه */
export function generateReferralCode(): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

/** بررسی قالب کد معرف — فقط حروف بزرگ و اعداد (بدون ابهام) */
export function isValidReferralCodeFormat(code: string): boolean {
  return /^[A-HJ-NP-Z2-9]{8}$/.test(code);
}

/** نتیجه اعتبارسنجی پیش‌ثبت درخواست تسویه — پیام‌ها دقیق و فارسی */
export interface WithdrawalValidationInput {
  amount: number;
  availableBalance: number;
  shebaVerified: boolean;
  pendingRequestsCount: number;
}

export interface WithdrawalRules {
  enabled: boolean;
  minAmount: number;
  roundToToman: number;
  maxPerRequest: number;
  maxPendingPerUser: number;
}

/**
 * اعتبارسنجی مبلغ تسویه با پیام دقیق — قانون سند مادر بیلد 023 بخش ۲.۲.
 * ترتیب چک‌ها: خاموشی → شبا تأیید → حداقل → مضرب → حداکثر → موجودی → سقف در انتظار.
 */
export function validateWithdrawalRequest(
  input: WithdrawalValidationInput,
  rules: WithdrawalRules,
): { ok: true } | { ok: false; error: string } {
  if (!rules.enabled) {
    return { ok: false, error: "تسویه شبا فعلاً غیرفعال است." };
  }
  if (!input.shebaVerified) {
    return { ok: false, error: "ابتدا شماره شبا را ثبت و تأیید کنید." };
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return { ok: false, error: "مبلغ برداشت نامعتبر است." };
  }
  if (input.amount < rules.minAmount) {
    return { ok: false, error: `حداقل مبلغ برداشت ${formatTomanFA(rules.minAmount)} تومان است.` };
  }
  if (rules.roundToToman > 0 && input.amount % rules.roundToToman !== 0) {
    return { ok: false, error: `مبلغ باید مضرب ${formatTomanFA(rules.roundToToman)} تومان باشد.` };
  }
  if (input.amount > rules.maxPerRequest) {
    return { ok: false, error: `حداکثر مبلغ هر برداشت ${formatTomanFA(rules.maxPerRequest)} تومان است.` };
  }
  if (input.amount > input.availableBalance) {
    return { ok: false, error: "موجودی قابل برداشت کافی نیست." };
  }
  if (input.pendingRequestsCount >= rules.maxPendingPerUser) {
    return {
      ok: false,
      error: `شما یک درخواست تسویه در انتظار دارید. تا تسویه قبلی نتیجه نگیرد، درخواست جدید نمی‌توانید ثبت کنید.`,
    };
  }
  return { ok: true };
}

/** فرمت تومان با ارقام فارسی — نمایش مشترک وب و موبایل */
export function formatTomanFA(amount: number): string {
  const grouped = Math.round(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "،");
  return grouped.replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
}

/** ماسک شبای کامل برای نمایش در لیست‌های ادمین — فقط ۶ رقم آخر باز است */
export function maskShebaFA(sheba: string): string {
  const clean = sheba.replace(/\s/g, "").toUpperCase();
  if (clean.length < 10) return "••••••";
  const tail = clean.slice(-6);
  return `IR ${"•".repeat(14)}${tail}`.replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
}
