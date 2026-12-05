import { NextResponse } from "next/server";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";
import { estimateAudience } from "@/server/broadcasts";
import type { BroadcastAudienceType } from "@shared/broadcast-core";

/**
 * GET /api/admin/broadcasts/estimate-audience — تعداد مخاطب با audienceType + payload
 * برای پیش‌نمایش زنده «این اعلان برای [X] کاربر ارسال می‌شود» (بیلد 021 بخش ۴.۴).
 */
export async function GET(request: Request) {
  await ensureSeed();
  const guard = await requireAdmin("users.manage");
  if (!guard.ok) return guard.response;

  const url = new URL(request.url);
  const audienceType = url.searchParams.get("audienceType") as BroadcastAudienceType | null;
  const payload = url.searchParams.get("payload") ?? "{}";

  if (!audienceType) {
    return NextResponse.json({ ok: false, error: "نوع مخاطب الزامی است." }, { status: 400 });
  }

  const count = await estimateAudience(audienceType, payload);
  return NextResponse.json({ ok: true, count });
}
