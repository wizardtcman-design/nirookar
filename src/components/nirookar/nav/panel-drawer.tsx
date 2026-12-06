"use client";

/**
 * بیلد 026 — منوی کشویی (Drawer) همه پنل‌ها — طبق دستور مالک:
 *
 * - دکمه سه‌خط دقیقاً زیر «آواتار + نام + نقش» در سمت راست (RTL)؛
 * - منو از سمت راست باز می‌شود؛ بستن با backdrop، دکمه بازگشت و ESC (وب)؛
 * - عرض حداکثر ۳۶۰px و احترام به safe-area؛
 * - دسته‌ها و آیتم‌ها از NAV_REGISTRY مشترک هسته (وب و موبایل یک رجیستری، دو رندر)؛
 * - آیتم‌های شکایات با complaints.enabled=false مخفی می‌شوند؛
 * - بج تعداد برای گفتگو/اعلان/شکایت باز؛
 * - نشانگر مسیر فعال + بستن خودکار پس از انتخاب؛
 * - نوار پایین دست‌نخورده می‌ماند — منو افزودنی است نه جایگزین.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Menu, X } from "lucide-react";

import {
  NAV_REGISTRY,
  type DashboardType,
  type NavCategory,
  type NavItem,
} from "@shared/auth-core";
import { toPersianDigits } from "@shared/installer-catalog";
import { navigateToView, useAppView, type ViewId } from "@/lib/navigation";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";

/** پیمایش مشترک — مسیرهای رجیستری → نمای وب + تب پنل (رویداد سراسری) */
function navigateNavItem(route: string) {
  const [path, query] = route.split("?");
  const tab = new URLSearchParams(query ?? "").get("tab");

  // خروج — از طریق رویداد به هدر/پنل واگذار می‌شود
  if (path === "logout") {
    window.dispatchEvent(new CustomEvent("nirookar:logout"));
    return;
  }

  // نگاشت مسیر رجیستری به نمای وب
  const viewByPath: Record<string, ViewId> = {
    "panel/customer": "panel-customer",
    "panel/installer": "panel-installer",
    "panel/shop": "panel-shop",
    admin: "admin",
    home: "home",
    about: "about",
    status: "status",
    cart: "cart",
    /* بیلد 028 — تبلیغات و اعلان‌ها */
    "ads-center": "ads-center",
    "notify-settings": "notify-settings",
    "notify-guide": "notify-guide",
    "merchant-push": "merchant-push",
    advertise: "advertise",
    notifications: "notifications",
  };

  // صفحات قانونی: #/legal/{slug}
  if (path.startsWith("legal/")) {
    const slug = path.slice("legal/".length);
    navigateToView(`legal-${slug}` as ViewId);
    return;
  }

  const view = viewByPath[path];
  if (!view) {
    navigateToView("home");
    return;
  }

  // بیلد 026 — پنل ادمین: بخش‌ها با زیرمسیر هش (#/admin/{section})
  if (view === "admin") {
    const section = new URLSearchParams(query ?? "").get("section");
    if (section && section !== "overview") {
      window.location.hash = `#/admin/${section}`;
      return;
    }
    navigateToView("admin");
    return;
  }

  // تب پنل — از طریق رویداد سراسری به پنل هدف
  if (tab) {
    window.dispatchEvent(new CustomEvent("nirookar:panel-tab", { detail: { view, tab } }));
  }
  navigateToView(view);
}

interface DrawerBadges {
  unreadMessages: number;
  unreadNotifications: number;
  openComplaints: number;
}

/** بج‌های زنده — از APIهای موجود (بدون endpoint جدید سنگین) */
function useDrawerBadges(enabled: boolean): DrawerBadges {
  const [badges, setBadges] = useState<DrawerBadges>({ unreadMessages: 0, unreadNotifications: 0, openComplaints: 0 });

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    async function load() {
      const [notifications, threads, complaints] = await Promise.allSettled([
        fetch("/api/notifications?limit=1").then((r) => r.json()),
        fetch("/api/chat/threads").then((r) => r.json()),
        fetch("/api/complaints/me").then((r) => r.json()),
      ]);
      if (cancelled) return;
      const next: DrawerBadges = { unreadMessages: 0, unreadNotifications: 0, openComplaints: 0 };
      if (notifications.status === "fulfilled" && notifications.value?.ok) {
        next.unreadNotifications = Number(notifications.value.unreadCount ?? 0);
      }
      if (threads.status === "fulfilled" && threads.value?.ok) {
        next.unreadMessages = Number(threads.value.totalUnread ?? 0);
      }
      if (complaints.status === "fulfilled" && complaints.value?.ok) {
        const items = Array.isArray(complaints.value.complaints) ? complaints.value.complaints : [];
        next.openComplaints = items.filter(
          (item: { status?: string }) =>
            !["RESOLVED_REJECTED", "RESOLVED_REFUND", "RESOLVED_PARTIAL", "RESOLVED_PENALTY", "CLOSED"].includes(
              item.status ?? "",
            ),
        ).length;
      }
      setBadges(next);
    }
    void load();
    const timer = setInterval(load, 30_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [enabled]);

  return badges;
}

export interface PanelDrawerProps {
  /** نوع داشبورد — از /api/me/panel-context یا مستقیم از نقش */
  dashboardType: DashboardType;
  /** نام نمایشی کاربر */
  displayName: string;
  /** برچسب نقش فارسی */
  roleLabel: string;
  /** آواتار (عکس پروفایل) اختیاری */
  avatarUrl?: string | null;
  /** قابلیت‌های فعال (capabilityها) — برای رندر شرطی */
  capabilities?: string[];
}

/**
 * برگرداننده آیتم منو با بج — مشترک بین وب و موبایل (منطق یکسان)
 */
function badgeValueFor(item: NavItem, badges: DrawerBadges): number {
  switch (item.badgeKey) {
    case "unreadMessages":
      return badges.unreadMessages;
    case "unreadNotifications":
      return badges.unreadNotifications;
    case "openComplaints":
      return badges.openComplaints;
    default:
      return 0;
  }
}

export function PanelDrawer({ dashboardType, displayName, roleLabel, avatarUrl, capabilities = [] }: PanelDrawerProps) {
  const { logout } = useAuth();
  const currentView = useAppView();
  const [open, setOpen] = useState(false);
  /** آیتم‌های شکایات وقتی complaints.enabled=false مخفی می‌شوند (پرچم از config) */
  const [complaintsEnabled, setComplaintsEnabled] = useState(true);
  const badges = useDrawerBadges(open);
  const drawerRef = useRef<HTMLDivElement | null>(null);

  // پرچم شکایات — یک‌بار در اولین باز شدن
  useEffect(() => {
    if (!open) return;
    fetch("/api/platform/config")
      .then((response) => response.json())
      .then((data: { ok: boolean; complaintsEnabled?: boolean }) => {
        if (data.ok) setComplaintsEnabled(data.complaintsEnabled !== false);
      })
      .catch(() => undefined);
  }, [open]);

  // خروج سراسری از آیتم منو
  useEffect(() => {
    async function handleLogout() {
      setOpen(false);
      await logout();
      navigateToView("home");
    }
    const handler = () => void handleLogout();
    window.addEventListener("nirookar:logout", handler);
    return () => window.removeEventListener("nirookar:logout", handler);
  }, [logout]);

  // ESC برای بستن (وب) + قفل اسکرول پس‌زمینه
  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  const handleNavigate = useCallback((route: string) => {
    setOpen(false);
    navigateNavItem(route);
  }, []);

  const categories: readonly NavCategory[] = NAV_REGISTRY[dashboardType] ?? [];

  const activeRoute = activeRouteForView(currentView);

  return (
    <>
      {/* دکمه سه‌خط — دقیقاً زیر آواتار/نام/نقش در سمت راست */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="باز کردن منو"
        aria-expanded={open}
        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white text-brand-navy shadow-sm transition-colors hover:bg-brand-slate-light"
      >
        <Menu className="size-5" aria-hidden="true" />
      </button>

      {/* backdrop */}
      {open ? (
        <div
          role="presentation"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-[60] bg-slate-900/40 backdrop-blur-[2px]"
          aria-hidden="true"
        />
      ) : null}

      {/* پنل کشویی از راست */}
      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-label="منوی پنل"
        className={cn(
          "fixed inset-y-0 right-0 z-[61] flex w-[min(360px,100vw)] flex-col bg-white shadow-2xl transition-transform duration-200",
          open ? "translate-x-0" : "translate-x-full",
        )}
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        {/* سربرگ منو */}
        <div className="flex items-center gap-3 border-b border-slate-100 p-4">
          {avatarUrl ? (
            <img src={avatarUrl} alt="" className="size-10 shrink-0 rounded-full object-cover" />
          ) : (
            <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-slate-light text-[15px] font-black text-brand-navy">
              {displayName.slice(0, 1) || "ن"}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13.5px] font-black text-brand-navy">{displayName}</p>
            <p className="mt-0.5 text-[11px] text-slate-500">{roleLabel}</p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="بستن منو"
            className="flex size-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        {/* دسته‌ها و آیتم‌ها */}
        <nav aria-label="منوی اصلی پنل" className="flex-1 overflow-y-auto overscroll-contain px-2 py-3">
          {categories.map((category) => {
            const items = category.items.filter(
              (item) =>
                (category.id !== "complaints" || complaintsEnabled) &&
                (!item.capability || capabilities.includes(item.capability)),
            );
            if (category.id !== "logout" && items.length === 0) return null;
            const isLogout = category.id === "logout";
            return (
              <section key={category.id} className="mb-2">
                <h3 className={cn(
                  "px-3 py-1.5 text-[10.5px] font-black uppercase tracking-wide",
                  isLogout ? "text-rose-500" : "text-slate-400",
                )}>
                  {isLogout ? "خروج" : categoryNameFa(category.id)}
                </h3>
                <ul>
                  {items.map((item) => {
                    const badge = badgeValueFor(item, badges);
                    const active = activeRoute === item.route || activeRoute === item.route.split("?")[0];
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => handleNavigate(item.route)}
                          aria-current={active ? "true" : undefined}
                          className={cn(
                            "flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-right text-[13px] font-bold transition-colors",
                            active ? "bg-brand-teal-light/60 text-brand-navy" : "text-slate-700 hover:bg-slate-50",
                            isLogout && "text-rose-600 hover:bg-rose-50",
                          )}
                        >
                          <span aria-hidden="true" className="w-6 shrink-0 text-center text-[15px]">{item.icon}</span>
                          <span className="min-w-0 flex-1 truncate">{item.labelFa}</span>
                          {badge > 0 ? (
                            <span className="flex shrink-0 items-center rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-black text-white">
                              {toPersianDigits(badge)}
                            </span>
                          ) : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </nav>
      </div>
    </>
  );
}

/** برچسب فارسی دسته‌ها — از هسته مشترک */
function categoryNameFa(id: string): string {
  const map: Record<string, string> = {
    account: "حساب من",
    orders: "سفارش‌ها و درخواست‌ها",
    finance: "مالی و کیف پول",
    communications: "ارتباطات و اعلان‌ها",
    ads: "تبلیغات من",
    inventory: "انبار",
    ratings: "امتیازها",
    complaints: "شکایات و پشتیبانی",
    legal: "قوانین و حریم خصوصی",
    about: "درباره و نسخه",
    logout: "خروج",
  };
  return map[id] ?? id;
}

/** مسیر فعال بر اساس نمای فعلی — برای نشانگر منو */
function activeRouteForView(view: ViewId): string {
  switch (view) {
    case "panel-customer":
      return "panel/customer";
    case "panel-installer":
      return "panel/installer";
    case "panel-shop":
      return "panel/shop";
    case "admin":
      return "admin";
    case "about":
      return "about";
    case "status":
      return "status";
    default:
      if (view.startsWith("legal-")) return `legal/${view.slice("legal-".length)}`;
      return "";
  }
}
