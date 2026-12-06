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

async function sendJson<T>(url: string, method: "POST" | "PUT" | "PATCH" | "DELETE", body?: unknown): Promise<T> {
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

/* ═══════════════ بیلد 021 — آمار خودکار، مدیریت کاربران، اعلان گروهی ═══════════════ */

/* ── Analytics — داشبورد پیشرفته ── */
export type AnalyticsRangeId = "today" | "7d" | "30d" | "90d" | "all";

export interface AnalyticsRecentEvent {
  id: string;
  eventType: string;
  eventLabel: string;
  eventEmoji: string;
  userName: string;
  role: string | null;
  platform: string;
  path: string | null;
  createdAt: string;
}

export interface AdminAnalyticsOverview {
  range: AnalyticsRangeId;
  generatedAt: string;
  /** بیلد 022 — بازار محصولات (داشبورد) */
  market: {
    activeProducts: number;
    productOrders24h: number;
    shopsWithProducts: number;
  };
  stats: {
    installs: { total: number; newInRange: number; growth: number | null; android: number; ios: number; web: number };
    users: {
      total: number;
      byRole: { customer: number; installer: number; shop: number };
      admins: number;
      newInRange: number;
      growth: number | null;
      pendingVerification: number;
    };
    active: { dau: number; dauGrowth: number | null; wau: number; mau: number };
    engagement: {
      totalOrders: number;
      ordersInRange: number;
      ordersGrowth: number | null;
      ordersCompleted: number;
      ordersCancelled: number;
      escrowHeldTotal: number;
      escrowReleasedTotal: number;
      revenuePlatform: number;
      revenueGrowth: number | null;
      totalChats: number;
      chatsToday: number;
      totalPosts: number;
      openPosts: number;
      totalPortfolios: number;
    };
    conversion: { registerToOrderRate: number | null; orderCompletionRate: number | null };
  };
  recentEvents: AnalyticsRecentEvent[];
}

export function fetchAnalyticsOverview(range: AnalyticsRangeId): Promise<AdminAnalyticsOverview> {
  return getJson<AdminAnalyticsOverview>(`/api/admin/analytics/overview?range=${range}`);
}

export interface AnalyticsSeriesPoint {
  date: string;
  value: number;
}

export function fetchAnalyticsTimeseries(metric: string, range: "7d" | "30d"): Promise<{ series: AnalyticsSeriesPoint[] }> {
  return getJson<{ series: AnalyticsSeriesPoint[] }>(`/api/admin/analytics/timeseries?metric=${metric}&range=${range}`);
}

/* ── مدیریت متمرکز کاربران ── */
export interface AdminUserManagedRow {
  id: string;
  displayName: string;
  phoneMasked: string;
  nationalIdMasked: string | null;
  role: string;
  city: string | null;
  status: string;
  createdAt: string;
  membershipDays: number;
  lastActiveAt: string | null;
  isTest: boolean;
  avatarUrl: string | null;
  extra: string | null;
}

export interface AdminUsersPage {
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  users: AdminUserManagedRow[];
}

export interface AdminUsersQuery {
  q?: string;
  role?: string;
  status?: string;
  city?: string;
  verified?: boolean;
  isTest?: boolean;
  sort?: string;
  page?: number;
  pageSize?: number;
}

function usersQueryToSearchParams(query: AdminUsersQuery): string {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.role && query.role !== "all") params.set("role", query.role);
  if (query.status && query.status !== "all") params.set("status", query.status);
  if (query.city && query.city !== "all") params.set("city", query.city);
  if (query.verified) params.set("verified", "1");
  if (query.isTest) params.set("isTest", "1");
  if (query.sort) params.set("sort", query.sort);
  params.set("page", String(query.page ?? 1));
  params.set("pageSize", String(query.pageSize ?? 25));
  return params.toString();
}

export function fetchAdminUsersPage(query: AdminUsersQuery): Promise<AdminUsersPage> {
  return getJson<AdminUsersPage>(`/api/admin/users?${usersQueryToSearchParams(query)}`);
}

export interface AdminUserDetail {
  user: {
    id: string;
    displayName: string;
    phone: string;
    nationalId: string | null;
    role: string;
    isTest: boolean;
    createdAt: string;
    lastActiveAt: string | null;
    status: string;
    profiles: {
      customer: { city: string; neighborhood: string | null } | null;
      installer: {
        fullName: string;
        city: string;
        mainTrade: string | null;
        status: string;
        rating: number | null;
        bio: string | null;
        residenceAddress: string | null;
        postalCode: string | null;
      } | null;
      shop: {
        shopName: string;
        ownerName: string;
        categoryCode: string;
        status: string;
        contactPhone: string;
        sheba: string | null;
      } | null;
    };
  };
  activity: {
    orders: { id: string; orderNumber: string; tradeCode: string; status: string; escrowStatus: string; estimatedAmount: number | null; depositAmount: number | null; createdAt: string }[];
    posts: { id: string; title: string; status: string; city: string; createdAt: string }[];
    portfolios: { id: string; title: string; description: string | null; createdAt: string }[];
    chats: { id: string; status: string; lastMessageAt: string | null; createdAt: string }[];
    escrows: { id: string; status: string; amountCaptured: number; amountReleased: number; createdAt: string }[];
    wallet: { balance: number; bnplApproved: boolean } | null;
    sessions: number;
    audits: { id: string; action: string; actorName: string | null; entityType: string; details: Record<string, unknown> | null; createdAt: string }[];
  };
}

export function fetchAdminUserDetail(id: string): Promise<AdminUserDetail> {
  return getJson<AdminUserDetail>(`/api/admin/users/${id}`);
}

export function patchAdminUser(
  id: string,
  body: { status?: string; isTest?: boolean; role?: string; displayName?: string },
): Promise<{ changedFields: Record<string, { from: unknown; to: unknown }> }> {
  return sendJson(`/api/admin/users/${id}`, "PATCH", body);
}

export function resetAdminUserPassword(id: string, password?: string): Promise<{ message: string }> {
  return sendJson(`/api/admin/users/${id}/reset-password`, "POST", password ? { password } : {});
}

export function blockAdminUser(id: string, reason: string): Promise<{ message: string }> {
  return sendJson(`/api/admin/users/${id}/block`, "POST", { reason });
}

export function unblockAdminUser(id: string): Promise<{ message: string }> {
  return sendJson(`/api/admin/users/${id}/unblock`, "POST", {});
}

export function deleteAdminUser(id: string, reason: string): Promise<{ message: string }> {
  return sendJson(`/api/admin/users/${id}`, "DELETE", { reason });
}

/* ── اعلان گروهی (Broadcast) ── */
export interface AdminBroadcastRow {
  id: string;
  title: string;
  body: string;
  imageUrl: string | null;
  linkType: string;
  linkTypeLabel: string;
  linkTarget: string | null;
  audienceType: string;
  audienceTypeLabel: string;
  audienceSummary: string;
  scheduledAt: string | null;
  sentAt: string | null;
  status: string;
  recipientCount: number;
  openedCount: number;
  clickedCount: number;
  creatorName: string;
  createdAt: string;
  /** بیلد 028 — گیت تأیید دوم SUPER_ADMIN (S12) */
  creatorId: string;
  needsSuperApproval: boolean;
  superApprovedByName: string | null;
}

export function fetchAdminBroadcasts(): Promise<{ broadcasts: AdminBroadcastRow[] }> {
  return getJson<{ broadcasts: AdminBroadcastRow[] }>("/api/admin/broadcasts");
}

export function fetchAdminBroadcastDetail(id: string): Promise<{ broadcast: AdminBroadcastRow }> {
  return getJson<{ broadcast: AdminBroadcastRow }>(`/api/admin/broadcasts/${id}`);
}

export interface CreateBroadcastInput {
  title: string;
  body: string;
  imageUrl?: string | null;
  linkType?: string;
  linkTarget?: string | null;
  audienceType: string;
  audiencePayload?: Record<string, string[]>;
  scheduledAt?: string | null;
  sendNow?: boolean;
  /** بیلد 028 — دستهٔ پوش گروهی: SYSTEM یا PROMO (S12) */
  pushCategory?: "SYSTEM" | "PROMO";
}

export function createAdminBroadcast(input: CreateBroadcastInput): Promise<{ id: string; sentTo?: number }> {
  return sendJson("/api/admin/broadcasts", "POST", input);
}

export function sendAdminBroadcast(id: string): Promise<{ sentTo: number; message: string }> {
  return sendJson(`/api/admin/broadcasts/${id}/send`, "POST", {});
}

/** بیلد 028 — تأیید دوم SUPER_ADMIN برای broadcast نیازمند تأیید (S12/AC18) */
export function superApproveBroadcast(id: string): Promise<{ ok: true; message: string }> {
  return sendJson(`/api/admin/broadcasts/${id}/super-approve`, "POST", {});
}

export function cancelAdminBroadcast(id: string): Promise<{ message: string }> {
  return sendJson(`/api/admin/broadcasts/${id}/cancel`, "POST", {});
}

export function deleteAdminBroadcast(id: string): Promise<{ ok: boolean }> {
  return sendJson(`/api/admin/broadcasts/${id}`, "DELETE");
}

export function estimateBroadcastAudience(
  audienceType: string,
  payload: Record<string, string[]>,
): Promise<{ count: number }> {
  return getJson<{ count: number }>(
    `/api/admin/broadcasts/estimate-audience?audienceType=${encodeURIComponent(audienceType)}&payload=${encodeURIComponent(JSON.stringify(payload))}`,
  );
}

/** فهرست شهرها برای فیلترها و مخاطب اعلان */
export function fetchPlatformCities(): Promise<{ cities: string[] }> {
  return getJson<{ cities: string[] }>("/api/platform/config");
}

/* ═══════════════ بیلد 022 — محصولات فروشگاه‌ها (دیده‌بانی + غیرفعال‌سازی) ═══════════════ */

export type AdminProductStockStatus = "in-stock" | "low-stock" | "out-of-stock";

export interface AdminProductRow {
  id: string;
  title: string;
  price: number;
  comparePrice: number | null;
  photoCover: string | null;
  stock: number;
  stockStatus: AdminProductStockStatus;
  isActive: boolean;
  isFeatured: boolean;
  salesCount: number;
  viewsCount: number;
  categoryCode: string;
  shopId: string;
  shopName: string;
  shopStatus: string;
  createdAt: string;
}

export interface AdminProductsStats {
  totalProducts: number;
  activeProducts: number;
  shopsWithProducts: number;
  productOrders24h: number;
}

export interface AdminProductsPage {
  products: AdminProductRow[];
  total: number;
  page: number;
  pageSize: number;
  stats: AdminProductsStats;
}

export interface AdminProductsQuery {
  q?: string;
  shopId?: string;
  categoryCode?: string;
  isActive?: "true" | "false" | "all";
  stockStatus?: AdminProductStockStatus | "all";
  page?: number;
  pageSize?: number;
}

function productsQueryToSearchParams(query: AdminProductsQuery): string {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.shopId) params.set("shopId", query.shopId);
  if (query.categoryCode && query.categoryCode !== "all") params.set("categoryCode", query.categoryCode);
  if (query.isActive && query.isActive !== "all") params.set("isActive", query.isActive);
  if (query.stockStatus && query.stockStatus !== "all") params.set("stockStatus", query.stockStatus);
  params.set("page", String(query.page ?? 1));
  params.set("pageSize", String(query.pageSize ?? 20));
  return params.toString();
}

export function fetchAdminProductsPage(query: AdminProductsQuery): Promise<AdminProductsPage> {
  return getJson<AdminProductsPage>(`/api/admin/products?${productsQueryToSearchParams(query)}`);
}

/** غیرفعال/فعال‌سازی محصول — فقط نقش‌های دارای «products.manage» */
export function setAdminProductActive(
  productId: string,
  isActive: boolean,
  reason: string,
): Promise<{ ok: boolean }> {
  return sendJson<{ ok: boolean }>("/api/admin/products", "PATCH", { productId, isActive, reason });
}

/* ─────────── انبار اختیاری فروشگاه — بیلد 024 ─────────── */

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    credentials: "same-origin",
  });
  const data = (await response.json().catch(() => null)) as (T & { ok?: boolean; error?: string }) | null;
  if (!response.ok || !data || data.ok === false) {
    const message = data && typeof data.error === "string" ? data.error : "خطای ارتباط با سرور.";
    throw new Error(message);
  }
  return data;
}

function buildQuery(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}

export interface AdminInventoryOverviewData {
  kpi: {
    trackedSkus: number;
    lowStock: number;
    outOfStock: number;
    activeReservations: number;
    inventoryEnabledShops: number;
    globalEnabled: boolean;
  };
  shops: { shopId: string; shopName: string; tracked: number; low: number; out: number; reserved: number }[];
}

/** GET نمای کلی انبار — داشبورد ادمین */
export async function fetchAdminInventoryOverview(): Promise<AdminInventoryOverviewData> {
  return requestJson<AdminInventoryOverviewData>("/api/admin/inventory/overview");
}

export interface AdminShopInventoryItem {
  productId: string;
  title: string;
  sku: string | null;
  isActive: boolean;
  trackStock: boolean;
  onHand: number | null;
  reserved: number | null;
  available: number | null;
  threshold: number | null;
  status: string;
  label: string;
  lastMovementAt: string | null;
}

export interface AdminShopInventoryData {
  shop: {
    id: string;
    shopName: string;
    inventoryEnabled: boolean;
    lowStockThresholdDefault: number | null;
    status: string;
  };
  items: AdminShopInventoryItem[];
  page: number;
  pageSize: number;
  activeReservations: number;
  globalEnabled: boolean;
}

/** GET اقلام انبار یک فروشگاه از دید ادمین */
export async function fetchAdminShopInventory(shopId: string): Promise<AdminShopInventoryData> {
  return requestJson<AdminShopInventoryData>(`/api/admin/shops/${encodeURIComponent(shopId)}/inventory`);
}

export interface AdminShopInventoryMovement {
  id: string;
  productId: string;
  productTitle: string;
  sku: string | null;
  type: string;
  quantity: number;
  onHandAfter: number;
  reason: string | null;
  orderId: string | null;
  actorUserId: string;
  createdAt: string;
}

/** GET کاردکس یک فروشگاه از دید ادمین */
export async function fetchAdminShopInventoryMovements(
  shopId: string,
  query: { productId?: string; page?: number; pageSize?: number } = {},
): Promise<{ movements: AdminShopInventoryMovement[]; total: number }> {
  return requestJson<AdminShopInventoryMovementResponse>(`/api/admin/shops/${encodeURIComponent(shopId)}/inventory/movements${buildQuery({ ...query })}`);
}

interface AdminShopInventoryMovementResponse {
  movements: AdminShopInventoryMovement[];
  total: number;
  page: number;
  pageSize: number;
}

/** PATCH روشن/خاموش اجباری انبار فروشگاه */
export async function updateAdminShopInventorySettings(
  shopId: string,
  inventoryEnabled: boolean,
): Promise<{ inventoryEnabled: boolean }> {
  return requestJson<{ inventoryEnabled: boolean }>(`/api/admin/shops/${encodeURIComponent(shopId)}/inventory-settings`, {
    method: "PATCH",
    body: JSON.stringify({ inventoryEnabled }),
  });
}

export interface AdminReconcileResult {
  ok: true;
  migration: { ran: boolean; migratedProducts: number; enabledShops: number; reason: string };
  reconcile: {
    checked: number;
    corrected: number;
    rows: { productId: string; oldOnHand: number; newOnHand: number; oldReserved: number; newReserved: number }[];
  };
  prunedMovements: number;
}

/** POST reconcile — بازسازی کش از کاردکس */
export async function reconcileAdminInventory(shopId?: string): Promise<AdminReconcileResult> {
  return requestJson<AdminReconcileResult>("/api/admin/inventory/reconcile", {
    method: "POST",
    body: JSON.stringify({ shopId: shopId ?? null }),
  });
}

/** PATCH داوری اعتراض/مرجوعی توسط ادمین */
export async function decideAdminObjection(
  objectionId: string,
  decision: "APPROVED" | "REJECTED",
  note?: string,
): Promise<{ decision: string; restocked: number }> {
  return requestJson<{ decision: string; restocked: number }>(`/api/admin/objections/${encodeURIComponent(objectionId)}/decide`, {
    method: "PATCH",
    body: JSON.stringify({ decision, note }),
  });
}
