import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { approveByCustomer } from "@/server/escrow";
import { getSessionUser } from "@/server/session";

/**
 * POST /api/orders/[id]/approve — تأیید کار توسط مشتری (بیلد 017 — بخش ۷.۲).
 * با تأیید: COMPLETED + تسویه امانی (pending → available نصاب) + گارانتی + اعلان.
 * اگر پرداخت CAPTURED نبود: ۴۰۹ با پیام «پرداخت شما معتبر نیست».
 */
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "تأیید کار فقط با حساب مشتری فعال است." }, { status: 403 });
  }

  const { id } = await context.params;

  const order = await db.order.findUnique({ where: { id }, select: { customerId: true } });
  if (!order || order.customerId !== session.id) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد." }, { status: 404 });
  }

  const result = await approveByCustomer(id, {
    id: session.id,
    displayName: session.displayName,
    role: session.role,
  });
  if (!result.ok) {
    const status = result.error === "پرداخت شما معتبر نیست." ? 409 : 400;
    return NextResponse.json({ ok: false, error: result.error }, { status });
  }

  return NextResponse.json({ ok: true, status: "COMPLETED" });
}
