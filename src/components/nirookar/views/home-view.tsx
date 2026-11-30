"use client";

import { Crown } from "lucide-react";

import { DemoToolbar } from "@/components/nirookar/demo-toolbar";
import { RoleCard } from "@/components/nirookar/role-card";
import { navigateToView } from "@/lib/navigation";
import { ROLE_REGISTRY } from "@/lib/roles";
import { APP_BUILD, APP_BUILD_NOTE, APP_VERSION } from "@/lib/version";

/**
 * صفحه اول اپلیکیشن — بیلد 009 (دستور مالک): خانه فقط دروازه انتخاب نقش‌ها.
 *
 * طبق دستور صریح مالک، صفحه خانه کاملاً خلوت است و «فقط و فقط» شامل
 * کارت‌ها/دکمه‌های انتخاب نقش است:
 *   ۱) مشتری هستم   ۲) نصاب هستم   ۳) فروشگاه دارم   ۴) پنل مدیریت (اتاق فرمان)
 *
 * ⚠️ جدول رقابت ستاره‌ای، فیلتر تخصص‌ها، بنرها و لیست نصاب‌ها که در بیلد 011
 * به خانه اضافه شده بودند، به‌طور کامل حذف و به «پنل مشتری» منتقل شدند.
 */
export function HomeView() {
  return (
    <div className="mx-auto w-full max-w-sm sm:max-w-lg lg:max-w-3xl">
      <div className="mt-4 text-center lg:mt-8">
        <h1 className="text-[28px] font-black text-brand-navy sm:text-3xl lg:text-4xl">خوش آمدید</h1>
        <p className="mt-2 text-sm text-slate-500 lg:text-base">لطفاً نقش خود را برای ورود انتخاب کنید</p>
        <p className="mt-3 text-[13px] leading-7 text-slate-500">
          نیروکار بازارگاه چندخدمتی خدمات فنی، نصب و فروشگاه‌های مرتبط است. ورود با شماره موبایل و رمز عبور انجام
          می‌شود (یا کد تأیید در صورت فعال بودن از پنل مدیریت) و قابلیت‌های اصلی مرحله‌به‌مرحله و با تأیید مالک
          پروژه اضافه می‌شوند.
        </p>
      </div>

      {/* کارت‌های نقش: موبایل ستونی، دسکتاپ سه‌ستونه */}
      <div className="mt-8 grid w-full gap-4 lg:mt-10 lg:grid-cols-3 lg:gap-6">
        {ROLE_REGISTRY.map((role) => (
          <RoleCard key={role.id} role={role} onClick={() => navigateToView(`login-${role.id}`)} />
        ))}
      </div>

      {/* دروازه اتاق فرمان — تنها ورودی غیرنقش صفحه خانه */}
      <button
        type="button"
        onClick={() => navigateToView("admin")}
        aria-label="ورود به پنل مدیریت (اتاق فرمان)"
        className="mt-4 flex min-h-[56px] w-full items-center gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 text-right shadow-sm transition-all hover:-translate-y-0.5 hover:border-amber-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50 lg:mt-6"
      >
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-500">
          <Crown className="size-5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-black text-brand-navy">پنل مدیریت (اتاق فرمان)</span>
          <span className="mt-0.5 block text-[11.5px] leading-5 text-slate-500">
            داشبورد، کاربران، تنظیمات پویا و ماتریس امکانات — ورود مدیران
          </span>
        </span>
      </button>

      <p className="mt-10 flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-slate-400">
        نسخه پیش‌انتشار {APP_VERSION} — بیلد {APP_BUILD} ({APP_BUILD_NOTE})
      </p>

      {/* ابزار نمایشی — سوییچر سریع پنل مدیریت (فقط برای تست مالک، در استقرار عملیاتی مخفی) */}
      <DemoToolbar />
    </div>
  );
}
