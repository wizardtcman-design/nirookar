"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import {
  PUSH_CATEGORY_FA,
  PUSH_CATEGORY_HELP_FA,
  PUSH_LOCKED_CATEGORIES,
  type PushCategory,
} from "@shared/push-core";
import { SubPageHeader } from "@/components/nirookar/sub-page-header";
import { cn } from "@/lib/utils";

/**
 * تنظیمات اعلان‌ها — بیلد 028 (S9 سند مادر).
 * سوییچ پوش و اعلان درون‌برنامه‌ای برای هر دسته؛ SYSTEM و SECURITY
 * قابل غیرفعال‌سازی نیستند (قفل محصول).
 */

interface PreferenceRow {
  category: PushCategory;
  pushEnabled: boolean;
  inAppEnabled: boolean;
}

export function NotifySettingsView() {
  const [rows, setRows] = useState<PreferenceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [pushReady, setPushReady] = useState<{ ready: boolean; reason?: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const [prefRes, statusRes] = await Promise.all([
        fetch("/api/push/preferences", { credentials: "same-origin" }),
        fetch("/api/push/status", { credentials: "same-origin" }),
      ]);
      const prefData = (await prefRes.json()) as { ok?: boolean; preferences?: PreferenceRow[] };
      const statusData = (await statusRes.json()) as { ok?: boolean; ready?: boolean; reason?: string };
      setRows(prefData.preferences ?? []);
      setPushReady({ ready: Boolean(statusData.ready), reason: statusData.reason });
    } catch {
      toast.error("خطا در دریافت تنظیمات اعلان.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggle(row: PreferenceRow, field: "pushEnabled" | "inAppEnabled") {
    const nextValue = !row[field];
    setRows((current) => current.map((item) => (item.category === row.category ? { ...item, [field]: nextValue } : item)));
    try {
      const response = await fetch("/api/push/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ category: row.category, [field]: nextValue }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string; preferences?: PreferenceRow[] };
      if (!response.ok || !data.ok) {
        toast.error(data.error ?? "تغییر تنظیم ناموفق بود.");
        void load();
        return;
      }
      if (data.preferences) setRows(data.preferences);
    } catch {
      toast.error("خطای شبکه.");
      void load();
    }
  }

  if (loading) {
    return (
      <div className="fade-slide-in space-y-4">
        <SubPageHeader title="تنظیمات اعلان‌ها" />
        <div className="flex items-center justify-center rounded-3xl bg-slate-50 p-8">
          <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
        </div>
      </div>
    );
  }

  return (
    <div className="fade-slide-in space-y-4">
      <SubPageHeader title="تنظیمات اعلان‌ها" />

      {pushReady && !pushReady.ready ? (
        <p className="rounded-2xl bg-amber-50 p-3 text-[12px] font-bold text-amber-800">
          اعلان‌های فوری در این نصب فعال نیستند{pushReady.reason ? ` — ${pushReady.reason}` : ""}. اعلان‌های درون‌برنامه‌ای همچنان کار می‌کنند.
        </p>
      ) : null}

      <section className="space-y-2" aria-label="دسته‌های اعلان">
        {rows.map((row) => {
          const locked = PUSH_LOCKED_CATEGORIES.includes(row.category);
          return (
            <article key={row.category} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[13.5px] font-black text-brand-navy">{PUSH_CATEGORY_FA[row.category]}</h3>
                {locked ? (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-black text-slate-500">همیشه روشن</span>
                ) : null}
              </div>
              <p className="mt-1 text-[11.5px] font-bold text-slate-500">{PUSH_CATEGORY_HELP_FA[row.category]}</p>
              <div className="mt-3 space-y-2">
                <SwitchRow
                  label="اعلان فوری (پوش)"
                  checked={row.pushEnabled}
                  disabled={locked}
                  onToggle={() => void toggle(row, "pushEnabled")}
                />
                <SwitchRow
                  label="اعلان درون‌برنامه‌ای"
                  checked={row.inAppEnabled}
                  disabled={locked}
                  onToggle={() => void toggle(row, "inAppEnabled")}
                />
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}

function SwitchRow({
  label,
  checked,
  disabled,
  onToggle,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-[12.5px] font-bold text-slate-700">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={onToggle}
        className={cn(
          "relative h-7 w-12 rounded-full transition-colors",
          checked ? "bg-brand-teal" : "bg-slate-300",
          disabled && "cursor-not-allowed opacity-60",
        )}
      >
        <span
          className={cn(
            "absolute top-1 size-5 rounded-full bg-white shadow transition-all",
            checked ? "right-1" : "right-6",
          )}
        />
      </button>
    </div>
  );
}
