import { NextResponse } from "next/server";
import { ORDER_PHOTOS_MAX } from "@shared/order-core";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { loadPlatformSettings } from "@/server/installer-view";
import { appendOrderEvent } from "@/server/orders";
import { notify } from "@/server/escrow";
import { getSessionUser } from "@/server/session";

const MAX_PHOTO_DATAURL_CHARS = 420_000;

/**
 * POST /api/orders/[id]/photos/after — عکس‌های پایان کار + یادداشت تکمیلی
 * (بیلد 017 — بخش ۶.۲). قانون سخت: بدون حداقل عکس after، انتقال به
 * AWAITING_CUSTOMER_APPROVAL از مسیر status رد می‌شود (۴۲۲).
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "installer") {
    return NextResponse.json({ ok: false, error: "ثبت عکس فقط برای حساب نصاب فعال است." }, { status: 403 });
  }

  const { id } = await context.params;

  const order = await db.order.findUnique({
    where: { id },
    include: { customer: { select: { id: true, role: true } } },
  });
  if (!order || order.installerId !== session.id) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد یا متعلق به شما نیست." }, { status: 404 });
  }
  if (order.escrowStatus !== "HELD") {
    return NextResponse.json({ ok: false, error: "عکس‌های پایان کار فقط برای سفارش در حساب امانی معتبر است." }, { status: 403 });
  }
  if (order.status !== "IN_PROGRESS") {
    return NextResponse.json({ ok: false, error: "ثبت عکس پایان کار فقط در وضعیت «در حال انجام» ممکن است." }, { status: 400 });
  }

  let body: { photos?: string[]; note?: string };
  try {
    body = (await request.json()) as { photos?: string[]; note?: string };
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const settings = await loadPlatformSettings();
  const minPhotos = Math.max(1, settings.escrow.photoRequirements.afterMin);
  const photos = (Array.isArray(body.photos) ? body.photos : [])
    .map((photo) => String(photo ?? ""))
    .filter((photo) => photo.startsWith("data:image/") && photo.length <= MAX_PHOTO_DATAURL_CHARS);
  const note = String(body.note ?? "").trim().slice(0, 500);

  if (photos.length < minPhotos) {
    return NextResponse.json(
      { ok: false, error: `حداقل ${minPhotos.toLocaleString("fa-IR")} عکس پایان کار الزامی است (طبق تنظیمات پلتفرم).` },
      { status: 422 },
    );
  }
  if (photos.length > ORDER_PHOTOS_MAX) {
    return NextResponse.json({ ok: false, error: `حداکثر ${ORDER_PHOTOS_MAX.toLocaleString("fa-IR")} عکس مجاز است.` }, { status: 422 });
  }

  await db.order.update({
    where: { id: order.id },
    data: {
      photosAfterJson: JSON.stringify(photos),
      photosAfterUploadedAt: new Date(),
    },
  });

  await appendOrderEvent({
    orderId: order.id,
    fromStatus: order.status,
    toStatus: order.status,
    eventType: "PHOTOS_AFTER_UPLOADED",
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    note: note || null,
    metadata: JSON.stringify({ count: photos.length, note }),
  });

  await notify({
    userId: order.customer.id,
    role: order.customer.role,
    type: "PHOTOS_AFTER_UPLOADED",
    title: "عکس‌های پایان کار ثبت شد",
    body: `نصاب سفارش ${order.orderNumber} عکس‌های پایان کار را بارگذاری کرد — نتیجه را تأیید کنید.`,
    relatedOrderId: order.id,
  });

  await writeAudit({
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    action: "ORDER_PHOTOS_AFTER",
    entityType: "Order",
    entityId: order.id,
    details: { orderNumber: order.orderNumber, count: photos.length },
  });

  return NextResponse.json({ ok: true, count: photos.length });
}
