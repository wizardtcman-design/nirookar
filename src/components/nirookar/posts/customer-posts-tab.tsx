"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, Megaphone, Plus, RefreshCw } from "lucide-react";

import { AVAILABLE_TRADES } from "@shared/trades";
import { AVAILABLE_SHOP_CATEGORIES } from "@shared/shop-categories";
import { toPersianDigits } from "@shared/installer-catalog";
import { CustomerPostItemCard, CustomerPostCardSkeleton } from "@/components/nirookar/posts/customer-post-card";
import { PostFormModal } from "@/components/nirookar/posts/post-form-modal";
import { PostDetailModal } from "@/components/nirookar/posts/post-detail-modal";
import type { CustomerPostCard, CustomerPostsListResponse } from "@/types/customer-posts";
import { cn } from "@/lib/utils";

/**
 * صفحه «📢 آگهی‌های مشتریان» — بیلد 020 (دستور مالک، بخش ۷.۳).
 *
 * - لیست آگهی‌های OPEN همه مشتری‌ها + فیلتر چیپ دسته (شغل + دسته فروشگاه) +
 *   مرتب‌سازی (جدیدترین / بودجه بالاتر / بودجه پایین‌تر)
 * - برای مشتری: تب «آگهی‌های من» (هر سه وضعیت) + دکمه بزرگ «ثبت آگهی جدید»
 * - کلیک کارت → جزئیات کامل با گفتگو/اعلام آمادگی/مدیریت مالک
 */

interface CustomerPostsTabProps {
  viewerRole: "customer" | "installer" | "shop" | "admin" | null;
  viewerCity: string;
}

type PostsSort = "newest" | "budgetHigh" | "budgetLow";

const SORT_OPTIONS: readonly { value: PostsSort; label: string }[] = [
  { value: "newest", label: "جدیدترین" },
  { value: "budgetHigh", label: "بودجه بالاتر" },
  { value: "budgetLow", label: "بودجه پایین‌تر" },
];

export function CustomerPostsTab({ viewerRole, viewerCity }: CustomerPostsTabProps) {
  const [activeScope, setActiveScope] = useState<"public" | "mine">(viewerRole === "customer" ? "public" : "public");
  const [activeTag, setActiveTag] = useState("all");
  const [sort, setSort] = useState<PostsSort>("newest");
  const [posts, setPosts] = useState<CustomerPostCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<CustomerPostCard | null>(null);
  const [editingDescription, setEditingDescription] = useState("");
  const [editingPhotos, setEditingPhotos] = useState<string[]>([]);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);

  /* سقف‌ها از تنظیمات ادمین — با fallback پیش‌فرض هسته مشترک */
  const [maxPhotos, setMaxPhotos] = useState(5);
  const [requireBudget, setRequireBudget] = useState(false);
  const [cities, setCities] = useState<string[]>(["بم"]);

  useEffect(() => {
    fetch("/api/platform/config", { credentials: "same-origin" })
      .then((response) => response.json())
      .then((data: {
        cities?: string[];
        customerPosts?: { maxPhotosPerPost?: number; requireBudget?: boolean };
      }) => {
        if (Array.isArray(data.cities) && data.cities.length > 0) setCities(data.cities);
        if (typeof data.customerPosts?.maxPhotosPerPost === "number") setMaxPhotos(data.customerPosts.maxPhotosPerPost);
        if (typeof data.customerPosts?.requireBudget === "boolean") setRequireBudget(data.customerPosts.requireBudget);
      })
      .catch(() => undefined);
  }, []);

  const loadPosts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set("sort", sort);
      params.set("pageSize", "12");
      if (activeTag !== "all") params.set("tagCode", activeTag);
      if (activeScope === "mine") {
        params.set("mine", "1");
      } else {
        params.set("status", "OPEN");
      }
      const response = await fetch(`/api/customer-posts?${params.toString()}`, { credentials: "same-origin" });
      const data = (await response.json()) as CustomerPostsListResponse & { error?: string };
      if (!response.ok || !data.ok) throw new Error(data.error ?? "خطا در دریافت آگهی‌ها");
      setPosts(data.posts);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "خطا در دریافت آگهی‌ها");
    } finally {
      setLoading(false);
    }
  }, [activeTag, sort, activeScope]);

  useEffect(() => {
    void loadPosts();
  }, [loadPosts]);

  function openCreate() {
    setEditingPost(null);
    setEditingDescription("");
    setEditingPhotos([]);
    setFormOpen(true);
  }

  function handleEdit(post: CustomerPostCard, description: string, photos: string[]) {
    setEditingPost(post);
    setEditingDescription(description);
    setEditingPhotos(photos);
    setFormOpen(true);
  }

  return (
    <section aria-label="آگهی‌های مشتریان" className="space-y-4">
      {/* نوار scope — فقط مشتری تب «آگهی‌های من» دارد */}
      <div className="flex items-center gap-2">
        <div role="tablist" aria-label="دامنه آگهی‌ها" className="grid flex-1 grid-cols-2 gap-2">
          {([
            { id: "public" as const, label: "📢 آگهی‌های مشتریان" },
            ...(viewerRole === "customer" ? [{ id: "mine" as const, label: "📋 آگهی‌های من" }] : []),
          ]).map((scope) => (
            <button
              key={scope.id}
              type="button"
              role="tab"
              aria-selected={activeScope === scope.id}
              onClick={() => setActiveScope(scope.id)}
              className={cn(
                "min-h-[44px] rounded-2xl border px-3 text-[12.5px] font-extrabold transition-colors",
                activeScope === scope.id
                  ? "border-brand-teal bg-brand-teal text-white shadow-sm"
                  : "border-slate-200 bg-white text-slate-500 hover:border-brand-teal/40",
              )}
            >
              {scope.label}
            </button>
          ))}
        </div>
        {viewerRole === "customer" ? (
          <button
            type="button"
            onClick={openCreate}
            aria-label="ثبت آگهی جدید"
            className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-2xl bg-gradient-to-l from-brand-teal to-brand-teal-dark px-3.5 text-[12.5px] font-extrabold text-white shadow-sm"
          >
            <Plus className="size-4" aria-hidden="true" />
            ثبت آگهی
          </button>
        ) : null}
      </div>

      {/* چیپ‌های دسته — خدمات + فروشگاه (پویا از رجیستری‌ها) */}
      <div className="scrollbar-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="فیلتر دسته آگهی">
        <CategoryPill active={activeTag === "all"} label="همه" icon="✨" onClick={() => setActiveTag("all")} />
        {AVAILABLE_TRADES.map((trade) => (
          <CategoryPill
            key={trade.key}
            active={activeTag === trade.key}
            label={trade.label}
            icon={trade.emoji ?? "🔧"}
            onClick={() => setActiveTag(trade.key)}
          />
        ))}
        {AVAILABLE_SHOP_CATEGORIES.map((category) => (
          <CategoryPill
            key={category.code}
            active={activeTag === category.code}
            label={category.title}
            icon={category.icon}
            onClick={() => setActiveTag(category.code)}
          />
        ))}
      </div>

      {/* مرتب‌سازی */}
      <div className="flex items-center gap-2">
        <label htmlFor="posts-sort" className="text-[12px] font-extrabold text-slate-500">
          مرتب‌سازی:
        </label>
        <select
          id="posts-sort"
          value={sort}
          onChange={(event) => setSort(event.target.value as PostsSort)}
          className="min-h-[40px] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-[12.5px] font-extrabold text-brand-navy outline-none focus:border-brand-teal"
        >
          {SORT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => void loadPosts()}
          aria-label="تازه‌سازی آگهی‌ها"
          className="flex size-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition-colors hover:border-brand-teal/40 hover:text-brand-teal"
        >
          <RefreshCw className="size-4" aria-hidden="true" />
        </button>
      </div>

      {/* دکمه بزرگ ثبت آگهی — فقط مشتری و در تب عمومی */}
      {viewerRole === "customer" && activeScope === "public" ? (
        <button
          type="button"
          onClick={openCreate}
          className="flex w-full items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-brand-teal/40 bg-brand-teal-light/40 p-4 text-[13px] font-extrabold text-brand-teal-dark transition-colors hover:bg-brand-teal-light"
        >
          <Megaphone className="size-4.5" aria-hidden="true" />
          ➕ ثبت آگهی جدید — «چه چیزی لازم دارید؟»
        </button>
      ) : null}

      {/* محتوا */}
      {loading ? (
        <div className="space-y-2.5">
          {Array.from({ length: 4 }).map((_, index) => (
            <CustomerPostCardSkeleton key={index} />
          ))}
        </div>
      ) : error ? (
        <div role="alert" className="flex flex-col items-start gap-3 rounded-3xl border border-rose-200 bg-rose-50 p-5">
          <p className="text-sm font-bold text-rose-800">{error}</p>
          <button
            type="button"
            onClick={() => void loadPosts()}
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-300 bg-white px-4 py-2 text-[12.5px] font-extrabold text-rose-700"
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            تلاش دوباره
          </button>
        </div>
      ) : posts.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-brand-slate-light/40 p-8 text-center">
          <p className="text-3xl" aria-hidden="true">📢</p>
          <p className="mt-2 text-[14px] font-black text-brand-navy">
            {activeScope === "mine" ? "هنوز آگهی‌ای ثبت نکرده‌اید." : "هنوز آگهی فعالی در این دسته نیست."}
          </p>
          <p className="mt-1 text-[12px] leading-6 text-slate-500">
            {viewerRole === "customer"
              ? "نیاز خود را ثبت کنید تا نصاب‌ها و فروشگاه‌های مرتبط به شما پیام بدهند."
              : "به‌محض ثبت آگهی جدید در دسته‌های مرتبط با شما، اعلان می‌گیرید."}
          </p>
          {viewerRole === "customer" ? (
            <button
              type="button"
              onClick={openCreate}
              className="mt-4 min-h-[44px] rounded-2xl bg-gradient-to-l from-brand-teal to-brand-teal-dark px-5 text-[12.5px] font-extrabold text-white"
            >
              ➕ ثبت اولین آگهی
            </button>
          ) : null}
        </div>
      ) : (
        <div className="space-y-2.5">
          {posts.map((post) => (
            <CustomerPostItemCard key={post.id} post={post} onOpen={setSelectedPostId} />
          ))}
          {posts.length >= 12 ? (
            <p className="text-center text-[11px] font-bold text-slate-400">
              ۱۲ آگهی تازه نمایش داده شد — برای آگهی‌های بیشتر از فیلتر دسته استفاده کنید.
            </p>
          ) : null}
        </div>
      )}

      {/* فرم ثبت/ویرایش */}
      <PostFormModal
        open={formOpen}
        editing={editingPost}
        editingDescription={editingDescription}
        editingPhotos={editingPhotos}
        defaultCity={viewerCity || cities[0] || "بم"}
        cities={cities}
        maxPhotos={maxPhotos}
        requireBudget={requireBudget}
        onClose={() => setFormOpen(false)}
        onSaved={() => void loadPosts()}
      />

      {/* جزئیات آگهی */}
      <PostDetailModal
        postId={selectedPostId}
        viewerRole={viewerRole}
        onClose={() => setSelectedPostId(null)}
        onChanged={() => void loadPosts()}
        onEdit={handleEdit}
      />
    </section>
  );
}

function CategoryPill({ active, label, icon, onClick }: { active: boolean; label: string; icon: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[12px] font-extrabold transition-colors",
        active
          ? "border-brand-teal bg-brand-teal text-white shadow-sm"
          : "border-slate-200 bg-white text-slate-600 hover:border-brand-teal/40",
      )}
    >
      <span aria-hidden="true">{icon}</span>
      {label}
    </button>
  );
}

/** دکمه «مشاهده همه» سکشن‌های خانه — به تب آگهی‌ها می‌برد */
export function SeeAllPostsButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-2xl border border-brand-teal/40 bg-brand-teal-light/60 text-[12.5px] font-extrabold text-brand-teal-dark transition-colors hover:bg-brand-teal-light"
    >
      مشاهده همه آگهی‌ها
      <ChevronLeft className="size-4" aria-hidden="true" />
    </button>
  );
}
