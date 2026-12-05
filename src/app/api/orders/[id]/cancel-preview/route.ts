import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { loadPlatformSettings } from "@/server/installer-view";
import { buildCancelPreview } from "@/server/escrow";
import { getSessionUser } from "@/server/session";

/**
 * GET /api/orders/[id]/cancel-preview — پیش‌نمایش شفاف تسویه لغو (بخش ۱۰.۳).
 * مشتری قبل از تأیید لغو، دقیقاً می‌بیند چه مبلغی برمی‌گردد و چه مبلغی
 * بین پلتفرم و نصاب تقسیم می‌شود — نه مبهم.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "این بخش فقط برای حساب مشتری فعال است." }, { status: 403 });
  }

  const { id } = await context.params;

  const order = await db.order.findUnique({
    where: { id },
    select: { id: true, customerId: true, status: true, escrowStatus: true, pricingMethod: true, orderNumber: true },
  });
  if (!order || order.customerId !== session.id) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد." }, { status: 404 });
  }

  const settings = await loadPlatformSettings();
  const preview = await buildCancelPreview(order, settings);
  return NextResponse.json({ ok: true, preview, canCancelNow: ["AWAITING_INSTALLER", "INSTALLER_ACCEPTED", "SCHEDULED"].includes(order.status) });
}
