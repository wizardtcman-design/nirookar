import { NextResponse } from "next/server";
import { requireAdmin } from "@/server/guards";
import { waiveRentInvoice, recordManualRentPayment } from "@/server/rent";

/**
 * POST /api/admin/rent/invoices/[id] — اقدام‌های ادمین روی فاکتور (S9):
 *  - waive: معافیت با دلیل اجباری (AuditLog RENT_INVOICE_WAIVED)
 *  - manualPay: ثبت پرداخت دستی (AuditLog RENT_PAYMENT_RECORDED)
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin("finance.manage");
  if (!guard.ok) return guard.response;

  const { id } = await params;
  let body: { action?: string; reason?: string; reference?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const admin = { id: guard.user.id, displayName: guard.user.displayName };

  if (body.action === "waive") {
    const result = await waiveRentInvoice(id, String(body.reason ?? ""), admin);
    if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
    return NextResponse.json({ ok: true, message: "فاکتور با ثبت دلیل معاف شد." });
  }

  if (body.action === "manualPay") {
    const result = await recordManualRentPayment(id, admin, body.reference);
    if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
    return NextResponse.json({ ok: true, message: "پرداخت دستی ثبت شد." });
  }

  return NextResponse.json({ ok: false, error: "اقدام نامعتبر است." }, { status: 400 });
}
