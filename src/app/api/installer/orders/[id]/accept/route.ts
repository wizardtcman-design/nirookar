import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { appendOrderEvent, installerTrades } from "@/server/orders";
import {
  canInstallerSeeOrder,
  expireShopPriorities,
  loadInstallerAffiliatedShop,
} from "@/server/build016";
import { bookSlotForOrder } from "@/server/build016";
import { NO_SLOT_WARNING_FA } from "@shared/order-core";
import { getSessionUser } from "@/server/session";
import { forbidTransportOnInstallerRoutes } from "@/server/provider-guard";

/**
 * POST /api/installer/orders/[id]/accept — پذیرش سفارش توسط نصاب (بیلد 016).
 *
 * روش‌های CALCULATOR و IN_PERSON_VISIT: قیمت مشخص است (ماشین‌حساب یا بیعانه
 * بازدید) و نصاب مستقیم قبول می‌کند — «انتخاب یک شیفت آزاد از تقویم الزامی است»
 * (دستور مالک: بدون شیفت آزاد، پیام هدایت به تقویم ظرفیت).
 *
 * روش PHOTO_VISIT: از این مسیر پذیرفته نمی‌شود — مشتری از میان پیشنهادها
 * انتخاب می‌کند (مسیر /api/customer/proposals/[id]/accept).
 *
 * با پذیرش: شیفت BOOKED و به سفارش گره می‌خورد (scheduledSlotId) و رویدادهای
 * INSTALLER_ACCEPTED + SLOT_ASSIGNED ثبت می‌شوند.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "installer") {
    return NextResponse.json({ ok: false, error: "پذیرش سفارش فقط با حساب نصاب ممکن است." }, { status: 403 });
  }
  /* بیلد 026 — وانت بار پنل مستقل خودش را دارد (بیلد 027) */
  const transportBlock = await forbidTransportOnInstallerRoutes(session);
  if (transportBlock) return transportBlock;


  const { id } = await context.params;

  const profile = await db.installerProfile.findUnique({
    where: { userId: session.id },
    select: { id: true, fullName: true, mainTrade: true, secondaryTrades: true, status: true, city: true },
  });
  if (!profile) {
    return NextResponse.json({ ok: false, error: "پروفایل نصاب یافت نشد." }, { status: 404 });
  }

  await expireShopPriorities();

  const order = await db.order.findUnique({
    where: { id },
    include: { customer: { select: { displayName: true, customerProfile: { select: { city: true } } } } },
  });
  if (!order) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد." }, { status: 404 });
  }

  if (order.pricingMethod === "PHOTO_VISIT") {
    return NextResponse.json({
      ok: false,
      error: "سفارش بازدید تصویری با «پیشنهاد قیمت» پذیرفته می‌شود — قیمت را پیشنهاد بدهید تا مشتری انتخاب کند.",
    }, { status: 400 });
  }

  /* دید سفارش بر اساس قانون ۲ ساعته + شغل + شهر */
  const affiliatedShop = await loadInstallerAffiliatedShop(session.id);
  const myTrades = installerTrades(profile.mainTrade, profile.secondaryTrades);
  const visible =
    (order.status === "AWAITING_INSTALLER" &&
      canInstallerSeeOrder(
        {
          installerId: order.installerId,
          tradeCode: order.tradeCode,
          priorityStatus: order.priorityStatus,
          referringShopId: order.referringShopId,
          shopPriorityUntil: order.shopPriorityUntil,
          customerCity: order.customer.customerProfile?.city ?? null,
        },
        {
          installerUserId: session.id,
          affiliatedShopUserId: affiliatedShop?.shopUserId ?? null,
          installerCity: profile.city,
          myTrades,
        },
      )) ||
    (order.installerId === session.id && order.status === "AWAITING_INSTALLER");
  if (!visible) {
    return NextResponse.json(
      { ok: false, error: "این سفارش دیگر قابل پذیرش نیست (اولویت فروشگاه، لغو یا خارج از شغل شماست)." },
      { status: 400 },
    );
  }

  /* شیفت آزاد الزامی — دستور مالک بیلد 016 */
  let body: { slotId?: string };
  try {
    body = (await request.json()) as { slotId?: string };
  } catch {
    body = {};
  }
  const slotId = String(body.slotId ?? "").trim();
  if (!slotId) {
    const freeSlotCount = await db.availabilitySlot.count({
      where: { installerId: session.id, status: "AVAILABLE", date: { gte: new Date().toISOString().slice(0, 10) } },
    });
    return NextResponse.json(
      {
        ok: false,
        error:
          freeSlotCount === 0
            ? NO_SLOT_WARNING_FA
            : "انتخاب شیفت آزاد از تقویم ظرفیت برای پذیرش سفارش الزامی است.",
      },
      { status: 400 },
    );
  }
  const booked = await bookSlotForOrder(slotId, session.id, order.id);
  if (!booked.ok) {
    return NextResponse.json({ ok: false, error: booked.error }, { status: 400 });
  }

  const updated = await db.order.update({
    where: { id: order.id },
    data: {
      status: "INSTALLER_ACCEPTED",
      installerId: session.id,
      acceptedAt: new Date(),
      scheduledSlotId: slotId,
    },
  });

  const installerName = profile.fullName || session.displayName;
  await appendOrderEvent({
    orderId: order.id,
    fromStatus: order.status,
    toStatus: "INSTALLER_ACCEPTED",
    eventType: "INSTALLER_ACCEPTED",
    actorId: session.id,
    actorName: installerName,
    actorRole: session.role,
    note: "نصاب سفارش را پذیرفت — پرداخت امانی و باز شدن آدرس در بیلد 017",
  });
  await appendOrderEvent({
    orderId: order.id,
    fromStatus: order.status,
    toStatus: "INSTALLER_ACCEPTED",
    eventType: "SLOT_ASSIGNED",
    actorId: session.id,
    actorName: installerName,
    actorRole: session.role,
    note: "شیفت زمانی نصاب برای این سفارش رزرو شد",
    metadata: JSON.stringify({ slotId }),
  });

  await writeAudit({
    actorId: session.id,
    actorName: installerName,
    actorRole: session.role,
    action: "ORDER_ACCEPTED",
    entityType: "Order",
    entityId: order.id,
    details: { orderNumber: order.orderNumber, slotId },
  });

  return NextResponse.json({ ok: true, status: updated.status });
}
