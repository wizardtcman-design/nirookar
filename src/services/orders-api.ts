import type { OrderPricingMethod, OrderStatus } from "@shared/order-core";
import type { OrdersPublicConfig, OrderCardData, OrderDetailData } from "@/types/orders";

/**
 * سرویس کلاینت موتور سفارش — بیلد 015 (گام ۵).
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

/** بدنه ثبت سفارش — سه روش */
export interface CreateOrderInput {
  installerId: string | null;
  tradeCode: string;
  pricingMethod: OrderPricingMethod;
  calculator?: { quantity: number; extras: string[] };
  photoVisit?: { description: string; photos: string[]; videoUrl: string | null };
  inPersonVisit?: { address: string; timeWindow: string; description: string };
  bnplRequested?: boolean;
}

export interface InstallerOrdersData {
  awaiting: OrderCardData[];
  ongoing: OrderCardData[];
  history: OrderCardData[];
  myTrades: string[];
}

export interface AdminOrdersData {
  orders: OrderCardData[];
  counts: Record<string, number>;
  total: number;
}

export const ordersApi = {
  /* ── ثبت سفارش (فقط مشتری) ── */
  async create(input: CreateOrderInput): Promise<{ id: string; orderNumber: string }> {
    const result = await requestJson<{ order: { id: string; orderNumber: string } }>("/api/orders", {
      method: "POST",
      body: JSON.stringify(input),
    });
    return result.order;
  },

  /* ── مشتری ── */
  async listMine(): Promise<{ active: OrderCardData[]; history: OrderCardData[] }> {
    return requestJson<{ active: OrderCardData[]; history: OrderCardData[] }>("/api/customer/orders");
  },

  async getMine(orderId: string): Promise<OrderDetailData> {
    const result = await requestJson<{ order: OrderDetailData }>(
      `/api/customer/orders/${encodeURIComponent(orderId)}`,
    );
    return result.order;
  },

  async cancelMine(orderId: string, reason: string): Promise<void> {
    await requestJson(`/api/customer/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    });
  },

  /* ── نصاب (کارتابل پایه) ── */
  async listInstaller(): Promise<InstallerOrdersData> {
    return requestJson<InstallerOrdersData>("/api/installer/orders");
  },

  async getInstallerOrder(orderId: string): Promise<OrderDetailData & { canAccept: boolean; canReject: boolean }> {
    const result = await requestJson<{ order: OrderDetailData; canAccept: boolean; canReject: boolean }>(
      `/api/installer/orders/${encodeURIComponent(orderId)}`,
    );
    return { ...result.order, canAccept: result.canAccept, canReject: result.canReject };
  },

  async acceptOrder(orderId: string): Promise<void> {
    await requestJson(`/api/installer/orders/${encodeURIComponent(orderId)}/accept`, { method: "POST" });
  },

  async rejectOrder(orderId: string, reason: string): Promise<void> {
    await requestJson(`/api/installer/orders/${encodeURIComponent(orderId)}/reject`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    });
  },

  /* ── ادمین ── */
  async listAdmin(filters: {
    status?: OrderStatus | "";
    tradeCode?: string;
    pricingMethod?: OrderPricingMethod | "";
    from?: string;
    to?: string;
  }): Promise<AdminOrdersData> {
    const params = new URLSearchParams();
    if (filters.status) params.set("status", filters.status);
    if (filters.tradeCode) params.set("tradeCode", filters.tradeCode);
    if (filters.pricingMethod) params.set("pricingMethod", filters.pricingMethod);
    if (filters.from) params.set("from", filters.from);
    if (filters.to) params.set("to", filters.to);
    const query = params.toString();
    return requestJson<AdminOrdersData>(`/api/admin/orders${query ? `?${query}` : ""}`);
  },

  async getAdminOrder(orderId: string): Promise<OrderDetailData> {
    const result = await requestJson<{ order: OrderDetailData }>(
      `/api/admin/orders/${encodeURIComponent(orderId)}`,
    );
    return result.order;
  },
};

/** پیکربندی عمومی موتور سفارش — فیلد orders از /api/platform/config */
export async function fetchOrdersPublicConfig(): Promise<OrdersPublicConfig> {
  const response = await fetch("/api/platform/config", { credentials: "same-origin" });
  const data = (await response.json().catch(() => null)) as (Partial<{ orders: OrdersPublicConfig }> & Record<string, unknown>) | null;
  if (!response.ok || !data || !data.orders) {
    throw new Error("خطای دریافت تنظیمات قیمت‌گذاری. دوباره تلاش کنید.");
  }
  return data.orders;
}
