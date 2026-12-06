import { NextResponse } from "next/server";
import { addDaysIso, todayDateIso } from "@shared/order-core";
import { PLATFORM_SETTINGS_LIMITS } from "@shared/platform-settings";
import { db } from "@/lib/db";
import { requireProviderKind } from "@/server/provider-guard";
import { loadPlatformSettings } from "@/server/installer-view";

/**
 * POST /api/vanetbar/availability — ثبت اسلات تقویم وانت بار (S4).
 * قواعد دقیقاً مثل نصاب: تاریخ معتبر امروز تا سقف روزهای آینده، ساعت ۲۴
 * ساعته، پایان ≥ شروع + حداقل مدت، سقف اسلات روزانه از تنظیمات
 * vanetbar.calendarMaxSlotsPerDay، یکتایی (وانت بار، تاریخ، ساعت شروع).
 */
function isValidDateIso(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return !Number.isNaN(new Date(`${value}T12:00:00`).getTime());
}

function isValidHhmm(value: string): boolean {
  if (!/^\d{2}:\d{2}$/.test(value)) return false;
  const [h, m] = value.split(":").map(Number);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

function minutesBetween(start: string, end: string): number {
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  return eh * 60 + em - (sh * 60 + sm);
}

interface CreateSlotBody {
  date?: string;
  startTime?: string;
  endTime?: string;
  note?: string;
}

export async function POST(request: Request) {
  const guard = await requireProviderKind("TRANSPORT");
  if (!guard.ok) return guard.response;

  let body: CreateSlotBody;
  try {
    body = (await request.json()) as CreateSlotBody;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const settings = await loadPlatformSettings();

  const date = String(body.date ?? "").trim();
  const startTime = String(body.startTime ?? "").trim();
  const endTime = String(body.endTime ?? "").trim();

  if (!isValidDateIso(date)) {
    return NextResponse.json({ ok: false, error: "تاریخ اسلات نامعتبر است — فرمت YYYY-MM-DD الزامی است." }, { status: 400 });
  }
  const today = todayDateIso();
  if (date < today) {
    return NextResponse.json({ ok: false, error: "تاریخ اسلات نمی‌تواند گذشته باشد." }, { status: 400 });
  }
  if (date > addDaysIso(settings.availability.advanceBookingDays)) {
    return NextResponse.json({
      ok: false,
      error: `اسلات فقط تا ${settings.availability.advanceBookingDays.toLocaleString("fa-IR")} روز آینده قابل تعریف است.`,
    }, { status: 400 });
  }
  if (!isValidHhmm(startTime) || !isValidHhmm(endTime)) {
    return NextResponse.json({ ok: false, error: "ساعت شروع و پایان باید با فرمت ۲۴ ساعته HH:mm باشند." }, { status: 400 });
  }
  const duration = minutesBetween(startTime, endTime);
  if (duration <= 0) {
    return NextResponse.json({ ok: false, error: "ساعت پایان باید بعد از ساعت شروع باشد." }, { status: 400 });
  }
  if (duration < settings.availability.slotDurationMinutes) {
    return NextResponse.json({
      ok: false,
      error: `مدت هر اسلات باید حداقل ${settings.availability.slotDurationMinutes.toLocaleString("fa-IR")} دقیقه باشد (تنظیم پنل ادمین).`,
    }, { status: 400 });
  }
  if (duration > PLATFORM_SETTINGS_LIMITS.slotDurationMinutes.max) {
    return NextResponse.json({ ok: false, error: "مدت اسلات نمی‌تواند بیش از ۱۰ ساعت باشد." }, { status: 400 });
  }

  const dayCount = await db.availabilitySlot.count({
    where: { installerId: guard.userId, date },
  });
  if (dayCount >= settings.vanetbar.calendarMaxSlotsPerDay) {
    return NextResponse.json({
      ok: false,
      error: `حداکثر ${settings.vanetbar.calendarMaxSlotsPerDay.toLocaleString("fa-IR")} اسلات در هر روز مجاز است (تنظیم پنل ادمین).`,
    }, { status: 400 });
  }

  const duplicate = await db.availabilitySlot.findUnique({
    where: { installerId_date_startTime: { installerId: guard.userId, date, startTime } },
    select: { id: true },
  });
  if (duplicate) {
    return NextResponse.json({ ok: false, error: "برای این تاریخ، اسلات با همین ساعت شروع قبلاً ثبت شده است." }, { status: 400 });
  }

  const slot = await db.availabilitySlot.create({
    data: {
      installerId: guard.userId,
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
      orderId: slot.orderId ?? null,
      removable: true,
      note: slot.note,
    },
  });
}
