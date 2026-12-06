"use client";

import { ArrowRight, Bell, Crown, LayoutDashboard, LogOut, ShoppingBag } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { CompactLogo } from "@/components/nirookar/logo";
import { useAuth } from "@/hooks/use-auth";
import { goBackOrHome, navigateToView, type ViewId } from "@/lib/navigation";
import { fetchCartCount } from "@/services/market-api";
import { toPersianDigits } from "@shared/installer-catalog";

/** بیلد 022 — نمای سبد خرید (ViewId آن با وظیفه وایرینگ جداگانه به navigation.ts اضافه می‌شود) */
const CART_VIEW = "cart" as ViewId;

/** بیلد 028 — نمای مرکز اعلان‌ها (S10) */
const NOTIFICATIONS_VIEW = "notifications" as ViewId;

/* ── بیلد 028 — زنگ اعلان هدر: بج خوانده‌نشده با نظرسنجی ۳۰ ثانیه (S10) ── */
function HeaderNotificationBell() {
  const { user, adminRole } = useAuth();
  const [unread, setUnread] = useState(0);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const response = await fetch("/api/notifications?limit=1", { credentials: "same-origin" });
      const data = (await response.json()) as { ok?: boolean; unreadCount?: number };
      if (data.ok) setUnread(Number(data.unreadCount ?? 0));
    } catch {
      /* بی‌صدا */
    }
  }, [user]);

  /* بیلد 028 — نظرسنجی خارجی ۳۰ ثانیه‌ای (بدون setState همگام در بدنهٔ اثر) */
  useEffect(() => {
    if (!user) return;
    const timer = window.setInterval(() => void load(), 30_000);
    const first = window.setTimeout(() => void load(), 400);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(first);
    };
  }, [load, user]);

  if (!user || adminRole) return null;

  return (
    <button
      type="button"
      onClick={() => navigateToView(NOTIFICATIONS_VIEW)}
      aria-label={`اعلان‌ها — ${toPersianDigits(unread)} خوانده‌نشده`}
      className="relative flex size-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-brand-navy transition-colors hover:bg-slate-50"
    >
      <Bell className="size-4.5" aria-hidden="true" />
      {unread > 0 ? (
        <span
          aria-hidden="true"
          className="absolute -right-1 -top-1 flex min-w-[18px] items-center justify-center rounded-full bg-brand-coral px-1 py-0.5 text-[9.5px] font-black leading-none text-white"
        >
          {toPersianDigits(unread > 99 ? "99+" : unread)}
        </span>
      ) : null}
    </button>
  );
}

/** نگاشت نقش کاربر عادی به پنل شخصی او */
const PANEL_BY_ROLE: Record<string, ViewId> = {
  customer: "panel-customer",
  installer: "panel-installer",
  shop: "panel-shop",
};

/**
 * ناحیه نشست در هدر صفحه اصلی — «پنل من» / «👑 مدیریت» و «خروج».
 * در همه عرض‌ها (حتی ۳۲۰px) داخل کادر می‌ماند (flex-wrap، بدون هیچ دکمه مخفی).
 */
function HeaderSession() {
  const { user, adminRole, loading, logout } = useAuth();

  if (loading) {
    return <span aria-hidden="true" className="h-9 w-20 animate-pulse rounded-xl bg-slate-100" />;
  }

  if (!user) return null;

  return (
    <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5">
      {adminRole ? (
        <a
          href="#/admin"
          aria-label="اتاق فرمان / مدیریت"
          className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-amber-400 px-3 py-2 text-[12px] font-black text-amber-950 shadow-sm transition-colors hover:bg-amber-500"
        >
          <Crown className="size-4 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">مدیریت</span>
        </a>
      ) : PANEL_BY_ROLE[user.role] ? (
        <button
          type="button"
          onClick={() => navigateToView(PANEL_BY_ROLE[user.role])}
          className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-brand-teal/30 bg-brand-teal-light px-3 py-2 text-[12px] font-black text-brand-teal transition-colors hover:bg-brand-teal/15"
        >
          <LayoutDashboard className="size-4 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap">پنل من</span>
        </button>
      ) : null}
      <span className="min-w-0 max-w-32 truncate rounded-xl bg-brand-slate-light px-2.5 py-2 text-[11.5px] font-bold text-brand-navy">
        {user.displayName}
      </span>
      <button
        type="button"
        onClick={() => void logout()}
        className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-[12px] font-bold text-rose-600 transition-colors hover:bg-rose-50"
      >
        <LogOut className="size-4 shrink-0" aria-hidden="true" />
        <span className="whitespace-nowrap">خروج</span>
      </button>
    </div>
  );
}

/**
 * بیلد 022 — دکمه سبد خرید مشتری در هدر.
 * فقط برای نقش customer؛ شمارنده از /api/cart/count: بار اول + هر ۳۰ ثانیه
 * + با تغییر hash به #/cart + رویداد داخلی «nirookar:cart-changed» از سبد خرید.
 */
function HeaderCartButton() {
  const { user, loading } = useAuth();
  const [count, setCount] = useState<number | null>(null);

  const refreshCount = useCallback(async () => {
    try {
      const data = await fetchCartCount();
      setCount(data.count);
    } catch {
      /* خطا صادقانه نادیده — Badge آخرین مقدار درست را نگه می‌دارد */
    }
  }, []);

  useEffect(() => {
    if (loading || !user || user.role !== "customer") return;
    /* تازه‌سازی اول — خارج از مسیر sync effect (الگوی اشتراک سیستم خارجی) */
    const initial = window.setTimeout(() => void refreshCount(), 0);
    const timer = window.setInterval(() => void refreshCount(), 30_000);
    const onHashChange = () => {
      if (window.location.hash.startsWith("#/cart")) void refreshCount();
    };
    const onCartChanged = () => void refreshCount();
    window.addEventListener("hashchange", onHashChange);
    window.addEventListener("nirookar:cart-changed", onCartChanged);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(timer);
      window.removeEventListener("hashchange", onHashChange);
      window.removeEventListener("nirookar:cart-changed", onCartChanged);
    };
  }, [user, loading, refreshCount]);

  if (loading || !user || user.role !== "customer") return null;

  return (
    <button
      type="button"
      onClick={() => navigateToView(CART_VIEW)}
      aria-label={`سبد خرید${count && count > 0 ? ` — ${toPersianDigits(count)} عدد` : ""}`}
      className="relative flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-brand-teal/30 bg-brand-teal-light px-2.5 text-brand-teal transition-colors hover:bg-brand-teal/15"
    >
      <ShoppingBag className="size-4.5" aria-hidden="true" />
      {count !== null && count > 0 ? (
        <span
          aria-hidden="true"
          className="absolute -right-1 -top-1 flex min-w-[18px] items-center justify-center rounded-full bg-brand-coral px-1 py-0.5 text-[9.5px] font-black leading-none text-white"
        >
          {toPersianDigits(count > 99 ? "99+" : count)}
        </span>
      ) : null}
    </button>
  );
}

interface AppHeaderProps {
  current: ViewId;
}

/**
 * هدر ثابت بالای پوسته اپلیکیشن (App Shell) — نسخه 0.1.3 بیلد 005 (دستور مالک):
 *
 *  - سمت راست: لوگو + نام «نیروکار» — همیشه ثابت، واضح و داخل کادر (shrink-0)
 *    و هرگز با تغییر سایز یا اسکرول از صفحه بیرون نمی‌زند.
 *  - سمت چپ: در «تمام صفحات غیر از خانه» دکمه درشت و خوانای «→ بازگشت» که با
 *    کلیک به صفحه قبلی برمی‌گردد (history.back با fallback به خانه)؛ در صفحه
 *    اصلی فقط دکمه‌های وضعیت کاربر (پنل من / 👑 مدیریت / خروج).
 *
 * هدر بخشی از ستون flex پوسته است (shrink-0)؛ محتوای وسط داخل «main» اسکرول
 * می‌شود و از زیر هدر رد می‌شود — هدر هرگز با اسکرول جابه‌جا نمی‌شود.
 */
export function AppHeader({ current }: AppHeaderProps) {
  const isHome = current === "home";

  return (
    <header className="z-40 flex min-h-14 w-full shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-slate-200 bg-white px-3 py-1.5 shadow-sm sm:px-4">
      <a href="#/" aria-label="نیروکار — صفحه اصلی" className="shrink-0">
        <CompactLogo />
      </a>

      <div className="flex min-w-0 items-center justify-end gap-1.5">
        {/* بیلد 028 — زنگ اعلان هدر (سمت چپ، قبل از سبد) — S10 */}
        <HeaderNotificationBell />
        {/* بیلد 022 — سبد خرید مشتری، همیشه قبل از سایر اجزای سمت چپ */}
        <HeaderCartButton />
        {isHome ? (
          <HeaderSession />
        ) : (
          <button
            type="button"
            onClick={goBackOrHome}
            className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-brand-navy px-3 py-2 text-[12.5px] font-extrabold text-white shadow-sm transition-colors hover:bg-brand-navy/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal/40"
          >
            <ArrowRight className="size-4.5" aria-hidden="true" />
            بازگشت
          </button>
        )}
      </div>
    </header>
  );
}
