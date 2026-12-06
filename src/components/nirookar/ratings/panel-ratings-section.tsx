"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Star } from "lucide-react";
import { toast } from "sonner";

import { toPersianDigits } from "@shared/installer-catalog";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { fetchInstallerRatings, fetchShopRatings, replyToRating, type RatingsSummaryData } from "@/services/ratings-api";

/**
 * بخش «امتیازها» پنل نصاب/فروشگاه — بیلد 025.
 * لیست امتیازها با پاسخ‌دادن (یک‌بار، داخل پنجره)، میانگین معیارها و روند
 * ماهانه. در وب به‌عنوان بخش پروفایل؛ در موبایل هم بخشی از پروفایل است
 * (نه آیتم جدید نوار پایین) — همگام‌سازی طلایی.
 */


export function PanelRatingsSection({
  role,
  userId,
  className,
}: {
  role: "installer" | "shop";
  userId: string;
  className?: string;
}) {
  const [data, setData] = useState<RatingsSummaryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [replyFor, setReplyFor] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [replying, setReplying] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = role === "installer" ? await fetchInstallerRatings(userId) : await fetchShopRatings(userId);
      setData(result);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [role, userId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleReply(ratingId: string) {
    if (replyText.trim().length < 2) {
      toast.error("متن پاسخ را وارد کنید.");
      return;
    }
    setReplying(true);
    try {
      await replyToRating(ratingId, replyText.trim());
      toast.success("پاسخ ثبت شد");
      setReplyFor(null);
      setReplyText("");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در ثبت پاسخ");
    } finally {
      setReplying(false);
    }
  }

  if (loading) {
    return (
      <div aria-busy="true" className={cn("flex h-24 items-center justify-center rounded-2xl border border-slate-200/80 bg-white", className)}>
        <Loader2 className="size-5 animate-spin text-brand-teal" aria-hidden="true" />
      </div>
    );
  }

  if (!data || data.count === 0) {
    return (
      <section className={cn("rounded-2xl border border-slate-200/80 bg-white p-4", className)} aria-label="امتیازها">
        <h2 className="text-sm font-extrabold text-brand-navy">امتیازها</h2>
        <p className="mt-2 rounded-xl bg-slate-50 p-4 text-center text-[11px] text-slate-500">
          هنوز امتیازی ثبت نشده است — پس از تکمیل سفارش‌ها، امتیاز مشتریان اینجا نمایش داده می‌شود.
        </p>
      </section>
    );
  }

  /* روند ماهانه — گروه‌بندی ساده بر اساس ماه میلادی */
  const monthly = new Map<string, { sum: number; count: number }>();
  for (const rating of data.ratings) {
    const month = rating.createdAt.slice(0, 7);
    const entry = monthly.get(month) ?? { sum: 0, count: 0 };
    entry.sum += rating.overallScore;
    entry.count += 1;
    monthly.set(month, entry);
  }

  return (
    <section className={cn("space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4", className)} aria-label="امتیازها">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-extrabold text-brand-navy">امتیازها</h2>
        {data.displayGate.displayable ? (
          <span className="flex items-center gap-1 text-xs font-bold text-brand-navy">
            <Star className="size-4 fill-amber-400 text-amber-400" aria-hidden="true" />
            {data.average?.toLocaleString("fa-IR")} ({toPersianDigits(data.count)} امتیاز)
          </span>
        ) : (
          <span className="text-[11px] font-bold text-slate-500">{data.averageLabelFa ?? "امتیاز کافی ثبت نشده"}</span>
        )}
      </div>

      {/* میانگین معیارها */}
      {Object.keys(data.criteriaAverages).length > 0 ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {Object.entries(data.criteriaAverages).map(([code, value]) => (
            <div key={code} className="rounded-xl bg-slate-50 p-2.5 text-center">
              <p className="text-[10px] text-slate-500">{code === "punctuality" ? "وقت‌شناسی" : code === "satisfaction" ? "رضایت" : code === "quality" ? "کیفیت کار" : code === "product_quality" ? "کیفیت کالا" : code === "shipping_speed" ? "سرعت ارسال" : "پاسخ‌گویی"}</p>
              <p className="text-sm font-black text-brand-navy">{value != null ? value.toLocaleString("fa-IR") : "—"}</p>
            </div>
          ))}
        </div>
      ) : null}

      {/* روند ماهانه */}
      {monthly.size > 0 ? (
        <div className="rounded-xl border border-slate-100 p-3">
          <p className="mb-2 text-[11px] font-bold text-slate-500">روند ماهانه</p>
          <div className="space-y-1.5">
            {[...monthly.entries()].slice(0, 6).map(([month, entry]) => (
              <div key={month} className="flex items-center gap-2 text-[10px]">
                <span dir="ltr" className="w-16 text-slate-400">{month}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-brand-teal" style={{ width: `${Math.min(100, (entry.sum / entry.count / 5) * 100)}%` }} />
                </div>
                <span className="w-8 text-left text-slate-500">{(entry.sum / entry.count).toLocaleString("fa-IR")}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* لیست امتیازها با پاسخ */}
      <ul className="max-h-96 space-y-2 overflow-y-auto">
        {data.ratings.map((rating) => {
          /* پنجره پاسخ سمت سرور کنترل می‌شود — خطای 422 فارسی عیناً نمایش داده می‌شود */
          const canReply = !rating.replyBody;
          return (
            <li key={rating.id} className="rounded-xl border border-slate-100 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-brand-navy">{rating.raterDisplayName}</span>
                <span className="flex items-center gap-0.5" aria-label={`امتیاز ${rating.overallScore.toLocaleString("fa-IR")} از ۵`}>
                  {Array.from({ length: Math.round(rating.overallScore) }).map((_, index) => (
                    <Star key={index} className="size-3 fill-amber-400 text-amber-400" aria-hidden="true" />
                  ))}
                </span>
              </div>
              {rating.comment ? <p className="mt-1.5 text-[11px] leading-5 text-slate-600">{rating.comment}</p> : null}
              {rating.replyBody ? (
                <p className="mt-2 rounded-lg bg-slate-50 p-2 text-[11px] leading-5 text-slate-500">
                  <span className="font-bold text-brand-teal-dark">پاسخ شما: </span>
                  {rating.replyBody}
                </p>
              ) : canReply ? (
                replyFor === rating.id ? (
                  <div className="mt-2 space-y-1.5">
                    <Textarea
                      value={replyText}
                      onChange={(event) => setReplyText(event.target.value.slice(0, 1000))}
                      rows={2}
                      placeholder="پاسخ حرفه‌ای خود را بنویسید..."
                      className="resize-none text-xs"
                    />
                    <div className="flex gap-2">
                      <Button size="sm" disabled={replying} onClick={() => void handleReply(rating.id)}>
                        {replying ? <Loader2 className="size-3 animate-spin" aria-hidden="true" /> : null}
                        ثبت پاسخ
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => { setReplyFor(null); setReplyText(""); }}>
                        انصراف
                      </Button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => { setReplyFor(rating.id); setReplyText(""); }}
                    className="mt-2 rounded-lg border border-brand-teal/40 px-2.5 py-1 text-[10px] font-bold text-brand-teal-dark hover:bg-brand-teal-light/60"
                  >
                    پاسخ‌دادن (فقط یک‌بار)
                  </button>
                )
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
