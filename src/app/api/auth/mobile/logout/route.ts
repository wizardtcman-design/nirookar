import { NextResponse } from "next/server";
import { getSessionUser, destroySessionByToken } from "@/server/session";
import { writeAudit } from "@/server/audit";

/**
 * POST /api/auth/mobile/logout — خروج واقعی اپ موبایل (بیلد 014).
 *
 * نشستِ توکن Bearer از جدول Session حذف می‌شود (خروج کامل — نه فقط سمت کلاینت).
 * اپ موبایل پس از این فراخوانی، توکن را از expo-secure-store هم پاک می‌کند.
 */
export async function POST(request: Request) {
  const headerList = new Headers(request.headers);
  const authorization = headerList.get("authorization");
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7).trim() : "";

  const session = await getSessionUser();
  if (session) {
    await writeAudit({
      actorId: session.id,
      actorName: session.displayName,
      actorRole: session.role,
      action: "MOBILE_LOGOUT",
      entityType: "User",
      entityId: session.id,
      details: { userAgent: "mobile" },
    });
  }

  if (token) {
    await destroySessionByToken(token);
  }

  return NextResponse.json({ ok: true });
}
