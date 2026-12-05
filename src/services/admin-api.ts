"use client";

import type { PlatformSettings, RatingStarThresholds, RatingWeights } from "@shared/platform-settings";
import type { AuditEntryView } from "@/server/audit";

/**
 * کلاینت تایپ‌شده API مدیریت — همه درخواست‌ها با کوکی نشست ارسال می‌شوند و
 * کنترل دسترسی واقعی سمت سرور انجام می‌گیرد (گارد requireAdmin).
 */

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { credentials: "same-origin" });
  const data = (await response.json().catch(() => null)) as (T & { ok?: boolean; error?: string }) | null;
  if (!response.ok || !data || data.ok === false) {
    const message = data && typeof data.error === "string" ? data.error : "خطای ارتباط با سرور";
    throw new Error(message);
  }
  return data;
}

async function sendJson<T>(url: string, method: "POST" | "PUT", body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await response.json().catch(() => null)) as (T & { ok?: boolean; error?: string }) | null;
  if (!response.ok || !data || data.ok === false) {
    const message = data && typeof data.error === "string" ? data.error : "خطای ارتباط با سرور";
    throw new Error(message);
  }
  return data;
}

/* ── داشبورد ── */
export interface AdminOverview {
  stats: {
    users: number;
    customers: number;
    installersPending: number;
    installersActive: number;
    installersIncomplete: number;
    shopsPending: number;
    shopsActive: number;
    shopsIncomplete: number;
    orders: number;
    /** بیلد 015 — شمارنده‌های واقعی موتور سفارش */
    ordersAwaiting: number;
    ordersAccepted: number;
    ordersCompleted: number;
    ordersCancelled: number;
    /** بیلد 016 — قانون ۲ ساعته و پیشنهاد قیمت */
    ordersPriorityActive: number;
    ordersPriorityReleased24h: number;
    proposalsLast24h: number;
    /** بیلد 017 — پرداخت امانی (تومان) */
    escrowTotalHeld: number;
    escrowSettledToday: number;
    escrowOpenObjections: number;
    escrowReleasedTotal: number;
    /** بیلد 019 — آمار جستجو و کشف */
    search: {
      last24hCount: number;
      totalLogs: number;
      topQueries: { query: string; count: number }[];
    };
  };
  recentAudit: AuditEntryView[];
}

export function fetchAdminOverview(): Promise<AdminOverview> {
  return getJson<AdminOverview>("/api/admin/overview");
}

/* ── بیلد 016 — گزارش‌های زنده + تقویم ظرفیت ادمین ── */
export interface AdminBuild016Reports {
  reports: {
    proposalsLast24h: number;
    acceptedProposalsLast24h: number;
    averageProposalByTrade: { tradeCode: string; averageAmount: number; count: number }[];
    priority: { activeShopPriority: number; releasedTotal: number; releasedLast24h: number };
    availability: { activeInstallers: number; withSlotsThisWeek: number; withoutSlotsThisWeek: number };
    ordersTotal: number;
    /** بیلد 017 — فاکتورهای متمم */
    supplementaryReports?: { totalIssued: number; averageAmount: number };
    generatedAt: string;
  };
}

export function fetchBuild016Reports(): Promise<AdminBuild016Reports> {
  return getJson<AdminBuild016Reports>("/api/admin/reports");
}

export interface AdminAvailabilityOverview {
  stats: {
    activeInstallers: number;
    withSlotsThisWeek: number;
    withoutSlotsThisWeek: number;
    withoutSlotsNames: string[];
  };
}

export interface AdminAvailabilitySlot {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  status: string;
  orderNumber: string | null;
  note: string | null;
}

export interface AdminInstallerCalendar {
  installer: { id: string; displayName: string; fullName: string; mainTrade: string | null; city: string; status: string };
  slots: AdminAvailabilitySlot[];
}

export function fetchAdminAvailabilityOverview(): Promise<AdminAvailabilityOverview> {
  return getJson<AdminAvailabilityOverview>("/api/admin/availability");
}

export function fetchAdminInstallerCalendar(installerUserId: string): Promise<AdminInstallerCalendar> {
  return getJson<AdminInstallerCalendar>(`/api/admin/availability?installerId=${encodeURIComponent(installerUserId)}`);
}

/* ── کاربران ── */
export interface AdminUserRow {
  id: string;
  displayName: string;
  role: string;
  phone: string;
  city: string | null;
  status: string;
  createdAt: string;
}

export function fetchAdminUsers(): Promise<{ users: AdminUserRow[] }> {
  return getJson<{ users: AdminUserRow[] }>("/api/admin/users");
}

/* ── نصاب‌ها ── */
export interface AdminInstallerRow {
  id: string;
  userId: string;
  displayName: string;
  phone: string;
  fullName: string;
  nationalId: string;
  city: string;
  postalCode: string | null;
  residenceAddress: string | null;
  workHistory: string;
  specialties: string[];
  /** بیلد 013 — مشاغل ساختمانی + شاخص‌های اعتبار + روزشمار عضویت */
  mainTrade: string | null;
  secondaryTrades: string[];
  punctualityScore: number | null;
  satisfactionScore: number | null;
  qualityScore: number | null;
  trustScore: number;
  trustLabel: string;
  memberSinceText: string;
  memberSinceJalali: string;
  sheba: string | null;
  photoUrl: string | null;
  nationalCardUrl: string | null;
  status: string;
  contractSignedAt: string | null;
  verifiedByName: string | null;
  createdAt: string;
}

export function fetchAdminInstallers(): Promise<{ installers: AdminInstallerRow[] }> {
  return getJson<{ installers: AdminInstallerRow[] }>("/api/admin/installers");
}

export function verifyInstaller(id: string): Promise<{ status: string }> {
  return sendJson<{ status: string }>(`/api/admin/installers/${id}/verify`, "POST");
}

/* ── فروشگاه‌ها ── */
export interface AdminShopRow {
  id: string;
  userId: string;
  shopName: string;
  ownerName: string;
  nationalId: string;
  postalCode: string | null;
  address: string | null;
  contactPhone: string;
  sheba: string | null;
  logoUrl: string | null;
  nationalCardUrl: string | null;
  status: string;
  contractSignedAt: string | null;
  verifiedByName: string | null;
  createdAt: string;
}

export function fetchAdminShops(): Promise<{ shops: AdminShopRow[] }> {
  return getJson<{ shops: AdminShopRow[] }>("/api/admin/shops");
}

export function verifyShop(id: string): Promise<{ status: string }> {
  return sendJson<{ status: string }>(`/api/admin/shops/${id}/verify`, "POST");
}

/* ── تنظیمات پویا ── */
export function fetchAdminSettings(): Promise<{ settings: PlatformSettings }> {
  return getJson<{ settings: PlatformSettings }>("/api/admin/settings");
}

export function updateAdminSettings(
  settings: Partial<PlatformSettings>,
): Promise<{ settings: PlatformSettings; changedCount: number }> {
  return sendJson<{ settings: PlatformSettings; changedCount: number }>("/api/admin/settings", "PUT", settings);
}

/* ── Audit Log ── */
export function fetchAdminAudit(limit = 50): Promise<{ entries: AuditEntryView[] }> {
  return getJson<{ entries: AuditEntryView[] }>(`/api/admin/audit?limit=${limit}`);
}

/* ── درخواست‌های اتصال نصاب‌ها — بیلد 013 ── */
export interface AdminAffiliationRequestRow {
  id: string;
  installerId: string;
  installerName: string;
  installerStatus: string;
  shopId: string;
  shopName: string;
  shopStatus: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  createdAt: string;
  decidedAt: string | null;
  decidedByName: string | null;
}

export function fetchAdminAffiliations(): Promise<{ requests: AdminAffiliationRequestRow[] }> {
  return getJson<{ requests: AdminAffiliationRequestRow[] }>("/api/admin/affiliations");
}

export function decideAffiliation(id: string, decision: "APPROVED" | "REJECTED"): Promise<{ status: string }> {
  return sendJson<{ status: string }>("/api/admin/affiliations", "POST", { id, decision });
}
