import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireProviderKind } from "@/server/provider-guard";

/**
 * PATCH /api/vanetbar/availability/[id] — تغییر وضعیت اسلات (AVAILABLE/BLOCKED)
 * یا یادداشت؛ اسلات رزروشده (BOOKED) فقط یادداشت می‌پذیرد — دقیقاً مثل نصاب.
 */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireProviderKind("TRANSPORT");
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const slot = await db.availabilitySlot.findUnique({ where: { id } });
  if (!slot || slot.installerId !== guard.userId) {
    return NextResponse.json({ ok: false, error: "اسلات یافت نشد." }, { status: 404 });
  }

  let body: { status?: string; note?: string; startTime?: string; endTime?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  if (slot.status === "BOOKED" && (body.status || body.startTime || body.endTime)) {
    return NextResponse.json({ ok: false, error: "⛔ این اسلات رزرو شده — ابتدا سفارش را لغو کنید." }, { status: 400 });
  }

  const data: { status?: string; note?: string | null } = {};
  if (body.status === "AVAILABLE" || body.status === "BLOCKED") {
    if (slot.status !== "BOOKED") data.status = body.status;
  }
  if (body.note !== undefined) data.note = String(body.note).trim().slice(0, 140) || null;

  await db.availabilitySlot.update({ where: { id }, data });
  return NextResponse.json({ ok: true });
}

/**
 * DELETE /api/vanetbar/availability/[id] — حذف اسلات آزاد وانت بار (S4).
 * اسلات رزروشده (BOOKED) قابل حذف نیست — دقیقاً مثل تقویم نصاب.
 */
export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireProviderKind("TRANSPORT");
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const slot = await db.availabilitySlot.findUnique({ where: { id } });
  if (!slot || slot.installerId !== guard.userId) {
    return NextResponse.json({ ok: false, error: "اسلات یافت نشد." }, { status: 404 });
  }
  if (slot.status !== "AVAILABLE") {
    return NextResponse.json({ ok: false, error: "اسلات رزروشده قابل حذف نیست." }, { status: 409 });
  }

  await db.availabilitySlot.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
