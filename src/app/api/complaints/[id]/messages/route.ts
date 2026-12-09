import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser, isAdminRole } from "@/server/session";
import { consumeRateLimit } from "@/server/rate-limit";
import { notify } from "@/server/escrow";
import { loadPlatformSettings } from "@/server/installer-view";
import { auditComplaintAction } from "@/server/complaints";

/**
 * POST /api/complaints/[id]/messages — پیام گفتگوی پرونده (بیلد 025).
 * فقط طرفین سفارش و ادمین؛ پیام فقط-افزودنی (ویرایش/حذف ممنوع)؛ سقف نرخ
 * ۳۰ پیام در ساعت؛ طول از تنظیمات. isInternal فقط برای ادمین.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای ارسال پیام باید وارد شوید." }, { status: 401 });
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
    return NextResponse.json({ ok: false, error: "ارسال پیام فقط برای طرفین پرونده است." }, { status: 403 });
  }

  /* سقف نرخ — ۳۰ پیام در ساعت */
  if (!consumeRateLimit(`complaint-msg:${session.id}`, 30, 3_600_000)) {
    return NextResponse.json(
      { ok: false, error: "سقف ارسال پیام در ساعت پر شده است؛ کمی بعد تلاش کنید." },
      { status: 429 },
    );
  }

  const settings = await loadPlatformSettings();
  if (!settings.complaints.enabled && !admin) {
    return NextResponse.json({ ok: false, error: "سامانه شکایات در حال حاضر غیرفعال است." }, { status: 403 });
  }

  let body: { body?: string; isInternal?: boolean };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const messageBody = String(body.body ?? "").trim().slice(0, settings.complaints.messageMaxLength);
  if (messageBody.length < 1) {
    return NextResponse.json({ ok: false, error: "متن پیام را وارد کنید." }, { status: 422 });
  }

  /* یادداشت داخلی فقط ادمین */
  const isInternal = admin && Boolean(body.isInternal);

  const message = await db.complaintMessage.create({
    data: {
      complaintId: id,
      senderUserId: session.id,
      senderRole: admin ? session.role : session.role.toUpperCase(),
      body: messageBody,
      isInternal,
    },
  });

  /* اولین پاسخ — مبنای SLA پاسخ */
  const update: Record<string, unknown> = {};
  if (!isInternal && complaint.firstResponseAt == null) {
    update.firstResponseAt = new Date();
  }
  /* یادداشت ادمین پرونده را به UNDER_REVIEW می‌برد (اگر OPEN باشد) */
  if (admin && complaint.status === "OPEN") {
    update.status = "UNDER_REVIEW";
  }
  if (Object.keys(update).length > 0) {
    await db.objection.update({ where: { id }, data: update });
  }

  await auditComplaintAction("COMPLAINT_MESSAGE_ADDED", { id: session.id, name: session.displayName, role: session.role }, id, {
    isInternal,
    length: messageBody.length,
  });

  /* اعلان به طرفین — یادداشت داخلی فقط ادمین‌ها را مطلع می‌کند */
  if (!isInternal && order) {
    const recipients = new Set<string>();
    if (order.customerId) recipients.add(order.customerId);
    if (order.installerId) recipients.add(order.installerId);
    if (order.shopId) recipients.add(order.shopId);
    if (complaint.openedByUserId) recipients.add(complaint.openedByUserId);
    recipients.delete(session.id);
    for (const userId of recipients) {
      const user = await db.user.findUnique({ where: { id: userId }, select: { role: true } });
      await notify({
        userId,
        role: user?.role ?? "customer",
        type: "COMPLAINT_MESSAGE_ADDED",
        title: "پیام جدید در پرونده شکایت",
        body: `پیام جدیدی در پرونده سفارش ${order.orderNumber} ثبت شد.`,
        relatedOrderId: complaint.orderId,
      });
    }
  }

  return NextResponse.json({ ok: true, messageId: message.id }, { status: 201 });
}
