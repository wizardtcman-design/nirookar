import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";
import { sendBroadcastNow, auditBroadcast } from "@/server/broadcasts";

/**
 * POST /api/admin/broadcasts/[id]/send — ارسال فوری (بیلد 021 بخش ۴.۲).
 * فقط status=DRAFT/SCHEDULED مجاز است. اگر مخاطبی نبود → recipientCount=0
 * و UI بنر قرمز «⛔ این اعلان به هیچ‌کس ارسال نشد» نشان می‌دهد (بخش ۶).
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
  if (broadcast.status !== "DRAFT" && broadcast.status !== "SCHEDULED") {
    return NextResponse.json(
      { ok: false, error: "فقط پیش‌نویس یا اعلان زمان‌دار قابل ارسال است." },
      { status: 400 },
    );
  }

  const result = await sendBroadcastNow(id);
  await auditBroadcast(
    { id: guard.user.id, displayName: guard.user.displayName, role: guard.user.role },
    "BROADCAST_SENT",
    id,
    { recipientCount: result.sentTo, capped: result.capped, title: broadcast.title },
  );

  return NextResponse.json({
    ok: true,
    sentTo: result.sentTo,
    capped: result.capped,
    message:
      result.sentTo === 0
        ? "این اعلان به هیچ‌کس ارسال نشد — مخاطب با فیلتر انتخابی پیدا نشد."
        : result.capped
          ? `به ${result.sentTo} نفر ارسال شد (سقف تنظیمات پلتفرم).`
          : `به ${result.sentTo} نفر ارسال شد.`,
  });
}
