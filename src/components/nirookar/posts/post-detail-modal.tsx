"use client";

import { useCallback, useEffect, useState } from "react";
import { Hand, Loader2, Lock, MessagesSquare, Pencil, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { toPersianDigits } from "@shared/installer-catalog";
import { CUSTOMER_POST_STATUS_FA } from "@shared/customer-posts";
import { ChatConversationView } from "@/components/nirookar/chat/chat-conversation";
import type { CustomerPostCard, CustomerPostDetailResponse } from "@/types/customer-posts";
import { cn } from "@/lib/utils";

/**
 * جزئیات آگهی مشتری — بیلد 020 (دستور مالک، بخش ۷.۲).
 *
 * - عنوان، توضیحات کامل، تگ‌ها، بودجه، عکس‌ها (گالری با نورافکن ساده)
 * - اطلاعات مشتری: حرف اول + شهر + تاریخ ثبت — ⚠️ شماره تماس هرگز نیست
 * - «💬 گفتگو با مشتری» برای نصاب/فروشگاه — ایجاد thread چت امن ۰۱۸
 * - «✋ اعلام آمادگی» — همان مسیر چت + ثبت در AuditLog (بدون سفارش)
 * - مالک: «ویرایش» و «بستن/حذف»
 */

interface PostDetailModalProps {
  postId: string | null;
  /** نقش کاربر جاری — برای نشان دادن دکمه‌های درست */
  viewerRole: "customer" | "installer" | "shop" | "admin" | null;
  onClose: () => void;
  /** پس از تغییر آگهی (بستن/حذف/ویرایش) */
  onChanged: () => void;
  /** باز کردن فرم ویرایش */
  onEdit: (post: CustomerPostCard, description: string, photos: string[]) => void;
}

export function PostDetailModal({ postId, viewerRole, onClose, onChanged, onEdit }: PostDetailModalProps) {
  const [post, setPost] = useState<CustomerPostCard | null>(null);
  const [description, setDescription] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [readyBusy, setReadyBusy] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const load = useCallback(async (id: string) => {
    setLoading(true);
    setError(null);
    setPost(null);
    setThreadId(null);
    try {
      const response = await fetch(`/api/customer-posts/${id}`, { credentials: "same-origin" });
      const data = (await response.json()) as CustomerPostDetailResponse & { error?: string };
      if (!response.ok || !data.ok) throw new Error(data.error ?? "خطا در دریافت آگهی");
      setPost(data.post);
      setDescription(data.description);
      setPhotos(data.photos);
      setIsOwner(data.isOwner);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "خطا در دریافت آگهی");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!postId) return;
    void load(postId);
  }, [postId, load]);

  async function startChat() {
    if (!post) return;
    setReadyBusy(true);
    try {
      const response = await fetch(`/api/customer-posts/${post.id}/chat`, {
        method: "POST",
        credentials: "same-origin",
      });
      const data = (await response.json()) as { ok?: boolean; threadId?: string; error?: string };
      if (!response.ok || !data.ok || !data.threadId) throw new Error(data.error ?? "خطا در شروع گفتگو");
      setThreadId(data.threadId);
      toast.success("گفتگو با مشتری باز شد — پلیس ضد تبانی فعال است.");
    } catch (chatError) {
      toast.error(chatError instanceof Error ? chatError.message : "خطا در شروع گفتگو");
    } finally {
      setReadyBusy(false);
    }
  }

  async function changeStatus(nextStatus: "CLOSED" | "FULFILLED" | "OPEN") {
    if (!post) return;
    setStatusBusy(true);
    try {
      const response = await fetch(`/api/customer-posts/${post.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) throw new Error(data.error ?? "خطا در تغییر وضعیت");
      toast.success(nextStatus === "OPEN" ? "آگهی دوباره فعال شد" : `آگهی ${CUSTOMER_POST_STATUS_FA[nextStatus]} شد`);
      onChanged();
      await load(post.id);
    } catch (statusError) {
      toast.error(statusError instanceof Error ? statusError.message : "خطا در تغییر وضعیت");
    } finally {
      setStatusBusy(false);
    }
  }

  async function deletePost() {
    if (!post) return;
    if (!window.confirm(`آگهی «${post.title}» برای همیشه حذف شود؟ این عملیات بازگشت‌پذیر نیست.`)) return;
    setStatusBusy(true);
    try {
      const response = await fetch(`/api/customer-posts/${post.id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const data = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) throw new Error(data.error ?? "خطا در حذف آگهی");
      toast.success("آگهی حذف شد");
      onChanged();
      onClose();
    } catch (deleteError) {
      toast.error(deleteError instanceof Error ? deleteError.message : "خطا در حذف آگهی");
    } finally {
      setStatusBusy(false);
    }
  }

  if (!postId) return null;

  const canChat = !isOwner && (viewerRole === "installer" || viewerRole === "shop");
  const canManage = isOwner && viewerRole === "customer";

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="جزئیات آگهی مشتری"
        className="fixed inset-0 z-50 flex items-end justify-center bg-brand-navy/40 backdrop-blur-sm sm:items-center sm:p-4"
        onClick={onClose}
      >
        <div
          className="scrollbar-thin max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
          onClick={(event) => event.stopPropagation()}
        >
          {loading ? (
            <div className="flex h-64 items-center justify-center" aria-busy="true">
              <Loader2 className="size-7 animate-spin text-brand-teal" aria-hidden="true" />
            </div>
          ) : error ? (
            <div role="alert" className="flex flex-col items-center gap-3 p-8 text-center">
              <p className="text-sm font-bold text-rose-700">{error}</p>
              <button type="button" onClick={onClose} className="min-h-[44px] rounded-xl border border-slate-200 px-4 text-[12.5px] font-extrabold text-slate-600">
                بستن
              </button>
            </div>
          ) : post ? (
            <>
              {/* هدر گرادیان سرمه‌ای */}
              <div className="relative rounded-t-3xl bg-gradient-to-bl from-brand-navy via-brand-navy to-slate-700 p-5 text-white">
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="بستن جزئیات آگهی"
                  className="absolute left-4 top-4 flex size-9 items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
                <div className="flex items-center gap-3">
                  <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white/10 text-xl font-black" aria-hidden="true">
                    {post.customerInitial}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-[16px] font-black leading-6">{post.title}</h2>
                    <p className="mt-1 text-[11.5px] font-bold text-white/80">
                      🕒 {post.ageLabel} · 📍 {post.city}{post.neighborhood ? ` — ${post.neighborhood}` : ""}
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {post.tags.map((tag) => (
                    <span key={`${tag.type}-${tag.code}`} className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-extrabold">
                      {tag.type === "trade" ? "🔧" : "🏪"} {tag.title}
                    </span>
                  ))}
                  <span className="rounded-full bg-amber-400/90 px-2.5 py-1 text-[11px] font-black text-brand-navy">
                    💰 {post.budgetLabel}
                  </span>
                  {post.status !== "OPEN" ? (
                    <span className="rounded-full bg-white/20 px-2.5 py-1 text-[11px] font-extrabold">
                      {CUSTOMER_POST_STATUS_FA[post.status]}
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="space-y-4 p-4 sm:p-5">
                {/* توضیحات کامل */}
                <section aria-label="توضیحات آگهی">
                  <h3 className="mb-1.5 text-[13.5px] font-black text-brand-navy">توضیحات کامل</h3>
                  <p className="whitespace-pre-wrap text-[13px] leading-7 text-slate-600">{description}</p>
                </section>

                {/* عکس‌ها */}
                {photos.length > 0 ? (
                  <section aria-label="عکس‌های آگهی">
                    <h3 className="mb-2 text-[13.5px] font-black text-brand-navy">
                      عکس‌ها ({toPersianDigits(String(photos.length))})
                    </h3>
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {photos.map((photo, index) => (
                        <button
                          key={index}
                          type="button"
                          onClick={() => setLightboxIndex(index)}
                          aria-label={`بزرگ‌نمایی عکس ${toPersianDigits(String(index + 1))}`}
                          className="shrink-0"
                        >
                          <img src={photo} alt={`عکس ${toPersianDigits(String(index + 1))} آگهی`} className="size-24 rounded-xl border border-slate-200 object-cover" />
                        </button>
                      ))}
                    </div>
                  </section>
                ) : null}

                {/* باکس قفل تماس — قانون ضد زد و بند */}
                <section aria-label="حریم تماس" className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
                  <p className="flex items-center gap-1.5 text-[12.5px] font-black text-amber-800">
                    <Lock className="size-4 shrink-0" aria-hidden="true" />
                    🔒 شماره تماس مشتری مخفی است
                  </p>
                  <p className="text-[11.5px] leading-5 text-amber-700">
                    برای جلوگیری از معاملات خارج از سامانه، تماس مستقیم وجود ندارد — گفتگوی امن با پلیس ضد تبانی از همین‌جا شروع می‌شود.
                  </p>
                </section>

                {/* اکشن‌ها */}
                <div className="space-y-2">
                  {canChat && post.status !== "CLOSED" ? (
                    <button
                      type="button"
                      onClick={() => void startChat()}
                      disabled={readyBusy}
                      className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-l from-brand-teal to-brand-teal-dark text-[13px] font-extrabold text-white shadow-sm disabled:opacity-60"
                    >
                      {readyBusy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <MessagesSquare className="size-4" aria-hidden="true" />}
                      💬 گفتگو با مشتری
                    </button>
                  ) : null}

                  {canChat && post.status !== "CLOSED" ? (
                    <button
                      type="button"
                      onClick={() => void startChat()}
                      disabled={readyBusy}
                      className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 text-[12.5px] font-extrabold text-amber-800 transition-colors hover:bg-amber-100 disabled:opacity-60"
                    >
                      <Hand className="size-4" aria-hidden="true" />
                      ✋ اعلام آمادگی برای این کار
                    </button>
                  ) : null}

                  {isOwner && viewerRole === "customer" ? (
                    <p className="rounded-2xl border border-brand-teal/30 bg-brand-teal-light/50 p-3 text-[11.5px] leading-5 text-brand-teal-dark">
                      این آگهی خودتان است — نصاب‌ها و فروشگاه‌های مرتبط با تگ‌های آن اعلان دریافت کرده‌اند و می‌توانند گفتگو را شروع کنند؛ گفتگوها در تب «گفتگوهای من» ظاهر می‌شود.
                    </p>
                  ) : null}

                  {canManage ? (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          onEdit(post, description, photos);
                          onClose();
                        }}
                        className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[12.5px] font-extrabold text-slate-700 hover:border-brand-teal/40"
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                        ویرایش
                      </button>
                      {post.status === "OPEN" ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void changeStatus("FULFILLED")}
                            disabled={statusBusy}
                            className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-[12.5px] font-extrabold text-emerald-700 disabled:opacity-60"
                          >
                            انجام شد ✓
                          </button>
                          <button
                            type="button"
                            onClick={() => void changeStatus("CLOSED")}
                            disabled={statusBusy}
                            className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-[12.5px] font-extrabold text-slate-600 disabled:opacity-60"
                          >
                            بستن آگهی
                          </button>
                        </>
                      ) : post.status === "CLOSED" ? (
                        <button
                          type="button"
                          onClick={() => void changeStatus("OPEN")}
                          disabled={statusBusy}
                          className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-brand-teal/40 bg-brand-teal-light/60 px-3 text-[12.5px] font-extrabold text-brand-teal-dark disabled:opacity-60"
                        >
                          فعال‌سازی دوباره
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => void deletePost()}
                        disabled={statusBusy}
                        className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 text-[12.5px] font-extrabold text-rose-600 disabled:opacity-60"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                        حذف
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>

      {/* نورافکن عکس‌ها */}
      {lightboxIndex !== null && photos[lightboxIndex] ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="نمایش بزرگ عکس"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-brand-navy/80 p-4"
          onClick={() => setLightboxIndex(null)}
        >
          <img
            src={photos[lightboxIndex]}
            alt={`عکس ${toPersianDigits(String((lightboxIndex ?? 0) + 1))} آگهی`}
            className="max-h-[85vh] max-w-full rounded-2xl object-contain"
          />
          <button
            type="button"
            onClick={() => setLightboxIndex(null)}
            aria-label="بستن بزرگ‌نمایی"
            className={cn(
              "absolute left-4 top-4 flex size-10 items-center justify-center rounded-full bg-white/15 text-white",
            )}
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* گفتگوی امن بیلد ۰۱۸ */}
      {threadId ? <ChatConversationView threadId={threadId} onBack={() => setThreadId(null)} /> : null}
    </>
  );
}
