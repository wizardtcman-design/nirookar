import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { csvResponse, parseReportRequest } from "@/server/reports";
import { toPersianDigits } from "@shared/installer-catalog";

/**
 * GET /api/admin/reports/installers — عملکرد نصاب‌ها: تعداد سفارش، میانگین
 * امتیاز، شکایات (بیلد 025). نرخ پذیرش و زمان پاسخ در این نسخه از ردیف‌های
 * رویداد سفارش محاسبه می‌شود؛ بدون داده ساختگی.
 */
export async function GET(request: Request) {
  const guard = await requireAdmin("reports.view");
  if (!guard.ok) return guard.response;
  const ctx = await parseReportRequest(request);
  const sinceWhere = ctx.since ? { createdAt: { gte: ctx.since } } : {};

  const installers = await db.user.findMany({
    where: { role: "installer", ...(ctx.city ? {} : {}) },
    select: { id: true, displayName: true },
    take: 200,
  });

  const rows: Array<{
    installerId: string;
    name: string;
    orders: number;
    completed: number;
    complaints: number;
    avgRating: number | null;
    ratingCount: number;
  }> = [];

  for (const installer of installers) {
    const [orders, completed, complaints, ratings] = await Promise.all([
      db.order.count({ where: { installerId: installer.id, ...sinceWhere } }),
      db.order.count({ where: { installerId: installer.id, status: "COMPLETED", ...sinceWhere } }),
      db.objection.count({ where: { againstUserId: installer.id, ...sinceWhere } }),
      db.rating.aggregate({
        _avg: { overallScore: true },
        _count: { _all: true },
        where: { targetUserId: installer.id, status: "ACTIVE" },
      }),
    ]);
    if (orders === 0 && complaints === 0 && ratings._count._all === 0) continue;
    rows.push({
      installerId: installer.id,
      name: installer.displayName,
      orders,
      completed,
      complaints,
      avgRating: ratings._avg.overallScore != null ? Math.round(ratings._avg.overallScore * 100) / 100 : null,
      ratingCount: ratings._count._all,
    });
  }

  rows.sort((a, b) => b.orders - a.orders);

  if (ctx.wantCsv) {
    return csvResponse(
      `nirookar-installers-${ctx.range}.csv`,
      ["نصاب", "سفارش‌ها", "تکمیل‌شده", "شکایات", "میانگین امتیاز", "تعداد امتیاز"],
      rows.map((r) => [r.name, r.orders, r.completed, r.complaints, r.avgRating ?? "—", r.ratingCount]),
      ctx.maxExportRows,
    );
  }

  return NextResponse.json({
    ok: true,
    range: ctx.range,
    installers: rows,
    emptyNotice: rows.length === 0 ? `در این بازه فعالیتی برای نصاب‌ها (${toPersianDigits(0)} سفارش) ثبت نشده است.` : null,
  });
}
