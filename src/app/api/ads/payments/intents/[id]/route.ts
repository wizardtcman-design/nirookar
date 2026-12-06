/**
 * GET /api/ads/payments/intents/[id] — جزئیات نیت پرداخت تبلیغ — بیلد 028.
 * برای صفحهٔ تأیید شبیه‌سازی درگاه؛ فقط مالک تراکنش یا ادمین.
 */

import { NextResponse } from "next/server";
import { ensureSeed } from "@/server/seed";
import { getAdPaymentIntentDetail } from "@/server/ads";
import { getSessionUser } from "@/server/session";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  const isAdmin = ["super_admin", "ops_manager", "finance_manager", "support_specialist", "auditor"].includes(sessionUser.role);
  const { id } = await params;
  const result = await getAdPaymentIntentDetail(id, { userId: sessionUser.id, isAdmin });
  if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  return NextResponse.json({ ok: true, intent: result.value });
}
