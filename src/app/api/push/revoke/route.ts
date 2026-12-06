/**
 * POST /api/push/revoke — غیرفعال‌سازی توکن در خروج از حساب — بیلد 028 (S9).
 * توکن هرگز حذف نمی‌شود؛ فقط isActive=false تا آمار باقی بماند.
 */

import { NextResponse } from "next/server";
import { getSessionUser } from "@/server/session";
import { revokePushToken } from "@/server/push";

interface RevokeBody {
  token?: string;
}

export async function POST(request: Request) {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json({ ok: false, error: "نشست یافت نشد." }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as RevokeBody | null;
  if (!body?.token) return NextResponse.json({ ok: false, error: "توکن الزامی است." }, { status: 400 });
  await revokePushToken(sessionUser.id, body.token);
  return NextResponse.json({ ok: true });
}
