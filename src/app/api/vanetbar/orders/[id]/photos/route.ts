import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireProviderKind } from "@/server/provider-guard";
import { loadPlatformSettings } from "@/server/installer-view";
import { appendOrderEvent } from "@/server/orders";
import { notify } from "@/server/escrow";

/**
 * POST /api/vanetbar/orders/[id]/photos — عکس بارگیری/تخلیه (S3).
 *
 * - phase=BEFORE: عکس بارگیری — پیش از شروع سفر (حداقل از تنظیمات
 *   escrow.photoRequirements.beforeMin؛ سقف vanetbar.maxPhotos)
 * - phase=AFTER: عکس تخلیه — پیش از اتمام (afterMin)
 * عکس‌ها فشرده‌شده (dataURL زیر سقف vanetbar.photoMaxKb) و در همان فیلدهای
 * photosBeforeJson/photosAfterJson سفارش ذخیره می‌شوند — بدون جدول موازی.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireProviderKind("TRANSPORT");
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  let body: { phase?: string; photos?: string[] };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const phase = body.phase === "AFTER" ? "AFTER" : body.phase === "BEFORE" ? "BEFORE" : null;
  if (!phase) {
    return NextResponse.json({ ok: false, error: "فاز عکس‌ها باید BEFORE (بارگیری) یا AFTER (تخلیه) باشد." }, { status: 400 });
  }

  const settings = await loadPlatformSettings();
  const maxChars = settings.vanetbar.photoMaxKb * 1024 * 1.4;
  const maxCount = settings.vanetbar.maxPhotos;

  const incoming = Array.isArray(body.photos) ? body.photos : [];
  if (incoming.length === 0) {
    return NextResponse.json({ ok: false, error: "هیچ عکسی ارسال نشده است." }, { status: 400 });
  }
  for (const photo of incoming) {
    if (typeof photo !== "string" || !photo.startsWith("data:image/")) {
      return NextResponse.json({ ok: false, error: "عکس نامعتبر است." }, { status: 400 });
    }
    if (photo.length > maxChars) {
      return NextResponse.json(
        { ok: false, error: `هر عکس باید فشرده‌شده و زیر ${settings.vanetbar.photoMaxKb} کیلوبایت باشد.` },
        { status: 400 },
      );
    }
  }

  const order = await db.order.findUnique({
    where: { id },
    include: { customer: { select: { id: true, role: true } } },
  });
  if (!order || order.serviceKind !== "TRANSPORT") {
    return NextResponse.json({ ok: false, error: "سفارش حمل یافت نشد." }, { status: 404 });
  }
  if (order.installerId !== guard.userId) {
    return NextResponse.json({ ok: false, error: "این سفر متعلق به شما نیست." }, { status: 403 });
  }
  if (phase === "BEFORE" && !["INSTALLER_ACCEPTED", "PAID", "SCHEDULED"].includes(order.status)) {
    return NextResponse.json({ ok: false, error: "عکس بارگیری فقط پیش از شروع سفر قابل آپلود است." }, { status: 409 });
  }
  if (phase === "AFTER" && order.status !== "IN_PROGRESS") {
    return NextResponse.json({ ok: false, error: "عکس تخلیه فقط در جریانِ سفر قابل آپلود است." }, { status: 409 });
  }

  const existing = phase === "BEFORE"
    ? (order.photosBeforeJson ? (JSON.parse(order.photosBeforeJson) as string[]) : [])
    : (order.photosAfterJson ? (JSON.parse(order.photosAfterJson) as string[]) : []);

  const merged = [...existing, ...incoming].slice(0, maxCount);

  await db.order.update({
    where: { id: order.id },
    data: {
      ...(phase === "BEFORE"
        ? { photosBeforeJson: JSON.stringify(merged), photosBeforeUploadedAt: new Date() }
        : { photosAfterJson: JSON.stringify(merged), photosAfterUploadedAt: new Date() }),
    },
  });

  await appendOrderEvent({
    orderId: order.id,
    fromStatus: order.status,
    toStatus: order.status,
    eventType: phase === "BEFORE" ? "PHOTOS_BEFORE_UPLOADED" : "PHOTOS_AFTER_UPLOADED",
    actorId: guard.userId,
    actorName: guard.displayName,
    actorRole: guard.role,
    note: phase === "BEFORE" ? `عکس بارگیری آپلود شد (${merged.length} عکس)` : `عکس تخلیه آپلود شد (${merged.length} عکس)`,
    metadata: JSON.stringify({ phase, count: merged.length }),
  });

  await notify({
    userId: order.customerId,
    role: order.customer?.role ?? "customer",
    type: phase === "BEFORE" ? "TRANSPORT_LOADING_PHOTOS" : "TRANSPORT_UNLOADING_PHOTOS",
    title: phase === "BEFORE" ? "عکس بارگیری ثبت شد" : "عکس تخلیه ثبت شد",
    body:
      phase === "BEFORE"
        ? `وانت بار برای سفارش ${order.orderNumber} ${merged.length} عکس بارگیری بارگذاری کرد.`
        : `وانت بار برای سفارش ${order.orderNumber} ${merged.length} عکس تخلیه بارگذاری کرد.`,
    relatedOrderId: order.id,
  });

  const minRequired = phase === "BEFORE" ? settings.escrow.photoRequirements.beforeMin : settings.escrow.photoRequirements.afterMin;

  return NextResponse.json({
    ok: true,
    count: merged.length,
    minRequired,
    ready: merged.length >= minRequired,
  });
}
