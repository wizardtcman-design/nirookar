import { NextResponse } from "next/server";
import { APP_VERSION, APP_BUILD } from "@shared/version-core";
import type { TelemetryEventInput } from "@shared/telemetry";
import { getSessionUser } from "@/server/session";
import { ingestEvent } from "@/server/telemetry";

/**
 * POST /api/telemetry/event — ثبت یک رویداد Telemetry (عمومی، rate-limited).
 *
 * دستور مالک بخش ۱.۲:
 * - rate-limit حداکثر ۶۰ رویداد در دقیقه برای هر deviceId (در ingestEvent).
 * - اگر deviceId جدید بود → رکورد DeviceInstall با firstSeenAt ساخته می‌شود (نصب جدید).
 * - همیشه lastSeenAt و appVersion/build آن deviceId به‌روز می‌شود.
 * - اگر کاربر لاگین است، userId و role هم ثبت می‌شود.
 * سمت کلاینت: وب useTelemetry()، موبایل صف ۳۰ ثانیه‌ای → /api/telemetry/batch.
 */
export async function POST(request: Request) {
  let body: TelemetryEventInput;
  try {
    body = (await request.json()) as TelemetryEventInput;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const session = await getSessionUser();
  const result = await ingestEvent(
    {
      eventType: body.eventType,
      metadata: body.metadata,
      deviceId: body.deviceId,
      // نسخه/بیلد از version-core مشترک سمت سرور نوشته می‌شود — کلاینت نمی‌تواند جعل کند
      platform: body.platform,
      appVersion: APP_VERSION,
      appBuild: APP_BUILD,
      clientTimestamp: body.clientTimestamp,
      sessionId: body.sessionId,
    },
    session ? { id: session.id, role: session.role.toUpperCase() } : null,
  );

  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error ?? "رویداد ثبت نشد." }, { status: 429 });
  }

  return NextResponse.json({ ok: true, newInstall: result.installed ?? false });
}
