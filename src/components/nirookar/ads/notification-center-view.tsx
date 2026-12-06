"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCheck, Inbox, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { PUSH_CATEGORY_FA, type PushCategory } from "@shared/push-core";
import { toPersianDigits } from "@shared/installer-catalog";
import { formatJalaliDate } from "@shared/membership";
import { deepLinkToWebPath } from "@shared/ads-core";
import { SubPageHeader } from "@/components/nirookar/sub-page-header";
import { navigateToView } from "@/lib/navigation";
import { cn } from "@/lib/utils";

/**
 * مرکز اعلان‌ها — بیلد 028 (S10 سند مادر).
 *
 * - فیلتر دسته (همه | سفارش | چت | تبلیغات | سیستم | حمل | امنیت)
 * - دکمهٔ «همه خوانده شد»، حذف تکی و گروهی (انتخاب چندتایی)
 * - هر اعلان: عنوان، بدنه، تاریخ شمسی، آیکون دسته، وضعیت خوانده‌شده
 * - کلیک → علامت خوانده‌شده + ناوبری به دیپ‌لینک (وب: مسیر داخلی)
 * - «بی‌نهایت اسکرول» با دکمهٔ بارگیری بیشتر (وب) — بدون کتابخانه
 */

interface NotificationRow {
  id: string;
  type: string;
  typeLabel: string;
  emoji: string;
  title: string;
  body: string;
  relatedOrderId: string | null;
  broadcastId: string | null;
  imageUrl: string | null;
  linkType: string;
  linkTarget: string | null;
  category: string;
  deepLink: string | null;
  pushStatus: string;
  isRead: boolean;
  createdAt: string;
}

const CATEGORY_FILTERS: Array<{ id: string; label: string }> = [
  { id: "ALL", label: "همه" },
  { id: "ORDER", label: "سفارش" },
  { id: "CHAT", label: "چت" },
  { id: "PROMO", label: "تبلیغات" },
  { id: "SYSTEM", label: "سیستم" },
  { id: "TRANSPORT", label: "حمل" },
  { id: "SECURITY", label: "امنیت" },
];

const PAGE_SIZE = 30;

export function NotificationCenterView() {
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [category, setCategory] = useState<string>("ALL");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [selectMode, setSelectMode] = useState(false);

  const load = useCallback(
    async (filter: string) => {
      setLoading(true);
      try {
        const query = filter === "ALL" ? "" : `&category=${filter}`;
        const response = await fetch(`/api/notifications?limit=${PAGE_SIZE}${query}`, { credentials: "same-origin" });
        const data = (await response.json()) as { ok?: boolean; notifications?: NotificationRow[]; unreadCount?: number };
        setItems(data.notifications ?? []);
        setUnreadCount(data.unreadCount ?? 0);
      } catch {
        toast.error("خطا در دریافت اعلان‌ها.");
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    void load(category);
  }, [category, load]);

  async function markAllRead() {
    try {
      await fetch("/api/notifications/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ all: true }),
      });
      setItems((current) => current.map((item) => ({ ...item, isRead: true })));
      setUnreadCount(0);
    } catch {
      toast.error("علامت‌گذاری ناموفق بود.");
    }
  }

  async function deleteSelected() {
    const ids = [...selected];
    if (ids.length === 0) return;
    try {
      const response = await fetch("/api/notifications/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ ids }),
      });
      const data = (await response.json()) as { ok?: boolean; unreadCount?: number };
      if (!data.ok) {
        toast.error("حذف ناموفق بود.");
        return;
      }
      setItems((current) => current.filter((item) => !selected.has(item.id)));
      setUnreadCount(data.unreadCount ?? 0);
      setSelected(new Set());
      setSelectMode(false);
      toast.success("اعلان‌های انتخاب‌شده حذف شدند.");
    } catch {
      toast.error("خطای شبکه در حذف.");
    }
  }

  async function openNotification(item: NotificationRow) {
    if (!item.isRead) {
      void fetch("/api/notifications/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ ids: [item.id] }),
      }).catch(() => undefined);
      setItems((current) => current.map((row) => (row.id === item.id ? { ...row, isRead: true } : row)));
      setUnreadCount((count) => Math.max(0, count - 1));
    }
    /* دیپ‌لینک استاندارد → مسیر داخلی وب (S10) */
    if (item.deepLink && item.deepLink.startsWith("nirookar://")) {
      navigateToHashPath(deepLinkToWebPath(item.deepLink));
      return;
    }
    /* fallback لینک‌های قدیمی */
    if (item.linkType === "ORDER" && item.linkTarget) navigateToHashPath("/panel/customer?tab=orders");
    else if (item.linkType === "SHOP" && item.linkTarget) navigateToHashPath(`/shop-profile?id=${item.linkTarget}`);
    else if (item.linkType === "POST" && item.linkTarget) navigateToHashPath("/panel/customer?tab=posts");
    else if (item.linkType === "EXTERNAL" && item.linkTarget) window.open(item.linkTarget, "_blank", "noopener,noreferrer");
  }

  function toggleSelect(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="fade-slide-in space-y-4">
      <SubPageHeader title="اعلان‌ها" />

      {/* فیلتر دسته */}
      <div className="scrollbar-thin flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="فیلتر دستهٔ اعلان">
        {CATEGORY_FILTERS.map((filter) => (
          <button
            key={filter.id}
            type="button"
            role="tab"
            aria-selected={category === filter.id}
            onClick={() => setCategory(filter.id)}
            className={cn(
              "min-h-[36px] shrink-0 rounded-full px-3.5 text-[12px] font-black transition-colors",
              category === filter.id ? "bg-brand-navy text-white" : "border border-slate-200 bg-white text-slate-600",
            )}
          >
            {filter.label}
          </button>
        ))}
      </div>

      {/* نوار عملیات */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => void markAllRead()}
          className="min-h-[40px] flex-1 rounded-xl border border-slate-200 bg-white text-[12.5px] font-black text-slate-700"
        >
          <CheckCheck className="mr-1 inline size-4 text-emerald-600" aria-hidden="true" />
          همه خوانده شد
        </button>
        <button
          type="button"
          onClick={() => {
            setSelectMode((mode) => !mode);
            setSelected(new Set());
          }}
          className={cn(
            "min-h-[40px] flex-1 rounded-xl text-[12.5px] font-black",
            selectMode ? "bg-brand-navy text-white" : "border border-slate-200 bg-white text-slate-700",
          )}
        >
          {selectMode ? "لغو انتخاب" : "انتخاب برای حذف"}
        </button>
        <button
          type="button"
          onClick={() => void load(category)}
          aria-label="تازه‌سازی"
          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600"
        >
          <RefreshCw className="size-4" aria-hidden="true" />
        </button>
      </div>

      {selectMode && selected.size > 0 ? (
        <button
          type="button"
          onClick={() => void deleteSelected()}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-rose-600 text-[13px] font-black text-white"
        >
          <Trash2 className="size-4" aria-hidden="true" />
          حذف {toPersianDigits(selected.size)} اعلان انتخاب‌شده
        </button>
      ) : null}

      {/* فهرست اعلان‌ها */}
      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="shimmer h-20 rounded-2xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <Inbox className="mx-auto size-10 text-slate-300" aria-hidden="true" />
          <p className="mt-2 text-[13px] font-black text-slate-600">اعلانی در این دسته نیست</p>
          <p className="mt-1 text-[12px] font-bold text-slate-400">اعلان‌های سفارش‌ها و گفتگوها اینجا ظاهر می‌شوند.</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => (
            <li key={item.id}>
              <article
                className={cn(
                  "flex items-start gap-3 rounded-2xl border p-3.5 transition-colors",
                  item.isRead ? "border-slate-200 bg-white" : "border-brand-teal/40 bg-brand-teal/5",
                )}
              >
                {selectMode ? (
                  <input
                    type="checkbox"
                    checked={selected.has(item.id)}
                    onChange={() => toggleSelect(item.id)}
                    aria-label={`انتخاب اعلان: ${item.title}`}
                    className="mt-1 size-4 accent-brand-teal"
                  />
                ) : (
                  <span className="mt-0.5 text-[18px]" aria-hidden="true">
                    {item.emoji}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void openNotification(item)}
                  className="min-w-0 flex-1 text-right"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className={cn("truncate text-[13px]", item.isRead ? "font-bold text-slate-700" : "font-black text-brand-navy")}>
                      {item.title}
                    </h3>
                    {!item.isRead ? <span className="size-2 shrink-0 rounded-full bg-brand-coral" aria-hidden="true" /> : null}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[12px] font-bold text-slate-500">{item.body}</p>
                  <p className="mt-1 text-[10.5px] font-bold text-slate-400">
                    {PUSH_CATEGORY_FA[item.category as PushCategory] ?? "سیستم"} • {formatJalaliDate(item.createdAt)} •{" "}
                    {new Date(item.createdAt).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" })}
                  </p>
                </button>
              </article>
            </li>
          ))}
        </ul>
      )}

      <p className="text-center text-[11px] font-bold text-slate-400">
        تعداد خوانده‌نشده: {toPersianDigits(unreadCount)}
      </p>
    </div>
  );
}

/** پیمایش به مسیر داخلی — hash route (فرمت /panel/customer?tab=orders) */
function navigateToHashPath(path: string) {
  window.location.hash = `#${path}`;
  document.getElementById("app-main")?.scrollTo({ top: 0 });
}
