import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { loadPlatformSettings } from "@/server/build016";
import { getSessionUser } from "@/server/session";
import { forbidTransportOnInstallerRoutes } from "@/server/provider-guard";

/**
 * PATCH/DELETE شیفت تقویم ظرفیت — بیلد 016 (دستور مالک، گام ۶).
 *
 * PATCH: ویرایش ساعت‌ها/یادداشت یا مسدود/آزاد کردن شیفت (BLOCKED ↔ AVAILABLE).
 * DELETE: حذف شیفت — اگر برای سفارشی رزرو شده باشد (status=BOOKED)، ممنوع با
 *         پیام صادقانه «⛔ این شیفت برای سفارش [شماره] رزرو شده — ابتدا سفارش را لغو کنید».
 *
 * فقط خود نصاب به شیفت‌های خودش دسترسی دارد؛ ادمین فقط مشاهده می‌کند.
 */

interface SlotPatchBody {
  startTime?: string;
  endTime?: string;
  note?: string | null;
  /** مسدود/آزاد کردن — فقط برای شیفت‌های AVAILABLE/BLOCKED؛ شیفت BOOKED تغییر وضعیت نمی‌دهد */
  status?: "AVAILABLE" | "BLOCKED";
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

async function loadOwnSlot(sessionUserId: string, slotId: string) {
  const slot = await db.availabilitySlot.findUnique({ where: { id: slotId } });
  if (!slot || slot.installerId !== sessionUserId) return null;
  /* شماره سفارش رزروشده — orderId ارجاع نرم است (lookup جداگانه) */
  if (slot.orderId) {
    const order = await db.order.findUnique({
      where: { id: slot.orderId },
      select: { orderNumber: true },
    });
    return { ...slot, bookedOrderNumber: order?.orderNumber ?? null };
  }
  return { ...slot, bookedOrderNumber: null };
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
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


  const { id } = await context.params;
  const slot = await loadOwnSlot(session.id, id);
  if (!slot) {
    return NextResponse.json({ ok: false, error: "شیفت یافت نشد." }, { status: 404 });
  }

  let body: SlotPatchBody;
  try {
    body = (await request.json()) as SlotPatchBody;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const settings = await loadPlatformSettings();

  /* شیفت رزروشده فقط یادداشت تغییر می‌کند — وضعیت و ساعت قفل است */
  if (slot.status === "BOOKED") {
    if (body.startTime || body.endTime || body.status) {
      return NextResponse.json({
        ok: false,
        error: `⛔ این شیفت برای سفارش ${slot.bookedOrderNumber ?? ""} رزرو شده — ابتدا سفارش را لغو کنید.`,
      }, { status: 400 });
    }
  }

  const data: { startTime?: string; endTime?: string; note?: string | null; status?: string } = {};

  if (body.status) {
    if (slot.status === "BOOKED") {
      return NextResponse.json({ ok: false, error: "شیفت رزروشده قابل مسدود/آزاد شدن نیست." }, { status: 400 });
    }
    data.status = body.status === "BLOCKED" ? "BLOCKED" : "AVAILABLE";
  }

  if (body.startTime || body.endTime) {
    if (slot.status === "BOOKED") {
      return NextResponse.json({ ok: false, error: "ساعت شیفت رزروشده قابل تغییر نیست." }, { status: 400 });
    }
    const startTime = String(body.startTime ?? slot.startTime);
    const endTime = String(body.endTime ?? slot.endTime);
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
        error: `مدت هر شیفت باید حداقل ${settings.availability.slotDurationMinutes.toLocaleString("fa-IR")} دقیقه باشد (تنظیم پنل ادمین).`,
      }, { status: 400 });
    }
    /* تداخل ساعت شروع با شیفت دیگری از همان روز */
    if (startTime !== slot.startTime) {
      const duplicate = await db.availabilitySlot.findUnique({
        where: { installerId_date_startTime: { installerId: session.id, date: slot.date, startTime } },
        select: { id: true },
      });
      if (duplicate && duplicate.id !== slot.id) {
        return NextResponse.json({ ok: false, error: "برای این تاریخ، شیفت دیگری با همین ساعت شروع وجود دارد." }, { status: 400 });
      }
    }
    data.startTime = startTime;
    data.endTime = endTime;
  }

  if (body.note !== undefined) {
    data.note = body.note ? String(body.note).trim().slice(0, 140) : null;
  }

  const updated = await db.availabilitySlot.update({ where: { id: slot.id }, data });

  return NextResponse.json({
    ok: true,
    slot: {
      id: updated.id,
      date: updated.date,
      startTime: updated.startTime,
      endTime: updated.endTime,
      status: updated.status,
      orderId: updated.orderId,
      orderNumber: updated.orderId ? (slot.bookedOrderNumber ?? null) : null,
      note: updated.note,
    },
  });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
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


  const { id } = await context.params;
  const slot = await loadOwnSlot(session.id, id);
  if (!slot) {
    return NextResponse.json({ ok: false, error: "شیفت یافت نشد." }, { status: 404 });
  }

  if (slot.status === "BOOKED") {
    return NextResponse.json({
      ok: false,
      error: `⛔ این شیفت برای سفارش ${slot.bookedOrderNumber ?? ""} رزرو شده — ابتدا سفارش را لغو کنید.`,
    }, { status: 400 });
  }

  await db.availabilitySlot.delete({ where: { id: slot.id } });
  return NextResponse.json({ ok: true });
}
