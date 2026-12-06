"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, ShieldCheck } from "lucide-react";

import { PUSH_CATEGORY_FA, PUSH_CATEGORY_HELP_FA, PUSH_LOCKED_CATEGORIES } from "@shared/push-core";
import { SubPageHeader } from "@/components/nirookar/sub-page-header";
import { navigateToView } from "@/lib/navigation";

/**
 * راهنمای اعلان — بیلد 028 (S9 سند مادر).
 * در Drawer همهٔ نقش‌ها؛ توضیح می‌دهد کاربر چه چیزی را می‌تواند خاموش/روشن کند.
 */

export function NotifyGuideView() {
  const [pushReady, setPushReady] = useState<boolean | null>(null);
  const [reason, setReason] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const response = await fetch("/api/push/status", { credentials: "same-origin" });
        const data = (await response.json()) as { ok?: boolean; ready?: boolean; reason?: string };
        setPushReady(Boolean(data.ready));
        setReason(data.reason ?? null);
      } catch {
        setPushReady(false);
      }
    })();
  }, []);

  return (
    <div className="fade-slide-in space-y-4">
      <SubPageHeader title="راهنمای اعلان" />

      <section className="rounded-3xl border border-slate-200 bg-white p-5">
        <h2 className="flex items-center gap-2 text-[15px] font-black text-brand-navy">
          <Bell className="size-5 text-brand-teal" aria-hidden="true" />
          اعلان‌های نیروکار چیست؟
        </h2>
        <p className="mt-2 text-[12.5px] font-bold leading-relaxed text-slate-600">
          نیروکار دو نوع اعلان دارد: «اعلان درون‌برنامه‌ای» که داخل خود اپ نشان داده می‌شود، و «اعلان فوری (پوش)»
          که حتی وقتی اپ باز نیست روی گوشی شما می‌رسد. هر دو را می‌توانید به‌تفکیک دسته روشن یا خاموش کنید.
        </p>
        {pushReady === false ? (
          <p className="mt-3 rounded-xl bg-amber-50 p-3 text-[12px] font-bold text-amber-800">
            اعلان‌های فوری در این نصب فعال نیستند{reason ? ` — ${reason}` : ""}. اعلان‌های درون‌برنامه‌ای همچنان کار می‌کنند.
          </p>
        ) : null}
      </section>

      <section className="space-y-2" aria-label="دسته‌های اعلان">
        {(Object.keys(PUSH_CATEGORY_FA) as Array<keyof typeof PUSH_CATEGORY_FA>).map((category) => {
          const locked = PUSH_LOCKED_CATEGORIES.includes(category);
          return (
            <article key={category} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[13.5px] font-black text-brand-navy">{PUSH_CATEGORY_FA[category]}</h3>
                {locked ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-black text-slate-500">
                    <ShieldCheck className="size-3" aria-hidden="true" />
                    همیشه روشن
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-black text-emerald-700">
                    <Bell className="size-3" aria-hidden="true" />
                    قابل خاموش‌کردن
                  </span>
                )}
              </div>
              <p className="mt-1 text-[12px] font-bold leading-relaxed text-slate-600">{PUSH_CATEGORY_HELP_FA[category]}</p>
            </article>
          );
        })}
      </section>

      <section className="rounded-3xl border border-slate-200 bg-white p-5">
        <h2 className="flex items-center gap-2 text-[15px] font-black text-brand-navy">
          <BellOff className="size-5 text-brand-teal" aria-hidden="true" />
          کجا می‌توانم تغییر دهم؟
        </h2>
        <p className="mt-2 text-[12.5px] font-bold text-slate-600">
          از منوی کشویی پنل، «تنظیمات اعلان‌ها» را انتخاب کنید.
        </p>
        <button
          type="button"
          onClick={() => navigateToView("notify-settings")}
          className="mt-3 min-h-[44px] w-full rounded-xl bg-brand-teal text-[13px] font-black text-white"
        >
          رفتن به تنظیمات اعلان‌ها
        </button>
      </section>
    </div>
  );
}
