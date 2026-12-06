"use client";

import { useSyncExternalStore } from "react";

/**
 * ناوبری داخلی اپلیکیشن بر پایه hash.
 *
 * طبق معماری این مرحله، کل اپلیکیشن روی مسیر «/» اجرا می‌شود و ناوبری بین
 * نماها با hash انجام می‌شود تا دکمه بازگشت مرورگر و اشتراک‌گذاری لینک نیز
 * درست کار کند؛ در فازهای بعد در صورت نیاز به مسیرهای واقعی، همین قرارداد
 * ViewId به‌سادگی به روتر Next.js نگاشت می‌شود.
 */

export type ViewId =
  | "home"
  | "guide"
  | "about"
  | "status"
  | "login-customer"
  | "login-installer"
  | "login-shop"
  | "panel-customer"
  | "panel-installer"
  | "panel-shop"
  // بیلد 027 — پنل مستقل وانت بار (جدای پنل نصاب)
  | "panel-vanetbar"
  | "vanetbar-order"
  | "vanetbar-profile"
  // بیلد 028 — تبلیغات + پوش نوتیفیکیشن
  | "advertise"
  | "ads-center"
  | "notifications"
  | "notify-guide"
  | "notify-settings"
  | "merchant-push"
  | "admin"
  | "sandbox-payment"
  | "ads-sandbox-pay"
  | "warranty"
  | "cart"
  | "product"
  // بیلد 026 — صفحات قانونی: legal-terms / legal-privacy / legal-returns / legal-about / legal-faq
  | "legal-terms"
  | "legal-privacy"
  | "legal-returns"
  | "legal-about"
  | "legal-faq";

const VIEW_ROUTES_BASE = {
  home: "#/",
  guide: "#/guide",
  about: "#/about",
  status: "#/status",
  "login-customer": "#/login/customer",
  "login-installer": "#/login/installer",
  "login-shop": "#/login/shop",
  "panel-customer": "#/panel/customer",
  "panel-installer": "#/panel/installer",
  "panel-shop": "#/panel/shop",
  // بیلد 027 — وانت بار
  "panel-vanetbar": "#/panel/vanetbar",
  "vanetbar-order": "#/vanetbar/order",
  "vanetbar-profile": "#/vanetbar/profile",
  // بیلد 028 — تبلیغات + پوش
  advertise: "#/advertise",
  "ads-center": "#/ads-center",
  notifications: "#/notifications",
  "notify-guide": "#/notify-guide",
  "notify-settings": "#/notify-settings",
  "merchant-push": "#/merchant-push",
  admin: "#/admin",
  cart: "#/cart",
} as const;

const VIEW_ROUTES = VIEW_ROUTES_BASE as unknown as Record<ViewId, string>;

const ROUTE_TO_VIEW = new Map<string, ViewId>(
  Object.entries(VIEW_ROUTES_BASE).map(([view, route]) => [route, view as ViewId]),
);

function parseHash(hash: string): ViewId {
  const route = hash === "" || hash === "#" ? "#/" : hash;
  // تمام زیرمسیرهای پنل مدیریت (#/admin/users، #/admin/orders و ...) یک نما هستند
  if (route.startsWith("#/admin")) return "admin";
  // بیلد 017 — زیرمسیرهای دارای پارامتر: درگاه پرداخت سندباکس و گواهی گارانتی
  if (route.startsWith("#/payments/sandbox/")) return "sandbox-payment";
  // بیلد 028 — درگاه پرداخت سندباکس تبلیغ (AdPaymentIntent)
  if (route.startsWith("#/ads/payments/sandbox/")) return "ads-sandbox-pay";
  if (route.startsWith("#/warranty/")) return "warranty";
  // بیلد 022 — بازار باسلامی: صفحه سبد خرید و جزئیات محصول (#/products/{shopId}/{productId})
  if (route.startsWith("#/products/")) return "product";
  // بیلد 027 — پنل مستقل وانت بار + فرم سفارش حمل + پروفایل عمومی
  if (route.startsWith("#/panel/vanetbar")) return "panel-vanetbar";
  if (route.startsWith("#/vanetbar/order")) return "vanetbar-order";
  if (route.startsWith("#/vanetbar/profile")) return "vanetbar-profile";
  // بیلد 026 — صفحات قانونی (#/legal/{slug})
  if (route.startsWith("#/legal/terms")) return "legal-terms";
  if (route.startsWith("#/legal/privacy")) return "legal-privacy";
  if (route.startsWith("#/legal/returns")) return "legal-returns";
  if (route.startsWith("#/legal/about")) return "legal-about";
  if (route.startsWith("#/legal/faq")) return "legal-faq";
  if (route.startsWith("#/legal/")) return "legal-terms";
  return ROUTE_TO_VIEW.get(route) ?? "home";
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

function getClientSnapshot(): ViewId {
  return parseHash(window.location.hash);
}

function getServerSnapshot(): ViewId {
  return "home";
}

/** هوک ناوبری — نمای فعلی را بر اساس hash آدرس برمی‌گرداند */
export function useAppView(): ViewId {
  return useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot);
}

/** جابه‌جایی بین نماها؛ از تاریخچه مرورگر استفاده می‌کند تا بازگشت کار کند */
export function navigateToView(view: ViewId): void {
  if (typeof window === "undefined") return;
  const target = VIEW_ROUTES[view];
  if (window.location.hash === target) return;
  window.location.hash = target;
}

/** مسیر خام hash (بدون #) — برای زیرمسیرهای پنل مدیریت مانند /admin/users */
export function getHashPath(): string {
  if (typeof window === "undefined") return "/";
  const hash = window.location.hash;
  return hash === "" || hash === "#" ? "/" : hash.slice(1);
}

/** هوک مسیر خام — در پنل مدیریت برای تعیین بخش فعال استفاده می‌شود */
export function useHashPath(): string {
  return useSyncExternalStore(subscribe, getHashPath, () => "/");
}

/**
 * جابه‌جایی به یک بخش پنل مدیریت
 */
export function navigateToAdminSection(section: string): void {
  if (typeof window === "undefined") return;
  window.location.hash = `#/admin/${section}`;
}

/**
 * بیلد 017 — ناوبری به صفحه تأیید پرداخت سندباکس.
 * پاسخ POST /api/payments/intents شامل redirectUrl به شکل «/payments/sandbox/<id>»
 * است (مسیر واقعی)؛ در اپ تک‌صفحه‌ای hash آن به «#/payments/sandbox/<id>» تبدیل می‌شود.
 */
export function navigateToSandboxPayment(intentId: string): void {
  if (typeof window === "undefined") return;
  window.location.hash = `#/payments/sandbox/${encodeURIComponent(intentId)}`;
}

/** تبدیل redirectUrl سرور («/payments/sandbox/<id>») به مسیر hash اپ */
export function sandboxRedirectToHash(redirectUrl: string): string {
  return redirectUrl.replace("/payments/sandbox/", "#/payments/sandbox/");
}

/** بیلد 017 — ناوبری به گواهی گارانتی (عمومی، بدون لاگین) */
export function navigateToWarranty(serial: string): void {
  if (typeof window === "undefined") return;
  window.location.hash = `#/warranty/${encodeURIComponent(serial)}`;
}

/**
 * قطعات hash مسیر فعلی — «#/warranty/NK-WRT-123» → ["warranty", "NK-WRT-123"]
 * نماهای دارای پارامتر (سندباکس/گارانتی) پارامتر خود را با همین می‌خوانند.
 */
export function getHashSegments(): string[] {
  if (typeof window === "undefined") return [];
  const hash = window.location.hash;
  const path = hash === "" || hash === "#" ? "/" : hash.slice(1);
  return path.split("/").filter((segment) => segment.length > 0);
}

/** استخراج پارامتر زیرمسیر نمای فعلی (قطعه آخر hash) */
export function getHashSubPath(prefix: string): string | null {
  if (typeof window === "undefined") return null;
  const hash = window.location.hash;
  if (!hash.startsWith(prefix)) return null;
  const rest = hash.slice(prefix.length);
  return rest.length > 0 ? decodeURIComponent(rest) : null;
}

/**
 * بازگشت هوشمند به صفحه قبل — طبق دستور مالک، دکمه «→ بازگشت» هدر باید
 * دقیقاً مثل دکمه بازگشت گوشی به «صفحه قبلی» برگردد.
 *
 * ناوبری hash هر جابه‌جایی را در تاریخچه مرورگر ثبت می‌کند؛ پس history.back()
 * دقیقاً یک نما عقب می‌رود. اگر تاریخچه‌ای نباشد (ورود مستقیم با لینک)، بعد از
 * یک بازه کوتاه به خانه برمی‌گردیم تا کاربر هرگز گیر نیفتد.
 */
export function goBackOrHome(): void {
  if (typeof window === "undefined") return;
  const before = window.location.hash;
  window.history.back();
  window.setTimeout(() => {
    if (window.location.hash === before) navigateToView("home");
  }, 400);
}
