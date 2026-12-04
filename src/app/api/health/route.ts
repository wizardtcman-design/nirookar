import { NextResponse } from "next/server";
import { APP_BUILD, APP_VERSION } from "@shared/version-core";

/**
 * GET /api/health — بررسی سلامت سرور (بیلد 014 — دستور مالک).
 *
 * نیازی به احراز هویت ندارد؛ اپ موبایل (صفحه پنهان «تنظیمات توسعه‌دهنده»)
 * با همین endpoint «تست اتصال» را انجام می‌دهد و نسخه/بیلد سرور را نشان می‌دهد.
 */
export async function GET() {
  return NextResponse.json(
    { ok: true, version: APP_VERSION, build: APP_BUILD, time: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
