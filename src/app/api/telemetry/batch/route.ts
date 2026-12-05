import { NextResponse } from "next/server";
import { APP_VERSION, APP_BUILD } from "@shared/version-core";
import { TELEMETRY_BATCH_MAX, type TelemetryEventInput } from "@shared/telemetry";
import { getSessionUser } from "@/server/session";
import { ingestBatch } from "@/server/telemetry";

/**
 * POST /api/telemetry/batch — ارسال گروهی رویدادها (صف آفلاین موبایل).
 * حداکثر ۵۰ رویداد در هر فراخوانی (TELEMETRY_BATCH_MAX مشترک).
 */
export async function POST(request: Request) {
  let body: { events?: TelemetryEventInput[] };
  try {
    body = (await request.json()) as { events?: TelemetryEventInput[] };
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const events = Array.isArray(body.events) ? body.events.slice(0, TELEMETRY_BATCH_MAX) : [];
  if (events.length === 0) {
    return NextResponse.json({ ok: false, error: "لیست رویدادها خالی است." }, { status: 400 });
  }

  const session = await getSessionUser();
  const patched = events.map((item) => ({
    ...item,
    // نسخه/بیلد سراسری از هسته مشترک — کلاینت هرگز جعل نمی‌کند
    appVersion: APP_VERSION,
    appBuild: APP_BUILD,
  }));

  const result = await ingestBatch(patched, session ? { id: session.id, role: session.role.toUpperCase() } : null);
  return NextResponse.json({ ok: true, ...result });
}
