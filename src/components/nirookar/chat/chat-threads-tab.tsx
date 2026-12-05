"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { chatApi, type ChatThreadItem } from "@/services/chat-api";
import { formatJalaliDateTime } from "@/components/nirookar/orders/order-bits";
import { ChatConversationView, StartChatButton } from "@/components/nirookar/chat/chat-conversation";
import { toPersianDigits } from "@shared/installer-catalog";

/**
 * تب «گفتگوهای من» — بیلد ۰۱۸ (دستور مالک، بخش ۱.۴).
 * لیست گفتگوهای کاربر با نام طرف مقابل، آخرین پیام، زمان شمسی و شمارنده
 * خوانده‌نشده؛ همان کامپوننت در پنل مشتری، نصاب و فروشگاه استفاده می‌شود.
 * polling با فاصله پویا از تنظیمات — Badge خوانده‌نشده زنده به‌روز می‌شود.
 */

export function ChatThreadsTab({ roleLabel }: { roleLabel?: string }) {
  const [threads, setThreads] = useState<ChatThreadItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openThreadId, setOpenThreadId] = useState<string | null>(null);
  const [pollSeconds, setPollSeconds] = useState(3);
  const [totalUnread, setTotalUnread] = useState(0);

  const load = useCallback(async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    try {
      const result = await chatApi.listThreads();
      setThreads(result.threads);
      setTotalUnread(result.totalUnread);
      setPollSeconds(Math.max(2, result.settings.pollIntervalSeconds));
      setError(null);
    } catch (loadError) {
      if (!silent) setError(loadError instanceof Error ? loadError.message : "خطا در دریافت گفتگوها");
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
    const timer = window.setInterval(() => void load(true), pollSeconds * 1000);
    return () => window.clearInterval(timer);
  }, [load, pollSeconds]);

  if (openThreadId) {
    return (
      <ChatConversationView
        threadId={openThreadId}
        onBack={() => {
          setOpenThreadId(null);
          void load(true);
        }}
      />
    );
  }

  return (
    <section className="space-y-3" aria-label="گفتگوهای من">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-[15px] font-black text-brand-navy">💬 گفتگوهای من</h2>
          <p className="mt-0.5 text-[11.5px] text-slate-500">
            {roleLabel ? `گفتگوهای امن ${roleLabel} در نیروکار` : "گفتگوهای امن با نصاب‌ها و فروشگاه‌ها"}
            {totalUnread > 0 ? ` — ${toPersianDigits(totalUnread)} پیام خوانده‌نشده` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load(true)}
          aria-label="به‌روزرسانی گفتگوها"
          className="flex size-10 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition-colors hover:bg-slate-100"
        >
          <RefreshCw className="size-4" aria-hidden="true" />
        </button>
      </div>

      {loading ? (
        <div className="flex h-40 items-center justify-center" aria-busy="true">
          <Loader2 className="size-7 animate-spin text-brand-teal" aria-hidden="true" />
        </div>
      ) : error ? (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-800">
          {error}
        </div>
      ) : threads.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
          <p className="text-3xl" aria-hidden="true">💬</p>
          <p className="mt-2 text-[13.5px] font-black text-brand-navy">هنوز گفتگویی ندارید</p>
          <p className="mt-1 text-[12px] leading-6 text-slate-500">
            از ویترین نصاب‌ها یا پروفایل فروشگاه‌ها با دکمه «شروع گفتگو» اولین پیام امن خود را بفرستید. سانسور شماره و
            آیدی تا پرداخت امانی فعال است تا گارانتی کار حفظ شود.
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {threads.map((thread) => (
            <li key={thread.id}>
              <button
                type="button"
                onClick={() => setOpenThreadId(thread.id)}
                className="flex w-full items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 text-right shadow-sm transition-all hover:-translate-y-0.5 hover:border-brand-teal/40 hover:shadow-md"
              >
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-teal-light text-lg" aria-hidden="true">
                  {thread.peerAvatar}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-[13.5px] font-black text-brand-navy">{thread.peerName}</span>
                    {thread.unreadCount > 0 ? (
                      <span className="shrink-0 rounded-full bg-brand-teal px-2 py-0.5 text-[10.5px] font-black text-white">
                        {toPersianDigits(thread.unreadCount)}
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 block truncate text-[12px] text-slate-600">
                    {thread.lastMessagePreview ?? "گفتگوی تازه — هنوز پیامی نیست"}
                  </span>
                  <span className="mt-0.5 flex items-center gap-2 text-[10.5px] text-slate-400">
                    <span>{thread.lastMessageAt ? formatJalaliDateTime(thread.lastMessageAt) : ""}</span>
                    {thread.unlocked ? <span className="font-bold text-emerald-600">✅ چت آزاد</span> : <span className="font-bold text-amber-600">🔒 سانسور فعال</span>}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export { StartChatButton };
