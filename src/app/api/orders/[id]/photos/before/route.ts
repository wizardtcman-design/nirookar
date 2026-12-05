import { NextResponse } from "next/server";
import { ORDER_PHOTOS_MAX, PHOTOS_BEFORE_REQUIRED_FA } from "@shared/order-core";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { loadPlatformSettings } from "@/server/installer-view";
import { appendOrderEvent } from "@/server/orders";
import { notify } from "@/server/escrow";
import { getSessionUser } from "@/server/session";

/** سقف حجم هر عکس dataURL — فشرده ۲۰۰KB → base64 حدود ۴۲۰هزار کاراکتر */
const MAX_PHOTO_DATAURL_CHARS = 420_000;

/**
 * POST /api/orders/[id]/photos/before — عکس‌های قبل از کار (بیلد 017 — بخش ۶.۱).
 * فقط نصاب صاحب سفارش، فقط وقتی escrowStatus = HELD و وضعیت SCHEDULED.
 * حداقل escrow.photoRequirements.beforeMin و حداکثر ۵ عکس — همه با فشرده‌ساز
 * مشترک ۲۰۰KB از قبل فشرده شده‌اند (کنترل حجم سمت سرور).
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
    return NextResponse.json({ ok: false, error: "عکس‌های قبل از کار فقط پس از پرداخت امانی مشتری قابل ثبت است." }, { status: 403 });
  }
  if (order.status !== "SCHEDULED" && order.status !== "INSTALLER_ACCEPTED") {
    return NextResponse.json({ ok: false, error: "این سفارش در مرحله ثبت عکس قبل از کار نیست." }, { status: 400 });
  }

  let body: { photos?: string[] };
  try {
    body = (await request.json()) as { photos?: string[] };
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const settings = await loadPlatformSettings();
  const minPhotos = Math.max(1, settings.escrow.photoRequirements.beforeMin);
  const photos = (Array.isArray(body.photos) ? body.photos : [])
    .map((photo) => String(photo ?? ""))
    .filter((photo) => photo.startsWith("data:image/") && photo.length <= MAX_PHOTO_DATAURL_CHARS);

  if (photos.length < minPhotos) {
    return NextResponse.json(
      { ok: false, error: `حداقل ${minPhotos.toLocaleString("fa-IR")} عکس قبل از کار الزامی است (طبق تنظیمات پلتفرم).` },
      { status: 422 },
    );
  }
  if (photos.length > ORDER_PHOTOS_MAX) {
    return NextResponse.json({ ok: false, error: `حداکثر ${ORDER_PHOTOS_MAX.toLocaleString("fa-IR")} عکس مجاز است.` }, { status: 422 });
  }

  await db.order.update({
    where: { id: order.id },
    data: {
      photosBeforeJson: JSON.stringify(photos),
      photosBeforeUploadedAt: new Date(),
    },
  });

  await appendOrderEvent({
    orderId: order.id,
    fromStatus: order.status,
    toStatus: order.status,
    eventType: "PHOTOS_BEFORE_UPLOADED",
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    metadata: JSON.stringify({ count: photos.length }),
  });

  await notify({
    userId: order.customer.id,
    role: order.customer.role,
    type: "PHOTOS_BEFORE_UPLOADED",
    title: "عکس‌های قبل از کار ثبت شد",
    body: `نصاب سفارش ${order.orderNumber} ${photos.length.toLocaleString("fa-IR")} عکس قبل از شروع کار بارگذاری کرد.`,
    relatedOrderId: order.id,
  });

  await writeAudit({
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    action: "ORDER_PHOTOS_BEFORE",
    entityType: "Order",
    entityId: order.id,
    details: { orderNumber: order.orderNumber, count: photos.length },
  });

  return NextResponse.json({ ok: true, count: photos.length });
}

/** پیام خطای استاندارد برای ۴۲۲ — صادقانه و با ارجاع به تنظیمات */
export const BEFORE_REQUIRED_MESSAGE = PHOTOS_BEFORE_REQUIRED_FA;
