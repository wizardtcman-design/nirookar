"use client";

import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  ClipboardList,
  Loader2,
  Package,
  Percent,
  Store,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";

import {
  discountValueText,
  PRODUCT_ORDER_STATUS_BADGE_CLASS,
  PRODUCT_ORDER_STATUS_FA,
  type ProductOrderStatus,
} from "@shared/shop-products";
import { toPersianDigits } from "@shared/installer-catalog";

import { countFa, moneyFa } from "@/components/nirookar/shop/market/market-format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { fetchShopDashboard, type ShopDashboardData } from "@/services/shop-market-api";

/** کلیدهای تب که از خانه فروشگاه قابل پرش هستند */
export type MarketTabKey = "dashboard" | "products" | "discounts" | "orders" | "installers" | "profile";

interface DashboardTabProps {
  onNavigate: (tab: MarketTabKey) => void;
}

/** کارت KPI خانه فروشگاه — کلیک‌پذیر و متصل به تب مربوطه */
function DashboardKpi({
  icon,
  label,
  value,
  tone,
  onClick,
}: {
  icon: "package" | "orders" | "revenue" | "alert";
  label: string;
  value: string;
  tone: "teal" | "coral" | "emerald" | "amber";
  onClick?: () => void;
}) {
  const toneClass: Record<typeof tone, string> = {
    teal: "bg-brand-teal-light text-brand-teal-dark",
    coral: "bg-brand-coral/10 text-brand-coral",
    emerald: "bg-emerald-50 text-emerald-600",
    amber: "bg-amber-50 text-amber-600",
  };
  const Icon =
    icon === "package" ? Package : icon === "orders" ? ClipboardList : icon === "revenue" ? Banknote : AlertTriangle;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label}: ${value}`}
      className={cn(
        "flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-3 text-right shadow-sm transition-colors",
        onClick ? "hover:border-brand-coral/40" : "cursor-default",
      )}
    >
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", toneClass[tone])}>
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-bold text-slate-500">{label}</span>
        <span className="block truncate text-[15px] font-black text-brand-navy">{value}</span>
      </span>
    </button>
  );
}

const QUICK_LINKS: readonly { key: MarketTabKey; label: string; icon: typeof Package }[] = [
  { key: "products", label: "محصولات من", icon: Package },
  { key: "discounts", label: "تخفیف‌ها", icon: Percent },
  { key: "orders", label: "سفارش‌ها", icon: ClipboardList },
  { key: "installers", label: "نصاب‌های وابسته", icon: Users },
  { key: "profile", label: "پروفایل", icon: Store },
];

/**
 * تب «خانه فروشگاه» — داشبورد با KPIها، آخرین سفارش‌ها، موجودی در حال اتمام،
 * تخفیف‌های فعال و میان‌برهای سریع.
 */
export function DashboardTab({ onNavigate }: DashboardTabProps) {
  const [data, setData] = useState<ShopDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchShopDashboard()
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : "خطا در خواندن داشبورد");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div aria-busy="true" aria-label="در حال بارگذاری داشبورد" className="flex h-48 items-center justify-center rounded-3xl border border-slate-200/80 bg-white">
        <Loader2 className="size-6 animate-spin text-brand-coral" aria-hidden="true" />
      </div>
    );
  }
  if (loadError) {
    return (
      <div role="alert" className="rounded-3xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-800">
        {loadError}
      </div>
    );
  }
  if (!data) return null;

  return (
    <div className="space-y-4">
      {/* ── خوش‌آمد ── */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand-coral/10 text-brand-coral">
            <Store className="size-6" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-black text-brand-navy">{data.shopName}</p>
            <p className="text-[11.5px] text-slate-500">
              {data.profileStatus === "ACTIVE"
                ? "پرونده شما فعال است — می‌توانید بفروشید 🎉"
                : "پرونده شما در حال بررسی است — فروش پس از تأیید فعال می‌شود"}
            </p>
          </div>
        </div>
      </div>

      {/* ── KPI ها ── */}
      <div className="grid grid-cols-2 gap-2.5">
        <DashboardKpi
          icon="package"
          label="محصولات فعال"
          value={countFa(data.kpis.activeProducts)}
          tone="teal"
          onClick={() => onNavigate("products")}
        />
        <DashboardKpi
          icon="orders"
          label="سفارش‌های جدید"
          value={countFa(data.kpis.newOrders)}
          tone="coral"
          onClick={() => onNavigate("orders")}
        />
        <DashboardKpi
          icon="revenue"
          label="درآمد این ماه"
          value={moneyFa(data.kpis.monthRevenue)}
          tone="emerald"
        />
        <DashboardKpi
          icon="alert"
          label="موجودی کم"
          value={countFa(data.kpis.lowStockCount)}
          tone="amber"
          onClick={() => onNavigate("products")}
        />
      </div>

      {/* ── آخرین سفارش‌ها ── */}
      <section aria-label="آخرین سفارش‌ها" className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-[13px] font-black text-brand-navy">آخرین سفارش‌ها</p>
          <Button
            type="button"
            variant="ghost"
            onClick={() => onNavigate("orders")}
            className="h-9 rounded-lg px-2.5 text-[12px] font-bold text-brand-teal-dark hover:bg-brand-teal-light/50"
          >
            مشاهده همه
            <ArrowLeft className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
        {data.recentOrders.length === 0 ? (
          <p className="py-4 text-center text-[12px] text-slate-400">هنوز سفارشی ثبت نشده است.</p>
        ) : (
          <ul className="space-y-2">
            {data.recentOrders.slice(0, 5).map((order) => (
              <li
                key={order.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 p-2.5"
              >
                <div className="min-w-0">
                  <p dir="ltr" className="text-right font-mono text-[12px] font-black text-brand-navy">
                    {order.orderNumber}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500">
                    {order.customerName} ·{" "}
                    {order.items.map((item) => `${item.productTitle} ×${toPersianDigits(item.quantity)}`).join("، ")}
                  </p>
                </div>
                <div className="shrink-0 text-left">
                  <Badge
                    variant="outline"
                    className={cn("text-[10px] font-black", PRODUCT_ORDER_STATUS_BADGE_CLASS[order.status as ProductOrderStatus] ?? "")}
                  >
                    {PRODUCT_ORDER_STATUS_FA[order.status as ProductOrderStatus] ?? order.status}
                  </Badge>
                  <p className="mt-1 text-[11.5px] font-black text-brand-teal-dark">{moneyFa(order.productTotal)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ── موجودی در حال اتمام ── */}
      {data.lowStockProducts.length > 0 ? (
        <section aria-label="موجودی در حال اتمام" className="rounded-3xl border border-amber-200 bg-amber-50/60 p-4">
          <p className="mb-3 flex items-center gap-1.5 text-[13px] font-black text-amber-800">
            <AlertTriangle className="size-4" aria-hidden="true" />
            موجودی در حال اتمام — سریع شارژ کنید
          </p>
          <ul className="space-y-2">
            {data.lowStockProducts.slice(0, 5).map((product) => (
              <li
                key={product.id}
                className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-white p-2.5"
              >
                <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-amber-50">
                  {product.cover ? (
                    <img src={product.cover} alt="" className="size-10 rounded-lg object-cover" />
                  ) : (
                    <span aria-hidden="true">🛍️</span>
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] font-bold text-brand-navy">{product.title}</p>
                  <p className="text-[11px] text-amber-700">
                    فقط {countFa(product.stock)} عدد باقی مانده — {moneyFa(product.price)}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onNavigate("products")}
                  className="min-h-[36px] shrink-0 rounded-lg border-amber-300 px-3 text-[11.5px] font-bold text-amber-800 hover:bg-amber-50"
                >
                  مدیریت موجودی
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* ── تخفیف‌های فعال ── */}
      <section aria-label="تخفیف‌های فعال" className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-[13px] font-black text-brand-navy">تخفیف‌های فعال</p>
          <Button
            type="button"
            variant="ghost"
            onClick={() => onNavigate("discounts")}
            className="h-9 rounded-lg px-2.5 text-[12px] font-bold text-brand-coral hover:bg-brand-coral/10"
          >
            مدیریت تخفیف‌ها
            <ArrowLeft className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
        {data.activeDiscounts.length === 0 ? (
          <p className="py-3 text-center text-[12px] text-slate-400">تخفیف فعالی ندارید — ویترین شما با قیمت عادی است.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {data.activeDiscounts.map((discount) => (
              <Badge
                key={discount.id}
                variant="outline"
                className="border-brand-coral/30 bg-brand-coral/10 px-2.5 py-1 text-[11.5px] font-bold text-brand-coral-dark"
              >
                {discount.title} — {discountValueText(discount.type, discount.value)}
                {discount.isCoupon ? " · کوپن" : ""}
              </Badge>
            ))}
          </div>
        )}
      </section>

      {/* ── میان‌برهای سریع ── */}
      <section aria-label="میان‌برهای سریع" className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <p className="mb-3 text-[13px] font-black text-brand-navy">میان‌برهای سریع</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {QUICK_LINKS.map((link) => {
            const Icon = link.icon;
            return (
              <button
                key={link.key}
                type="button"
                onClick={() => onNavigate(link.key)}
                aria-label={`رفتن به ${link.label}`}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[12px] font-bold text-brand-navy transition-colors hover:border-brand-teal hover:bg-brand-teal-light/40"
              >
                <Icon className="size-4 text-brand-teal" aria-hidden="true" />
                {link.label}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
