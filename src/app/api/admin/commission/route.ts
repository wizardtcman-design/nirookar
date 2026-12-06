import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { requireAdmin } from "@/server/guards";
import { loadPlatformSettings } from "@/server/installer-view";
import { sanitizePlatformSettings, type PlatformSettings } from "@shared/platform-settings";
import { commissionTradeOptions, COMMISSION_MODE_FA, resolveCommission, computeCommissionSplit } from "@shared/commission-core";
import { toPersianDigits } from "@shared/installer-catalog";

/**
 * GET /api/admin/commission — پیکربندی کمیسیون حرفه‌ها (S6/S9 سند مادر).
 * جدول درصد/ثابت/رایگان به تفکیک حرفه + پیش‌نمایش محاسبه روی یک مبلغ نمونه.
 */
export async function GET() {
  const guard = await requireAdmin("finance.view");
  if (!guard.ok) return guard.response;

  const settings = await loadPlatformSettings();
  const revenue = settings.revenueInstaller;
  const trades = commissionTradeOptions();

  /** مبلغ نمونه برای پیش‌نمایش — قابل تغییر با ?sample= */
  const url = new URL(new Request("http://local/api/admin/commission").url);
  const sampleRaw = Math.round(Number(url.searchParams.get("sample") ?? 0) || 0);
  const sample = Math.min(10_000_000_000, Math.max(1, sampleRaw || 1_000_000));

  const rows = trades.map((trade) => {
    const resolution = resolveCommission(revenue, trade.key, trade.kind);
    const split = computeCommissionSplit(sample, resolution, settings.referrerShopSharePercentage, false, revenue.minCommission, revenue.maxCommission);
    return {
      tradeKey: trade.key,
      tradeLabel: trade.label,
      providerKind: trade.kind,
      percent: resolution.percent,
      fixed: resolution.fixed,
      isFree: resolution.isFree,
      preview: {
        sample,
        platformShare: split.platformShareAmount,
        providerShare: split.providerShareAmount,
      },
    };
  });

  return NextResponse.json({
    ok: true,
    config: {
      mode: revenue.mode,
      modeLabel: COMMISSION_MODE_FA[revenue.mode],
      defaultPercent: revenue.defaultPercent,
      vanetbarPercent: revenue.vanetbarPercent,
      fixedDefault: revenue.fixedDefault,
      freeTrades: revenue.freeTrades,
      minCommission: revenue.minCommission,
      maxCommission: revenue.maxCommission,
      rounding: revenue.rounding,
      chargeOn: revenue.chargeOn,
    },
    rows,
    display: { sampleFa: toPersianDigits(sample) },
  });
}

/**
 * PUT /api/admin/commission — ذخیره پیکربندی کمیسیون (S6).
 * تغییرات فقط روی سفارش‌های جدید اثر دارد (snapshot سفارش‌های قبلی دست‌نخورده).
 * ثبت AuditLog با نوع COMMISSION_CONFIG_CHANGED.
 */
export async function PUT(request: Request) {
  const guard = await requireAdmin("finance.manage");
  if (!guard.ok) return guard.response;

  const row = await db.platformSettings.findUnique({ where: { id: "singleton" } });
  if (!row) {
    return NextResponse.json({ ok: false, error: "تنظیمات پلتفرم آماده نیست." }, { status: 500 });
  }
  const current = sanitizePlatformSettings(JSON.parse(row.dataJson) as Partial<PlatformSettings>);

  let body: { revenueInstaller?: Partial<PlatformSettings["revenueInstaller"]> };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const next = sanitizePlatformSettings({
    ...current,
    revenueInstaller: { ...current.revenueInstaller, ...(body.revenueInstaller ?? {}) },
  });

  const changed: string[] = [];
  if (JSON.stringify(next.revenueInstaller) !== JSON.stringify(current.revenueInstaller)) {
    for (const key of Object.keys(next.revenueInstaller) as (keyof typeof next.revenueInstaller)[]) {
      if (JSON.stringify(next.revenueInstaller[key]) !== JSON.stringify(current.revenueInstaller[key])) {
        changed.push(String(key));
      }
    }
  }
  if (changed.length === 0) {
    return NextResponse.json({ ok: true, changed: [], message: "تغییری در تنظیمات کمیسیون نبود." });
  }

  await db.platformSettings.update({
    where: { id: "singleton" },
    data: { dataJson: JSON.stringify(next), updatedAt: new Date() },
  });

  await writeAudit({
    actorId: guard.user.id,
    actorName: guard.user.displayName,
    actorRole: guard.user.role,
    action: "COMMISSION_CONFIG_CHANGED",
    entityType: "PlatformSettings",
    entityId: "singleton",
    details: { changed, before: current.revenueInstaller, after: next.revenueInstaller },
  });

  return NextResponse.json({ ok: true, changed, message: "تنظیمات کمیسیون ذخیره شد — فقط روی سفارش‌های جدید اثر می‌گذارد." });
}
