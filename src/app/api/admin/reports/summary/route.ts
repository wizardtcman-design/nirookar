import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { csvResponse, orderRangeWhere, parseReportRequest } from "@/server/reports";

/**
 * GET /api/admin/reports/summary — KPI کل (بیلد 025).
 * کاربران، سفارش‌ها، نرخ تکمیل، درآمد امانی، کمیسیون، معرف، تسویه‌های در
 * انتظار، شکایات باز، میانگین امتیاز — همه اعداد زنده از دیتابیس.
 * ?format=csv → خروجی CSV با UTF-8 BOM و سرستون فارسی.
 */
export async function GET(request: Request) {
  const guard = await requireAdmin("reports.view");
  if (!guard.ok) return guard.response;
  const ctx = await parseReportRequest(request);

  const where = orderRangeWhere(ctx);

  const [
    usersCount,
    customersCount,
    installersCount,
    shopsCount,
    ordersCount,
    completedCount,
    cancelledCount,
    escrowHeld,
    escrowReleased,
    commissionLedger,
    referralLedger,
    pendingWithdrawals,
    openComplaints,
    avgRating,
  ] = await Promise.all([
    db.user.count({ where: ctx.since ? { createdAt: { gte: ctx.since } } : {} }),
    db.user.count({ where: { role: "customer", ...(ctx.since ? { createdAt: { gte: ctx.since } } : {}) } }),
    db.user.count({ where: { role: "installer", ...(ctx.since ? { createdAt: { gte: ctx.since } } : {}) } }),
    db.user.count({ where: { role: "shop", ...(ctx.since ? { createdAt: { gte: ctx.since } } : {}) } }),
    db.order.count({ where }),
    db.order.count({ where: { ...where, status: "COMPLETED" } }),
    db.order.count({ where: { ...where, status: "CANCELLED" } }),
    db.escrowHold.aggregate({ _sum: { amountCaptured: true }, where: { status: "HELD", ...(ctx.since ? { createdAt: { gte: ctx.since } } : {}) } }),
    db.escrowHold.aggregate({ _sum: { amountReleased: true }, where: { status: "RELEASED", ...(ctx.since ? { createdAt: { gte: ctx.since } } : {}) } }),
    db.walletLedger.aggregate({ _sum: { amount: true }, where: { kind: "COMMISSION_PLATFORM", ...(ctx.since ? { createdAt: { gte: ctx.since } } : {}) } }),
    db.walletLedger.aggregate({ _sum: { amount: true }, where: { kind: { in: ["REFERRAL_BONUS_PLATFORM_SHARE", "REFERRAL_BONUS_SHOP_SHARE"] }, ...(ctx.since ? { createdAt: { gte: ctx.since } } : {}) } }),
    db.withdrawalRequest.count({ where: { status: { in: ["PENDING", "APPROVED"] } } }),
    db.objection.count({ where: { status: { in: ["OPEN", "UNDER_REVIEW", "NEED_INFO", "ESCALATED"] } } }),
    db.rating.aggregate({ _avg: { overallScore: true }, where: { status: "ACTIVE", ...(ctx.since ? { createdAt: { gte: ctx.since } } : {}) } }),
  ]);

  const completionRate = ordersCount > 0 ? Math.round((completedCount / ordersCount) * 100) : 0;
  const kpis = [
    { labelFa: "کاربران جدید", value: usersCount, format: "number" as const },
    { labelFa: "مشتریان", value: customersCount, format: "number" as const },
    { labelFa: "نصاب‌ها", value: installersCount, format: "number" as const },
    { labelFa: "فروشگاه‌ها", value: shopsCount, format: "number" as const },
    { labelFa: "سفارش‌ها", value: ordersCount, format: "number" as const },
    { labelFa: "نرخ تکمیل", value: completionRate, format: "percent" as const },
    { labelFa: "لغو شده", value: cancelledCount, format: "number" as const },
    { labelFa: "درآمد امانی نگه‌داشته (تومان)", value: escrowHeld._sum.amountCaptured ?? 0, format: "toman" as const },
    { labelFa: "امانی آزادشده (تومان)", value: escrowReleased._sum.amountReleased ?? 0, format: "toman" as const },
    { labelFa: "کمیسیون پلتفرم (تومان)", value: commissionLedger._sum.amount ?? 0, format: "toman" as const },
    { labelFa: "سهم معرف (تومان)", value: referralLedger._sum.amount ?? 0, format: "toman" as const },
    { labelFa: "تسویه‌های در انتظار", value: pendingWithdrawals, format: "number" as const },
    { labelFa: "شکایات باز", value: openComplaints, format: "number" as const },
    { labelFa: "میانگین امتیاز", value: avgRating._avg.overallScore ? Math.round(avgRating._avg.overallScore * 100) / 100 : "بدون امتیاز", format: "number" as const },
  ];

  if (ctx.wantCsv) {
    return csvResponse(
      `nirookar-summary-${ctx.range}.csv`,
      ["شاخص", "مقدار"],
      kpis.map((k) => [k.labelFa, k.value]),
      ctx.maxExportRows,
    );
  }

  return NextResponse.json({
    ok: true,
    range: ctx.range,
    since: ctx.since?.toISOString() ?? null,
    kpis,
    labelFa: `گزارش خلاصه کلیدی — ${ctx.range}`,
    emptyNotice: usersCount === 0 && ordersCount === 0 ? "در این بازه داده‌ای ثبت نشده است." : null,
  });
}
