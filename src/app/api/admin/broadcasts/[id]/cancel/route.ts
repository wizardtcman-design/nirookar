import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";
import { auditBroadcast } from "@/server/broadcasts";

/**
 * POST /api/admin/broadcasts/[id]/cancel — لغو اعلان زمان‌دار یا در حال ارسال (بیلد 021).
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const guard = await requireAdmin("users.manage");
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const broadcast = await db.broadcastNotification.findUnique({ where: { id } });
  if (!broadcast) {
    return NextResponse.json({ ok: false, error: "اعلان یافت نشد." }, { status: 404 });
  }
  if (broadcast.status !== "SCHEDULED" && broadcast.status !== "SENDING") {
    return NextResponse.json({ ok: false, error: "فقط اعلان زمان‌دار یا در حال ارسال قابل لغو است." }, { status: 400 });
  }

  await db.broadcastNotification.update({ where: { id }, data: { status: "CANCELLED" } });
  await auditBroadcast(
    { id: guard.user.id, displayName: guard.user.displayName, role: guard.user.role },
    "BROADCAST_CANCELLED",
    id,
    { title: broadcast.title },
  );

  return NextResponse.json({ ok: true, message: "اعلان لغو شد." });
}
