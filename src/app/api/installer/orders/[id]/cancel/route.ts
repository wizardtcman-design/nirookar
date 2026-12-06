import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { loadPlatformSettings } from "@/server/installer-view";
import { appendOrderEvent } from "@/server/orders";
import { settleInstallerCancellation } from "@/server/escrow";
import { getSessionUser } from "@/server/session";
import { forbidTransportOnInstallerRoutes } from "@/server/provider-guard";

/**
 * POST /api/installer/orders/[id]/cancel — لغو سفارش توسط نصاب (بخش ۱۰.۲).
 * همیشه بازگشت کامل مبلغ امانی به مشتری؛ شمارش لغوهای ۳۰ روز برای جریمه
 * بیلد 020 در Audit Log ثبت می‌شود (آستانه از تنظیمات).
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "installer") {
    return NextResponse.json({ ok: false, error: "لغو سفارش فقط با حساب نصاب ممکن است." }, { status: 403 });
  }
  /* بیلد 026 — وانت بار پنل مستقل خودش را دارد (بیلد 027) */
  const transportBlock = await forbidTransportOnInstallerRoutes(session);
  if (transportBlock) return transportBlock;


  const { id } = await context.params;

  let body: { reason?: string };
  try {
    body = (await request.json()) as { reason?: string };
  } catch {
    body = {};
  }
  const reason = String(body.reason ?? "").trim().slice(0, 300) || "لغو توسط نصاب";

  const order = await db.order.findUnique({ where: { id } });
  if (!order || order.installerId !== session.id) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد یا متعلق به شما نیست." }, { status: 404 });
  }
  if (["COMPLETED", "CANCELLED"].includes(order.status)) {
    return NextResponse.json({ ok: false, error: "سفارش نهایی شده و قابل لغو نیست." }, { status: 400 });
  }
  if (order.status === "IN_PROGRESS") {
    return NextResponse.json({ ok: false, error: "لغو در حین کار ممکن نیست — با پشتیبانی تماس بگیرید." }, { status: 400 });
  }

  const settings = await loadPlatformSettings();

  await db.order.update({
    where: { id: order.id },
    data: { status: "CANCELLED", cancelReason: reason, cancelBy: "installer" },
  });

  await appendOrderEvent({
    orderId: order.id,
    fromStatus: order.status,
    toStatus: "CANCELLED",
    eventType: "CANCELLED_BY_INSTALLER",
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    note: `دلیل: ${reason}`,
  });

  await settleInstallerCancellation(
    {
      id: order.id,
      orderNumber: order.orderNumber,
      customerId: order.customerId,
      installerId: order.installerId,
      escrowStatus: order.escrowStatus,
      status: order.status,
      createdAt: order.createdAt,
    },
    { id: session.id, name: session.displayName, role: session.role },
    settings,
  );

  return NextResponse.json({ ok: true, status: "CANCELLED" });
}
