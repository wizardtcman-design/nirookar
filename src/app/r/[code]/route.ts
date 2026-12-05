import { NextResponse } from "next/server";
import { loadPlatformSettings } from "@/server/installer-view";
import { findReferralCode, trackReferralClick } from "@/server/referral";
import { clientIpFromHeaders, consumeRateLimit } from "@/server/rate-limit";
import { getSessionUser } from "@/server/session";

/**
 * GET /r/{code} — لینک عمومی معرف فروشگاه (بیلد 023 — بخش ۴.۲).
 *
 * ۱) rate limit ضد click spam — ۱۰۰ در دقیقه به‌ازای هر IP؛
 * ۲) ثبت ReferralClick با ip/userAgent/deviceId؛
 * ۳) اگر کاربر لاگین است attributedUserId پر می‌شود؛
 * ۴) کوکی nr_ref با عمر settings.referral.cookieDays؛
 * ۵) redirect به /?ref={code} — فیلد مخفی ثبت‌نام از کوکی/کوئری پر می‌شود.
 */
export async function GET(request: Request, context: { params: Promise<{ code: string }> }) {
  const { code } = await context.params;
  const url = new URL(request.url);
  const settings = await loadPlatformSettings();

  if (!settings.referral.enabled) {
    return NextResponse.redirect(new URL("/", url.origin));
  }

  /* ضد click spam — ۱۰۰ در دقیقه per IP */
  const ip = clientIpFromHeaders(request.headers);
  if (!consumeRateLimit(`referral-click:${ip}`, 100, 60_000)) {
    return NextResponse.redirect(new URL("/", url.origin));
  }

  const referral = await findReferralCode(code);
  if (!referral) {
    return NextResponse.redirect(new URL("/", url.origin));
  }

  const session = await getSessionUser();
  const userAgent = request.headers.get("user-agent") ?? "";
  /* deviceId از کوکی تله‌متری موجود — اگر نبود null */
  const deviceId = request.headers.get("x-device-id") ?? null;

  await trackReferralClick({
    code: referral.code,
    deviceId,
    ip,
    userAgent,
    attributedUserId: session?.id ?? null,
  });

  const response = NextResponse.redirect(new URL(`/?ref=${referral.code}`, url.origin));
  const maxAgeDays = Math.max(1, settings.referral.cookieDays);
  response.cookies.set("nr_ref", referral.code, {
    httpOnly: false,
    sameSite: "lax",
    maxAge: maxAgeDays * 86_400,
    path: "/",
  });
  return response;
}
