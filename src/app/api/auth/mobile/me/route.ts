import { NextResponse } from "next/server";
import { getSessionUser } from "@/server/session";

/**
 * GET /api/auth/mobile/me — کاربر نشست موبایل (بیلد 014 — دستور مالک).
 *
 * با هدر «Authorization: Bearer <token>» کاربر را برمی‌گرداند. کاملاً جدا از
 * کوکی httpOnly که برای وب است — موبایل Bearer می‌فرستد.
 * پاسخ: { ok, user: {id, phone, displayName, role, createdAt}, profileStatus }
 * وضعیت پرونده (INCOMPLETE/PENDING_VERIFICATION/ACTIVE) برای نقش نصاب/فروشگاه
 * برگردانده می‌شود تا پنل موبایل ماشینی هم‌تراز وب داشته باشد.
 */
export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "نشست معتبر نیست." }, { status: 401 });
  }

  const { db } = await import("@/lib/db");
  const user = await db.user.findUnique({
    where: { id: session.id },
    select: {
      id: true,
      phone: true,
      displayName: true,
      role: true,
      nationalId: true,
      createdAt: true,
      installerProfile: { select: { status: true, mainTrade: true, secondaryTrades: true, experienceYears: true } },
      shopProfile: { select: { status: true, shopName: true } },
    },
  });
  if (!user) {
    return NextResponse.json({ ok: false, error: "کاربر یافت نشد." }, { status: 404 });
  }

  const profileStatus =
    user.role === "installer"
      ? (user.installerProfile?.status ?? "INCOMPLETE")
      : user.role === "shop"
        ? (user.shopProfile?.status ?? "INCOMPLETE")
        : null;

  return NextResponse.json({
    ok: true,
    user: {
      id: user.id,
      phone: user.phone,
      displayName: user.displayName,
      role: user.role,
      nationalId: user.nationalId,
      createdAt: user.createdAt.toISOString(),
    },
    profileStatus,
    installerProfile: user.installerProfile
      ? {
          status: user.installerProfile.status,
          mainTrade: user.installerProfile.mainTrade,
          secondaryTrades: user.installerProfile.secondaryTrades
            ? (JSON.parse(user.installerProfile.secondaryTrades) as string[])
            : [],
          experienceYears: user.installerProfile.experienceYears,
        }
      : null,
    shopProfile: user.shopProfile ? { status: user.shopProfile.status, shopName: user.shopProfile.shopName } : null,
  });
}
