"use client";

import { Sparkles } from "lucide-react";
import { useEffect, useState } from "react";

import { buildCustomerPromoBanner, type CustomerPromoBanner } from "@shared/installer-catalog";

import { fetchPlatformPromoConfig } from "@/services/showcase-api";

/**
 * بنر شرایط ویژه مشتری — گام ۴ بخش اول (0.1.4).
 *
 * صددرصد پویا از تنظیمات ادمین: اگر «فروش اقساطی (BNPL)» یا «گارانتی نصب» در
 * پنل مدیریت فعال باشد، این نوار اطلاع‌رسانی در صفحه خانه مشتری نمایش داده
 * می‌شود؛ در غیر این صورت اصلاً رندر نمی‌شود (بدون هیچ عدد هاردکد).
 */
export function PromoBanner() {
  const [banner, setBanner] = useState<CustomerPromoBanner | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchPlatformPromoConfig()
      .then((config) => {
        if (!cancelled) {
          setBanner(buildCustomerPromoBanner(config));
        }
      })
      .catch(() => {
        // خطای شبکه — بنر فقط اطلاع‌رسانی است؛ بی‌صدا پنهان می‌ماند
        if (!cancelled) setBanner({ visible: false, text: "" });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!banner?.visible) return null;

  return (
    <div
      role="note"
      aria-label="شرایط ویژه مشتریان نیروکار"
      className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-gradient-to-l from-amber-50 via-white to-amber-50 px-4 py-3 shadow-sm"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-600">
        <Sparkles className="size-5" aria-hidden="true" />
      </span>
      <p className="text-[13px] font-bold leading-6 text-amber-800">{banner.text}</p>
    </div>
  );
}
