import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { requireAdmin } from "@/server/guards";
import { loadPlatformSettings } from "@/server/installer-view";
import { runRentSweep } from "@/server/rent";
import { SHOP_BILLING_LIMITS } from "@shared/rent-core";

/**
 * GET /api/admin/rent/plans — فهرست پلن‌های اجارهٔ غرفه (S7/S9 سند مادر).
 */
export async function GET() {
  const guard = await requireAdmin("finance.view");
  if (!guard.ok) return guard.response;

  const settings = await loadPlatformSettings();
  await runRentSweep();

  const plans = await db.rentPlan.findMany({ orderBy: { monthlyAmount: "asc" } });
  return NextResponse.json({
    ok: true,
    plans,
    billing: settings.shopBilling,
  });
}

/**
 * POST /api/admin/rent/plans — ساخت پلن جدید؛ PUT — ویرایش (AuditLog نوع RENT_PLAN_CHANGED).
 */
export async function POST(request: Request) {
  const guard = await requireAdmin("finance.manage");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const name = String(body.name ?? "").trim().slice(0, 80);
  if (!name) return NextResponse.json({ ok: false, error: "نام پلن الزامی است." }, { status: 400 });
  const monthlyAmount = Math.round(Number(body.monthlyAmount ?? 0) || 0);
  if (monthlyAmount < 0) return NextResponse.json({ ok: false, error: "مبلغ ماهانه نمی‌تواند منفی باشد." }, { status: 400 });

  const plan = await db.rentPlan.create({
    data: {
      name,
      monthlyAmount: Math.min(SHOP_BILLING_LIMITS.monthlyAmount.max, monthlyAmount),
      freeTrialMonths: Math.min(SHOP_BILLING_LIMITS.freeTrialMonths.max, Math.max(SHOP_BILLING_LIMITS.freeTrialMonths.min, Math.round(Number(body.freeTrialMonths ?? 3) || 0))),
      billingDay: Math.min(SHOP_BILLING_LIMITS.billingDay.max, Math.max(SHOP_BILLING_LIMITS.billingDay.min, Math.round(Number(body.billingDay ?? 1) || 1))),
      graceDays: Math.min(SHOP_BILLING_LIMITS.graceDays.max, Math.max(SHOP_BILLING_LIMITS.graceDays.min, Math.round(Number(body.graceDays ?? 7) || 0))),
      autoSuspend: Boolean(body.autoSuspend ?? true),
      appliesToCategory: body.appliesToCategory ? String(body.appliesToCategory).trim() : null,
      isActive: Boolean(body.isActive ?? true),
    },
  });

  await writeAudit({
    actorId: guard.user.id,
    actorName: guard.user.displayName,
    actorRole: guard.user.role,
    action: "RENT_PLAN_CHANGED",
    entityType: "RentPlan",
    entityId: plan.id,
    details: { created: true, name, monthlyAmount },
  });

  return NextResponse.json({ ok: true, plan });
}
