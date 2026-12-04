/**
 * سرویس کلاینت پنل نصاب — بیلد 013 (دستور مالک).
 *
 * مدیریت نمونه‌کارها (فشرده‌ساز ۲۰۰KB سمت کلاینت انجام و خروجی همین‌جا
 * ارسال می‌شود)، درخواست اتصال به فروشگاه و به‌روزرسانی شغل‌ها از رجیستری
 * مشاغل. همه درخواست‌ها با کوکی نشست و فقط روی پرونده خود نصاب.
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

/* ── نمونه‌کارها ── */

export interface PortfolioItemData {
  id: string;
  title: string;
  description: string;
  tradeId: string | null;
  imageUrl: string | null;
  imageKb: number | null;
}

export interface PortfolioListResult {
  maxItems: number;
  items: PortfolioItemData[];
}

export const installerApi = {
  async listPortfolio(): Promise<PortfolioListResult> {
    return requestJson<PortfolioListResult>("/api/installer/portfolio");
  },

  async addPortfolioItem(input: {
    title: string;
    description: string;
    tradeId: string;
    imageUrl: string | null;
    imageKb: number | null;
  }): Promise<PortfolioItemData> {
    const result = await requestJson<{ item: PortfolioItemData }>("/api/installer/portfolio", {
      method: "POST",
      body: JSON.stringify(input),
    });
    return result.item;
  },

  async deletePortfolioItem(itemId: string): Promise<void> {
    await requestJson(`/api/installer/portfolio?id=${encodeURIComponent(itemId)}`, { method: "DELETE" });
  },

  /* ── اتصال به فروشگاه ── */

  async listAffiliations(): Promise<{
    shops: { id: string; shopName: string }[];
    currentAffiliatedShopName: string | null;
    requests: {
      id: string;
      shopId: string;
      shopName: string;
      status: "PENDING" | "APPROVED" | "REJECTED";
      createdAt: string;
      decidedAt: string | null;
    }[];
  }> {
    return requestJson("/api/installer/affiliation");
  },

  async requestAffiliation(shopId: string): Promise<void> {
    await requestJson("/api/installer/affiliation", {
      method: "POST",
      body: JSON.stringify({ shopId }),
    });
  },

  /* ── شغل‌ها از رجیستری ── */

  async updateTrades(input: { mainTrade: string; secondaryTrades: string[] }): Promise<{
    mainTrade: string;
    secondaryTrades: string[];
  }> {
    return requestJson("/api/profile", {
      method: "PATCH",
      body: JSON.stringify(input),
    });
  },
};
