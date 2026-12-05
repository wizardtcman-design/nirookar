import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";

/**
 * GET /api/cart/count — تعداد اقلام سبد برای Badge هدر (بیلد 022).
 * سبک — بدون محاسبه تخفیف. برای مهمان ۰ برمی‌گردد (بدون خطا).
 */
export async function GET() {
  const session = await getSessionUser();
  if (!session || session.role !== "customer") {
    return NextResponse.json({ ok: true, count: 0 });
  }
  const [lines, quantities] = await Promise.all([
    db.cartItem.count({ where: { customerId: session.id } }),
    db.cartItem.aggregate({ where: { customerId: session.id }, _sum: { quantity: true } }),
  ]);
  return NextResponse.json({
    ok: true,
    count: quantities._sum.quantity ?? 0,
    lines,
  });
}
