import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireProviderKind } from "@/server/provider-guard";
import { loadPlatformSettings } from "@/server/installer-view";
import { appendOrderEvent } from "@/server/orders";
import { notify } from "@/server/escrow";
import { vehicleExpiryWarning } from "@/server/vanetbar";

/**
 * POST /api/vanetbar/orders/[id]/status — گذار وضعیت سفر حمل (S3/S4).
 *
 * - IN_PROGRESS: فقط پس از آپلود حداقل عکس بارگیری (از تنظیمات
 *   escrow.photoRequirements.beforeMin) — عکس بارگیری پیش از شروع الزامی است.
 * - AWAITING_CUSTOMER_APPROVAL: فقط پس از آپلود حداقل عکس تخلیه
 *   (afterMin) — عکس تخلیه پیش از اتمام الزامی است.
 * - انقضای بیمه/معاینهٔ منقضی طبق تنظیمات پذیرش جدید را مسدود می‌کند
 *   (سفرهای جاری ادامه دارند — فقط سفارش جدید مسدود است).
 * گارانتی خدمات برای حمل غیرفعال است — هیچ گواهی گارانتی صادر نمی‌شود.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireProviderKind("TRANSPORT");
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  let body: { status?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const target = String(body.status ?? "").trim();
  if (!["IN_PROGRESS", "AWAITING_CUSTOMER_APPROVAL"].includes(target)) {
    return NextResponse.json({ ok: false, error: "وضعیت هدف نامعتبر است." }, { status: 400 });
  }

  const settings = await loadPlatformSettings();
  const order = await db.order.findUnique({
    where: { id },
    include: { customer: { select: { id: true, role: true, displayName: true } } },
  });
  if (!order || order.serviceKind !== "TRANSPORT") {
    return NextResponse.json({ ok: false, error: "سفارش حمل یافت نشد." }, { status: 404 });
  }
  if (order.installerId !== guard.userId) {
    return NextResponse.json({ ok: false, error: "این سفر متعلق به شما نیست." }, { status: 403 });
  }

  /* قفل مرحله‌ای — عکس بارگیری/تخلیه با تعداد حداقل از تنظیمات */
  const minBefore = settings.escrow.photoRequirements.beforeMin;
  const minAfter = settings.escrow.photoRequirements.afterMin;

  const beforeCount = order.photosBeforeJson ? (JSON.parse(order.photosBeforeJson) as unknown[]).length : 0;
  const afterCount = order.photosAfterJson ? (JSON.parse(order.photosAfterJson) as unknown[]).length : 0;

  if (target === "IN_PROGRESS") {
    if (order.status !== "INSTALLER_ACCEPTED" && order.status !== "PAID" && order.status !== "SCHEDULED") {
      return NextResponse.json({ ok: false, error: "شروع سفر در این مرحله ممکن نیست." }, { status: 409 });
    }
    if (beforeCount < minBefore) {
      return NextResponse.json(
        { ok: false, error: `قبل از شروع سفر، آپلود حداقل ${minBefore} عکس بارگیری الزامی است.` },
        { status: 400 },
      );
    }
  }

  if (target === "AWAITING_CUSTOMER_APPROVAL") {
    if (order.status !== "IN_PROGRESS") {
      return NextResponse.json({ ok: false, error: "اتمام سفر در این مرحله ممکن نیست — ابتدا سفر را شروع کنید." }, { status: 409 });
    }
    if (afterCount < minAfter) {
      return NextResponse.json(
        { ok: false, error: `قبل از اتمام سفر، آپلود حداقل ${minAfter} عکس تخلیه الزامی است.` },
        { status: 400 },
      );
    }
  }

  const previous = order.status;
  await db.order.update({
    where: { id: order.id },
    data: {
      status: target,
      ...(target === "IN_PROGRESS" && !order.scheduledAt ? { scheduledAt: new Date() } : {}),
    },
  });

  await appendOrderEvent({
    orderId: order.id,
    fromStatus: previous,
    toStatus: target,
    eventType: target === "IN_PROGRESS" ? "TRANSPORT_STARTED" : "TRANSPORT_UNLOADED",
    actorId: guard.userId,
    actorName: guard.displayName,
    actorRole: guard.role,
    note:
      target === "IN_PROGRESS"
        ? `بارگیری انجام شد — سفر با ${beforeCount} عکس بارگیری شروع شد`
        : `تخلیه انجام شد — در انتظار تأیید مشتری با ${afterCount} عکس تخلیه`,
    metadata: JSON.stringify({ photosBefore: beforeCount, photosAfter: afterCount }),
  });

  if (target === "AWAITING_CUSTOMER_APPROVAL") {
    await notify({
      userId: order.customerId,
      role: order.customer?.role ?? "customer",
      type: "TRANSPORT_COMPLETED",
      title: "تخلیه انجام شد — منتظر تأیید شما",
      body: `سفر حمل ${order.orderNumber} به پایان رسید — پس از تأیید شما، مبلغ امانی به کیف پول وانت بار آزاد می‌شود.`,
      relatedOrderId: order.id,
    });
  }

  const warning = vehicleExpiryWarning(
    await db.installerProfile
      .findUniqueOrThrow({ where: { userId: guard.userId }, select: { insuranceExpiryDate: true, inspectionExpiryDate: true } }),
    settings,
  );

  return NextResponse.json({
    ok: true,
    order: { id: order.id, status: target },
    expiryWarning: warning,
  });
}
