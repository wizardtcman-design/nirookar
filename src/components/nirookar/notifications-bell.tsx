"use client";

import { Bell, CheckCheck } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { formatJalaliDate } from "@shared/membership";
import { toPersianDigits } from "@shared/installer-catalog";

import { escrowApi } from "@/services/escrow-api";
import { cn } from "@/lib/utils";

/**
 * زنگ اعلان‌های درون‌برنامه‌ای — بیلد 017 (بخش ۱۳ دستور مالک).
 *
 * کامپوننت مشترک پنل مشتری/نصاب: هر ۴۵ ثانیه و در هر باز شدن، تعداد
 * خوانده‌نشده از /api/notifications می‌خواند؛ فهرست «همه اعلان‌ها» با نقطه
 * خوانده‌نشده، دکمه «علامت‌گذاری همه» و علامت‌گذاری خودکار هنگام باز کردن.
 */

interface NotificationRow {
  id: string;
  type: string;
  typeLabel: string;
  emoji: string;
  title: string;
  body: string;
  relatedOrderId: string | null;
  // ── بیلد 021 — فیلدهای اعلان گروهی ──
  broadcastId: string | null;
  imageUrl: string | null;
  linkType: string;
  linkTarget: string | null;
  isRead: boolean;
  createdAt: string;
}

/* بیلد 028 — بروزرسانی بج هر ۳۰ ثانیه (S10 سند مادر) */
const POLL_INTERVAL_MS = 30_000;

export function NotificationsBell({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [markingAll, setMarkingAll] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  /* نگه‌داشت آخرین فهرست برای علامت‌گذاری خودکار بدون وابستگی useEffect به items */
  const itemsRef = useRef<NotificationRow[]>([]);
  itemsRef.current = items;

  const load = useCallback(async () => {
    try {
      const result = await escrowApi.listNotifications(30);
      setItems(result.notifications ?? []);
      setUnreadCount(result.unreadCount ?? 0);
    } catch {
      /* زنگ همیشه بی‌صدا خطا می‌خورد تا UI مزاحم نشود */
    } finally {
      setLoading(false);
    }
  }, []);

  /* نظرسنجی اولیه + هر ۴۵ ثانیه */
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  /* باز شدن → بارگیری تازه + علامت‌گذاری همه به‌عنوان خوانده‌شده */
  useEffect(() => {
    if (!open) return;
    void load();
    const unreadIds = itemsRef.current.filter((item) => !item.isRead).map((item) => item.id);
    if (unreadIds.length === 0) return;
    void (async () => {
      try {
        const result = await escrowApi.readNotifications({ ids: unreadIds });
        setUnreadCount(result.unreadCount ?? 0);
        setItems((previous) => previous.map((item) => ({ ...item, isRead: true })));
      } catch {
        /* علامت‌گذاری ناموفق — در نظرسنجی بعدی اصلاح می‌شود */
      }
    })();
  }, [open, load]);

  /* بستن با کلیک بیرون */
  useEffect(() => {
    if (!open) return;
    function onOutside(event: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [open]);

  async function handleMarkAll() {
    setMarkingAll(true);
    try {
      const result = await escrowApi.readNotifications({ all: true });
      setUnreadCount(result.unreadCount ?? 0);
      setItems((previous) => previous.map((item) => ({ ...item, isRead: true })));
      toast.success("همه اعلان‌ها خوانده‌شده علامت‌گذاری شدند");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در علامت‌گذاری اعلان‌ها");
    } finally {
      setMarkingAll(false);
    }
  }

  function handleClickItem(item: NotificationRow) {
    setOpen(false);
    /* بیلد 021 — کلیک اعلان با لینک گروهی */
    if (item.linkType === "EXTERNAL" && item.linkTarget) {
      window.open(item.linkTarget, "_blank", "noopener");
      return;
    }
    if (item.relatedOrderId) {
      /* رفتن به سفارش مرتبط — سفارش‌ها داخل تب سفارش‌های پنل دیده می‌شوند */
      window.location.hash = "#/panel/customer";
    }
  }

  return (
    <div ref={wrapRef} className={cn("relative", className)}>
      <button
        type="button"
        onClick={() => setOpen((previous) => !previous)}
        aria-label={`اعلان‌ها${unreadCount > 0 ? ` — ${toPersianDigits(unreadCount)} خوانده‌نشده` : ""}`}
        aria-expanded={open}
        className="relative flex size-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:border-brand-teal/40 hover:text-brand-teal-dark"
      >
        <Bell className="size-4.5" aria-hidden="true" />
        {unreadCount > 0 ? (
          <span className="absolute -top-1.5 -right-1.5 flex min-w-5 items-center justify-center rounded-full border border-white bg-rose-500 px-1.5 py-0.5 text-[10px] font-black leading-none text-white shadow">
            {toPersianDigits(unreadCount > 99 ? 99 : unreadCount)}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="همه اعلان‌ها"
          className="absolute left-0 top-12 z-40 w-80 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl sm:w-96"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-[13px] font-black text-brand-navy">🔔 همه اعلان‌ها</p>
            <button
              type="button"
              disabled={markingAll || unreadCount === 0}
              onClick={() => void handleMarkAll()}
              className="flex min-h-[32px] items-center gap-1 rounded-lg border border-brand-teal/40 bg-brand-teal-light/60 px-2.5 text-[11px] font-extrabold text-brand-teal-dark transition-colors hover:bg-brand-teal-light disabled:opacity-50"
            >
              <CheckCheck className="size-3.5" aria-hidden="true" />
              علامت‌گذاری همه به‌عنوان خوانده‌شده
            </button>
          </div>

          <div className="scrollbar-thin max-h-96 overflow-y-auto" role="list" aria-label="اعلان‌ها">
            {loading ? (
              <p className="py-6 text-center text-[12px] text-slate-400">در حال دریافت اعلان‌ها…</p>
            ) : items.length === 0 ? (
              <p className="py-6 text-center text-[12px] leading-6 text-slate-500">
                اعلانی ندارید — رویدادهای پرداخت امانی، عکس‌های کار و گارانتی اینجا ظاهر می‌شوند.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {items.map((item) => (
                  <li key={item.id} role="listitem">
                    <button
                      type="button"
                      onClick={() => handleClickItem(item)}
                      className={cn(
                        "flex w-full items-start gap-2.5 rounded-xl border p-3 text-right transition-colors",
                        item.isRead
                          ? "border-slate-100 bg-white hover:border-slate-200"
                          : "border-brand-teal/30 bg-brand-teal-light/40 hover:border-brand-teal/50",
                      )}
                    >
                      <span aria-hidden="true" className="mt-0.5 text-lg leading-none">
                        {item.emoji}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate text-[12.5px] font-extrabold text-brand-navy">{item.title}</span>
                          {!item.isRead ? (
                            <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-rose-500" />
                          ) : null}
                        </span>
                        <span className="mt-1 block text-[11.5px] leading-6 text-slate-600">{item.body}</span>
                        {/* بیلد 021 — عکس اعلان گروهی */}
                        {item.imageUrl ? (
                           
                          <img
                            src={item.imageUrl}
                            alt="عکس اعلان"
                            className="mt-2 max-h-40 w-full rounded-lg object-cover"
                            loading="lazy"
                          />
                        ) : null}
                        <span className="mt-1 block text-[10.5px] text-slate-400">
                          {formatJalaliDate(item.createdAt)}
                          {item.linkType !== "NONE" && item.linkTarget
                            ? " — برای باز کردن لینک کلیک کنید"
                            : item.relatedOrderId
                              ? " — برای رفتن به سفارش کلیک کنید"
                              : ""}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
