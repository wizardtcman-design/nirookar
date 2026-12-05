"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Loader2, Paperclip, RefreshCw, Send } from "lucide-react";
import { toast } from "sonner";

import { compressImageTo200KB } from "@shared/image-compressor";
import { chatApi, type ChatMessageItem, type ChatThreadDetail, type ChatThreadSettings } from "@/services/chat-api";
import { formatJalaliDateTime } from "@/components/nirookar/orders/order-bits";
import { cn } from "@/lib/utils";

/**
 * صفحه گفتگوی چت امن — بیلد ۰۱۸ (دستور مالک، بخش ۱.۴).
 *
 * - حباب‌های پیام + آواتار + تایم‌استمپ شمسی + نشانگر وضعیت (ارسال/دیده‌شده)
 * - بنر سانسور بالای چت: قبل از امانی «🔒 سانسور فعال» / پس از امانی «✅ چت آزاد»
 * - ارسال عکس با فشرده‌ساز تضمینی ۲۰۰KB مشترک
 * - polling با فاصله settings.chat.pollIntervalSeconds (پیش‌فرض ۳ ثانیه)
 * - متن اصلی هرگز سمت ما قابل‌نمایش نیست — سرور متن پس از سانسور می‌دهد
 */

interface ChatConversationViewProps {
  threadId: string;
  /** بازگشت به لیست گفتگوها */
  onBack: () => void;
}

type ViewMode = "loading" | "error" | "ready";

const SENDER_ROLE_LABEL: Record<string, string> = {
  CUSTOMER: "مشتری",
  INSTALLER: "نصاب",
  SHOP: "فروشگاه",
  SYSTEM: "نیروکار",
};

export function ChatConversationView({ threadId, onBack }: ChatConversationViewProps) {
  const [mode, setMode] = useState<ViewMode>("loading");
  const [error, setError] = useState<string | null>(null);
  const [thread, setThread] = useState<ChatThreadDetail | null>(null);
  const [settings, setSettings] = useState<ChatThreadSettings | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);

  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastMessageIdRef = useRef<string | null>(null);
  const pollIntervalRef = useRef<number>(3);

  const scrollToBottom = useCallback((smooth: boolean = false) => {
    requestAnimationFrame(() => {
      const node = scrollRef.current;
      if (node) node.scrollTo({ top: node.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    });
  }, []);

  const load = useCallback(
    async (silent: boolean = false) => {
      if (!silent) setMode((previous) => (previous === "ready" ? "ready" : "loading"));
      try {
        const result = await chatApi.getThread(threadId);
        setThread(result.thread);
        setSettings(result.settings);
        pollIntervalRef.current = Math.max(2, result.settings.pollIntervalSeconds);
        setMessages((previous) => {
          const known = new Set(previous.map((message) => message.id));
          const merged = [...previous, ...result.messages.filter((message) => !known.has(message.id))];
          merged.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
          return merged;
        });
        setMode("ready");
        setError(null);
        const newest = result.messages.at(-1)?.id ?? null;
        if (newest && newest !== lastMessageIdRef.current) {
          const firstLoad = lastMessageIdRef.current === null;
          lastMessageIdRef.current = newest;
          scrollToBottom(firstLoad);
        }
      } catch (loadError) {
        if (!silent) {
          setError(loadError instanceof Error ? loadError.message : "خطا در دریافت گفتگو");
          setMode("error");
        }
      }
    },
    [threadId, scrollToBottom],
  );

  /* بارگذاری اولیه */
  useEffect(() => {
    lastMessageIdRef.current = null;
    setMessages([]);
    void load(false);
  }, [threadId]);

  /* polling زنده با فاصله پویا از تنظیمات (پیش‌فرض ۳ ثانیه) */
  useEffect(() => {
    const timer = window.setInterval(() => void load(true), pollIntervalRef.current * 1000);
    return () => window.clearInterval(timer);
  }, [load, threadId]);

  /* علامت‌گذاری دیده‌شده — هنگام باز شدن و بعد از رسیدن پیام تازه */
  useEffect(() => {
    void chatApi.markRead(threadId).catch(() => undefined);
  }, [threadId, messages.length]);

  const unlocked = thread?.unlocked ?? false;

  async function handleSend() {
    const text = draft.trim();
    if (!text || sending) return;
    if (text.length > (settings?.maxMessageLength ?? 2000)) {
      toast.error(`حداکثر طول پیام ${settings?.maxMessageLength ?? 2000} کاراکتر است.`);
      return;
    }
    setSending(true);
    try {
      const result = await chatApi.sendMessage(threadId, text);
      setDraft("");
      setMessages((previous) => [...previous, result.message]);
      scrollToBottom(true);
      if (result.censor.wasCensored) {
        toast.warning("🔒 بخشی از پیام شما (شماره یا آیدی) حذف شد — تا پرداخت امانی، ارتباط امن داخل اپ است.");
      }
      if (result.censor.warning) {
        toast.error(result.censor.warning);
      }
    } catch (sendError) {
      toast.error(sendError instanceof Error ? sendError.message : "خطا در ارسال پیام");
    } finally {
      setSending(false);
    }
  }

  async function handlePickAttachment(file: File | null) {
    if (!file || uploading) return;
    setUploading(true);
    try {
      const compressed = await compressImageTo200KB(file);
      const result = await chatApi.sendAttachment(threadId, compressed.dataUrl);
      setMessages((previous) => [...previous, result.message]);
      scrollToBottom(true);
      toast.success(`عکس پیوست شد (${Math.round(compressed.compressedKb)}KB پس از فشرده‌سازی)`);
    } catch (uploadError) {
      toast.error(uploadError instanceof Error ? uploadError.message : "خطا در ارسال عکس");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  const sortedMessages = useMemo(
    () => [...messages].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [messages],
  );

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-slate-100" role="dialog" aria-label={`گفتگو با ${thread?.peerName ?? ""}`}>
      {/* سرصفحه */}
      <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-3 py-2.5 shadow-sm">
        <button
          type="button"
          onClick={onBack}
          aria-label="بازگشت به گفتگوها"
          className="flex size-10 items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100"
        >
          <ArrowRight className="size-5" aria-hidden="true" />
        </button>
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-teal-light text-lg" aria-hidden="true">
            {thread?.peerAvatar ?? "💬"}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[14px] font-black text-brand-navy">{thread?.peerName ?? "گفتگو"}</p>
            <p className="text-[11px] text-slate-500">
              {SENDER_ROLE_LABEL[thread?.peerRole ?? ""] ?? ""} {unlocked ? "— چت آزاد" : "— چت امن"}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void load(true)}
          aria-label="به‌روزرسانی"
          className="flex size-10 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100"
        >
          <RefreshCw className="size-4" aria-hidden="true" />
        </button>
      </header>

      {/* بنر سانسور — عیناً طبق دستور مالک */}
      {unlocked ? (
        <div className="border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-center text-[12px] font-extrabold text-emerald-700">
          ✅ چت آزاد — پرداخت امانی انجام شده.
        </div>
      ) : (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-[11.5px] font-bold leading-5 text-amber-800">
          🔒 برای امنیت و گارانتی کار، تا قبل از پرداخت امانی شماره تلفن و آیدی شبکه‌های اجتماعی سانسور می‌شود. پس از
          پرداخت امانی، چت آزاد می‌شود.
        </div>
      )}

      {/* بدنه پیام‌ها */}
      <div ref={scrollRef} className="flex-1 space-y-2 overflow-y-auto px-3 py-3" aria-live="polite">
        {mode === "loading" ? (
          <div className="flex h-full items-center justify-center" aria-busy="true">
            <Loader2 className="size-7 animate-spin text-brand-teal" aria-hidden="true" />
          </div>
        ) : mode === "error" ? (
          <div role="alert" className="mx-auto mt-10 max-w-sm rounded-2xl border border-rose-200 bg-rose-50 p-4 text-center text-sm font-bold text-rose-800">
            {error}
            <button type="button" onClick={() => void load(false)} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-3 py-2 text-[13px] font-black text-white">
              <RefreshCw className="size-4" aria-hidden="true" /> تلاش دوباره
            </button>
          </div>
        ) : (
          sortedMessages.map((message) =>
            message.senderRole === "SYSTEM" ? (
              <div key={message.id} className="mx-auto max-w-md rounded-2xl border border-violet-200 bg-violet-50 px-4 py-2.5 text-center text-[12px] font-bold leading-6 text-violet-700">
                {message.body}
                <span className="mt-1 block text-[10px] font-semibold text-violet-400">{formatJalaliDateTime(message.createdAt)}</span>
              </div>
            ) : (
              <div key={message.id} className={cn("flex items-end gap-2", message.mine ? "flex-row-reverse" : "flex-row")}>
                <span
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-full text-[13px]",
                    message.mine ? "bg-brand-teal/15 text-brand-teal-dark" : "bg-slate-200 text-slate-600",
                  )}
                  aria-hidden="true"
                >
                  {message.mine ? "🙂" : thread?.peerAvatar ?? "👤"}
                </span>
                <div
                  className={cn(
                    "max-w-[78%] rounded-2xl px-3.5 py-2.5 shadow-sm",
                    message.mine
                      ? "rounded-br-md bg-brand-teal text-white"
                      : "rounded-bl-md border border-slate-200 bg-white text-slate-800",
                  )}
                >
                  {message.body ? (
                    <p className={cn("whitespace-pre-wrap break-words text-[13.5px] leading-6", message.mine ? "text-white" : "text-slate-800")}>
                      {message.body}
                    </p>
                  ) : null}
                  {message.attachmentUrl ? (
                    <img
                      src={message.attachmentUrl}
                      alt="پیوست گفتگو"
                      className="mt-1.5 max-h-64 w-full rounded-xl object-cover"
                      loading="lazy"
                    />
                  ) : null}
                  <div className={cn("mt-1 flex items-center gap-1.5 text-[10px]", message.mine ? "text-white/80" : "text-slate-400")}>
                    <span>{formatJalaliDateTime(message.createdAt)}</span>
                    {message.mine ? (
                      <span aria-label={message.readAt ? "دیده‌شده" : "ارسال‌شده"} title={message.readAt ? "دیده‌شده" : "ارسال‌شده"}>
                        {message.readAt ? "✅✅" : "✅"}
                      </span>
                    ) : null}
                    {!message.mine && message.censorStatus !== "CLEAN" ? (
                      <span className="font-bold" title="پلیس سانسور بخشی از این پیام را حذف کرد">
                        🛡️
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
            ),
          )
        )}
      </div>

      {/* نوار ارسال */}
      {mode === "ready" ? (
        <footer className="border-t border-slate-200 bg-white px-3 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
          <div className="flex items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => void handlePickAttachment(event.target.files?.[0] ?? null)}
              aria-hidden="true"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              aria-label="پیوست عکس (فشرده‌ساز ۲۰۰KB)"
              className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition-colors hover:bg-slate-100 disabled:opacity-50"
            >
              {uploading ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <Paperclip className="size-5" aria-hidden="true" />}
            </button>
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void handleSend();
                }
              }}
              rows={1}
              maxLength={settings?.maxMessageLength ?? 2000}
              placeholder={unlocked ? "پیام خود را بنویسید…" : "پیام امن — شماره و آیدی سانسور می‌شود…"}
              aria-label="متن پیام"
              className="max-h-32 min-h-[44px] flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[13.5px] outline-none focus:border-brand-teal"
            />
            <button
              type="button"
              onClick={() => void handleSend()}
              disabled={sending || !draft.trim()}
              aria-label="ارسال پیام"
              className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-teal text-white transition-colors hover:bg-brand-teal-dark disabled:opacity-50"
            >
              {sending ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <Send className="size-5 -scale-x-100" aria-hidden="true" />}
            </button>
          </div>
          <p className="mt-1.5 text-center text-[10px] text-slate-400">
            {unlocked
              ? "چت آزاد — پرداخت امانی انجام شده"
              : `سانسور فعال است — طول پیام حداکثر ${settings?.maxMessageLength ?? 2000} کاراکتر`}
          </p>
        </footer>
      ) : null}
    </div>
  );
}

/** دکمه «شروع گفتگو» — قابل استفاده در پروفایل عمومی نصاب و صفحه فروشگاه */
export function StartChatButton({
  peerRole,
  peerId,
  peerName,
  className,
}: {
  peerRole: "INSTALLER" | "SHOP";
  peerId: string;
  peerName: string;
  className?: string;
}) {
  const [openThreadId, setOpenThreadId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function start() {
    setBusy(true);
    try {
      const thread = await chatApi.openThread(peerRole, peerId);
      setOpenThreadId(thread.id);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در شروع گفتگو");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void start()}
        disabled={busy}
        className={cn(
          "flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 text-[13px] font-extrabold text-slate-700 transition-colors hover:border-brand-teal/40 hover:text-brand-teal disabled:opacity-60",
          className,
        )}
      >
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <span aria-hidden="true">💬</span>}
        شروع گفتگو با {peerName}
      </button>
      {openThreadId ? <ChatConversationView threadId={openThreadId} onBack={() => setOpenThreadId(null)} /> : null}
    </>
  );
}
