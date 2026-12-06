/**
 * بیلد 026 — گارد مشترک نوع سرویس ارائه‌دهنده (پنل مستقل وانت بار — فاز اول).
 *
 * /api/installer/* فقط برای providerKind=SERVICE و /api/vanetbar/* فقط برای
 * providerKind=TRANSPORT باز است؛ تلاش نقش اشتباه → 403 با پیام فارسی روشن.
 * پنل کامل وانت بار در بیلد 027 ساخته می‌شود؛ در این بیلد فقط زیرساخت.
 */

import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import type { TradeKind } from "@shared/trades";

export type ProviderGuardResult =
  | { ok: true; userId: string; role: string; providerKind: TradeKind; displayName: string }
  | { ok: false; response: NextResponse };

const INSTALLER_PANEL_ERROR_FA = "این پنل فقط برای نصاب خدمات است — حساب وانت بار پنل مستقل خودش را دارد.";
const TRANSPORT_PANEL_ERROR_FA = "این پنل فقط برای وانت بار است — حساب نصاب خدمات پنل خودش را دارد.";

/**
 * گارد نقش نصاب + نوع سرویس:
 *  - requireProviderKind("SERVICE") → مسیرهای /api/installer/* (نصاب خدمات)
 *  - requireProviderKind("TRANSPORT") → مسیرهای /api/vanetbar/* (وانت بار)
 */
export async function requireProviderKind(kind: TradeKind): Promise<ProviderGuardResult> {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return {
      ok: false,
      response: NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 }),
    };
  }
  if (sessionUser.role !== "installer") {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: kind === "TRANSPORT" ? TRANSPORT_PANEL_ERROR_FA : INSTALLER_PANEL_ERROR_FA },
        { status: 403 },
      ),
    };
  }

  const profile = await db.installerProfile.findUnique({
    where: { userId: sessionUser.id },
    select: { providerKind: true },
  });
  const providerKind: TradeKind = profile?.providerKind === "TRANSPORT" ? "TRANSPORT" : "SERVICE";

  if (providerKind !== kind) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: kind === "TRANSPORT" ? TRANSPORT_PANEL_ERROR_FA : INSTALLER_PANEL_ERROR_FA },
        { status: 403 },
      ),
    };
  }

  return { ok: true, userId: sessionUser.id, role: sessionUser.role, providerKind, displayName: sessionUser.displayName };
}

/**
 * گارد سبک برای مسیرهای موجود /api/installer/* — فقط TRANSPORT را رد می‌کند.
 * نصاب SERVICE بدون تغییر عبور می‌کند (صفر رگرسیون روی بیلدهای ۰۱۳ تا ۰۲۵).
 */
export async function forbidTransportOnInstallerRoutes(session: { id: string; role: string }): Promise<NextResponse | null> {
  if (session.role !== "installer") return null;
  const profile = await db.installerProfile.findUnique({
    where: { userId: session.id },
    select: { providerKind: true },
  });
  if (profile?.providerKind === "TRANSPORT") {
    return NextResponse.json(
      { ok: false, error: INSTALLER_PANEL_ERROR_FA },
      { status: 403 },
    );
  }
  return null;
}
