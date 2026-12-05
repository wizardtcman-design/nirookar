import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";
import { writeAudit } from "@/server/audit";
import { ADMIN_ROLES } from "@/server/session";

/**
 * POST /api/admin/users/[id]/unblock — آزادسازی کاربر مسدود (بیلد 021).
 * وضعیت پروفایل به ACTIVE برگردانده می‌شود + Audit.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const guard = await requireAdmin("users.manage");
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const user = await db.user.findFirst({
    where: { id, role: { notIn: [...ADMIN_ROLES] } },
    include: { installerProfile: { select: { id: true, status: true } }, shopProfile: { select: { id: true, status: true } } },
  });
  if (!user) {
    return NextResponse.json({ ok: false, error: "کاربر یافت نشد." }, { status: 404 });
  }

  if (user.role === "installer" && user.installerProfile?.status === "BLOCKED") {
    await db.installerProfile.update({ where: { id: user.installerProfile.id }, data: { status: "ACTIVE" } });
  } else if (user.role === "shop" && user.shopProfile?.status === "BLOCKED") {
    await db.shopProfile.update({ where: { id: user.shopProfile.id }, data: { status: "ACTIVE" } });
  } else if (user.role === "customer") {
    // مشتری وضعیت پروفایل ندارد — آزادسازی یعنی فقط Audit
  } else {
    return NextResponse.json({ ok: false, error: "این کاربر مسدود نیست." }, { status: 400 });
  }

  await writeAudit({
    actorId: guard.user.id,
    actorName: guard.user.displayName,
    actorRole: guard.user.role,
    action: "USER_UNBLOCKED",
    entityType: "User",
    entityId: id,
    details: { displayName: user.displayName, role: user.role },
  });

  return NextResponse.json({ ok: true, message: "کاربر آزاد شد و دوباره می‌تواند وارد شود." });
}
