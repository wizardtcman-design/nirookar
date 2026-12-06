/**
 * POST /api/push/register — ثبت توکن پوش پس از اجازهٔ کاربر — بیلد 028 (S9).
 * unique(token)؛ توکن‌های قدیمی هرگز حذف نمی‌شوند.
 */

import { NextResponse } from "next/server";
import { ensureSeed } from "@/server/seed";
import { getSessionUser } from "@/server/session";
import { registerPushToken } from "@/server/push";

interface RegisterBody {
  token?: string;
  platform?: string;
  deviceId?: string;
  appVersion?: string;
  appBuild?: string;
}

export async function POST(request: Request) {
  await ensureSeed();
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json({ ok: false, error: "برای ثبت اعلان باید وارد شوید." }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as RegisterBody | null;
  const token = String(body?.token ?? "").trim();
  if (!token) return NextResponse.json({ ok: false, error: "توکن الزامی است." }, { status: 400 });

  const platform = body?.platform === "IOS" ? "IOS" : body?.platform === "WEB" ? "WEB" : "ANDROID";

  await registerPushToken(sessionUser.id, {
    token,
    platform,
    deviceId: String(body?.deviceId ?? token.slice(0, 32)),
    appVersion: String(body?.appVersion ?? ""),
    appBuild: String(body?.appBuild ?? ""),
  });

  return NextResponse.json({ ok: true });
}
