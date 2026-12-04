"use client";

import { SHOWCASE_FILTER_CATEGORIES } from "@shared/installer-catalog";

import { cn } from "@/lib/utils";

interface CategoryFilterBarProps {
  /** کلید شغل انتخاب‌شده — «all» برای همه خدمات */
  value: string;
  onChange: (categoryKey: string) => void;
  disabled?: boolean;
}

/**
 * نوار فیلتر ویترین — بیلد 013 (دستور مالک):
 * داده از رجیستری مشاغل ساختمانی (TRADES_REGISTRY.available=true) خوانده
 * می‌شود؛ الان ۴ شغل + «همه خدمات». اگر ادمین فردا شغل جدیدی فعال کند،
 * بدون هیچ تغییر کد در همین نوار ظاهر می‌شود.
 */
export function CategoryFilterBar({ value, onChange, disabled }: CategoryFilterBarProps) {
  return (
    <div
      role="group"
      aria-label="فیلتر مشاغل ویترین"
      className="flex w-full gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {SHOWCASE_FILTER_CATEGORIES.map((category) => {
        const isActive = category.key === value;
        return (
          <button
            key={category.key}
            type="button"
            disabled={disabled}
            aria-pressed={isActive}
            onClick={() => onChange(category.key)}
            className={cn(
              "min-h-[40px] shrink-0 rounded-full border px-4 text-[12.5px] font-bold transition-colors",
              "disabled:cursor-not-allowed disabled:opacity-60",
              isActive
                ? "border-brand-teal bg-brand-teal text-white shadow-sm"
                : "border-slate-200 bg-white text-slate-600 hover:border-brand-teal/40 hover:text-brand-teal",
            )}
          >
            {category.emoji ? <span aria-hidden="true">{category.emoji} </span> : null}
            {category.label}
          </button>
        );
      })}
    </div>
  );
}
