import { NextResponse } from "next/server";
import { PHOTOS_AFTER_REQUIRED_FA, PHOTOS_BEFORE_REQUIRED_FA } from "@shared/order-core";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { loadPlatformSettings } from "@/server/installer-view";
import { appendOrderEvent } from "@/server/orders";
import { notify } from "@/server/escrow";
import { getSessionUser } from "@/server/session";
import { forbidTransportOnInstallerRoutes } from "@/server/provider-guard";

/**
 * POST /api/installer/orders/[id]/status — تغییر وضعیت سفارش توسط نصاب
 * (بیلد 017 — بخش ۶ و ۷).
 *
 * actions:
 *  - "start": SCHEDULED → IN_PROGRESS — فقط با حداقل عکس قبل از کار (۴۲۲ بدون آن)
 *    و فقط وقتی escrowStatus = HELD (۴۰۳ بدون پرداخت — قانون بخش ۱۶).
 *  - "finish": IN_PROGRESS → AWAITING_CUSTOMER_APPROVAL — فقط با حداقل عکس پایان
 *    کار (۴۲۲)؛ مهلت تأیید خودکار از escrow.approvalWindowHours تنظیم می‌شود.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "installer") {
    return NextResponse.json({ ok: false, error: "این عملیات فقط با حساب نصاب ممکن است." }, { status: 403 });
  }
  /* بیلد 026 — وانت بار پنل مستقل خودش را دارد (بیلد 027) */
  const transportBlock = await forbidTransportOnInstallerRoutes(session);
  if (transportBlock) return transportBlock;


  const { id } = await context.params;

  let body: { action?: string; note?: string };
  try {
    body = (await request.json()) as { action?: string; note?: string };
  } catch {
    body = {};
  }
  const action = String(body.action ?? "").trim();

  const order = await db.order.findUnique({
    where: { id },
    include: { customer: { select: { id: true, role: true } } },
  });
  if (!order || order.installerId !== session.id) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد یا متعلق به شما نیست." }, { status: 404 });
  }

  const settings = await loadPlatformSettings();

  if (action === "start") {
    if (order.status !== "SCHEDULED" && order.status !== "INSTALLER_ACCEPTED") {
      return NextResponse.json({ ok: false, error: "شروع کار فقط در وضعیت زمان‌بندی‌شده ممکن است." }, { status: 400 });
    }
    if (order.escrowStatus !== "HELD") {
      // بخش ۱۶ دستور مالک — بدون پرداخت امانی، هیچ مسیری به عکس/شروع کار باز نمی‌شود
      return NextResponse.json(
        { ok: false, error: "مشتری هنوز پرداخت امانی را انجام نداده است — آدرس و شروع کار پس از پرداخت باز می‌شود." },
        { status: 403 },
      );
    }
    const beforePhotos = (() => {
      try {
        const parsed: unknown = order.photosBeforeJson ? JSON.parse(order.photosBeforeJson) : [];
        return Array.isArray(parsed) ? parsed.length : 0;
      } catch {
        return 0;
      }
    })();
    if (beforePhotos < Math.max(1, settings.escrow.photoRequirements.beforeMin)) {
      return NextResponse.json({ ok: false, error: PHOTOS_BEFORE_REQUIRED_FA }, { status: 422 });
    }

    const updated = await db.order.update({
      where: { id: order.id },
      data: { status: "IN_PROGRESS" },
    });

    await appendOrderEvent({
      orderId: order.id,
      fromStatus: order.status,
      toStatus: "IN_PROGRESS",
      eventType: "IN_PROGRESS_STARTED",
      actorId: session.id,
      actorName: session.displayName,
      actorRole: session.role,
    });

    await notify({
      userId: order.customer.id,
      role: order.customer.role,
      type: "PHOTOS_BEFORE_UPLOADED",
      title: "کار شروع شد",
      body: `نصاب کار سفارش ${order.orderNumber} را آغاز کرد — عکس‌های قبل از کار در جزئیات سفارش ثبت شده است.`,
      relatedOrderId: order.id,
    });

    await writeAudit({
      actorId: session.id,
      actorName: session.displayName,
      actorRole: session.role,
      action: "ORDER_STARTED",
      entityType: "Order",
      entityId: order.id,
      details: { orderNumber: order.orderNumber },
    });

    return NextResponse.json({ ok: true, status: updated.status });
  }

  if (action === "finish") {
    if (order.status !== "IN_PROGRESS") {
      return NextResponse.json({ ok: false, error: "پایان کار فقط در وضعیت «در حال انجام» ممکن است." }, { status: 400 });
    }
    const afterPhotos = (() => {
      try {
        const parsed: unknown = order.photosAfterJson ? JSON.parse(order.photosAfterJson) : [];
        return Array.isArray(parsed) ? parsed.length : 0;
      } catch {
        return 0;
      }
    })();
    if (afterPhotos < Math.max(1, settings.escrow.photoRequirements.afterMin)) {
      return NextResponse.json({ ok: false, error: PHOTOS_AFTER_REQUIRED_FA }, { status: 422 });
    }

    const deadline = new Date(Date.now() + settings.escrow.approvalWindowHours * 3_600_000);
    const updated = await db.order.update({
      where: { id: order.id },
      data: { status: "AWAITING_CUSTOMER_APPROVAL", customerApprovalDeadline: deadline },
    });

    await appendOrderEvent({
      orderId: order.id,
      fromStatus: order.status,
      toStatus: "AWAITING_CUSTOMER_APPROVAL",
      eventType: "STATUS_CHANGED",
      actorId: session.id,
      actorName: session.displayName,
      actorRole: session.role,
      note: `مهلت تأیید مشتری: ${settings.escrow.approvalWindowHours.toLocaleString("fa-IR")} ساعت از تنظیمات پلتفرم`,
      metadata: JSON.stringify({ approvalDeadline: deadline.toISOString(), approvalWindowHours: settings.escrow.approvalWindowHours }),
    });

    await notify({
      userId: order.customer.id,
      role: order.customer.role,
      type: "PHOTOS_AFTER_UPLOADED",
      title: "کار تمام شد — لطفاً تأیید کنید",
      body: `نصاب کار سفارش ${order.orderNumber} را تمام کرد. تا ${settings.escrow.approvalWindowHours.toLocaleString("fa-IR")} ساعت فرصت تأیید دارید؛ پس از آن به‌صورت خودکار تأیید و تسویه می‌شود.`,
      relatedOrderId: order.id,
    });

    await writeAudit({
      actorId: session.id,
      actorName: session.displayName,
      actorRole: session.role,
      action: "ORDER_FINISHED",
      entityType: "Order",
      entityId: order.id,
      details: { orderNumber: order.orderNumber, approvalDeadline: deadline.toISOString() },
    });

    return NextResponse.json({ ok: true, status: updated.status, approvalDeadline: deadline.toISOString() });
  }

  return NextResponse.json({ ok: false, error: "عملیات نامعتبر است — start یا finish." }, { status: 400 });
}
