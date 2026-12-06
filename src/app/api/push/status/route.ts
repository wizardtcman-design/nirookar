/**
 * GET /api/push/status — وضعیت پوش برای کلاینت — بیلد 028 (S8).
 * بدون google-services.json → { ready: false, reason: 'FCM پیکربندی نشده' }
 * و کلاینت بنر «اعلان‌های فوری در این نصب فعال نیستند» نشان می‌دهد.
 */

import { NextResponse } from "next/server";
import { ensureSeed } from "@/server/seed";
import { getSessionUser } from "@/server/session";
import { getPushStatus } from "@/server/push";

export async function GET() {
  await ensureSeed();
  const sessionUser = await getSessionUser().catch(() => null);
  const status = await getPushStatus(sessionUser?.id ?? null);
  return NextResponse.json({ ok: true, ...status });
}
