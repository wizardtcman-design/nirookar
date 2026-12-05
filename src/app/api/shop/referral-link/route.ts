import { NextResponse } from "next/server";
import { getSessionUser } from "@/server/session";
import { loadPlatformSettings } from "@/server/installer-view";
import { ensureReferralCode } from "@/server/referral";

/**
 * GET /api/shop/referral-link — لینک معرف فروشگاه (بیلد 023 — بخش ۴.۲).
 * اگر کد وجود نداشت تولید می‌شود (idempotent)؛ baseUrl از تنظیمات.
 */
export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "shop") {
    return NextResponse.json({ ok: false, error: "لینک معرف فقط برای حساب فروشگاه فعال است." }, { status: 403 });
  }

  const settings = await loadPlatformSettings();
  if (!settings.referral.enabled) {
    return NextResponse.json({ ok: false, error: "قابلیت معرفی فعلاً غیرفعال است." }, { status: 422 });
  }

  const referral = await ensureReferralCode(session.id);
  const base = (settings.referral.linkBaseUrl || process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "");

  return NextResponse.json({
    ok: true,
    code: referral.code,
    url: `${base}/r/${referral.code}`,
    windowDays: settings.referral.windowDays,
    sharePercent: settings.referral.shopCommissionSharePercent,
  });
}
