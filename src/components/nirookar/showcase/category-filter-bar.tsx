"use client";

import { DECOR_SERVICE_CATEGORIES } from "@shared/installer-catalog";

import { cn } from "@/lib/utils";

interface CategoryFilterBarProps {
  /** کلید دسته انتخاب‌شده — «all» برای همه خدمات */
  value: string;
  onChange: (categoryKey: string) => void;
  disabled?: boolean;
}

/**
 * نوار دسته‌بندی خدمات دکوراسیون و ساختمان — گام ۴ بخش اول (0.1.4).
 *
 * دکمه‌های فیلتر تخصص‌ها بالای جدول رقابت ستاره‌ای؛ منبع داده از هسته مشترک
 * (DECOR_SERVICE_CATEGORIES) تا وب و موبایل همیشه هماهنگ باشند.
 */
export function CategoryFilterBar({ value, onChange, disabled }: CategoryFilterBarProps) {
  return (
    <div
      role="group"
      aria-label="فیلتر دسته‌بندی خدمات"
      className="flex w-full gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {DECOR_SERVICE_CATEGORIES.map((category) => {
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
            {category.label}
          </button>
        );
      })}
    </div>
  );
}
