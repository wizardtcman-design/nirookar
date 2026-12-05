"use client";

import { Megaphone } from "lucide-react";

import { toPersianDigits } from "@shared/installer-catalog";
import type { CustomerPostCard as PostCardModel } from "@/types/customer-posts";
import { cn } from "@/lib/utils";

/**
 * کارت آگهی مشتری — بیلد 020 — مشترک بین خانه مشتری، صفحه آگهی‌ها و نتایج سرچ.
 * قانون ضد تبانی: هیچ شماره تماسی اینجا نیست — فقط «گفتگو با مشتری».
 */

interface CustomerPostItemCardProps {
  /** کارت کامل از لیست یا کارت سبک از نتایج سرچ — هر دو پذیرفته می‌شود */
  post: PostCardLike;
  onOpen: (postId: string) => void;
  className?: string;
}

/** شکل مشترک کارت آگهی — هم لیست کامل هم کارت سبک نتایج سرچ (بیلد 020) */
export type PostCardLike = Pick<
  PostCardModel,
  "id" | "title" | "excerpt" | "tags" | "budget" | "city" | "photoCover" | "customerInitial" | "ageLabel"
> &
  Partial<Pick<PostCardModel, "budgetLabel" | "neighborhood" | "status">>;

export function CustomerPostItemCard({ post, onOpen, className }: CustomerPostItemCardProps) {
  return (
    <button
      type="button"
      onClick={() => onOpen(post.id)}
      aria-label={`جزئیات آگهی: ${post.title}`}
      className={cn(
        "group flex w-full gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 text-right shadow-sm transition-all hover:border-brand-teal/40 hover:shadow-md",
        className,
      )}
    >
      {/* کاور اولین عکس — یا جای‌نگهدار آگهی */}
      <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-brand-slate-light text-brand-teal">
        {post.photoCover ? (
          <img src={post.photoCover} alt={`عکس آگهی ${post.title}`} className="size-14 rounded-2xl object-cover" />
        ) : (
          <Megaphone className="size-5" aria-hidden="true" />
        )}
      </span>

      <span className="min-w-0 flex-1 space-y-1">
        <span className="flex items-center gap-1.5">
          <span className="min-w-0 truncate text-[13.5px] font-black text-brand-navy">{post.title}</span>
          {post.status && post.status !== "OPEN" ? (
            <span
              className={cn(
                "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold",
                post.status === "FULFILLED" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500",
              )}
            >
              {post.status === "FULFILLED" ? "انجام‌شده" : "بسته‌شده"}
            </span>
          ) : null}
        </span>

        {/* تگ‌ها — chips کوچک */}
        {post.tags.length > 0 ? (
          <span className="flex flex-wrap gap-1">
            {post.tags.slice(0, 3).map((tag) => (
              <span
                key={`${tag.type}-${tag.code}`}
                className="rounded-full bg-brand-teal-light px-2 py-0.5 text-[10px] font-extrabold text-brand-teal-dark"
              >
                {tag.type === "trade" ? "🔧" : "🏪"} {tag.title}
              </span>
            ))}
          </span>
        ) : null}

        <span className="block truncate text-[11.5px] leading-5 text-slate-500">{post.excerpt}</span>

        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10.5px] font-bold text-slate-500">
          <span>💰 {post.budgetLabel}</span>
          <span>📍 {post.city}</span>
          <span>🕒 {post.ageLabel}</span>
          <span className="flex items-center gap-1">
            <span className="flex size-4 items-center justify-center rounded-full bg-brand-navy/10 text-[9px] font-black text-brand-navy" aria-hidden="true">
              {post.customerInitial}
            </span>
            مشتری نیروکار
          </span>
        </span>
      </span>
    </button>
  );
}

/** اسکلتون shimmer کارت آگهی */
export function CustomerPostCardSkeleton() {
  return (
    <div className="flex w-full gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5" aria-busy="true">
      <div className="shimmer size-14 shrink-0 rounded-2xl" />
      <div className="min-w-0 flex-1 space-y-2 py-0.5">
        <div className="shimmer h-4 w-2/3 rounded-full" />
        <div className="shimmer h-3 w-1/3 rounded-full" />
        <div className="shimmer h-3 w-1/2 rounded-full" />
      </div>
    </div>
  );
}
