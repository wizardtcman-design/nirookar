import { NextResponse } from "next/server";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";
import { markWithdrawalSent } from "@/server/wallet";

/**
 * POST /api/admin/withdrawals/[id]/mark-sent — علامت‌گذاری ارسال‌شده (بیلد 023 — ۲.۲).
 * ورودی: bankRefId + transactionDate. در تراکنش: pending −amount، totalWithdrawn
 * +amount، WalletLedger WITHDRAWAL_COMPLETED، اعلان کاربر با bankRefId.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const guard = await requireAdmin("finance.manage");
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  let body: { bankRefId?: string; transactionDate?: string };
  try {
    body = (await request.json()) as { bankRefId?: string; transactionDate?: string };
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const bankRefId = String(body.bankRefId ?? "").trim();
  if (!bankRefId || bankRefId.length < 4) {
    return NextResponse.json({ ok: false, error: "شماره پیگیری بانک الزامی است (حداقل ۴ کاراکتر)." }, { status: 422 });
  }
  const transactionDate = body.transactionDate ? new Date(body.transactionDate) : new Date();
  if (Number.isNaN(transactionDate.getTime())) {
    return NextResponse.json({ ok: false, error: "تاریخ تراکنش نامعتبر است." }, { status: 422 });
  }

  const result = await markWithdrawalSent(
    id,
    { id: guard.user.id, displayName: guard.user.displayName },
    bankRefId,
    transactionDate,
  );
  if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: 409 });

  return NextResponse.json({
    ok: true,
    status: "SENT",
    notice: "تسویه نهایی شد؛ مبلغ از pending به totalWithdrawn منتقل و به کاربر اعلان داده شد.",
  });
}
