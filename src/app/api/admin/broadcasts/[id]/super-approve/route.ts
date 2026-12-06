import { NextResponse } from "next/server";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";
import { approveBroadcastSuper } from "@/server/broadcasts";

/**
 * POST /api/admin/broadcasts/[id]/super-approve — تأیید دوم SUPER_ADMIN — بیلد 028 (S12/AC18).
 * متمایز از فرستنده؛ ثبت Audit با BROADCAST_SUPER_APPROVED.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const guard = await requireAdmin("users.manage");
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const result = await approveBroadcastSuper(id, {
    id: guard.user.id,
    displayName: guard.user.displayName,
    role: guard.user.role,
  });
  if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: result.status ?? 400 });
  return NextResponse.json({ ok: true, message: "تأیید دوم SUPER_ADMIN ثبت شد — اکنون ارسال ممکن است." });
}
