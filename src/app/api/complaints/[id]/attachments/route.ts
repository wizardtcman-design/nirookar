import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser, isAdminRole } from "@/server/session";
import { consumeRateLimit } from "@/server/rate-limit";
import { loadPlatformSettings } from "@/server/installer-view";
import { auditComplaintAction } from "@/server/complaints";

/**
 * POST /api/complaints/[id]/attachments — پیوست تصویر پرونده (بیلد 025).
 * هر تصویر باید با کامپرسور مشترک از قبل زیر ۲۰۰KB فشرده شده باشد؛
 * سقف تعداد پیوست هر پرونده از تنظیمات complaints.attachmentMaxCount.
 * پیوست به‌صورت پیام فقط-افزودنی با attachmentUrl (dataURL) ذخیره می‌شود.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای افزودن پیوست باید وارد شوید." }, { status: 401 });
  }

  const { id } = await context.params;
  const complaint = await db.objection.findUnique({
    where: { id },
    select: {
      id: true,
      orderId: true,
      status: true,
      firstResponseAt: true,
      order: { select: { orderNumber: true, customerId: true, installerId: true, shopId: true } },
      openedByUserId: true,
    },
  });
  if (!complaint) {
    return NextResponse.json({ ok: false, error: "پرونده یافت نشد." }, { status: 404 });
  }

  const admin = isAdminRole(session.role);
  const order = complaint.order;
  const isParty =
    order &&
    (order.customerId === session.id ||
      order.installerId === session.id ||
      order.shopId === session.id ||
      complaint.openedByUserId === session.id);
  if (!admin && !isParty) {
    return NextResponse.json({ ok: false, error: "افزودن پیوست فقط برای طرفین پرونده است." }, { status: 403 });
  }

  if (!consumeRateLimit(`complaint-msg:${session.id}`, 30, 3_600_000)) {
    return NextResponse.json(
      { ok: false, error: "سقف ارسال در ساعت پر شده است؛ کمی بعد تلاش کنید." },
      { status: 429 },
    );
  }

  const settings = await loadPlatformSettings();

  let body: { attachmentUrl?: string; caption?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const attachmentUrl = String(body.attachmentUrl ?? "");
  if (!attachmentUrl.startsWith("data:image/")) {
    return NextResponse.json({ ok: false, error: "پیوست باید تصویر فشرده‌شده باشد." }, { status: 422 });
  }
  /* سقف ۲۰۰KB سرور هم کنترل می‌کند — کامپرسور مشترک از قبل فشرده است */
  const sizeBytes = Math.round((attachmentUrl.length - attachmentUrl.indexOf(",") - 1) * 0.75);
  if (sizeBytes > 200 * 1024) {
    return NextResponse.json({ ok: false, error: "حجم تصویر باید زیر ۲۰۰ کیلوبایت باشد." }, { status: 422 });
  }

  /* سقف تعداد پیوست هر پرونده */
  const attachmentsCount = await db.complaintMessage.count({
    where: { complaintId: id, attachmentUrl: { not: null } },
  });
  if (attachmentsCount >= settings.complaints.attachmentMaxCount) {
    return NextResponse.json(
      { ok: false, error: `حداکثر ${settings.complaints.attachmentMaxCount.toLocaleString("fa-IR")} پیوست برای هر پرونده مجاز است.` },
      { status: 409 },
    );
  }

  const caption = String(body.caption ?? "").trim().slice(0, settings.complaints.messageMaxLength);
  const message = await db.complaintMessage.create({
    data: {
      complaintId: id,
      senderUserId: session.id,
      senderRole: session.role.toUpperCase(),
      body: caption || "پیوست تصویر",
      attachmentUrl,
      isInternal: false,
    },
  });

  if (complaint.firstResponseAt == null) {
    await db.objection.update({ where: { id }, data: { firstResponseAt: new Date() } });
  }

  await auditComplaintAction("COMPLAINT_MESSAGE_ADDED", { id: session.id, name: session.displayName, role: session.role }, id, {
    attachment: true,
    sizeBytes,
  });

  return NextResponse.json({ ok: true, messageId: message.id }, { status: 201 });
}
