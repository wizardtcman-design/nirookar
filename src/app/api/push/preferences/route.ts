/**
 * GET|PUT /api/push/preferences — ترجیحات اعلان هر کاربر — بیلد 028 (S9/S15).
 * فقط خود کاربر؛ ادمین نمی‌تواند به نام کاربر تغییر دهد.
 * SYSTEM و SECURITY قابل غیرفعال‌سازی نیستند (400).
 */

import { NextResponse } from "next/server";
import { ensureSeed } from "@/server/seed";
import { getSessionUser } from "@/server/session";
import { getUserPushPreferences, setUserPushPreference } from "@/server/push";
import type { PushCategory } from "@shared/push-core";

const VALID: PushCategory[] = ["SYSTEM", "ORDER", "CHAT", "PROMO", "SECURITY", "TRANSPORT"];

export async function GET() {
  await ensureSeed();
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  const preferences = await getUserPushPreferences(sessionUser.id);
  return NextResponse.json({ ok: true, preferences });
}

interface PatchBody {
  category?: string;
  pushEnabled?: boolean;
  inAppEnabled?: boolean;
}

export async function PUT(request: Request) {
  await ensureSeed();
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as PatchBody | null;
  if (!body || !body.category || !VALID.includes(body.category as PushCategory)) {
    return NextResponse.json({ ok: false, error: "دستهٔ اعلان نامعتبر است." }, { status: 400 });
  }
  const result = await setUserPushPreference(sessionUser.id, body.category as PushCategory, {
    pushEnabled: body.pushEnabled,
    inAppEnabled: body.inAppEnabled,
  });
  if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: result.status ?? 400 });
  const preferences = await getUserPushPreferences(sessionUser.id);
  return NextResponse.json({ ok: true, preferences });
}
