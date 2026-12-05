import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";
import { approveWithdrawal, rejectWithdrawal } from "@/server/wallet";

/**
 * POST /api/admin/withdrawals/[id]/decide — تأیید/رد درخواست تسویه (بیلد 023 — ۲.۲).
 * APPROVE: status → APPROVED (پرداخت دستی به بانک بعداً با mark-sent نهایی می‌شود).
 * REJECT: با دلیل الزامی — برگشت مبلغ به available + WalletLedger + اعلان.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const guard = await requireAdmin("finance.manage");
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  let body: { action?: string; rejectionReason?: string; adminNote?: string };
  try {
    body = (await request.json()) as { action?: string; rejectionReason?: string; adminNote?: string };
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const action = String(body.action ?? "").toUpperCase();
  if (action === "APPROVE") {
    const result = await approveWithdrawal(id, { id: guard.user.id, displayName: guard.user.displayName });
    if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: 409 });
    return NextResponse.json({ ok: true, status: "APPROVED", notice: "درخواست تأیید شد. پس از دستور واریز بانکی، «علامت‌گذاری ارسال‌شده» را ثبت کنید." });
  }
  if (action === "REJECT") {
    const reason = String(body.rejectionReason ?? "").trim();
    if (!reason || reason.length < 5) {
      return NextResponse.json({ ok: false, error: "دلیل رد الزامی است (حداقل ۵ کاراکتر) — به کاربر نمایش داده می‌شود." }, { status: 422 });
    }
    const result = await rejectWithdrawal(id, { id: guard.user.id, displayName: guard.user.displayName }, reason);
    if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: 409 });
    return NextResponse.json({ ok: true, status: "REJECTED", notice: "درخواست رد شد و مبلغ به کیف پول کاربر برگشت." });
  }

  /* ذخیره یادداشت ادمین بدون تغییر وضعیت */
  if (action === "NOTE") {
    const note = String(body.adminNote ?? "").trim().slice(0, 500);
    const wr = await db.withdrawalRequest.findUnique({ where: { id } });
    if (!wr) return NextResponse.json({ ok: false, error: "درخواست یافت نشد." }, { status: 404 });
    await db.withdrawalRequest.update({ where: { id }, data: { adminNote: note } });
    return NextResponse.json({ ok: true, status: wr.status });
  }

  return NextResponse.json({ ok: false, error: "عملیات نامعتبر است — action باید APPROVE یا REJECT باشد." }, { status: 400 });
}
