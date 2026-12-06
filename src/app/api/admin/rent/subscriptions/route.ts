import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { requireAdmin } from "@/server/guards";
import { runRentSweep } from "@/server/rent";
import { RENT_SUBSCRIPTION_STATUS_FA, type RentSubscriptionStatus } from "@shared/rent-core";
import { toPersianDigits } from "@shared/installer-catalog";

/**
 * GET /api/admin/rent/subscriptions — فهرست اشتراک‌های اجارهٔ فروشگاه‌ها (S9)
 * با sweep کامل هنگام خواندن — صدور فاکتورهای سررسیده و تعلیق‌ها اینجا اجرا می‌شود.
 */
export async function GET(request: Request) {
  const guard = await requireAdmin("finance.view");
  if (!guard.ok) return guard.response;

  const url = new URL(request.url);
  const statusFilter = url.searchParams.get("status") ?? "all";

  const sweep = await runRentSweep();

  const subscriptions = await db.shopSubscription.findMany({
    where: statusFilter === "all" ? {} : { status: statusFilter },
    include: {
      shop: { select: { displayName: true, shopProfile: { select: { shopName: true, status: true } } } },
      plan: { select: { name: true, monthlyAmount: true } },
    },
    orderBy: { updatedAt: "desc" },
    take: 200,
  });

  return NextResponse.json({
    ok: true,
    sweep,
    subscriptions: subscriptions.map((subscription) => ({
      id: subscription.id,
      shopId: subscription.shopId,
      shopName: subscription.shop.shopProfile?.shopName ?? subscription.shop.displayName,
      shopStatus: subscription.shop.shopProfile?.status ?? null,
      planName: subscription.plan?.name ?? null,
      monthlyAmount: subscription.amountSnapshot ?? subscription.plan?.monthlyAmount ?? 0,
      discount: subscription.discount,
      status: subscription.status,
      statusLabel: RENT_SUBSCRIPTION_STATUS_FA[subscription.status as RentSubscriptionStatus] ?? subscription.status,
      trialEndsAt: subscription.trialEndsAt?.toISOString() ?? null,
      currentPeriodEnd: subscription.currentPeriodEnd?.toISOString() ?? null,
      nextDueAt: subscription.nextDueAt?.toISOString() ?? null,
      notes: subscription.notes,
    })),
    display: { countFa: toPersianDigits(subscriptions.length) },
  });
}

