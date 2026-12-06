import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { requireAdmin } from "@/server/guards";

/**
 * POST /api/admin/vanetbars/[id]/suspend — تعلیق حساب وانت بار (S9).
 * تعلیق/آزادسازی وضعیت پرونده (INACTIVE/ACTIVE) با AuditLog — بدون حذف داده.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin("installers.manage");
  if (!guard.ok) return guard.response;

  const { id } = await params;
  let body: { suspend?: boolean; reason?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }
  const suspend = Boolean(body.suspend);
  const reason = String(body.reason ?? "").trim().slice(0, 300);
  if (suspend && reason.length < 3) {
    return NextResponse.json({ ok: false, error: "دلیل تعلیق الزامی است." }, { status: 400 });
  }

  const profile = await db.installerProfile.findUnique({ where: { id } });
  if (!profile || profile.providerKind !== "TRANSPORT") {
    return NextResponse.json({ ok: false, error: "پروندهٔ وانت بار یافت نشد." }, { status: 404 });
  }

  await db.installerProfile.update({
    where: { id },
    data: { status: suspend ? "INACTIVE" : "ACTIVE" },
  });

  await writeAudit({
    actorId: guard.user.id,
    actorName: guard.user.displayName,
    actorRole: guard.user.role,
    action: suspend ? "VANETBAR_SUSPENDED" : "VANETBAR_UNSUSPENDED",
    entityType: "InstallerProfile",
    entityId: id,
    details: { fullName: profile.fullName, reason: reason || null },
  });

  return NextResponse.json({ ok: true, status: suspend ? "INACTIVE" : "ACTIVE" });
}
