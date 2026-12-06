"use client";

import { useEffect, useState } from "react";
import { LogOut } from "lucide-react";
import { toast } from "sonner";

import { PanelDrawer } from "@/components/nirookar/nav/panel-drawer";
import { useAuth } from "@/hooks/use-auth";
import { navigateToView } from "@/lib/navigation";
import type { DashboardType } from "@shared/auth-core";

interface PanelHeaderProps {
  title: string;
  /** نوع داشبورد برای رجیستری منوی کشویی — بیلد 026 */
  dashboardType?: DashboardType;
  /** برچسب نقش فارسی — بیلد 026 */
  roleLabel?: string;
}

/** نگاشت نقش کاربر به نوع داشبورد — بیلد 026 */
function dashboardTypeForRole(role: string | undefined, providerKind?: string | null): DashboardType {
  if (role === "customer") return "CUSTOMER";
  if (role === "shop") return "SHOP";
  if (role === "installer") return providerKind === "TRANSPORT" ? "VANETBAR" : "INSTALLER";
  return "CUSTOMER";
}

/**
 * سربرگ پنل شخصی کاربر (نصاب/فروشگاه/مشتری) — بیلد 005 (دستور مالک).
 *
 * بیلد 026 — منوی کشویی سه‌خطی (دستور مالک):
 *   سمت راست: آواتار + نام + نقش، و دقیقاً زیر آن‌ها دکمه سه‌خط که منوی
 *   کشویی از سمت راست باز می‌کند (دسته‌ها از NAV_REGISTRY مشترک وب/موبایل).
 *
 * خروج واقعی: نشست سمت سرور از بین می‌رود و کاربر به خانه برمی‌گردد.
 */
export function PanelHeader({ title, dashboardType, roleLabel }: PanelHeaderProps) {
  const { user, logout } = useAuth();
  /** بیلد 026 — providerKind از پروفایل (وانت بار → داشبورد مستقل) */
  const [providerKind, setProviderKind] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    fetch("/api/me/panel-context")
      .then((response) => response.json())
      .then((data: { ok: boolean; context?: { providerKind?: string } }) => {
        if (!cancelled && data.ok && data.context) {
          setProviderKind(data.context.providerKind ?? null);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user]);

  // عکس پروفایل مشتری برای آواتار — از پروفایل خود کاربر
  useEffect(() => {
    if (!user || user.role !== "customer") return;
    let cancelled = false;
    fetch("/api/profile")
      .then((response) => response.json())
      .then((data: { ok: boolean; profile?: { photoUrl?: string | null } }) => {
        if (!cancelled && data.ok) setAvatarUrl(data.profile?.photoUrl ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user]);

  async function handleLogout() {
    await logout();
    toast.info("از حساب خود خارج شدید");
    navigateToView("home");
  }

  const resolvedDashboardType: DashboardType | undefined = dashboardType
    ?? (user ? dashboardTypeForRole(user.role, providerKind) : undefined);

  return (
    <div className="mb-4 space-y-3">
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="h-6 w-1.5 rounded-full bg-brand-teal" />
        <h1 className="min-w-0 truncate text-xl font-black text-brand-navy sm:text-2xl">{title}</h1>
      </div>

      {user ? (
        <div className="space-y-2">
          {/* ردیف کاربر: آواتار + نام + نقش — سمت راست (RTL) */}
          <div className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white px-3 py-2.5 shadow-sm">
            {avatarUrl ? (
              <img src={avatarUrl} alt="" className="size-9 shrink-0 rounded-full object-cover" />
            ) : (
              <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-teal-light text-[13px] font-black text-brand-teal">
                {user.displayName.slice(0, 1) || "ن"}
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-black text-brand-navy">{user.displayName}</span>
              <span className="mt-0.5 block text-[10.5px] text-slate-500">
                {roleLabel ?? (user.role === "customer" ? "مشتری" : user.role === "installer" ? (providerKind === "TRANSPORT" ? "وانت بار" : "نصاب") : "فروشگاه")}
              </span>
            </span>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11.5px] font-extrabold text-rose-600 transition-colors hover:bg-rose-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
            >
              <LogOut className="size-4" aria-hidden="true" />
              خروج
            </button>
          </div>
          {/* دکمه سه‌خط — دقیقاً زیر آواتار/نام/نقش */}
          {resolvedDashboardType ? (
            <PanelDrawer
              dashboardType={resolvedDashboardType}
              displayName={user.displayName}
              roleLabel={roleLabel ?? "پنل نیروکار"}
              avatarUrl={avatarUrl}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** چیپ وضعیت پرونده در پنل شخصی */
export function ProfileStatusChip({ status }: { status: string }) {
  const map: Record<string, { label: string; className: string }> = {
    INCOMPLETE: { label: "ناقص — مدارک ارسال نشده", className: "border-rose-200 bg-rose-50 text-rose-700" },
    PENDING_VERIFICATION: { label: "در انتظار تأیید حضوری", className: "border-amber-200 bg-amber-50 text-amber-700" },
    ACTIVE: { label: "فعال و تأیید شده", className: "border-emerald-200 bg-emerald-50 text-emerald-700" },
    REJECTED: { label: "رد شده", className: "border-rose-200 bg-rose-50 text-rose-700" },
  };
  const entry = map[status] ?? map.INCOMPLETE;
  return (
    <span className={`inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-bold ${entry.className}`}>
      {entry.label}
    </span>
  );
}
