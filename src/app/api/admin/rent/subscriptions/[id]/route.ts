import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { extendShopTrial, changeShopPlan, markShopFreeForever } from "@/server/rent";

/**
 * POST /api/admin/rent/subscriptions/[id] — اقدام‌های ادمین روی اشتراک (S9):
 *  - extendTrial: تمدید دورهٔ آزمایشی به تعداد ماه (AuditLog SUBSCRIPTION_TRIAL_EXTENDED)
 *  - changePlan: تغییر پلن (AuditLog RENT_PLAN_CHANGED)
 *  - freeForever: رایگان دائمی (AuditLog SHOP_MARKED_FREE_FOREVER — هیچ فاکتور دیگری صادر نمی‌شود)
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin("finance.manage");
  if (!guard.ok) return guard.response;

  const { id } = await params;
  let body: { action?: string; months?: number; planId?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const subscription = await db.shopSubscription.findUnique({ where: { id } });
  if (!subscription) {
    return NextResponse.json({ ok: false, error: "اشتراک یافت نشد." }, { status: 404 });
  }

  const admin = { id: guard.user.id, displayName: guard.user.displayName };

  if (body.action === "extendTrial") {
    const result = await extendShopTrial(subscription.shopId, Number(body.months ?? 1), admin);
    if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
    return NextResponse.json({ ok: true, message: `دورهٔ آزمایشی ${Math.round(Number(body.months ?? 1))} ماه تمدید شد.` });
  }

  if (body.action === "changePlan") {
    if (!body.planId) return NextResponse.json({ ok: false, error: "انتخاب پلن الزامی است." }, { status: 400 });
    const result = await changeShopPlan(subscription.shopId, body.planId, admin);
    if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
    return NextResponse.json({ ok: true, message: "پلن اشتراک تغییر کرد." });
  }

  if (body.action === "freeForever") {
    const result = await markShopFreeForever(subscription.shopId, admin);
    if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
    return NextResponse.json({ ok: true, message: "این فروشگاه رایگان دائمی شد — هیچ فاکتور دیگری صادر نمی‌شود." });
  }

  return NextResponse.json({ ok: false, error: "اقدام نامعتبر است." }, { status: 400 });
}
