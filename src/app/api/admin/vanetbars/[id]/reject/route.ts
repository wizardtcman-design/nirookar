import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { requireAdmin } from "@/server/guards";
import { refreshSearchRowSafely } from "@/server/search-indexer";

/**
 * POST /api/admin/vanetbars/[id]/reject — رد مدارک نقلیه با دلیل اجباری (S2/S9).
 * دلیل رد اجباری است و به وانت بار در پنلش نمایش داده می‌شود. AuditLog
 * از نوع VEHICLE_REJECTED.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin("installers.manage");
  if (!guard.ok) return guard.response;

  const { id } = await params;
  let body: { reason?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }
  const reason = String(body.reason ?? "").trim().slice(0, 300);
  if (reason.length < 3) {
    return NextResponse.json({ ok: false, error: "دلیل رد مدارک الزامی است (حداقل ۳ کاراکتر)." }, { status: 400 });
  }

  const profile = await db.installerProfile.findUnique({ where: { id } });
  if (!profile || profile.providerKind !== "TRANSPORT") {
    return NextResponse.json({ ok: false, error: "پروندهٔ وانت بار یافت نشد." }, { status: 404 });
  }

  await db.installerProfile.update({
    where: { id },
    data: {
      vehicleVerified: false,
      vehicleRejectionReason: reason,
    },
  });

  await writeAudit({
    actorId: guard.user.id,
    actorName: guard.user.displayName,
    actorRole: guard.user.role,
    action: "VEHICLE_REJECTED",
    entityType: "InstallerProfile",
    entityId: id,
    details: { fullName: profile.fullName, reason },
  });

  /* اعلان درون‌برنامه‌ای — رد مدارک نقلیه */
  const user = await db.user.findUnique({ where: { id: profile.userId }, select: { role: true } });
  try {
    await db.notification.create({
      data: {
        userId: profile.userId,
        role: user?.role ?? "installer",
        type: "VEHICLE_DOCS_REJECTED",
        title: "مدارک نقلیه رد شد",
        body: `دلیل رد: ${reason} — پس از اصلاح، دوباره ارسال کنید.`,
      },
    });
  } catch {
    /* اعلان هرگز جریان اصلی را نمی‌شکند */
  }

  void refreshSearchRowSafely(profile.userId);

  return NextResponse.json({ ok: true, message: "مدارک نقلیه با ثبت دلیل رد شد." });
}
