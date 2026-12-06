import { NextResponse } from "next/server";
import { addDaysIso, todayDateIso } from "@shared/order-core";
import { PLATFORM_SETTINGS_LIMITS } from "@shared/platform-settings";
import { db } from "@/lib/db";
import { loadPlatformSettings } from "@/server/build016";
import { getSessionUser } from "@/server/session";
import { forbidTransportOnInstallerRoutes } from "@/server/provider-guard";

/**
 * تقویم ظرفیت خالی نصاب — بیلد 016 (دستور مالک، گام ۶).
 *
 * GET: شیفت‌های امروز تا آینده (گروه‌بندی هفتگی شنبه تا جمعه سمت UI) + تنظیمات
 *      پویا (حداکثر شیفت در روز / مدت شیفت / سقف روزهای آینده) + آمار صادقانه.
 * POST: ثبت شیفت جدید — «+ شیفت جدید» یا دکمه‌های سریع «صبح/عصر/شب».
 *      قواعد: تاریخ معتبر امروز تا advanceBookingDays، ساعت ۲۴ ساعته معتبر،
 *      پایان ≥ شروع + slotDurationMinutes، سقف maxSlotsPerDay در روز،
 *      یکتایی (نصاب، تاریخ، ساعت شروع).
 */

/** اعتبارسنجی فرمت YYYY-MM-DD */
function isValidDateIso(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return !Number.isNaN(new Date(`${value}T12:00:00`).getTime());
}

/** اعتبارسنجی فرمت HH:mm */
function isValidHhmm(value: string): boolean {
  if (!/^\d{2}:\d{2}$/.test(value)) return false;
  const [h, m] = value.split(":").map(Number);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

/** فاصله دو ساعت HH:mm به دقیقه */
function minutesBetween(start: string, end: string): number {
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  return eh * 60 + em - (sh * 60 + sm);
}

export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "installer") {
    return NextResponse.json({ ok: false, error: "تقویم ظرفیت فقط برای حساب نصاب فعال است." }, { status: 403 });
  }
  /* بیلد 026 — وانت بار پنل مستقل خودش را دارد (بیلد 027) */
  const transportBlock = await forbidTransportOnInstallerRoutes(session);
  if (transportBlock) return transportBlock;


  const settings = await loadPlatformSettings();
  const today = todayDateIso();

  const slots = await db.availabilitySlot.findMany({
    where: { installerId: session.id, date: { gte: today } },
    orderBy: [{ date: "asc" }, { startTime: "asc" }],
  });

  /* شماره سفارش شیفت‌های رزروشده — orderId ارجاع نرم است (lookup جداگانه) */
  const bookedOrderIds = slots.filter((slot) => slot.orderId).map((slot) => slot.orderId as string);
  const bookedOrders = bookedOrderIds.length
    ? await db.order.findMany({ where: { id: { in: bookedOrderIds } }, select: { id: true, orderNumber: true } })
    : [];
  const orderNumberById = new Map(bookedOrders.map((order) => [order.id, order.orderNumber]));

  return NextResponse.json({
    ok: true,
    slots: slots.map((slot) => ({
      id: slot.id,
      date: slot.date,
      startTime: slot.startTime,
      endTime: slot.endTime,
      status: slot.status,
      orderId: slot.orderId,
      orderNumber: slot.orderId ? (orderNumberById.get(slot.orderId) ?? null) : null,
      note: slot.note,
    })),
    settings: {
      maxSlotsPerDay: settings.availability.maxSlotsPerDay,
      slotDurationMinutes: settings.availability.slotDurationMinutes,
      advanceBookingDays: settings.availability.advanceBookingDays,
    },
    today,
    lastBookableDay: addDaysIso(settings.availability.advanceBookingDays),
    /** هشدار صادقانه برای کارتابل — اگر شیفت آزادی در ۷ روز آینده ندارد */
    hasFreeSlotNext7Days: slots.some((slot) => slot.status === "AVAILABLE" && slot.date <= addDaysIso(7)),
  });
}

interface CreateSlotBody {
  date?: string;
  startTime?: string;
  endTime?: string;
  note?: string;
}

export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "installer") {
    return NextResponse.json({ ok: false, error: "ثبت شیفت فقط برای حساب نصاب فعال است." }, { status: 403 });
  }
  /* بیلد 026 — وانت بار پنل مستقل خودش را دارد (بیلد 027) */
  const transportBlock = await forbidTransportOnInstallerRoutes(session);
  if (transportBlock) return transportBlock;


  let body: CreateSlotBody;
  try {
    body = (await request.json()) as CreateSlotBody;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const settings = await loadPlatformSettings();
  const availability = settings.availability;

  const date = String(body.date ?? "").trim();
  const startTime = String(body.startTime ?? "").trim();
  const endTime = String(body.endTime ?? "").trim();

  if (!isValidDateIso(date)) {
    return NextResponse.json({ ok: false, error: "تاریخ شیفت نامعتبر است — فرمت YYYY-MM-DD الزامی است." }, { status: 400 });
  }
  const today = todayDateIso();
  if (date < today) {
    return NextResponse.json({ ok: false, error: "تاریخ شیفت نمی‌تواند گذشته باشد." }, { status: 400 });
  }
  if (date > addDaysIso(availability.advanceBookingDays)) {
    return NextResponse.json({
      ok: false,
      error: `شیفت فقط تا ${availability.advanceBookingDays.toLocaleString("fa-IR")} روز آینده قابل تعریف است.`,
    }, { status: 400 });
  }
  if (!isValidHhmm(startTime) || !isValidHhmm(endTime)) {
    return NextResponse.json({ ok: false, error: "ساعت شروع و پایان باید با فرمت ۲۴ ساعته HH:mm باشند." }, { status: 400 });
  }
  const duration = minutesBetween(startTime, endTime);
  if (duration <= 0) {
    return NextResponse.json({ ok: false, error: "ساعت پایان باید بعد از ساعت شروع باشد." }, { status: 400 });
  }
  if (duration < availability.slotDurationMinutes) {
    return NextResponse.json({
      ok: false,
      error: `مدت هر شیفت باید حداقل ${availability.slotDurationMinutes.toLocaleString("fa-IR")} دقیقه باشد (تنظیم پنل ادمین).`,
    }, { status: 400 });
  }
  if (duration > PLATFORM_SETTINGS_LIMITS.slotDurationMinutes.max) {
    return NextResponse.json({ ok: false, error: "مدت شیفت نمی‌تواند بیش از ۱۰ ساعت باشد." }, { status: 400 });
  }

  const dayCount = await db.availabilitySlot.count({
    where: { installerId: session.id, date },
  });
  if (dayCount >= availability.maxSlotsPerDay) {
    return NextResponse.json({
      ok: false,
      error: `حداکثر ${availability.maxSlotsPerDay.toLocaleString("fa-IR")} شیفت در هر روز مجاز است (تنظیم پنل ادمین).`,
    }, { status: 400 });
  }

  /* یکتایی (نصاب، تاریخ، ساعت شروع) — پیام صادقانه در صورت تداخل */
  const duplicate = await db.availabilitySlot.findUnique({
    where: { installerId_date_startTime: { installerId: session.id, date, startTime } },
    select: { id: true },
  });
  if (duplicate) {
    return NextResponse.json({ ok: false, error: "برای این تاریخ، شیفت با همین ساعت شروع قبلاً ثبت شده است." }, { status: 400 });
  }

  const slot = await db.availabilitySlot.create({
    data: {
      installerId: session.id,
      date,
      startTime,
      endTime,
      status: "AVAILABLE",
      note: body.note ? String(body.note).trim().slice(0, 140) : null,
    },
  });

  return NextResponse.json({
    ok: true,
    slot: {
      id: slot.id,
      date: slot.date,
      startTime: slot.startTime,
      endTime: slot.endTime,
      status: slot.status,
      orderId: slot.orderId,
      orderNumber: null,
      note: slot.note,
    },
  });
}
