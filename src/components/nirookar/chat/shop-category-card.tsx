"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, Store } from "lucide-react";
import { toast } from "sonner";

import { SHOP_CATEGORIES_REGISTRY, getShopCategory } from "@shared/shop-categories";
import { formatTradeLabelList } from "@/components/nirookar/chat/shop-category-format";
import { cn } from "@/lib/utils";

/**
 * کارت «دسته فروشگاه + فروشگاه‌های مکمل کسب‌وکار شما» — بیلد ۰۱۸ (دستور مالک، بخش ۳.۳).
 * - دسته از SHOP_CATEGORIES_REGISTRY (۱۷ دسته) انتخاب و با PATCH /api/shop/category ذخیره می‌شود
 * - پیشنهادهای مکمل از نقشه معکوس شغل→فروشگاه (packages/shared/src/trade-to-shop-map.ts) می‌آید
 * - هیچ دسته‌ای هاردکد نیست — همه از رجیستری مشترک خوانده می‌شود
 */

interface ShopCategoryCardProps {
  /** دسته فعلی پروفایل — از /api/shop/me */
  initialCategoryCode: string | null;
  /** تازه‌سازی پروفایل پدر پس از تغییر */
  onChanged?: () => void;
}

interface CategoryApiResult {
  ok: boolean;
  categoryCode: string;
  complementCategories: { code: string; title: string; icon: string; description: string }[];
  relatedTrades: { key: string; label: string; emoji: string; available: boolean }[];
}

export function ShopCategoryCard({ initialCategoryCode, onChanged }: ShopCategoryCardProps) {
  const [categoryCode, setCategoryCode] = useState<string>(initialCategoryCode ?? "general_tools");
  const [complement, setComplement] = useState<CategoryApiResult["complementCategories"]>([]);
  const [relatedTrades, setRelatedTrades] = useState<CategoryApiResult["relatedTrades"]>([]);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);

  const loadDetail = useCallback(async (code: string) => {
    try {
      const response = await fetch("/api/shop/category", { credentials: "same-origin" });
      const data = (await response.json()) as (CategoryApiResult & { error?: string }) | null;
      if (response.ok && data?.ok) {
        setComplement(data.complementCategories ?? []);
        setRelatedTrades(data.relatedTrades ?? []);
        setCategoryCode(data.categoryCode);
      }
    } catch {
      /* بی‌صدا — کارت پیشنهاد اختیاری است */
    }
  }, []);

  useEffect(() => {
    void loadDetail(initialCategoryCode ?? "");
  }, []);

  async function save(code: string) {
    setSaving(true);
    try {
      const response = await fetch("/api/shop/category", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ categoryCode: code }),
      });
      const data = (await response.json()) as (CategoryApiResult & { error?: string }) | null;
      if (!response.ok || !data?.ok) {
        throw new Error(data?.error ?? "خطا در ذخیره دسته فروشگاه");
      }
      setCategoryCode(code);
      setComplement(data.complementCategories ?? []);
      toast.success(`دسته فروشگاه «${getShopCategory(code)?.title ?? code}» ذخیره شد`);
      onChanged?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در ذخیره دسته فروشگاه");
    } finally {
      setSaving(false);
      setOpen(false);
    }
  }

  const current = getShopCategory(categoryCode);

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm" aria-label="دسته فروشگاه و مکمل‌ها">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-[13px] font-black text-brand-navy">
          <Store className="size-4 text-brand-teal" aria-hidden="true" />
          دسته‌بندی فروشگاه
        </h3>
        <button
          type="button"
          onClick={() => setOpen((previous) => !previous)}
          className="flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-[12px] font-extrabold text-slate-600 transition-colors hover:border-brand-teal/40 hover:text-brand-teal"
          aria-expanded={open}
        >
          <Check className="size-3.5" aria-hidden="true" />
          {current ? `${current.icon} ${current.title}` : "انتخاب دسته"}
        </button>
      </div>
      <p className="text-[11.5px] leading-5 text-slate-500">
        دسته فروشگاه شما کلید «فروشگاه مکمل هر شغل» است — در بیلد ۰۱۹ مشتریان با جستجوی هوشمند شما را از همین دسته پیدا می‌کنند.
      </p>

      {open ? (
        <div className="max-h-72 space-y-1.5 overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50 p-2">
          {SHOP_CATEGORIES_REGISTRY.map((category) => (
            <button
              key={category.code}
              type="button"
              disabled={saving}
              onClick={() => void save(category.code)}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-right transition-colors hover:bg-brand-teal-light/60 disabled:opacity-60",
                category.code === categoryCode ? "bg-brand-teal-light/70" : "bg-white",
              )}
            >
              <span className="text-lg" aria-hidden="true">{category.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[12.5px] font-black text-brand-navy">{category.title}</span>
                <span className="block truncate text-[11px] text-slate-500">{category.description}</span>
              </span>
              {category.code === categoryCode ? (
                <Check className="size-4 shrink-0 text-brand-teal" aria-hidden="true" />
              ) : null}
            </button>
          ))}
          {saving ? (
            <div className="flex items-center justify-center py-2">
              <Loader2 className="size-4 animate-spin text-brand-teal" aria-hidden="true" />
            </div>
          ) : null}
        </div>
      ) : null}

      {/* پیشنهاد «فروشگاه‌های مکمل کسب‌وکار شما» — عیناً طبق دستور مالک */}
      {complement.length > 0 ? (
        <div className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5">
          <p className="text-[12.5px] font-black text-emerald-800">🤝 فروشگاه‌های مکمل کسب‌وکار شما</p>
          <p className="text-[11px] leading-5 text-emerald-700">
            کسب‌وکار شما مکمل {formatTradeLabelList(relatedTrades.map((trade) => trade.label))} است؛ این دسته‌ها در کنار شما بیشترین هم‌افزایی را دارند:
          </p>
          <ul className="flex flex-wrap gap-1.5">
            {complement.map((category) => (
              <li key={category.code} className="rounded-full border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                {category.icon} {category.title}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-3 text-center text-[11.5px] leading-5 text-slate-500">
          برای این دسته هنوز پیشنهاد مکمل ثبت نشده است — از دسته‌های دیگر امتحان کنید.
        </p>
      )}
    </section>
  );
}
