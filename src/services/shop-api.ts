/**
 * سرویس کلاینت پنل فروشگاه — بیلد 014 (دستور مالک).
 *
 * متصل به API Routes واقعی با RBAC سمت سرور (نقش SHOP):
 *  GET   /api/shop/me                    — پرونده فروشگاه + روزشمار + شمارنده‌ها
 *  PATCH /api/shop/me                    — تکمیل/ویرایش مدارک (کد پستی، شبا، آدرس، لوگو)
 *  GET   /api/shop/installers            — نصاب‌های وابسته من
 *  GET   /api/shop/affiliation-requests  — درخواست‌های اتصال نصاب‌ها
 *  POST  /api/shop/affiliation-requests/[id]/approve — تأیید (فروشگاه + ادمین)
 *  POST  /api/shop/affiliation-requests/[id]/reject  — رد (فروشگاه + ادمین)
 *
 * الگوی احراز هویت همان کوکی httpOnly وب است (پنل فروشگاه وب).
 */

export interface ShopMembershipData {
  memberSinceText: string;
  memberSinceJalali: string;
  days: number;
}

export interface ShopOwnData {
  id: string;
  shopName: string;
  ownerName: string;
  nationalId: string;
  phone: string;
  contactPhone: string;
  postalCode: string | null;
  address: string | null;
  sheba: string | null;
  logoUrl: string | null;
  nationalCardUrl: string | null;
  status: string;
  /** بیلد ۰۱۸ — دسته فروشگاه (فروشگاه مکمل هر شغل) از SHOP_CATEGORIES_REGISTRY */
  categoryCode: string;
  /** بیلد ۰۱۹ — توضیح عمومی فروشگاه (پروفایل عمومی + ایندکس جستجو) */
  bio: string;
  contractSignedAt: string | null;
  verifiedByName: string | null;
}

export interface ShopOverview {
  profile: ShopOwnData;
  membership: ShopMembershipData;
  counters: {
    affiliatedInstallers: number;
    pendingAffiliationRequests: number;
  };
}

export interface ShopAffiliatedInstaller {
  id: string;
  fullName: string;
  mainTrade: string | null;
  mainTradeLabel: string | null;
  secondaryTrades: string[];
  trustScore: number;
  trustLabel: string;
  rating: number;
  ratingCount: number;
  completedJobs: number;
  collateralVerified: boolean;
  status: string;
  memberSinceText: string;
  memberSinceJalali: string;
}

export interface ShopAffiliationRequest {
  id: string;
  installerId: string;
  installerName: string;
  installerMainTrade: string | null;
  installerStatus: string;
  installerCollateralVerified: boolean;
  status: "PENDING" | "APPROVED" | "REJECTED";
  createdAt: string;
  decidedAt: string | null;
  decidedByName: string | null;
}

export interface ShopDocumentsPayload {
  postalCode: string;
  address: string;
  sheba: string;
  logoUrl: string;
  nationalCardUrl: string;
  contactPhone: string;
}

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

export async function fetchShopOverview(): Promise<ShopOverview> {
  return requestJson<ShopOverview>("/api/shop/me");
}

export async function submitShopDocuments(payload: ShopDocumentsPayload): Promise<{ status: string }> {
  return requestJson<{ status: string }>("/api/shop/me", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function fetchShopInstallers(): Promise<ShopAffiliatedInstaller[]> {
  const data = await requestJson<{ installers: ShopAffiliatedInstaller[] }>("/api/shop/installers");
  return data.installers;
}

export async function fetchShopAffiliationRequests(): Promise<{
  shopId: string;
  shopName: string;
  requests: ShopAffiliationRequest[];
}> {
  return requestJson("/api/shop/affiliation-requests");
}

export async function decideShopAffiliationRequest(
  requestId: string,
  decision: "approve" | "reject",
): Promise<{ message: string }> {
  return requestJson(`/api/shop/affiliation-requests/${encodeURIComponent(requestId)}/${decision}`, {
    method: "POST",
  });
}
