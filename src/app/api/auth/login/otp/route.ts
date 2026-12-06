import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { consumeOtpToken } from "@/server/otp";
import { ensureSeed } from "@/server/seed";
import { createSession, createMobileSession } from "@/server/session";

/**
 * بیلد 026 — POST /api/auth/login/otp
 * ورود با توکن OTP تأییدشده (purpose=LOGIN) + انتخاب نقش برای حساب چندنقشی.
 *
 * body: { otpToken, role? , channel?: "web" | "mobile" }
 * - نقش ارسال نشود و چند حساب باشد → 409 با فهرست نقش‌ها (UI انتخاب نقش می‌دهد)
 * - نشست: وب = کوکی امن؛ موبایل = توکن Bearer از همین جدول Session
 */

/** اولویت انتخاب نقش — مطابق منطق ورود فعلی: نقش فرم، سپس مدیریتی، سپس قدیمی‌ترین */
const ADMIN_ROLES = ["super_admin", "ops_manager", "finance_manager", "support_specialist", "auditor"];

function orderCandidates<T extends { role: string; createdAt: Date }>(users: T[], requestedRole: string | null): T[] {
  const sorted = [...users];
  sorted.sort((a, b) => {
    const scoreOf = (user: T): number => {
      if (requestedRole && user.role === requestedRole) return 0;
      if (ADMIN_ROLES.includes(user.role)) return 1;
      return 2;
    };
    if (scoreOf(a) !== scoreOf(b)) return scoreOf(a) - scoreOf(b);
    return a.createdAt.getTime() - b.createdAt.getTime();
  });
  return sorted;
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  await ensureSeed();

  const token = await consumeOtpToken(typeof body.otpToken === "string" ? body.otpToken : null, "LOGIN");
  if (!token.ok) {
    return NextResponse.json({ ok: false, error: token.message }, { status: 401 });
  }

  const channel = body.channel === "mobile" ? "mobile" : "web";
  const requestedRole = typeof body.role === "string" && body.role.trim() ? body.role.trim() : null;

  const candidates = await db.user.findMany({
    where: { phone: token.phone, deletedAt: null },
    include: {
      installerProfile: { select: { status: true, providerKind: true } },
      shopProfile: { select: { status: true } },
    },
  });

  if (candidates.length === 0) {
    return NextResponse.json(
      { ok: false, error: "حسابی با این شماره یافت نشد — ابتدا ثبت‌نام کنید." },
      { status: 409 },
    );
  }

  // انتخاب نقش — اگر نقش ارسال نشود و چند حساب باشد، انتخاب نقش لازم است
  if (!requestedRole && candidates.length > 1) {
    return NextResponse.json(
      {
        ok: false,
        needRoleSelection: true,
        accounts: candidates.map((account) => ({
          role: account.role,
          displayName: account.displayName,
          providerKind: account.installerProfile?.providerKind ?? null,
        })),
        error: "این شماره چند حساب دارد — نقش حساب را انتخاب کنید.",
      },
      { status: 409 },
    );
  }

  const user = orderCandidates(candidates, requestedRole)[0];

  await writeAudit({
    actorId: user.id,
    actorName: user.displayName,
    actorRole: user.role,
    action: "USER_LOGIN",
    entityType: "User",
    entityId: user.id,
    details: { phone: `${user.phone.slice(0, 4)}***${user.phone.slice(-2)}`, method: "OTP" },
  });

  const userPayload = {
    id: user.id,
    role: user.role,
    displayName: user.displayName,
    profileStatus:
      user.role === "installer"
        ? (user.installerProfile?.status ?? "INCOMPLETE")
        : user.role === "shop"
          ? (user.shopProfile?.status ?? "INCOMPLETE")
          : "ACTIVE",
    providerKind: user.installerProfile?.providerKind ?? null,
    acceptedTermsVersion: null as string | null,
  };

  if (channel === "mobile") {
    const bearerToken = await createMobileSession(user.id, user.role);
    return NextResponse.json({ ok: true, token: bearerToken, user: userPayload });
  }

  await createSession(user.id, user.role);
  return NextResponse.json({ ok: true, user: userPayload });
}
