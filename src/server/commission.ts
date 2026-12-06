/**
 * سرور موتور کمیسیون — بیلد 027 (S6 سند مادر).
 *
 * - حل کمیسیون برای سفارش جدید در لحظهٔ ثبت با snapshot تنظیمات — تغییر
 *   تنظیمات بعدی فقط روی سفارش‌های جدید اثر دارد.
 * - Snapshot در EscrowHold هنگام hold ذخیره می‌شود (commissionModeSnapshot/
 *   commissionFixedSnapshot + platformShareAmount).
 * - کمیسیون صفر → ledger با مقدار صفر (COMMISSION_ZERO) و کل مبلغ به
 *   ارائه‌دهنده می‌رسد.
 * - سهم معرف فروشگاه از محل کارمزد پلتفرم — منطق بیلد 023 حفظ شده.
 */

import { db } from "@/lib/db";
import {
  computeCommissionSplit,
  resolveCommission,
  type CommissionSplit,
} from "@shared/commission-core";
import { getTradeKind } from "@shared/trades";
import type { PlatformSettings } from "@shared/platform-settings";

export interface OrderCommissionContext {
  tradeCode: string | null;
  providerKind: "SERVICE" | "TRANSPORT";
  hasReferringShop: boolean;
}

/**
 * محاسبهٔ split کمیسیون یک سفارش از تنظیمات فعلی — فقط برای سفارش‌های جدید.
 * سفارش‌های موجود از مقادیر snapshot خودشان (Order.commissionPercent و
 * EscrowHold) می‌خوانند و هرگز دوباره از تنظیمات حل نمی‌شوند.
 */
export function resolveOrderCommission(
  amount: number,
  context: OrderCommissionContext,
  settings: PlatformSettings,
): CommissionSplit {
  const revenue = settings.revenueInstaller;
  const resolution = resolveCommission(revenue, context.tradeCode, context.providerKind);
  return computeCommissionSplit(
    amount,
    resolution,
    settings.referrerShopSharePercentage,
    context.hasReferringShop,
    revenue.minCommission,
    revenue.maxCommission,
  );
}

/** درصد کمیسیون برای ذخیره در Order.commissionPercent (snapshot ثبت) */
export function orderCommissionPercent(context: OrderCommissionContext, settings: PlatformSettings): number {
  if (settings.revenueInstaller.mode !== "PERCENT") return 0;
  const resolution = resolveCommission(settings.revenueInstaller, context.tradeCode, context.providerKind);
  return resolution.percent;
}

/** مشتق providerKind سفارش از حرفهٔ آن — سفارش حمل همیشه TRANSPORT */
export function commissionProviderKind(serviceKind: "SERVICE" | "TRANSPORT", tradeCode: string | null): "SERVICE" | "TRANSPORT" {
  if (serviceKind === "TRANSPORT") return "TRANSPORT";
  return tradeCode ? getTradeKind(tradeCode) : "SERVICE";
}
