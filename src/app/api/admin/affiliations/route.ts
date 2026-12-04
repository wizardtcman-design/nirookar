import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { writeAudit } from "@/server/audit";

/**
 * رسیدگی به درخواست‌های اتصال نصاب‌ها — بیلد 013 (دستور مالک).
 *
 * GET  — لیست همه درخواست‌ها با نام نصاب و فروشگاه (مجوز installers.view)
 * POST — تأیید (APPROVED) یا رد (REJECTED) { id, decision } (مجوز installers.manage):
 *        با تأیید، affiliatedShopName پرونده نصاب پر می‌شود و برچسب
 *        «نصاب منتخب [فروشگاه]» در ویترین می‌نشیند؛ اگر نصاب اتصال قبلیِ
 *        تأییدشده داشته باشد، آن اتصال شفاف REJECTED می‌شود.
 *        هر تصمیم در Audit Log ثبت می‌شود.
 *        (تأیید توسط خودِ فروشگاه در بیلد 014/015 اضافه می‌شود.)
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

  const affiliation = await db.affiliationRequest.findUnique({
    where: { id },
    include: {
      installerProfile: { select: { id: true, fullName: true } },
      shopProfile: { select: { id: true, shopName: true, status: true } },
    },
  });
  if (!affiliation) {
    return NextResponse.json({ ok: false, error: "درخواست اتصال یافت نشد." }, { status: 404 });
  }
  if (affiliation.status !== "PENDING") {
    return NextResponse.json({ ok: false, error: "این درخواست قبلاً رسیدگی شده است." }, { status: 400 });
  }

  const now = new Date();

  const updated = await db.affiliationRequest.update({
    where: { id },
    data: {
      status: decision,
      decidedAt: now,
      decidedByUserId: guard.user.id,
      decidedByName: guard.user.displayName,
    },
  });

  if (decision === "APPROVED") {
    // هر نصاب فقط یک اتصال APPROVED دارد — اتصال قبلی شفاف رد می‌شود
    const previousApproved = await db.affiliationRequest.findMany({
      where: { installerId: affiliation.installerId, status: "APPROVED", id: { not: id } },
    });
    if (previousApproved.length > 0) {
      await db.affiliationRequest.updateMany({
        where: { id: { in: previousApproved.map((entry) => entry.id) } },
        data: { status: "REJECTED", decidedAt: now, decidedByUserId: guard.user.id, decidedByName: guard.user.displayName },
      });
    }

    await db.installerProfile.update({
      where: { id: affiliation.installerId },
      data: { affiliatedShopName: affiliation.shopProfile.shopName },
    });

    await writeAudit({
      actorId: guard.user.id,
      actorName: guard.user.displayName,
      actorRole: guard.adminRole,
      action: "AFFILIATION_APPROVED",
      entityType: "AffiliationRequest",
      entityId: id,
      details: {
        installerName: affiliation.installerProfile.fullName,
        shopName: affiliation.shopProfile.shopName,
        replacedPreviousCount: previousApproved.length,
      },
    });
  } else {
    // ردِ درخواست PENDING برچسب فعلی نصاب را تغییر نمی‌دهد؛ اتصال APPROVED قبلی
    // (اگر باشد) پابرجا می‌ماند و فقط این درخواست جدید رد می‌شود.
    await writeAudit({
      actorId: guard.user.id,
      actorName: guard.user.displayName,
      actorRole: guard.adminRole,
      action: "AFFILIATION_REJECTED",
      entityType: "AffiliationRequest",
      entityId: id,
      details: {
        installerName: affiliation.installerProfile.fullName,
        shopName: affiliation.shopProfile.shopName,
      },
    });
  }

  return NextResponse.json({ ok: true, status: updated.status });
}
