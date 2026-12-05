import { NextResponse } from "next/server";
import { PAYMENT_KIND_FA, PAYMENT_STATUS_BADGE_CLASS, PAYMENT_STATUS_FA } from "@shared/order-core";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { getSessionUser } from "@/server/session";

/**
 * GET /api/payments/intents/[id] — جزئیات نیت پرداخت (بیلد 017).
 * فقط مالک مشتری یا ادمین — برای صفحه تأیید شبیه‌سازی سندباکس و «رسید پرداخت».
 * ⚠️ هیچ داده تماسی در پاسخ نیست (قانون ضد لو دادن).
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;

  const session = await getSessionUser();
  const guard = await requireAdmin("orders.view");
  const isAdmin = guard.ok;
  if (!session && !isAdmin) {
    return NextResponse.json({ ok: false, error: "برای مشاهده رسید پرداخت باید وارد شوید." }, { status: 401 });
  }

  const intent = await db.paymentIntent.findUnique({
    where: { id },
    include: {
      order: { select: { id: true, orderNumber: true, tradeCode: true, escrowStatus: true } },
      customer: { select: { displayName: true } },
    },
  });
  if (!intent) {
    return NextResponse.json({ ok: false, error: "تراکنش یافت نشد." }, { status: 404 });
  }
  if (!isAdmin && intent.customerId !== session?.id) {
    return NextResponse.json({ ok: false, error: "این رسید متعلق به حساب شما نیست." }, { status: 403 });
  }

  const statusKey = (PAYMENT_STATUS_FA as Record<string, string>)[intent.status] ? intent.status : "INITIATED";
  return NextResponse.json({
    ok: true,
    intent: {
      id: intent.id,
      orderId: intent.orderId,
      orderNumber: intent.order.orderNumber,
      amount: intent.amount,
      kind: intent.kind,
      kindLabel: PAYMENT_KIND_FA[intent.kind as keyof typeof PAYMENT_KIND_FA] ?? intent.kind,
      status: intent.status,
      statusLabel: PAYMENT_STATUS_FA[statusKey as keyof typeof PAYMENT_STATUS_FA] ?? intent.status,
      badgeClass: PAYMENT_STATUS_BADGE_CLASS[statusKey as keyof typeof PAYMENT_STATUS_BADGE_CLASS] ?? "",
      gateway: intent.gateway,
      refId: intent.refId,
      cardMask: intent.cardMask,
      createdAt: intent.createdAt.toISOString(),
      capturedAt: intent.capturedAt?.toISOString() ?? null,
      expiresAt: intent.expiresAt.toISOString(),
      customerName: intent.customer.displayName,
      escrowStatus: intent.order.escrowStatus,
    },
  });
}
