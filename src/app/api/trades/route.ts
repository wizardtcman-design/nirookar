import { NextResponse } from "next/server";
import { AVAILABLE_TRADES } from "@shared/trades";

/**
 * GET /api/trades — شغل‌های فعال پلتفرم (public, cached) — بیلد ۰۱۹ (بخش ۲.۳).
 *
 * فقط شغل‌های available=true از TRADES_REGISTRY برمی‌گردند (الان ۵ مورد:
 * کناف‌کار، کاغذ دیواری‌کار، نصاب پرده، نصاب دیوار تی‌وی، وانت بار).
 * منبع حقیقت: packages/shared/src/trades.ts — هیچ لیستی هاردکد نیست.
 */
export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      trades: AVAILABLE_TRADES.map((trade) => ({
        key: trade.key,
        label: trade.label,
        emoji: trade.emoji ?? "",
        note: trade.note ?? "",
      })),
      count: AVAILABLE_TRADES.length,
    },
    { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=600" } },
  );
}
