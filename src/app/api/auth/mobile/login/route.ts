import { NextResponse } from "next/server";
import { normalizeDigits } from "@shared/validation";
import { db } from "@/lib/db";
import { createMobileSession, MOBILE_ALLOWED_ROLES } from "@/server/session";
import { verifyPassword } from "@/server/password";
import { writeAudit } from "@/server/audit";

/**
 * POST /api/auth/mobile/login — ورود اپ موبایل با توکن (بیلد 014 — دستور مالک).
 *
 * body: { phone, password, role } → { ok, token, user, role }
 *
 * - توکن تصادفی ۳۲ بایتی در همان جدول Session ثبت می‌شود با انقضای ۳۰ روز و
 *   userAgent = "mobile" (کاملاً جدا از کوکی httpOnly که برای وب است).
 * - اپ موبایل توکن را با expo-secure-store ذخیره و در «Authorization: Bearer» می‌فرستد.
 * - پیام خطا عمداً کلی است تا اطلاعاتی فاش نشود.
 */
export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const phone = normalizeDigits(typeof body.phone === "string" ? body.phone : "").replace(/\D/g, "");
  const password = typeof body.password === "string" ? body.password : "";
  const role = typeof body.role === "string" ? body.role.trim() : "";

  if (!/^09\d{9}$/.test(phone)) {
    return NextResponse.json({ ok: false, error: "شماره موبایل معتبر نیست (مثال: 09123456789)" }, { status: 400 });
  }
  if (!password) {
    return NextResponse.json({ ok: false, error: "رمز عبور را وارد کنید" }, { status: 400 });
  }
  if (!role || !MOBILE_ALLOWED_ROLES.includes(role)) {
    return NextResponse.json({ ok: false, error: "نقش انتخاب‌شده معتبر نیست." }, { status: 400 });
  }

  const user = await db.user.findUnique({
    where: { phone_role: { phone, role } },
  });
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return NextResponse.json(
      { ok: false, error: "شماره موبایل، رمز عبور یا نقش با حسابی همخوانی ندارد." },
      { status: 401 },
    );
  }

  const token = await createMobileSession(user.id, user.role);

  await writeAudit({
    actorId: user.id,
    actorName: user.displayName,
    actorRole: user.role,
    action: "MOBILE_LOGIN",
    entityType: "User",
    entityId: user.id,
    details: { method: "password", userAgent: "mobile" },
  });

  return NextResponse.json({
    ok: true,
    token,
    role: user.role,
    user: {
      id: user.id,
      phone: user.phone,
      displayName: user.displayName,
      role: user.role,
      createdAt: user.createdAt.toISOString(),
    },
  });
}
