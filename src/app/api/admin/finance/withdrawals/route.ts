import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";

/**
 * GET /api/admin/finance/withdrawals — فهرست درخواست‌های تسویه (بیلد 023 — ۵.۲).
 * فیلترها: status / role / بازه تاریخ. شبا ماسک‌شده در لیست؛ کامل فقط جزئیات.
 */
export async function GET(request: Request) {
  await ensureSeed();
  const guard = await requireAdmin("finance.view");
  if (!guard.ok) return guard.response;

  const url = new URL(request.url);
  const status = url.searchParams.get("status") ?? "";
  const role = url.searchParams.get("role") ?? "";
  const from = url.searchParams.get("from") ?? "";
  const to = url.searchParams.get("to") ?? "";

  const where: Record<string, unknown> = {};
  if (status && ["PENDING", "APPROVED", "REJECTED", "SENT", "FAILED"].includes(status)) where.status = status;
  if (role && ["INSTALLER", "SHOP"].includes(role)) where.role = role;
  if (from || to) {
    const createdAt: Record<string, Date> = {};
    if (from) createdAt.gte = new Date(`${from}T00:00:00`);
    if (to) createdAt.lte = new Date(`${to}T23:59:59`);
    where.requestedAt = createdAt;
  }

  const rows = await db.withdrawalRequest.findMany({
    where,
    orderBy: { requestedAt: "desc" },
    take: 100,
    include: { user: { select: { displayName: true, phone: true, role: true } } },
  });

  return NextResponse.json({
    ok: true,
    withdrawals: rows.map((w) => ({
      id: w.id,
      amount: w.amount,
      status: w.status,
      role: w.role,
      userName: w.user.displayName,
      userPhone: w.user.phone,
      /* شبا ماسک‌شده در لیست — قانون امنیتی بیلد 023 */
      shebaMasked: `IR ${"•".repeat(14)}${w.shebaSnapshot.slice(-6)}`,
      holderName: w.shebaHolderSnapshot,
      requestedAt: w.requestedAt.toISOString(),
      decidedAt: w.decidedAt?.toISOString() ?? null,
      sentAt: w.sentAt?.toISOString() ?? null,
      bankRefId: w.bankRefId,
      rejectionReason: w.rejectionReason,
      adminNote: w.adminNote,
    })),
  });
}
