import { NextResponse } from "next/server";
import { getSessionUser } from "@/server/session";
import { getReferralStats } from "@/server/referral";

/**
 * GET /api/shop/referral-earnings — آمار و درآمدهای معرف فروشگاه (بیلد 023).
 * کلیک‌های ۲۴ ساعت / ۷ روز / کل + ثبت‌نام‌ها + آخرین درآمدها.
 */
export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "shop") {
    return NextResponse.json({ ok: false, error: "فقط برای حساب فروشگاه." }, { status: 403 });
  }

  const stats = await getReferralStats(session.id);
  return NextResponse.json({ ok: true, stats });
}
