import { getActiveCriteria, type RatingTargetType } from "@shared/rating";

/**
 * سرویس کلاینت امتیازدهی چندمعیاره — بیلد 025.
 * همه فراخوانی‌ها به API Routes واقعی؛ خطاها صادقانه propagate می‌شوند.
 */

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    credentials: "same-origin",
  });
  const data = (await response.json().catch(() => null)) as (T & { ok?: boolean; error?: string }) | null;
  if (!response.ok || !data || data.ok === false) {
    const message = data && typeof data.error === "string" ? data.error : "خطای ارتباط با سرور. دوباره تلاش کنید.";
    throw new Error(message);
  }
  return data;
}

/* ─────────── انواع خروجی ─────────── */

export interface PublicRatingItem {
  id: string;
  overallScore: number;
  criteriaScores: Record<string, number>;
  comment: string | null;
  isAnonymous: boolean;
  raterDisplayName: string;
  replyBody: string | null;
  repliedAt: string | null;
  createdAt: string;
  orderNumber: string;
}

export interface RatingsSummaryData {
  ok: true;
  average: number | null;
  count: number;
  displayGate: { displayable: boolean; labelFa: string };
  averageLabelFa: string | null;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
  satisfactionPercent: number;
  criteriaAverages: Record<string, number | null>;
  page: number;
  pageSize: number;
  total: number;
  ratings: PublicRatingItem[];
  messageFa: string | null;
}

export interface PendingRatingOrder {
  orderId: string;
  orderNumber: string;
  orderType: "SERVICE" | "PRODUCT";
  completedAt: string | null;
  counterpartyFa: string;
  canRate: boolean;
  disabledReasonFa: string | null;
}

/* ─────────── فرم امتیاز ─────────── */

/** معیارهای فعال برای هدف — از رجیستری مشترک (بدون رونویسی ادمین در کلاینت) */
export function criteriaForTarget(target: RatingTargetType) {
  return getActiveCriteria(target);
}

export async function submitRating(
  orderId: string,
  input: { criteriaScores: Record<string, number>; comment?: string; isAnonymous?: boolean },
): Promise<{ ok: true; ratingId: string; overallScore: number }> {
  return requestJson(`/api/orders/${orderId}/rating`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function editRating(
  ratingId: string,
  input: { criteriaScores: Record<string, number>; comment?: string; isAnonymous?: boolean },
): Promise<{ ok: true; overallScore: number }> {
  return requestJson(`/api/ratings/${ratingId}`, { method: "PATCH", body: JSON.stringify(input) });
}

export async function replyToRating(ratingId: string, body: string): Promise<{ ok: true }> {
  return requestJson(`/api/ratings/${ratingId}/reply`, { method: "POST", body: JSON.stringify({ body }) });
}

export async function fetchMyPendingRatings(): Promise<{ ok: true; pending: PendingRatingOrder[]; submitWindowDays: number }> {
  return requestJson("/api/ratings/me/pending");
}

/* ─────────── خروجی عمومی ─────────── */

export async function fetchInstallerRatings(userId: string, page = 1): Promise<RatingsSummaryData> {
  return requestJson(`/api/installers/${userId}/ratings?page=${page}`);
}

export async function fetchShopRatings(userId: string, page = 1): Promise<RatingsSummaryData> {
  return requestJson(`/api/shops/${userId}/ratings?page=${page}`);
}

export async function fetchProductRatings(productId: string, page = 1): Promise<RatingsSummaryData> {
  return requestJson(`/api/products/${productId}/ratings?page=${page}`);
}

/* ─────────── ادمین ─────────── */

export interface AdminRatingRow {
  id: string;
  overallScore: number;
  criteriaScores: Record<string, number>;
  comment: string | null;
  isAnonymous: boolean;
  raterDisplayName: string;
  adminRaterDisplayName: string | null;
  orderNumber: string;
  status: string;
  hiddenReason: string | null;
  replyBody: string | null;
  createdAt: string;
}

export async function fetchAdminRatings(params?: { status?: string; targetType?: string; page?: number }): Promise<{
  ok: true;
  total: number;
  page: number;
  pageSize: number;
  ratings: AdminRatingRow[];
}> {
  const query = new URLSearchParams();
  if (params?.status) query.set("status", params.status);
  if (params?.targetType) query.set("targetType", params.targetType);
  if (params?.page) query.set("page", String(params.page));
  return requestJson(`/api/admin/ratings?${query.toString()}`);
}

export async function adminModerateRating(ratingId: string, action: "HIDE" | "RESTORE", reason: string): Promise<{ ok: true }> {
  return requestJson(`/api/admin/ratings/${ratingId}`, { method: "PATCH", body: JSON.stringify({ action, reason }) });
}

export async function adminRecomputeRatings(target?: { targetType: string; targetId: string }): Promise<{
  ok: true;
  recomputedCount: number;
}> {
  return requestJson("/api/admin/ratings/recompute", {
    method: "POST",
    body: JSON.stringify(target ?? {}),
  });
}
