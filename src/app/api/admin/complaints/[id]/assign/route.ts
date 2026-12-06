import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { auditComplaintAction } from "@/server/complaints";

/**
 * POST /api/admin/complaints/[id]/assign — اختصاص پرونده به ادمین (بیلد 025).
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin("violations.view");
  if (!guard.ok) return guard.response;
  const admin = guard.user;

  const { id } = await context.params;

  let body: { assignedAdminId?: string | null };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const complaint = await db.objection.findUnique({ where: { id }, select: { id: true, status: true } });
  if (!complaint) {
    return NextResponse.json({ ok: false, error: "پرونده یافت نشد." }, { status: 404 });
  }

  /* خالی = برداشتن اختصاص */
  const assignedAdminId = body.assignedAdminId ? String(body.assignedAdminId).trim() : null;
  if (assignedAdminId) {
    const target = await db.user.findUnique({ where: { id: assignedAdminId }, select: { id: true, displayName: true, role: true } });
    if (!target) {
      return NextResponse.json({ ok: false, error: "ادمین مقصد یافت نشد." }, { status: 404 });
    }
  }

  await db.objection.update({ where: { id }, data: { assignedAdminId } });

  await auditComplaintAction("COMPLAINT_ASSIGNED", { id: admin.id, name: admin.displayName, role: admin.role }, id, {
    assignedAdminId,
  });

  return NextResponse.json({ ok: true, assignedAdminId });
}
