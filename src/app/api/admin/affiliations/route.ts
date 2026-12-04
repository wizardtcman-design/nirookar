import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { decideAffiliationRequest } from "@/server/affiliation";

/**
 * رسیدگی به درخواست‌های اتصال نصاب‌ها — بیلد 013، به‌روزرسانی بیلد 014.
 *
 * GET  — لیست همه درخواست‌ها با نام نصاب و فروشگاه (مجوز installers.view)
 * POST — تأیید (APPROVED) یا رد (REJECTED) { id, decision } (مجوز installers.manage)
 *        منطق مشترک تصمیم‌گیری از src/server/affiliation.ts — همان منطقی که
 *        فروشگاه (بیلد 014) در POST /api/shop/affiliation-requests/[id]/approve|reject
 *        استفاده می‌کند؛ هر تصمیم در Audit Log ثبت می‌شود.
 *        با تأیید، affiliatedShopName پرونده نصاب پر می‌شود و برچسب
 *        «نصاب منتخب [فروشگاه]» در ویترین می‌نشیند؛ اگر نصاب اتصال قبلیِ
 *        تأییدشده داشته باشد، آن اتصال شفاف REJECTED می‌شود.
 */

export async function GET() {
  const guard = await requireAdmin("installers.view");
  if (!guard.ok) return guard.response;

  const requests = await db.affiliationRequest.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      installerProfile: { select: { fullName: true, status: true, affiliatedShopName: true } },
      shopProfile: { select: { shopName: true, status: true } },
    },
  });

  return NextResponse.json({
    ok: true,
    requests: requests.map((request) => ({
      id: request.id,
      installerId: request.installerId,
      installerName: request.installerProfile.fullName,
      installerStatus: request.installerProfile.status,
      shopId: request.shopId,
      shopName: request.shopProfile.shopName,
      shopStatus: request.shopProfile.status,
      status: request.status,
      createdAt: request.createdAt.toISOString(),
      decidedAt: request.decidedAt ? request.decidedAt.toISOString() : null,
      decidedByName: request.decidedByName,
    })),
  });
}

export async function POST(request: Request) {
  const guard = await requireAdmin("installers.manage");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const id = typeof body.id === "string" ? body.id.trim() : "";
  const decision = typeof body.decision === "string" ? body.decision.trim().toUpperCase() : "";

  if (!id) {
    return NextResponse.json({ ok: false, error: "شناسه درخواست الزامی است" }, { status: 400 });
  }
  if (decision !== "APPROVED" && decision !== "REJECTED") {
    return NextResponse.json({ ok: false, error: "تصمیم باید APPROVED یا REJECTED باشد" }, { status: 400 });
  }

  const result = await decideAffiliationRequest({
    requestId: id,
    decision,
    decider: { id: guard.user.id, displayName: guard.user.displayName, role: guard.adminRole },
  });
  if (!result.ok) return result.response;

  return NextResponse.json({
    ok: true,
    status: result.request.status,
    installerName: result.request.installerName,
    shopName: result.request.shopName,
  });
}
