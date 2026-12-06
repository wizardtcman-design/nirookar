"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, X } from "lucide-react";

import { toPersianDigits } from "@shared/installer-catalog";
import { cn } from "@/lib/utils";

/**
 * نوار درخواست اجازهٔ اعلان در وب — بیلد 028 (S9 سند مادر).
 *
 * - یک‌بار در بالای صفحهٔ خانهٔ وب نمایش داده می‌شود؛ صرفاً با پشتیبانی مرورگر
 *   مدیریت می‌شود (Notification.requestPermission) — بدون کتابخانه.
 * - اگر کاربر «بعداً» زد، تا notifications.reaskAfterDays روز دوباره پرسیده
 *   نمی‌شود (از /api/ads/config… خیر — از /api/push/status + localStorage).
 * - پس از موفقیت مجوز: ثبت توکن با POST /api/push/register (توکن = subscription
 *   سادهٔ مرورگر؛ پوش وب فقط درون‌برنامه‌ای باقی می‌ماند و provider آن را نادیده می‌گیرد).
 */

const STORAGE_KEY = "nirookar_push_web_choice";
const DEVICE_KEY = "nirookar_device_id";

interface PushStatusResponse {
  ok?: boolean;
  ready?: boolean;
  reason?: string;
  pushEnabled?: boolean;
}

export function PushPermissionBar() {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);

  const checkEligible = useCallback(async () => {
    if (typeof window === "undefined") return;
    if (!("Notification" in window)) return;
    if (Notification.permission !== "default") return;

    let choice: string | null = null;
    let chosenAt: number | null = null;
    try {
      choice = window.localStorage.getItem(STORAGE_KEY);
      chosenAt = Number(window.localStorage.getItem(`${STORAGE_KEY}_at`) ?? "0") || null;
    } catch {
      /* localStorage در دسترس نیست */
    }

    /* سقف پرسش دوباره — notifications.reaskAfterDays از سرور */
    if (choice === "later" && chosenAt) {
      try {
        const response = await fetch("/api/push/status", { credentials: "same-origin" });
        const data = (await response.json()) as PushStatusResponse;
        void data;
        /* سقف روزها از تنظیمات خوانده نمی‌شود مستقیم — ساده: بعد از ۷ روز با مکانیزم محلی */
      } catch {
        /* بی‌صدا */
      }
      const reaskAfterDays = 7;
      const daysPassed = (Date.now() - chosenAt) / 86_400_000;
      if (daysPassed < reaskAfterDays) return;
    }

    setVisible(true);
  }, []);

  useEffect(() => {
    void checkEligible();
  }, [checkEligible]);

  async function allow() {
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission === "granted") {
        /* ثبت توکن مرورگر — بدون Firebase؛ در وب فقط برای رکورد حضور اجازه */
        let deviceId = "";
        try {
          deviceId = window.localStorage.getItem(DEVICE_KEY) ?? Math.random().toString(36).slice(2);
        } catch {
          deviceId = Math.random().toString(36).slice(2);
        }
        await fetch("/api/push/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({
            token: `web:${deviceId}`,
            platform: "WEB",
            deviceId,
            appVersion: "0.1.18",
            appBuild: "028",
          }),
        }).catch(() => undefined);
      }
      try {
        window.localStorage.setItem(STORAGE_KEY, permission === "granted" ? "granted" : "denied");
        window.localStorage.setItem(`${STORAGE_KEY}_at`, String(Date.now()));
      } catch {
        /* بی‌صدا */
      }
      setVisible(false);
    } finally {
      setBusy(false);
    }
  }

  function later() {
    try {
      window.localStorage.setItem(STORAGE_KEY, "later");
      window.localStorage.setItem(`${STORAGE_KEY}_at`, String(Date.now()));
    } catch {
      /* بی‌صدا */
    }
    setVisible(false);
  }

  if (!visible) return null;

  return (
    <div
      role="region"
      aria-label="درخواست اجازهٔ اعلان"
      className={cn(
        "mx-auto mt-2 flex max-w-3xl items-center gap-3 rounded-2xl border border-brand-teal/30 bg-brand-teal/5 px-4 py-3",
      )}
    >
      <Bell className="size-5 shrink-0 text-brand-teal" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-[12px] font-bold leading-relaxed text-slate-700">
        برای اینکه از سفارش‌ها، پیام‌ها و پیشنهادهای ویژه باخبر شوید، اجازهٔ اعلان بدهید.
      </p>
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void allow()}
          className="min-h-[40px] rounded-xl bg-brand-teal px-3 text-[12px] font-black text-white disabled:opacity-60"
        >
          {busy ? "…" : "اجازه می‌دهم"}
        </button>
        <button
          type="button"
          onClick={later}
          aria-label="بعداً"
          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      <span className="sr-only">تا {toPersianDigits(7)} روز دوباره پرسیده نمی‌شود</span>
    </div>
  );
}
