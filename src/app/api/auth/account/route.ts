import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { ensureSeed } from "@/server/seed";
import { destroySession, getSessionUser } from "@/server/session";

/**
 * DELETE /api/auth/account — حذف حساب خودم و شروع از صفر — بیلد 011 (دستور مالک).
 *
 * قانون مالک: «کاری کن بتونم هر بار اطلاعاتم رو پاک کنم و دوباره ثبتنام کنم» —
 * کاربر لاگین‌شده می‌تواند حساب خودش را کامل حذف کند (کاربر + پروفایل نقش +
 * نشست‌ها + منتخب‌ها + کیف پول با Cascade) و بلافاصله با همان شماره و کد ملی
 * دوباره ثبت‌نام کند. این مسیر برای تست مکرر نسخه‌های جدید است.
 *
 * امنیت:
 *  - فقط حسابِ کاربر لاگین‌شده حذف می‌شود (نشست کوکی httpOnly)؛ هیچ مسیری برای
 *    حذف حساب دیگران از این نقطه وجود ندارد.
 *  - حساب‌های مدیریتی از این مسیر حذف نمی‌شوند (محافظ نقش) — پنل مدیریت از
 *    مسیرهای خودش مدیریت می‌شود.
 *  - هر حذف در Audit Log ثبت می‌شود (Append-Only).
 */

export async function DELETE() {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json(
      { ok: false, error: "برای حذف حساب باید وارد شوید." },
      { status: 401 },
    );
  }

  if (sessionUser.adminRole) {
    return NextResponse.json(
      { ok: false, error: "حساب‌های مدیریتی از این مسیر حذف نمی‌شوند." },
      { status: 403 },
    );
  }

  await ensureSeed();

  // حذف کامل — همه جدول‌های وابسته با onDelete: Cascade پاک می‌شوند
  await db.user.delete({ where: { id: sessionUser.id } });

  await writeAudit({
    action: "ACCOUNT_SELF_DELETED",
    entityType: "User",
    entityId: sessionUser.id,
    details: {
      displayName: sessionUser.displayName,
      role: sessionUser.role,
      note: "حذف حساب توسط خود کاربر از پنل شخصی — برای ثبت‌نام مجدد (بیلد 011)",
    },
  });

  // نشست هم با Cascade حذف شده؛ کوکی هم پاک می‌شود
  await destroySession();

  return NextResponse.json({ ok: true });
}
