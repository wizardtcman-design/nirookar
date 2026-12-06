import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { consumeRateLimit } from "@/server/rate-limit";
import { loadPlatformSettings } from "@/server/installer-view";
import { auditComplaintAction } from "@/server/complaints";

/**
 * POST /api/admin/complaints/[id]/internal-note — یادداشت داخلی ادمین (بیلد 025).
 * یادداشت داخلی فقط برای ادمین‌ها قابل مشاهده است (در GET پرونده فیلتر می‌شود)
 * و هرگز در خروجی کاربران نمی‌آید.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin("violations.view");
  if (!guard.ok) return guard.response;
  const admin = guard.user;

  const { id } = await context.params;

  if (!consumeRateLimit(`complaint-msg:${admin.id}`, 30, 3_600_000)) {
    return NextResponse.json({ ok: false, error: "سقف ارسال پیام در ساعت پر شده است." }, { status: 429 });
  }

  const settings = await loadPlatformSettings();

  let body: { body?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const noteBody = String(body.body ?? "").trim().slice(0, settings.complaints.messageMaxLength);
  if (noteBody.length < 2) {
    return NextResponse.json({ ok: false, error: "متن یادداشت را وارد کنید." }, { status: 422 });
  }

  const complaint = await db.objection.findUnique({ where: { id }, select: { id: true, status: true } });
  if (!complaint) {
    return NextResponse.json({ ok: false, error: "پرونده یافت نشد." }, { status: 404 });
  }

  const message = await db.complaintMessage.create({
    data: {
      complaintId: id,
      senderUserId: admin.id,
      senderRole: admin.role,
      body: noteBody,
      isInternal: true,
    },
  });

  /* یادداشت ادمین پرونده را به UNDER_REVIEW می‌برد */
  if (complaint.status === "OPEN") {
    await db.objection.update({ where: { id }, data: { status: "UNDER_REVIEW" } });
  }

  await auditComplaintAction("COMPLAINT_MESSAGE_ADDED", { id: admin.id, name: admin.displayName, role: admin.role }, id, {
    internalNote: true,
    length: noteBody.length,
  });

  return NextResponse.json({ ok: true, messageId: message.id }, { status: 201 });
}
