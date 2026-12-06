import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import { loadPlatformSettings } from "@/server/installer-view";
import { ratingDisabledReasonFa, isRatingWithinSubmitWindow } from "@shared/rating";

/**
 * GET /api/ratings/me/pending — سفارش‌های COMPLETED تسویه‌شده‌ای که مشتری
 * هنوز برایشان امتیاز ثبت نکرده (بیلد 025). داخل پنجره ثبت = قابل امتیاز؛
 * خارج پنجره با پیام روشن — بدون داده ساختگی.
 */
export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای دیدن سفارش‌های در انتظار امتیاز باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "امتیازدهی فقط با حساب مشتری فعال است." }, { status: 403 });
  }

  const settings = await loadPlatformSettings();
  const orders = await db.order.findMany({
    where: {
      customerId: session.id,
      status: "COMPLETED",
      escrowStatus: "RELEASED",
      ratings: { none: { raterRole: "CUSTOMER" } },
    },
    orderBy: { completedAt: "desc" },
    take: 30,
    select: {
      id: true,
      orderNumber: true,
      orderType: true,
      completedAt: true,
      tradeCode: true,
      shop: { select: { shopProfile: { select: { shopName: true } } } },
      installer: { select: { displayName: true } },
    },
  });

  const now = new Date();
  const pending = orders.map((order) => {
    const withinWindow = order.completedAt
      ? isRatingWithinSubmitWindow(order.completedAt, now, settings.rating.submitWindowDays)
      : false;
    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      orderType: order.orderType,
      completedAt: order.completedAt?.toISOString() ?? null,
      counterpartyFa:
        order.orderType === "PRODUCT"
          ? (order.shop?.shopProfile?.shopName ?? "فروشگاه")
          : (order.installer?.displayName ?? "نصاب"),
      canRate: withinWindow && settings.rating.enabled,
      disabledReasonFa:
        !settings.rating.enabled
          ? ratingDisabledReasonFa("DISABLED")
          : withinWindow
            ? null
            : ratingDisabledReasonFa("WINDOW_CLOSED"),
    };
  });

  return NextResponse.json({ ok: true, pending, submitWindowDays: settings.rating.submitWindowDays });
}
