import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";

/**
 * GET /api/admin/finance/ledger — جریان نقدی (دفتر Append-Only) با فیلتر (بیلد 023 — ۵.۴ تب ۶).
 * فیلترها: kind / role / بازه تاریخ. شبا هرگز در دفتر نیست — فقط توضیح ماسک‌شده.
 */
export async function GET(request: Request) {
  await ensureSeed();
  const guard = await requireAdmin("finance.view");
  if (!guard.ok) return guard.response;

  const url = new URL(request.url);
  const kind = url.searchParams.get("kind") ?? "";
  const role = url.searchParams.get("role") ?? "";
  const from = url.searchParams.get("from") ?? "";
  const to = url.searchParams.get("to") ?? "";

  const where: Record<string, unknown> = {};
  if (kind) where.kind = kind;
  if (role) where.role = role;
  if (from || to) {
    const createdAt: Record<string, Date> = {};
    if (from) createdAt.gte = new Date(`${from}T00:00:00`);
    if (to) createdAt.lte = new Date(`${to}T23:59:59`);
    where.createdAt = createdAt;
  }

  const rows = await db.walletLedger.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { user: { select: { displayName: true } } },
  });

  return NextResponse.json({
    ok: true,
    entries: rows.map((e) => ({
      id: e.id,
      kind: e.kind,
      direction: e.direction,
      role: e.role,
      userName: e.user?.displayName ?? "پلتفرم",
      amount: e.amount,
      orderId: e.orderId,
      description: e.description,
      balanceAfter: e.balanceAfter,
      createdAt: e.createdAt.toISOString(),
    })),
  });
}
