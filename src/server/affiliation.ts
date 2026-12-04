import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";

/**
 * تصمیم‌گیری درخواست اتصال نصاب به فروشگاه — بیلد 014 (دستور مالک).
 *
 * منطق مشترک بین دو مسیر تأییدکننده:
 *  - ادمین: POST /api/admin/affiliations (از بیلد 013)
 *  - فروشگاه (بیلد 014): POST /api/shop/affiliation-requests/[id]/approve|reject
 *    — «فروشگاه هم می‌تواند علاوه بر ادمین درخواست‌های مربوط به خودش را ببیند
 *    و تأیید/رد کند» (دستور مالک).
 *
 * قواعد (بدون تفاوت بین ادمین و فروشگاه):
 *  - فقط درخواست PENDING قابل رسیدگی است؛
 *  - هر نصاب فقط یک اتصال APPROVED دارد — با تأیید جدید، اتصال قبلیِ
 *    تأییدشده به‌صورت شفاف REJECTED می‌شود؛
 *  - با APPROVED، فیلد affiliatedShopName پرونده نصاب پر می‌شود و برچسب
 *    «نصاب منتخب [فروشگاه]» در ویترین می‌نشیند؛
 *  - هر تصمیم در Audit Log ثبت می‌شود.
 */

export type AffiliationDecision = "APPROVED" | "REJECTED";

export interface AffiliationDecider {
  id: string;
  displayName: string;
  /** نقش کاربر تصمیم‌گیرنده برای Audit Log — نقش ادمین یا "shop" */
  role: string;
}

export interface AffiliationDecisionResult {
  ok: true;
  request: {
    id: string;
    status: AffiliationDecision;
    installerName: string;
    shopName: string;
  };
}

export async function decideAffiliationRequest(params: {
  requestId: string;
  decision: AffiliationDecision;
  decider: AffiliationDecider;
}): Promise<AffiliationDecisionResult | { ok: false; response: NextResponse }> {
  const { requestId, decision, decider } = params;

  const affiliation = await db.affiliationRequest.findUnique({
    where: { id: requestId },
    include: {
      installerProfile: { select: { id: true, fullName: true, affiliatedShopName: true } },
      shopProfile: { select: { id: true, shopName: true, status: true } },
    },
  });
  if (!affiliation) {
    return {
      ok: false,
      response: NextResponse.json({ ok: false, error: "درخواست اتصال یافت نشد." }, { status: 404 }),
    };
  }
  if (affiliation.status !== "PENDING") {
    return {
      ok: false,
      response: NextResponse.json({ ok: false, error: "این درخواست قبلاً رسیدگی شده است." }, { status: 400 }),
    };
  }

  const now = new Date();

  const updated = await db.affiliationRequest.update({
    where: { id: requestId },
    data: {
      status: decision,
      decidedAt: now,
      decidedByUserId: decider.id,
      decidedByName: decider.displayName,
    },
  });

  if (decision === "APPROVED") {
    // هر نصاب فقط یک اتصال APPROVED دارد — اتصال قبلی شفاف رد می‌شود
    const previousApproved = await db.affiliationRequest.findMany({
      where: { installerId: affiliation.installerId, status: "APPROVED", id: { not: requestId } },
    });
    if (previousApproved.length > 0) {
      await db.affiliationRequest.updateMany({
        where: { id: { in: previousApproved.map((entry) => entry.id) } },
        data: { status: "REJECTED", decidedAt: now, decidedByUserId: decider.id, decidedByName: decider.displayName },
      });
    }

    await db.installerProfile.update({
      where: { id: affiliation.installerId },
      data: { affiliatedShopName: affiliation.shopProfile.shopName },
    });
  } else if (affiliation.installerProfile.affiliatedShopName === affiliation.shopProfile.shopName) {
    // اگر نصاب برچسبِ فروشگاه این درخواست را داشت و درخواست رد شد — فروشگاه این
    // رد برچسب فعلی نیست (فقط وقتی اتصالِ APPROVEDِ دیگری هم نباشد برچسب پاک می‌شود)
    const stillApproved = await db.affiliationRequest.findFirst({
      where: { installerId: affiliation.installerId, status: "APPROVED" },
    });
    if (!stillApproved) {
      await db.installerProfile.update({
        where: { id: affiliation.installerId },
        data: { affiliatedShopName: null },
      });
    }
  }

  await writeAudit({
    actorId: decider.id,
    actorName: decider.displayName,
    actorRole: decider.role,
    action: decision === "APPROVED" ? "AFFILIATION_APPROVED" : "AFFILIATION_REJECTED",
    entityType: "AffiliationRequest",
    entityId: requestId,
    details: {
      installerName: affiliation.installerProfile.fullName,
      shopName: affiliation.shopProfile.shopName,
      decidedBy: decider.role === "shop" ? "فروشگاه" : "ادمین",
    },
  });

  return {
    ok: true,
    request: {
      id: updated.id,
      status: decision,
      installerName: affiliation.installerProfile.fullName,
      shopName: affiliation.shopProfile.shopName,
    },
  };
}
