"use client";

import { Ban, CalendarDays, Clock, Loader2, Lock, Plus, RefreshCw, Trash2, Unlock } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import {
  AVAILABILITY_SLOT_STATUS_BADGE_CLASS,
  AVAILABILITY_SLOT_STATUS_FA,
  SLOT_QUICK_PRESETS,
  slotDateJalaliFA,
  slotDateWeekdayFA,
} from "@shared/order-core";
import { toPersianDigits } from "@shared/installer-catalog";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { ordersApi } from "@/services/orders-api";
import type { AvailabilitySlotData, InstallerAvailabilityData } from "@/types/orders";
import { cn } from "@/lib/utils";

/**
 * تب «تقویم ظرفیت» پنل نصاب — بیلد 016 (گام ۶، دستور مالک).
 *
 * نمای هفتگی (شنبه تا جمعه) افقی + دکمه‌های سریع «صبح (۸-۱۲) / عصر (۱۴-۱۸) /
 * شب (۱۹-۲۲)» + فرم شیفت دلخواه (تاریخ/شروع/پایان). ویرایش/حذف/مسدود کردن؛
 * شیفت رزروشده فقط با لغو سفارش آزاد می‌شود (پیام صادقانه سرور).
 * هشدار صادقانه اگر شیفت آزادی در ۷ روز آینده نداشته باشد.
 */

interface DayColumn {
  date: string;
  slots: AvailabilitySlotData[];
}

function buildWeekGroups(slots: AvailabilitySlotData[], today: string): DayColumn[] {
  /* ۷ روز آینده از امروز — مرتب به ترتیب تاریخ */
  const byDate = new Map<string, AvailabilitySlotData[]>();
  for (const slot of slots) {
    const list = byDate.get(slot.date) ?? [];
    list.push(slot);
    byDate.set(slot.date, list);
  }
  const days: DayColumn[] = [];
  const base = new Date(`${today}T12:00:00`);
  for (let offset = 0; offset < 7; offset += 1) {
    const date = new Date(base.getTime() + offset * 86_400_000);
    const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    days.push({ date: iso, slots: byDate.get(iso) ?? [] });
  }
  return days;
}

export function InstallerCalendarTab() {
  const [data, setData] = useState<InstallerAvailabilityData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [formDate, setFormDate] = useState("");
  const [formStart, setFormStart] = useState("08:00");
  const [formEnd, setFormEnd] = useState("12:00");
  const [createBusy, setCreateBusy] = useState(false);

  const [slotBusyId, setSlotBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setData(await ordersApi.listAvailability());
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "خطا در دریافت تقویم ظرفیت");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function createQuickPreset(date: string, start: string, end: string) {
    setSlotBusyId(date);
    try {
      await ordersApi.createSlot({ date, startTime: start, endTime: end });
      toast.success(`شیفت ${slotDateWeekdayFA(date)} ${slotDateJalaliFA(date)} ثبت شد`);
      void load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در ثبت شیفت");
    } finally {
      setSlotBusyId(null);
    }
  }

  async function handleCreate() {
    setCreateBusy(true);
    try {
      await ordersApi.createSlot({ date: formDate, startTime: formStart, endTime: formEnd });
      toast.success("شیفت جدید در تقویم ثبت شد");
      setCreateOpen(false);
      void load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در ثبت شیفت");
    } finally {
      setCreateBusy(false);
    }
  }

  async function toggleBlock(slot: AvailabilitySlotData) {
    setSlotBusyId(slot.id);
    try {
      await ordersApi.patchSlot(slot.id, { status: slot.status === "BLOCKED" ? "AVAILABLE" : "BLOCKED" });
      toast.info(slot.status === "BLOCKED" ? "شیفت آزاد شد" : "شیفت مسدود شد");
      void load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در تغییر شیفت");
    } finally {
      setSlotBusyId(null);
    }
  }

  async function handleDelete(slot: AvailabilitySlotData) {
    setSlotBusyId(slot.id);
    try {
      await ordersApi.deleteSlot(slot.id);
      toast.info("شیفت حذف شد");
      void load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در حذف شیفت");
    } finally {
      setSlotBusyId(null);
    }
  }

  const days = useMemo(() => (data ? buildWeekGroups(data.slots, data.today) : []), [data]);

  return (
    <section aria-label="تقویم ظرفیت" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="h-6 w-1.5 rounded-full bg-brand-teal" />
          <h2 className="text-lg font-black text-brand-navy">تقویم ظرفیت</h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-[12px] font-extrabold text-slate-600 hover:border-brand-teal/40"
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            تازه‌سازی
          </button>
          <button
            type="button"
            onClick={() => {
              if (data) setFormDate(data.today);
              setCreateOpen(true);
            }}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-brand-teal px-3.5 text-[12px] font-black text-white transition-colors hover:bg-brand-teal-dark"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            شیفت جدید
          </button>
        </div>
      </div>

      {/* هشدار صادقانه — شیفت آزاد ۷ روز آینده */}
      {data && !data.hasFreeSlotNext7Days ? (
        <p className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-[11.5px] font-bold leading-6 text-amber-800">
          <Ban className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          برای قبول سفارش، حداقل یک شیفت آزاد در ۷ روز آینده داشته باشید — با دکمه‌های سریع زیر در یک کلیک شیفت بسازید.
        </p>
      ) : null}

      {loading ? (
        <div aria-busy="true" aria-label="در حال دریافت تقویم" className="flex h-40 items-center justify-center rounded-3xl border border-slate-200/80 bg-white">
          <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
        </div>
      ) : loadError ? (
        <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-5">
          <p className="text-sm font-bold text-rose-800">{loadError}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-300 bg-white px-4 text-[12.5px] font-extrabold text-rose-700 hover:bg-rose-100"
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            تلاش دوباره
          </button>
        </div>
      ) : (
        <>
          {/* نمای هفتگی افقی — شنبه تا جمعه */}
          <div className="scrollbar-thin -mx-1 flex gap-2.5 overflow-x-auto px-1 pb-2" role="list" aria-label="۷ روز آینده">
            {days.map((day) => {
              const isToday = data?.today === day.date;
              return (
                <div
                  key={day.date}
                  role="listitem"
                  className={cn(
                    "min-w-[190px] shrink-0 space-y-2 rounded-2xl border bg-white p-3 shadow-sm",
                    isToday ? "border-brand-teal/50 ring-1 ring-brand-teal/30" : "border-slate-200/80",
                  )}
                >
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-[12.5px] font-black text-brand-navy">
                      {slotDateWeekdayFA(day.date)} {slotDateJalaliFA(day.date)}
                    </p>
                    {isToday ? (
                      <span className="rounded-full bg-brand-teal-light px-2 py-0.5 text-[10px] font-extrabold text-brand-teal-dark">امروز</span>
                    ) : null}
                  </div>

                  {/* دکمه‌های سریع شیفت آماده — یک کلیک */}
                  <div className="flex flex-wrap gap-1">
                    {SLOT_QUICK_PRESETS.map((preset) => {
                      const occupied = day.slots.some((slot) => slot.startTime === preset.start);
                      return (
                        <button
                          key={preset.key}
                          type="button"
                          disabled={occupied || slotBusyId === day.date}
                          onClick={() => void createQuickPreset(day.date, preset.start, preset.end)}
                          title={`${preset.label} ${preset.start} تا ${preset.end}`}
                          className="flex min-h-[32px] items-center gap-1 rounded-lg border border-dashed border-brand-teal/40 px-2 text-[10.5px] font-extrabold text-brand-teal-dark transition-colors hover:bg-brand-teal-light/60 disabled:opacity-40 disabled:hover:bg-transparent"
                        >
                          <span aria-hidden="true">{preset.emoji}</span>
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  {day.slots.length === 0 ? (
                    <p className="py-2 text-center text-[11px] text-slate-400">شیفت ثبت نشده</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {day.slots.map((slot) => (
                        <li key={slot.id} className="rounded-xl border border-slate-200 bg-brand-slate-light/30 p-2.5">
                          <div className="flex items-center justify-between gap-1.5">
                            <p className="flex items-center gap-1 text-[12px] font-extrabold text-brand-navy" dir="ltr">
                              <Clock className="size-3" aria-hidden="true" />
                              {toPersianDigits(slot.startTime)} تا {toPersianDigits(slot.endTime)}
                            </p>
                            <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-extrabold", AVAILABILITY_SLOT_STATUS_BADGE_CLASS[slot.status])}>
                              {AVAILABILITY_SLOT_STATUS_FA[slot.status]}
                            </span>
                          </div>
                          {slot.status === "BOOKED" && slot.orderNumber ? (
                            <p className="mt-1 flex items-center gap-1 text-[10.5px] font-bold text-teal-700">
                              <Lock className="size-3 shrink-0" aria-hidden="true" />
                              سفارش <span dir="ltr">{slot.orderNumber}</span>
                            </p>
                          ) : null}
                          <div className="mt-1.5 flex items-center gap-1">
                            {slot.status !== "BOOKED" ? (
                              <>
                                <button
                                  type="button"
                                  disabled={slotBusyId === slot.id}
                                  onClick={() => void toggleBlock(slot)}
                                  className="flex min-h-[30px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[10.5px] font-extrabold text-slate-600 hover:border-amber-300 disabled:opacity-50"
                                >
                                  {slot.status === "BLOCKED" ? <Unlock className="size-3" aria-hidden="true" /> : <Ban className="size-3" aria-hidden="true" />}
                                  {slot.status === "BLOCKED" ? "آزادسازی" : "مسدود"}
                                </button>
                                <button
                                  type="button"
                                  disabled={slotBusyId === slot.id}
                                  onClick={() => void handleDelete(slot)}
                                  aria-label={`حذف شیفت ${slotDateWeekdayFA(day.date)}`}
                                  className="flex min-h-[30px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[10.5px] font-extrabold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                                >
                                  <Trash2 className="size-3" aria-hidden="true" />
                                  حذف
                                </button>
                              </>
                            ) : (
                              <span className="flex items-center gap-1 text-[10.5px] text-slate-400">
                                <Lock className="size-3" aria-hidden="true" />
                                برای حذف، ابتدا سفارش را لغو کنید
                              </span>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>

          <p className="rounded-xl bg-slate-50 p-3 text-[11.5px] leading-6 text-slate-500">
            هر بار قبول سفارش یا ارسال پیشنهاد قیمت، انتخاب یکی از شیفت‌های آزاد همین تقویم الزامی است — شیفت رزروشده تا لغو سفارش قابل تغییر نیست.
            {data ? ` سقف شیفت: ${toPersianDigits(data.settings.maxSlotsPerDay)} در روز — تا ${toPersianDigits(data.settings.advanceBookingDays)} روز آینده.` : null}
          </p>
        </>
      )}

      {/* مودال شیفت دلخواه */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-md rounded-3xl p-5 sm:p-6" dir="rtl">
          <DialogHeader className="space-y-1 text-right">
            <DialogTitle className="flex items-center gap-2 text-base font-black text-brand-navy">
              <CalendarDays className="size-4" aria-hidden="true" />
              شیفت جدید
            </DialogTitle>
            <DialogDescription className="text-[12px] text-slate-500">
              تاریخ و بازه ساعت آزاد خود را ثبت کنید — مشتری و پیشنهادها به همین شیفت گره می‌خورند.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-2 space-y-3">
            <div>
              <Label htmlFor="slot-date" className="text-[13px] font-bold text-slate-600">تاریخ</Label>
              <Input
                id="slot-date"
                type="date"
                value={formDate}
                min={data?.today}
                max={data?.lastBookableDay}
                onChange={(event) => setFormDate(event.target.value)}
                className="mt-1.5"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label htmlFor="slot-start" className="text-[13px] font-bold text-slate-600">ساعت شروع</Label>
                <Input
                  id="slot-start"
                  type="time"
                  step={300}
                  value={formStart}
                  onChange={(event) => setFormStart(event.target.value)}
                  className="mt-1.5"
                />
              </div>
              <div>
                <Label htmlFor="slot-end" className="text-[13px] font-bold text-slate-600">ساعت پایان</Label>
                <Input
                  id="slot-end"
                  type="time"
                  step={300}
                  value={formEnd}
                  onChange={(event) => setFormEnd(event.target.value)}
                  className="mt-1.5"
                />
              </div>
            </div>
            {data ? (
              <p className="rounded-xl bg-slate-50 p-3 text-[11.5px] leading-6 text-slate-500">
                حداقل مدت هر شیفت {toPersianDigits(data.settings.slotDurationMinutes)} دقیقه است (تنظیم پنل ادمین — هیچ عددی هاردکد نیست).
              </p>
            ) : null}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="flex min-h-[44px] flex-1 items-center justify-center rounded-2xl border border-slate-200 bg-white text-[13px] font-extrabold text-slate-600"
              >
                بازگشت
              </button>
              <button
                type="button"
                disabled={createBusy || !formDate}
                onClick={() => void handleCreate()}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-brand-teal text-[13px] font-black text-white disabled:opacity-60"
              >
                {createBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />}
                ثبت شیفت
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
