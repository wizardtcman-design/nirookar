import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import { decideAffiliationRequest } from "@/server/affiliation";

/**
 * POST /api/shop/affiliation-requests/[id]/approve — تأیید اتصال نصاب توسط خود
 * فروشگاه (بیلد 014 — دستور مالک: تأییدکننده‌ها ادمین + فروشگاه).
 *
 * قواعد همان منطق مشترک ادمین است (src/server/affiliation.ts):
 * فقط درخواست PENDING مربوط به همین فروشگاه؛ با تأیید، برچسب «نصاب منتخب
 * [فروشگاه]» در ویترین می‌نشیند و هر تصمیم در Audit Log ثبت می‌شود.
 */
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "shop") {
    return NextResponse.json({ ok: false, error: "این عملیات فقط برای حساب فروشگاه فعال است." }, { status: 403 });
  }

  const { id } = await context.params;
  const requestId = typeof id === "string" ? id.trim() : "";
  if (!requestId) {
    return NextResponse.json({ ok: false, error: "شناسه درخواست الزامی است" }, { status: 400 });
  }

  const profile = await db.shopProfile.findUnique({ where: { userId: session.id } });
  if (!profile) {
    return NextResponse.json({ ok: false, error: "پروفایل فروشگاه یافت نشد." }, { status: 404 });
  }

  const affiliation = await db.affiliationRequest.findUnique({
    where: { id: requestId },
    select: { shopId: true },
  });
  if (!affiliation) {
    return NextResponse.json({ ok: false, error: "درخواست اتصال یافت نشد." }, { status: 404 });
  }
  if (affiliation.shopId !== profile.id) {
    return NextResponse.json(
      { ok: false, error: "این درخواست مربوط به فروشگاه شما نیست." },
      { status: 403 },
    );
  }

  const result = await decideAffiliationRequest({
    requestId,
    decision: "APPROVED",
    decider: { id: session.id, displayName: profile.shopName, role: "shop" },
  });
  if (!result.ok) return result.response;

  return NextResponse.json({
    ok: true,
    request: result.request,
    message: `اتصال نصاب «${result.request.installerName}» به ${result.request.shopName} تأیید شد.`,
  });
}
