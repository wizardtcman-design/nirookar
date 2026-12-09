import { NextResponse } from "next/server";
import { APP_BUILD, APP_VERSION } from "@shared/version-core";

/**
 * GET /api/health — بررسی سلامت سرور (بیلد 014 — دستور مالک).
 *
 * نیازی به احراز هویت ندارد؛ اپ موبایل (صفحه پنهان «تنظیمات توسعه‌دهنده»)
 * با همین endpoint «تست اتصال» را انجام می‌دهد و نسخه/بیلد سرور را نشان می‌دهد.
 *
 * بیلد 031 — پروب دیتابیس با import پویا: اگر ماژول دیتابیس یا موتور Prisma
 * در محیط استقرار به هر دلیلی (محیط، دسترسی، فایل گم‌شده) بارگذاری نشود،
 * پاسخ سلامت صادقانه dbOk=false و متن دقیق خطا را برمی‌گرداند تا ریشهٔ
 * خرابی از روی URL زنده قابل مشاهده باشد — به‌جای ۵۰۰ بی‌توضیح.
 */
export async function GET() {
  const base = {
    ok: true,
    version: APP_VERSION,
    build: APP_BUILD,
    time: new Date().toISOString(),
  };

  try {
    const { db } = await import("@/lib/db");
    const rows = await db.$queryRawUnsafe<{ c: number }[]>(`SELECT COUNT(*) AS c FROM "User"`);
    return NextResponse.json(
      {
        ...base,
        dbOk: true,
        dbUsers: Number(rows[0]?.c ?? -1),
        dbUrlSet: typeof process.env.DATABASE_URL === "string" && process.env.DATABASE_URL.length > 0,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      {
        ...base,
        dbOk: false,
        dbError: message.slice(0, 400),
        dbUrlSet: typeof process.env.DATABASE_URL === "string" && process.env.DATABASE_URL.length > 0,
        nodeVersion: process.version,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
}
