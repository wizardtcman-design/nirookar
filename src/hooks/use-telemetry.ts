"use client";

import { useEffect, useRef } from "react";
import { APP_VERSION, APP_BUILD } from "@shared/version-core";
import { useAppView } from "@/lib/navigation";

/**
 * useTelemetry — ردیابی خودکار وب (بیلد 021 بخش ۱.۳).
 *
 *  - deviceId در localStorage (uuid) و sessionId در sessionStorage ساخته می‌شود.
 *  - APP_LAUNCH فقط یک‌بار در هر session (sessionStorage flag) ارسال می‌شود.
 *  - SCREEN_VIEW با هر تغییر نمای hash (مسیر معادل صفحه) ارسال می‌شود.
 *  - نگه‌داشت پنل ادمین هم همین‌جا track می‌شود (مسیر /admin/...).
 *  - خطاهای شبکه بی‌صدا هستند — Telemetry هرگز UX را نمی‌شکند.
 */

function getDeviceId(): string {
  try {
    const existing = window.localStorage.getItem("nirookar_device_id");
    if (existing) return existing;
    const uuid = crypto.randomUUID();
    window.localStorage.setItem("nirookar_device_id", uuid);
    return uuid;
  } catch {
    return "unknown-web";
  }
}

function getSessionId(): string {
  try {
    const existing = window.sessionStorage.getItem("nirookar_session_id");
    if (existing) return existing;
    const uuid = crypto.randomUUID();
    window.sessionStorage.setItem("nirookar_session_id", uuid);
    return uuid;
  } catch {
    return "unknown-session";
  }
}

/** ارسال رویداد — fire-and-forget با خطای بی‌صدا */
function postEvent(payload: Record<string, unknown>): void {
  void fetch("/api/telemetry/event", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    keepalive: true,
  }).catch(() => undefined);
}

/**
 * هوک Telemetry — در ریشه صفحه (Page) نصب می‌شود.
 * view: شناسه نمای فعلی از useAppView + مسیر hash خام برای پنل ادمین.
 */
export function useTelemetry(): void {
  const view = useAppView();
  const launchedRef = useRef(false);

  // APP_LAUNCH — یک‌بار در هر session مرورگر
  useEffect(() => {
    if (launchedRef.current) return;
    launchedRef.current = true;
    try {
      const launched = window.sessionStorage.getItem("nirookar_app_launch_sent");
      const deviceId = getDeviceId();
      const payload = {
        eventType: "APP_LAUNCH",
        platform: "WEB",
        deviceId,
        sessionId: getSessionId(),
        clientTimestamp: new Date().toISOString(),
      };
      if (!launched) {
        window.sessionStorage.setItem("nirookar_app_launch_sent", "1");
        postEvent(payload);
      } else {
        // بازگشت به tab — APP_FOREGROUND
        postEvent({ ...payload, eventType: "APP_FOREGROUND" });
      }
    } catch {
      /* خطای storage — بی‌صدا */
    }
  }, []);

  // SCREEN_VIEW — با هر تغییر نما
  useEffect(() => {
    const hash = typeof window !== "undefined" ? window.location.hash : "";
    const path = view === "admin" && hash.startsWith("#/admin") ? hash.replace("#", "") : `/${view}`;
    postEvent({
      eventType: "SCREEN_VIEW",
      platform: "WEB",
      deviceId: getDeviceId(),
      sessionId: getSessionId(),
      metadata: { path },
      clientTimestamp: new Date().toISOString(),
    });
  }, [view]);
}

/** ارسال رویداد دستی (برای کلیک بنر و ...) — صادر شده برای کامپوننت‌های دیگر */
export function trackEvent(eventType: string, metadata?: Record<string, unknown>): void {
  postEvent({
    eventType,
    platform: "WEB",
    deviceId: getDeviceId(),
    sessionId: getSessionId(),
    metadata,
    clientTimestamp: new Date().toISOString(),
  });
}

/** نسخه فعلی — برای دیباگ و صفحه درباره */
export const TELEMETRY_CLIENT_VERSION = APP_VERSION;
export const TELEMETRY_CLIENT_BUILD = APP_BUILD;
