"use client";

import { Crown, Truck } from "lucide-react";
import { TRANSPORT_TRADE_KEY } from "@shared/trades";
import { setPresetRegisterTrade } from "@/lib/auth-preset";

import { DemoToolbar } from "@/components/nirookar/demo-toolbar";
import { RoleCard, type RoleCardData } from "@/components/nirookar/role-card";
import { navigateToView } from "@/lib/navigation";
import { ROLE_REGISTRY } from "@/lib/roles";
import { APP_BUILD, APP_BUILD_NOTE, APP_VERSION } from "@/lib/version";

/**
 * صفحه اول اپلیکیشن — بیلد 029 (دستور مالک): همهٔ پنج دروازه با سبک یکسان RoleCard.
 *
 * دروازه‌ها به ترتیب: مشتری، نصاب، فروشگاه، وانت بار، پنل مدیریت — هر پنج کارت
 * با همان کامپوننت RoleCard رندر می‌شوند (سبک یکسان — دستور مالک «ست با سه کارت
 * بالایی»). رفتار گیت‌ها بدون تغییر: وانت بار = فرم ثبت‌نام نصاب با حرفهٔ حمل بار؛
 * ادمین = پنل مدیریت وب.
 */
const VANETBAR_GATE: RoleCardData = {
  entryLabel: "وانت بار هستم",
  subtitle: "ثبت‌نام حمل بار با حرفه وانت بار — پنل مستقل حمل بار",
  icon: Truck,
  theme: "navy",
};

const ADMIN_GATE: RoleCardData = {
  entryLabel: "پنل مدیریت (اتاق فرمان)",
  subtitle: "داشبورد، کاربران، تنظیمات پویا و ماتریس امکانات — ورود مدیران",
  icon: Crown,
  theme: "amber",
};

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

      {/* کارت‌های نقش + گیت وانت بار + گیت ادمین — همه با سبک یکسان RoleCard */}
      <div className="mt-8 grid w-full gap-4 lg:mt-10 lg:grid-cols-3 lg:gap-6">
        {ROLE_REGISTRY.map((role) => (
          <RoleCard key={role.id} role={role} onClick={() => navigateToView(`login-${role.id}`)} />
        ))}
        <RoleCard
          role={VANETBAR_GATE}
          onClick={() => {
            // فرم ثبت‌نام نصاب با حرفه وانت بار از پیش انتخاب‌شده
            setPresetRegisterTrade(TRANSPORT_TRADE_KEY);
            navigateToView("login-installer");
          }}
        />
        <RoleCard role={ADMIN_GATE} onClick={() => navigateToView("admin")} />
      </div>

      <p className="mt-10 flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-slate-400">
        نسخه پیش‌انتشار {APP_VERSION} — بیلد {APP_BUILD} ({APP_BUILD_NOTE})
      </p>

      {/* ابزار نمایشی — سوییچر سریع پنل مدیریت (فقط برای تست مالک، در استقرار عملیاتی مخفی) */}
      <DemoToolbar />
    </div>
  );
}
