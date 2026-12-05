import { NextResponse } from "next/server";
import { getTradeLabel } from "@shared/trades";
import { db } from "@/lib/db";
import { toJalaliDateString } from "@/server/warranty-date";

/**
 * GET /api/warranty/[serial] — داده گواهی گارانتی (عمومی، بدون لاگین —
 * برای ارائه به مشتری/نماینده؛ بخش ۸.۲ دستور مالک).
 * ⚠️ در پاسخ هیچ شماره تماس یا آدرسی نیست — فقط نام‌ها، شغل، تاریخ و سریال.
 */
export async function GET(_request: Request, context: { params: Promise<{ serial: string }> }) {
  const { serial } = await context.params;

  const order = await db.order.findUnique({
    where: { warrantySerial: decodeURIComponent(serial) },
    include: {
      customer: { select: { displayName: true } },
      installer: {
        select: {
          displayName: true,
          installerProfile: { select: { fullName: true, affiliatedShopName: true, photoUrl: true } },
        },
      },
    },
  });

  if (!order || !order.warrantySerial || !order.warrantyMonths || !order.warrantyIssuedAt) {
    return NextResponse.json({ ok: false, error: "گواهی گارانتی یافت نشد — سریال را بررسی کنید." }, { status: 404 });
  }

  const issuedAt = order.warrantyIssuedAt;
  const expiresAt = new Date(issuedAt.getTime() + order.warrantyMonths * 30 * 86_400_000);

  return NextResponse.json({
    ok: true,
    certificate: {
      serial: order.warrantySerial,
      months: order.warrantyMonths,
      issuedAt: issuedAt.toISOString(),
      issuedAtJalali: toJalaliDateString(issuedAt),
      expiresAtJalali: toJalaliDateString(expiresAt),
      customerName: order.customer.displayName,
      installerName: order.installer?.installerProfile?.fullName ?? order.installer?.displayName ?? "—",
      affiliatedShopName: order.installer?.installerProfile?.affiliatedShopName ?? null,
      tradeCode: order.tradeCode,
      tradeLabel: getTradeLabel(order.tradeCode ?? ""),
      orderNumber: order.orderNumber,
      completedAt: order.completedAt?.toISOString() ?? null,
      footerMessage: "این گواهی صادر شده توسط نیروکار است و در صورت بروز مشکل، از پنل خود پیگیری کنید.",
    },
  });
}
