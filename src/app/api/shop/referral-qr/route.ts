import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { getSessionUser } from "@/server/session";
import { loadPlatformSettings } from "@/server/installer-view";
import { ensureReferralCode } from "@/server/referral";

/**
 * GET /api/shop/referral-qr — تصویر QR لینک معرف (بیلد 023 — بخش ۴.۴).
 * PNG سبک — وب در تب «لینک معرف من» و موبایل برای اشتراک‌گذاری بدون
 * افزودن کتابخانه سنگین SVG/QR به APK استفاده می‌کنند (قانون سخت حجم).
 */
export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "shop") {
    return NextResponse.json({ ok: false, error: "فقط برای حساب فروشگاه." }, { status: 403 });
  }

  const settings = await loadPlatformSettings();
  if (!settings.referral.enabled) {
    return NextResponse.json({ ok: false, error: "قابلیت معرفی فعلاً غیرفعال است." }, { status: 422 });
  }

  const referral = await ensureReferralCode(session.id);
  const base = (settings.referral.linkBaseUrl || process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "");
  const url = `${base}/r/${referral.code}`;

  const png = await QRCode.toBuffer(url, {
    type: "png",
    width: 360,
    margin: 2,
    color: { dark: "#1c1917", light: "#ffffff" },
  });

  return new NextResponse(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, max-age=60",
    },
  });
}
