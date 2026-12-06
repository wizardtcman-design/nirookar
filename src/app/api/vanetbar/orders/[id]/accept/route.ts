import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireProviderKind } from "@/server/provider-guard";
import { loadPlatformSettings } from "@/server/installer-view";
import { appendOrderEvent } from "@/server/orders";
import { notify } from "@/server/escrow";
import { parseServiceAreas } from "@/server/vanetbar";

/**
 * POST /api/vanetbar/orders/[id]/accept — پذیرش مستقیم سفارش حمل (S3).
 * برای سفارش‌های CALCULATOR با مبلغ قطعی: وانت بار سفارش را می‌پذیرد و
 * مشتری برای پرداخت امانی راهنمایی می‌شود. برای سفارش PROPOSAL باید از
 * مسیر پیشنهاد استفاده شود.
 * پذیرش در تراکنش؛ سایر پیشنهادهای فعال خودکار رد نمی‌شوند (فقط پس از پذیرش
 * مشتری از مسیر proposals/accept رد می‌شوند — همان زیرساخت بیلد 016).
 */
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireProviderKind("TRANSPORT");
  if (!guard.ok) return guard.response;

  const settings = await loadPlatformSettings();
  const { id } = await context.params;

  const profile = await db.installerProfile.findUnique({
    where: { userId: guard.userId },
    select: {
      status: true,
      serviceAreas: true,
      vehicleVerified: true,
      insuranceExpiryDate: true,
      inspectionExpiryDate: true,
    },
  });
  if (!profile) return NextResponse.json({ ok: false, error: "پروندهٔ وانت بار یافت نشد." }, { status: 404 });

  const order = await db.order.findUnique({
    where: { id },
    include: { customer: { select: { id: true, role: true } } },
  });
  if (!order || order.serviceKind !== "TRANSPORT") {
    return NextResponse.json({ ok: false, error: "سفارش حمل یافت نشد." }, { status: 404 });
  }
  if (order.status !== "AWAITING_INSTALLER") {
    return NextResponse.json({ ok: false, error: "این سفارش دیگر قابل پذیرش نیست." }, { status: 409 });
  }
  if (order.pricingMethod !== "CALCULATOR" || order.estimatedAmount == null) {
    return NextResponse.json(
      { ok: false, error: "پذیرش مستقیم فقط برای سفارش‌های با کرایهٔ محاسبه‌شده است — برای این سفارش پیشنهاد ثبت کنید." },
      { status: 409 },
    );
  }

  /* eligibility — همان قواعد پیشنهاد */
  if (profile.status !== "ACTIVE") {
    return NextResponse.json({ ok: false, error: "حساب شما فعال نیست." }, { status: 403 });
  }
  if (settings.vanetbar.requireVehicleVerification && !profile.vehicleVerified) {
    return NextResponse.json({ ok: false, error: "پروفایل نقلیهٔ شما در انتظار تأیید است." }, { status: 403 });
  }
  const now = Date.now();
  if (
    settings.vanetbar.insuranceExpiryBlocksOrders &&
    ((profile.insuranceExpiryDate && profile.insuranceExpiryDate.getTime() < now) ||
      (profile.inspectionExpiryDate && profile.inspectionExpiryDate.getTime() < now))
  ) {
    return NextResponse.json({ ok: false, error: "بیمه یا معاینهٔ فنی منقضی شده — پذیرش سفارش جدید مسدود است." }, { status: 403 });
  }
  const myAreas = parseServiceAreas(profile.serviceAreas);
  let payload: { originArea?: string } = {};
  try {
    payload = JSON.parse(order.transportPayload ?? "{}") as { originArea?: string };
  } catch {
    payload = {};
  }
  if (!payload.originArea || !myAreas.includes(payload.originArea)) {
    return NextResponse.json({ ok: false, error: "محلهٔ مبدأ این سفارش در محدودهٔ کاری شما نیست." }, { status: 403 });
  }

  /* پذیرش در تراکنش — قفل منطقی فقط اگر هنوز بدون وانت بار */
  const claimed = await db.$transaction(async (tx) => {
    const result = await tx.order.updateMany({
      where: { id: order.id, status: "AWAITING_INSTALLER", installerId: null },
      data: {
        installerId: guard.userId,
        status: "INSTALLER_ACCEPTED",
        acceptedAt: new Date(),
      },
    });
    /* پیشنهادهای فعال دیگر این سفارش پس از پذیرش مستقیم بسته می‌شوند */
    await tx.priceProposal.updateMany({
      where: { orderId: order.id, status: "PENDING" },
      data: { status: "REJECTED", decidedAt: new Date() },
    });
    return result.count > 0;
  });

  if (!claimed) {
    return NextResponse.json({ ok: false, error: "این سفارش هم‌اکنون توسط وانت بار دیگری پذیرفته شد." }, { status: 409 });
  }

  await appendOrderEvent({
    orderId: order.id,
    fromStatus: "AWAITING_INSTALLER",
    toStatus: "INSTALLER_ACCEPTED",
    eventType: "INSTALLER_ACCEPTED",
    actorId: guard.userId,
    actorName: guard.displayName,
    actorRole: guard.role,
    note: "وانت بار سفارش حمل را با کرایهٔ محاسبه‌شده پذیرفت — در انتظار پرداخت امانی مشتری",
    metadata: JSON.stringify({ transport: true, estimatedAmount: order.estimatedAmount }),
  });

  await notify({
    userId: order.customerId,
    role: order.customer?.role ?? "customer",
    type: "TRANSPORT_ACCEPTED",
    title: "وانت بار سفارش شما را پذیرفت",
    body: `برای سفارش حمل ${order.orderNumber} مبلغ کرایه ${order.estimatedAmount?.toLocaleString("fa-IR") ?? "—"} تومان است — پس از پرداخت امانی، شماره و نشانی وانت بار باز می‌شود.`,
    relatedOrderId: order.id,
  });

  return NextResponse.json({
    ok: true,
    order: { id: order.id, status: "INSTALLER_ACCEPTED" },
    message: "سفارش پذیرفته شد — پس از پرداخت امانی مشتری، شماره و نشانی باز می‌شود.",
  });
}
