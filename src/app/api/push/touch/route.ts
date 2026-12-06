/**
 * POST /api/push/touch — به‌روزرسانی lastSeenAt توکن هنگام بازگشت از Background — بیلد 028 (S9).
 */

import { NextResponse } from "next/server";
import { getSessionUser } from "@/server/session";
import { touchPushToken } from "@/server/push";

interface TouchBody {
  token?: string;
}

export async function POST(request: Request) {
  const sessionUser = await getSessionUser();
  if (!sessionUser) return NextResponse.json({ ok: false, error: "نشست یافت نشد." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as TouchBody | null;
  if (!body?.token) return NextResponse.json({ ok: false, error: "توکن الزامی است." }, { status: 400 });
  await touchPushToken(sessionUser.id, body.token);
  return NextResponse.json({ ok: true });
}
