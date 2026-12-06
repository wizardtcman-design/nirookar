/**
 * POST /api/ads/events — دریافت رویدادهای ایمپرشن/کلیک — بیلد 028 (S6).
 *
 * بدنهٔ آرایه‌ای از { campaignId, eventType } — حداکثر ۱۵۰ رویداد در هر
 * درخواست؛ rate limit ۶۰ در دقیقه از تنظیمات. سرور deviceId را هش می‌کند و
 * هیچ IP یا User-Agent در AdEvent ذخیره نمی‌شود (S15).
 * click بر اساس userId احراز یا deviceIdHash شمرده می‌شود.
 */

import { NextResponse } from "next/server";
import { ensureSeed } from "@/server/seed";
import { ingestAdEvents } from "@/server/ads";
import { clientIpFromHeaders } from "@/server/rate-limit";
import { getSessionUser } from "@/server/session";

interface IncomingEvent {
  campaignId?: string;
  eventType?: string;
}

export async function POST(request: Request) {
  await ensureSeed();
  const body = (await request.json().catch(() => null)) as { events?: IncomingEvent[] } | null;
  if (!body || !Array.isArray(body.events) || body.events.length === 0) {
    return NextResponse.json({ ok: false, error: "بدنهٔ رویداد نامعتبر است." }, { status: 400 });
  }

  const sessionUser = await getSessionUser().catch(() => null);
  const url = new URL(request.url);
  const deviceId = url.searchParams.get("deviceId");
  const platform = url.searchParams.get("platform") === "ANDROID" ? "ANDROID" : "WEB";

  const events = body.events
    .filter((event) => event && typeof event.campaignId === "string" && (event.eventType === "IMPRESSION" || event.eventType === "CLICK"))
    .map((event) => ({
      campaignId: String(event.campaignId),
      eventType: event.eventType as "IMPRESSION" | "CLICK",
    }));

  const result = await ingestAdEvents(events, {
    userId: sessionUser?.id ?? null,
    deviceId,
    platform,
    ip: clientIpFromHeaders(request.headers),
  });

  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }
  return NextResponse.json({ ok: true, ...result.value });
}
