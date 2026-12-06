"use client";

import {
  ArrowRight,
  BarChart3,
  ClipboardList,
  Handshake,
  HardHat,
  House,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Package,
  Settings,
  ShieldAlert,
  Store,
  Truck,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import type { AdminPermission, AdminRole } from "@shared/admin-rbac";
import { ADMIN_ROLE_FA, roleHasPermission } from "@shared/admin-rbac";

import { LogoMark } from "@/components/nirookar/logo";
import { PanelDrawer } from "@/components/nirookar/nav/panel-drawer";
import { Menu } from "lucide-react";
import { LiveBadge } from "@/components/admin/parts";
import { OverviewSection } from "@/components/admin/sections/overview";
import { UsersSection } from "@/components/admin/sections/users";
import { BroadcastsSection } from "@/components/admin/sections/broadcasts";
import { ShopsSection } from "@/components/admin/sections/shops";
import { InstallersSection } from "@/components/admin/sections/installers";
import { OrdersSection } from "@/components/admin/sections/orders";
import { ProductsSection } from "@/components/admin/sections/products";
import { FinanceSection } from "@/components/admin/sections/finance";
import { ViolationsSection } from "@/components/admin/sections/violations";
import { ReportsSection } from "@/components/admin/sections/reports";
import { SettingsSection } from "@/components/admin/sections/settings";
import { AffiliationsSection } from "@/components/admin/sections/affiliations";
import { CommissionConfigTab } from "@/components/admin/sections/commission-config";
import { RentTab } from "@/components/admin/sections/rent";
import { VanetbarsSection } from "@/components/admin/sections/vanetbars";
import { AdsSection } from "@/components/admin/sections/ads";
import { cn } from "@/lib/utils";

interface AdminNavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  permission: AdminPermission;
}

const ADMIN_NAV: readonly AdminNavItem[] = [
  { id: "overview", label: "داشبورد", icon: LayoutDashboard, permission: "dashboard.view" },
  { id: "users", label: "کاربران", icon: Users, permission: "users.view" },
  { id: "broadcasts", label: "ارسال اعلان", icon: Megaphone, permission: "users.manage" },
  { id: "shops", label: "فروشگاه‌ها", icon: Store, permission: "shops.view" },
  { id: "installers", label: "نصاب‌ها", icon: HardHat, permission: "installers.view" },
  /* ── بیلد 027 — پنل ادمین وانت بارها (S9 سند مادر) ── */
  { id: "vanetbars", label: "وانت بارها", icon: Truck, permission: "installers.view" },
  /* ── بیلد 028 — پنل ادمین تبلیغات (S7 سند مادر) ── */
  { id: "ads", label: "تبلیغات", icon: Megaphone, permission: "orders.view" },
  { id: "affiliations", label: "اتصال نصاب‌ها", icon: Handshake, permission: "installers.view" },
  { id: "orders", label: "سفارش‌ها", icon: ClipboardList, permission: "orders.view" },
  { id: "products", label: "محصولات", icon: Package, permission: "products.view" },
  { id: "finance", label: "مالی", icon: Wallet, permission: "finance.view" },
  { id: "violations", label: "شکایات و تخلفات", icon: ShieldAlert, permission: "violations.view" },
  { id: "reports", label: "گزارش‌ها", icon: BarChart3, permission: "reports.view" },
  { id: "settings", label: "تنظیمات", icon: Settings, permission: "settings.view" },
];

const SECTION_TITLES: Record<string, string> = Object.fromEntries(ADMIN_NAV.map((item) => [item.id, item.label]));

interface SectionProps {
  role: AdminRole;
}

const SECTIONS: Record<string, (props: SectionProps) => React.ReactNode> = {
  overview: ({ role }: SectionProps) => <OverviewSection role={role} />,
  users: ({ role }: SectionProps) => <UsersSection role={role} />,
  broadcasts: ({ role }: SectionProps) => <BroadcastsSection role={role} />,
  shops: () => <ShopsSection />,
  installers: () => <InstallersSection />,
  /* بیلد 027 — وانت بارها */
  vanetbars: () => <VanetbarsSection />,
  /* بیلد 028 — تبلیغات */
  ads: () => <AdsSection />,
  affiliations: () => <AffiliationsSection />,
  orders: () => <OrdersSection />,
  products: ({ role }: SectionProps) => <ProductsSection role={role} />,
  finance: ({ role }: SectionProps) => <FinanceSection role={role} />,
  violations: () => <ViolationsSection />,
  reports: () => <ReportsSection />,
  settings: ({ role }: SectionProps) => <SettingsSection role={role} />,
};

interface AdminLayoutProps {
  role: AdminRole;
  /** نام واقعی مدیر لاگین‌شده */
  adminName: string;
  section: string;
  onLogout: () => void;
}

/**
 * چیدمان پنل مدیریت — سایدبار تیره مستقل + ناوبری موبایل.
 * منوها بر اساس مجوز نقش فیلتر می‌شوند و ورود مستقیم به بخش غیرمجاز با پیام
 * صادقانه مسدود می‌شود؛ کنترل واقعی همین مجوزها سمت سرور (API) اجرا می‌شود.
 *
 * بیلد ۰۰۵: پنل داخل «پوسته اپلیکیشن» (App Shell) رندر می‌شود — کل پوسته
 * h-[100dvh] است، فقط «main» اسکرول داخلی دارد (محتوا از زیر هدر و نوار
 * ثابت پایین رد می‌شود) و نوار درون‌کارتی تکراری حذف شده است.
 */
export function AdminLayout({ role, adminName, section, onLogout }: AdminLayoutProps) {
  const visibleNav = ADMIN_NAV.filter((item) => roleHasPermission(role, item.permission));
  const roleInfo = ADMIN_ROLE_FA[role];

  const isSectionAllowed = visibleNav.some((item) => item.id === section);
  const SectionComponent = isSectionAllowed ? SECTIONS[section] : undefined;
  const currentTitle = SECTION_TITLES[section] ?? "بخش ناشناخته";

  return (
    <div className="flex h-full min-h-0 w-full bg-brand-bg">
      {/* سایدبار دسکتاپ */}
      <aside className="hidden h-full w-64 shrink-0 flex-col overflow-y-auto bg-brand-navy lg:flex">
        <div className="flex items-center gap-3 border-b border-white/10 p-4">
          <LogoMark className="size-10 rounded-xl text-base" />
          <div className="min-w-0 leading-tight">
            <p className="text-sm font-black text-white">نیروکار</p>
            <p className="text-[10px] text-slate-400">پنل مدیریت مرکزی</p>
          </div>
        </div>

        <nav aria-label="منوی مدیریت" className="flex-1 space-y-1 overflow-y-auto p-3">
          {visibleNav.map((item) => {
            const active = item.id === section;
            return (
              <a
                key={item.id}
                href={`#/admin/${item.id}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-bold transition-colors",
                  active ? "bg-brand-teal text-white shadow-sm" : "text-slate-300 hover:bg-white/10 hover:text-white",
                )}
              >
                <item.icon className="size-4.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                {item.label}
              </a>
            );
          })}
        </nav>

        <div className="space-y-3 border-t border-white/10 p-4">
          <div className="rounded-xl bg-white/5 p-3">
            <p className="text-[12px] font-black text-white">{adminName}</p>
            <p className="mt-0.5 text-[10px] text-brand-teal-light">{roleInfo.title}</p>
            <p className="mt-1 text-[10px] leading-4 text-slate-400">{roleInfo.description}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 py-2 text-xs font-bold text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            <LogOut className="size-4" aria-hidden="true" />
            خروج از حساب
          </button>
          <a
            href="#/"
            className="block text-center text-[10px] text-slate-500 transition-colors hover:text-slate-300"
          >
            بازگشت به وب‌سایت عمومی
          </a>
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/*
          نوار بالایی — نسخه 0.1.3 (بازسازی طبق دستور مالک):
          چیدمان flex-wrap تک‌بلوکی برای همه عرض‌ها؛ در هر زیرمنو دکمه
          «→ داشبورد» و «صفحه اصلی» کاملاً جلوی چشم است و خروج هم با برچسب
          متنی واضح نمایش داده می‌شود. هیچ دکمه‌ای در موبایل مخفی نمی‌شود.
        */}
        <header className="z-30 shrink-0 border-b border-slate-200/70 bg-white shadow-sm">
          <div className="flex w-full flex-wrap items-center gap-2 px-3 py-2">
            {section === "overview" ? (
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-navy" aria-hidden="true">
                <LogoMark className="size-7 rounded-lg text-[10px]" />
              </span>
            ) : (
              <a
                href="#/admin"
                title="بازگشت به داشبورد مدیریت"
                aria-label="بازگشت به داشبورد مدیریت"
                className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-brand-navy px-3 py-2 text-[12px] font-extrabold text-white transition-colors hover:bg-brand-navy/85"
              >
                <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">داشبورد</span>
              </a>
            )}
            <h1 className="min-w-0 flex-1 truncate text-base font-extrabold text-brand-navy">{currentTitle}</h1>
            {/* بیلد 026 — منوی کشویی سه‌خط در موبایل (دسکتاپ سایدبار می‌ماند) */}
            <div className="lg:hidden">
              <PanelDrawer dashboardType="ADMIN" displayName={adminName} roleLabel={roleInfo.title} />
            </div>
            <a
              href="#/"
              aria-label="بازگشت به صفحه اصلی سایت"
              className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[12px] font-bold text-brand-navy transition-colors hover:bg-brand-slate-light"
            >
              <House className="size-4 shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">صفحه اصلی</span>
            </a>
            <LiveBadge />
            <span className="min-w-0 max-w-44 truncate rounded-full bg-brand-slate-light px-2.5 py-1.5 text-[11px] font-bold text-brand-navy">
              {adminName} — {roleInfo.title}
            </span>
            <button
              type="button"
              onClick={onLogout}
              className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-[12px] font-bold text-rose-600 transition-colors hover:bg-rose-100"
              aria-label="خروج از پنل مدیریت"
            >
              <LogOut className="size-4 shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">خروج</span>
            </button>
          </div>
        </header>

        {/*
          ناوبری موبایل — نسخه 0.1.3 (طبق دستور مالک): چیدمان چندخطی flex-wrap؛
          هر ۹ بخش بدون نیاز به کشیدن انگشت و همیشه کاملاً داخل کادر موبایل دیده می‌شوند.
        */}
        <nav aria-label="منوی مدیریت (موبایل)" className="shrink-0 border-b border-slate-200/70 bg-white px-3 py-2 lg:hidden">
          <div className="flex flex-wrap gap-2">
            {visibleNav.map((item) => {
              const active = item.id === section;
              return (
                <a
                  key={item.id}
                  href={`#/admin/${item.id}`}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold whitespace-nowrap transition-colors",
                    active ? "bg-brand-teal text-white" : "bg-brand-slate-light text-slate-600",
                  )}
                >
                  <item.icon className="size-3.5" aria-hidden="true" />
                  {item.label}
                </a>
              );
            })}
          </div>
        </nav>

        <main id="app-main" className="min-h-0 w-full flex-1 overflow-y-auto overscroll-contain p-4 pb-32 lg:p-6">
          {SectionComponent ? (
            SectionComponent({ role })
          ) : (
            <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5">
              <p className="text-sm font-extrabold text-rose-800">دسترسی به این بخش برای نقش شما مجاز نیست.</p>
              <p className="mt-2 text-xs leading-6 text-rose-700">
                منوی «{currentTitle}» برای نقش «{roleInfo.title}» فعال نیست. این کنترل هم در رابط کاربری و هم
                سمت سرور (API) با ماتریس مجوزهای واقعی اجرا می‌شود.
              </p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
