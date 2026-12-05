import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { hashPassword } from "@/server/password";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";
import { writeAudit } from "@/server/audit";
import { ADMIN_ROLES } from "@/server/session";

/**
 * POST /api/admin/users/[id]/reset-password — تعیین رمز جدید (بیلد 021 بخش ۳.۱).
 * بدون بدنه یا با body خالی → رمز پیش‌فرض 123456 (الگوی حساب‌های مدیریتی Sandbox).
 * همه نشست‌های قبلی کاربر حذف می‌شوند تا با رمز جدید دوباره وارد شود.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const guard = await requireAdmin("users.manage");
  if (!guard.ok) return guard.response;

  const { id } = await params;
  let body: { password?: string };
  try {
    body = (await request.json()) as { password?: string };
  } catch {
    body = {};
  }

  const password = (body.password ?? "123456").trim();
  if (!/^\d{4,8}$/.test(password)) {
    return NextResponse.json(
      { ok: false, error: "رمز عبور باید بین ۴ تا ۸ رقم باشد." },
      { status: 400 },
    );
  }

  const user = await db.user.findFirst({ where: { id, role: { notIn: [...ADMIN_ROLES] } } });
  if (!user) {
    return NextResponse.json({ ok: false, error: "کاربر یافت نشد." }, { status: 404 });
  }

  await db.user.update({ where: { id }, data: { passwordHash: hashPassword(password) } });
  await db.session.deleteMany({ where: { userId: id } });

  await writeAudit({
    actorId: guard.user.id,
    actorName: guard.user.displayName,
    actorRole: guard.user.role,
    action: "USER_PASSWORD_RESET",
    entityType: "User",
    entityId: id,
    details: { displayName: user.displayName, byAdmin: true },
  });

  return NextResponse.json({ ok: true, message: `رمز جدید «${password}» ثبت و همه نشست‌های قبلی حذف شد.` });
}
