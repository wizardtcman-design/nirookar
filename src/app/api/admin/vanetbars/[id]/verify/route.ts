import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { requireAdmin } from "@/server/guards";
import { refreshSearchRowSafely } from "@/server/search-indexer";

/**
 * POST /api/admin/vanetbars/[id]/verify — تأیید مدارک نقلیه (S2/S9).
 * تأیید ادمین با AuditLog از نوع VEHICLE_VERIFIED — نمایش وانت بار در
 * جستجو و پیشنهادها بلافاصله فعال می‌شود (طبق تنظیمات).
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin("installers.manage");
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const profile = await db.installerProfile.findUnique({ where: { id } });
  if (!profile || profile.providerKind !== "TRANSPORT") {
    return NextResponse.json({ ok: false, error: "پروندهٔ وانت بار یافت نشد." }, { status: 404 });
  }
  if (profile.vehicleVerified) {
    return NextResponse.json({ ok: false, error: "مدارک این وانت بار قبلاً تأیید شده است." }, { status: 409 });
  }

  await db.installerProfile.update({
    where: { id },
    data: {
      vehicleVerified: true,
      vehicleVerifiedAt: new Date(),
      vehicleVerifiedByName: guard.user.displayName,
      vehicleRejectionReason: null,
    },
  });

  await writeAudit({
    actorId: guard.user.id,
    actorName: guard.user.displayName,
    actorRole: guard.user.role,
    action: "VEHICLE_VERIFIED",
    entityType: "InstallerProfile",
    entityId: id,
    details: { fullName: profile.fullName, mainTrade: profile.mainTrade },
  });

  void refreshSearchRowSafely(profile.userId);

  return NextResponse.json({ ok: true, message: "مدارک نقلیه تأیید شد." });
}
