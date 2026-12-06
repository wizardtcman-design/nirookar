/**
 * هستهٔ موتور کمیسیون — بیلد 027 (S6 سند مادر).
 *
 * قوانین سند مادر که اینجا یک‌جا اعمال می‌شوند:
 *  - mode: PERCENT | FIXED | SUBSCRIPTION | FREE — همه از PlatformSettings.revenue.installer
 *  - درصد هر حرفهٔ جداگانه (percentByTrade) با پیش‌فرض defaultPercent؛ وانت بار
 *    از vanetbarPercent جداگانه می‌خواند.
 *  - امکان تعیین صفر یا رایگان برای هر حرفه (freeTrades یا percent=0)
 *  - minCommission / maxCommission / rounding — همه از تنظیمات
 *  - Snapshot در EscrowHold هنگام hold/release ذخیره می‌شود؛ تغییر تنظیمات
 *    بعدی روی سفارش‌های قبلی هیچ اثری ندارد.
 *  - کمیسیون صفر → ledger با مقدار صفر ثبت می‌شود و کل مبلغ به کیف پول
 *    ارائه‌دهنده می‌رسد.
 *  - سهم معرف فروشگاه از «محل کارمزد پلتفرم» کسر می‌شود — منطق بیلد 023 حفظ است.
 */

import { TRADES_REGISTRY, getTradeKind } from "./trades";

export type CommissionMode = "PERCENT" | "FIXED" | "SUBSCRIPTION" | "FREE";
export type CommissionRounding = "NEAREST_1000" | "NEAREST_10000" | "EXACT";
export type CommissionChargeOn = "HOLD" | "RELEASE";

/** بخش revenue.installer تنظیمات — S13 سند مادر */
export interface RevenueInstallerSettings {
  mode: CommissionMode;
  /** درصد پیش‌فرض نصاب خدمات — وقتی percentByTrade برای حرفه مقدار ندارد */
  defaultPercent: number;
  /** درصد وانت بار — مستقل از defaultPercent */
  vanetbarPercent: number;
  /** نقشهٔ درصد به تفکیک حرفه — بازنویسی پیش‌فرض */
  percentByTrade: Record<string, number>;
  /** نقشهٔ مبلغ ثابت به تفکیک حرفه (وقتی mode=FIXED) */
  fixedByTrade: Record<string, number>;
  /** مبلغ ثابت پیش‌فرض وقتی fixedByTrade مقدار ندارد */
  fixedDefault: number;
  /** حرفه‌های همیشه رایگان */
  freeTrades: string[];
  /** حداقل کمیسیون به تومان */
  minCommission: number;
  /** حداکثر کمیسیون به تومان */
  maxCommission: number;
  rounding: CommissionRounding;
  /** زمان ثبت ردیف ledger کمیسیون — snapshot مبلغ همیشه هنگام hold ذخیره می‌شود */
  chargeOn: CommissionChargeOn;
}

export const REVENUE_INSTALLER_DEFAULT: RevenueInstallerSettings = {
  mode: "PERCENT",
  defaultPercent: 15,
  vanetbarPercent: 10,
  percentByTrade: {},
  fixedByTrade: {},
  fixedDefault: 0,
  freeTrades: [],
  minCommission: 0,
  maxCommission: 10_000_000,
  rounding: "NEAREST_1000",
  chargeOn: "RELEASE",
};

/** حداکثر معتبرهای پیکربندی — پاک‌سازی ورودی ادمین */
export const REVENUE_INSTALLER_LIMITS = {
  percent: { min: 0, max: 100 },
  fixedAmount: { min: 0, max: 1_000_000_000 },
  minMaxCommission: { min: 0, max: 1_000_000_000 },
} as const;

/** کلمپ یک مقدار عددی به بازه */
function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * درصد گرد کردن — فقط مقادیر مجاز پذیرفته می‌شود
 */
export function sanitizeRounding(value: unknown): CommissionRounding {
  return value === "NEAREST_10000" || value === "EXACT" ? (value as CommissionRounding) : "NEAREST_1000";
}

/**
 * حل کمیسیون برای یک سفارش — با snapshot تنظیمات لحظهٔ ثبت (سند مادر).
 * providerKind=TRANSPORT از vanetbarPercent می‌خواند؛ SERVICE از
 * percentByTrade[trade] ?? defaultPercent.
 */
export function resolveCommission(
  settings: RevenueInstallerSettings,
  tradeCode: string | null | undefined,
  providerKind: "SERVICE" | "TRANSPORT",
): { mode: CommissionMode; percent: number; fixed: number; isFree: boolean; rounding: CommissionRounding } {
  if (settings.mode === "FREE") {
    return { mode: "FREE", percent: 0, fixed: 0, isFree: true, rounding: settings.rounding };
  }
  if (settings.mode === "SUBSCRIPTION") {
    /* اشتراک ماهانه جداگانه تسویه می‌شود — کمیسیون سفارش صفر است */
    return { mode: "SUBSCRIPTION", percent: 0, fixed: 0, isFree: true, rounding: settings.rounding };
  }
  if (settings.mode === "FIXED") {
    const fixed = providerKind === "TRANSPORT"
      ? clamp(Number(settings.fixedByTrade[tradeCode ?? ""] ?? settings.fixedDefault), REVENUE_INSTALLER_LIMITS.fixedAmount.min, REVENUE_INSTALLER_LIMITS.fixedAmount.max)
      : clamp(Number(settings.fixedByTrade[tradeCode ?? ""] ?? settings.fixedDefault), REVENUE_INSTALLER_LIMITS.fixedAmount.min, REVENUE_INSTALLER_LIMITS.fixedAmount.max);
    return { mode: "FIXED", percent: 0, fixed: Math.round(fixed), isFree: fixed <= 0, rounding: settings.rounding };
  }

  /* mode = PERCENT */
  const isFreeTrade = Boolean(tradeCode && settings.freeTrades.includes(tradeCode));
  if (isFreeTrade) {
    return { mode: "PERCENT", percent: 0, fixed: 0, isFree: true, rounding: settings.rounding };
  }
  const percent =
    providerKind === "TRANSPORT"
      ? clamp(Number(settings.percentByTrade[tradeCode ?? ""] ?? settings.vanetbarPercent), REVENUE_INSTALLER_LIMITS.percent.min, REVENUE_INSTALLER_LIMITS.percent.max)
      : clamp(Number(settings.percentByTrade[tradeCode ?? ""] ?? settings.defaultPercent), REVENUE_INSTALLER_LIMITS.percent.min, REVENUE_INSTALLER_LIMITS.percent.max);
  return { mode: "PERCENT", percent, fixed: 0, isFree: percent <= 0, rounding: settings.rounding };
}

/** گرد کردن مبلغ کمیسیون بر اساس پیکربندی */
export function applyCommissionRounding(value: number, rounding: CommissionRounding): number {
  if (rounding === "EXACT") return Math.max(0, Math.round(value));
  const step = rounding === "NEAREST_10000" ? 10000 : 1000;
  return Math.max(0, Math.round(value / step) * step);
}

/** نتیجهٔ محاسبهٔ کمیسیون — شکل ذخیره در EscrowHold */
export interface CommissionSplit {
  commissionModeSnapshot: CommissionMode;
  commissionPercentSnapshot: number;
  commissionFixedSnapshot: number;
  /** کارمزد نهایی پلتفرم پس از clamp min/max و گرد کردن */
  platformShareAmount: number;
  /** سهم فروشگاه معرف — از محل کارمزد پلتفرم (منطق بیلد 023) */
  shopShareAmount: number;
  /** سهم ارائه‌دهنده = amount − platformShare */
  providerShareAmount: number;
}

/**
 * محاسبهٔ کامل split کمیسیون — ورودی: مبلغ سفارش، تنظیمات revenue.installer،
 * درصد سهم فروشگاه معرف (از تنظیمات قدیمی referrerShopSharePercentage — منطق
 * بیلد 023 حفظ می‌شود) و داشتن فروشگاه معرف.
 * با min/maxCommission: کارمزد نهایی در بازه clamp می‌شود؛ کمیسیون صفر =
 * رایگان واقعی (minCommission اعمال نمی‌شود و ledger با مقدار صفر ثبت می‌شود).
 */
export function computeCommissionSplit(
  amount: number,
  resolution: ReturnType<typeof resolveCommission>,
  shopSharePercent: number,
  hasReferringShop: boolean,
  minCommission: number,
  maxCommission: number,
): CommissionSplit {
  let platformShare = 0;
  if (resolution.mode === "PERCENT" && !resolution.isFree) {
    platformShare = applyCommissionRounding((amount * resolution.percent) / 100, resolution.rounding);
  } else if (resolution.mode === "FIXED" && !resolution.isFree) {
    platformShare = resolution.fixed;
  }
  if (platformShare > 0) {
    const minC = Math.min(minCommission, amount);
    const maxC = Math.min(maxCommission, amount);
    platformShare = Math.min(Math.max(platformShare, minC), maxC);
  }
  platformShare = Math.min(Math.max(0, Math.round(platformShare)), amount);

  const shopShare = hasReferringShop ? Math.round((platformShare * shopSharePercent) / 100) : 0;
  const providerShare = Math.max(0, amount - platformShare);
  return {
    commissionModeSnapshot: resolution.mode,
    commissionPercentSnapshot: resolution.percent,
    commissionFixedSnapshot: resolution.fixed,
    platformShareAmount: platformShare,
    shopShareAmount: shopShare,
    providerShareAmount: providerShare,
  };
}

/** برچسب فارسی mode — برای UI ادمین */
export const COMMISSION_MODE_FA: Record<CommissionMode, string> = {
  PERCENT: "درصدی",
  FIXED: "مبلغ ثابت",
  SUBSCRIPTION: "اشتراک ماهانه",
  FREE: "رایگان",
};

/** برچسب فارسی rounding */
export const COMMISSION_ROUNDING_FA: Record<CommissionRounding, string> = {
  NEAREST_1000: "گرد به ۱٬۰۰۰ تومان",
  NEAREST_10000: "گرد به ۱۰٬۰۰۰ تومان",
  EXACT: "بدون گرد کردن",
};

/** گزینه‌های حرفه برای جدول کمیسیون ادمین — از رجیستری مشاغل */
export function commissionTradeOptions(): { key: string; label: string; kind: "SERVICE" | "TRANSPORT" }[] {
  return TRADES_REGISTRY.filter((t) => t.available).map((t) => ({
    key: t.key,
    label: t.label,
    kind: getTradeKind(t.key),
  }));
}
