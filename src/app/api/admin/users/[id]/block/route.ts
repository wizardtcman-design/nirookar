import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";
import { writeAudit } from "@/server/audit";
import { ADMIN_ROLES } from "@/server/session";

/**
 * POST /api/admin/users/[id]/block — مسدود کردن کاربر با دلیل اجباری (بیلد 021).
 * وضعیت پروفایل BLOCKED + حذف همه نشست‌ها + Audit.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const guard = await requireAdmin("users.manage");
  if (!guard.ok) return guard.response;

  const { id } = await params;
  let body: { reason?: string };
  try {
    body = (await request.json()) as { reason?: string };
  } catch {
    body = {};
  }
  const reason = (body.reason ?? "").trim();
  if (!reason) {
    return NextResponse.json({ ok: false, error: "دلیل مسدود کردن الزامی است." }, { status: 400 });
  }

  const user = await db.user.findFirst({
    where: { id, role: { notIn: [...ADMIN_ROLES] } },
    include: { installerProfile: { select: { id: true, status: true } }, shopProfile: { select: { id: true, status: true } } },
  });
  if (!user) {
    return NextResponse.json({ ok: false, error: "کاربر یافت نشد." }, { status: 404 });
  }

  if (user.role === "installer" && user.installerProfile) {
    await db.installerProfile.update({ where: { id: user.installerProfile.id }, data: { status: "BLOCKED" } });
  } else if (user.role === "shop" && user.shopProfile) {
    await db.shopProfile.update({ where: { id: user.shopProfile.id }, data: { status: "BLOCKED" } });
  }
  await db.session.deleteMany({ where: { userId: id } });

  await writeAudit({
    actorId: guard.user.id,
    actorName: guard.user.displayName,
    actorRole: guard.user.role,
    action: "USER_BLOCKED",
    entityType: "User",
    entityId: id,
    details: { reason, displayName: user.displayName, role: user.role },
  });

  return NextResponse.json({ ok: true, message: "کاربر مسدود شد و همه نشست‌های او بسته شد." });
}
