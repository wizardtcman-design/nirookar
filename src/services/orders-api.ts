import type { OrderEscrowStatus, OrderPricingMethod, OrderStatus } from "@shared/order-core";
import type {
  AvailabilitySlotData,
  CustomerOrderCardData,
  CustomerOrderDetailData,
  CustomerProposalData,
  InstallerAwaitingOrderData,
  InstallerAvailabilityData,
  InstallerOrderDetailData,
  OrdersPublicConfig,
  OrderCardData,
  OrderDetailData,
  AdminProductItemData,
} from "@/types/orders";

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
  awaiting: InstallerAwaitingOrderData[];
  ongoing: OrderCardData[];
  history: OrderCardData[];
  myTrades: string[];
  myShop: { shopName: string; shopUserId: string } | null;
  filter: string;
}

export interface AdminOrdersData {
  orders: OrderCardData[];
  counts: Record<string, number>;
  total: number;
}

/** جزئیات کامل سفارش ادمین — بیلد 017: با رسیدها/فاکتورهای متمم/اعتراض‌ها/امانی */
export interface AdminOrderDetailApiData {
  order: OrderDetailData;
  payments?: import("@/types/orders").PaymentRowData[];
  supplementaryInvoices?: import("@/types/orders").SupplementaryInvoiceData[];
  objections?: import("@/types/orders").ObjectionData[];
  escrowHold?: import("@/types/orders").EscrowHoldData | null;
  /* ── بیلد 022 — اقلام سفارش محصول (فقط orderType=PRODUCT) ── */
  productItems?: AdminProductItemData[];
}

export interface CustomerOrdersData {
  active: CustomerOrderCardData[];
  history: OrderCardData[];
}

/** بدنه ثبت پیشنهاد قیمت — شیفت آزاد الزامی */
export interface CreateProposalInput {
  amount: number;
  estimatedDurationMinutes?: number | null;
  slotId: string;
  introMessage?: string;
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
  async listMine(): Promise<CustomerOrdersData> {
    return requestJson<{ active: CustomerOrderCardData[]; history: OrderCardData[] }>("/api/customer/orders");
  },

  async getMine(orderId: string): Promise<CustomerOrderDetailData> {
    const result = await requestJson<{
      order: OrderDetailData;
      proposals: CustomerProposalData[];
      proposalsActiveCount: number;
      payments?: CustomerOrderDetailData["payments"];
      supplementaryInvoices?: CustomerOrderDetailData["supplementaryInvoices"];
      objections?: CustomerOrderDetailData["objections"];
      escrowHold?: CustomerOrderDetailData["escrowHold"];
    }>(
      `/api/customer/orders/${encodeURIComponent(orderId)}`,
    );
    return {
      ...result.order,
      proposals: result.proposals ?? [],
      proposalsActiveCount: result.proposalsActiveCount ?? 0,
      /* بیلد 017 — رسیدها/فاکتورهای متمم/اعتراض‌ها/خلاصه امانی */
      payments: result.payments ?? [],
      supplementaryInvoices: result.supplementaryInvoices ?? [],
      objections: result.objections ?? [],
      escrowHold: result.escrowHold ?? null,
    };
  },

  async cancelMine(orderId: string, reason: string): Promise<void> {
    await requestJson(`/api/customer/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    });
  },

  /* ── نصاب (کارتابل) ── */
  async listInstaller(filter: "all" | "shop" | "photo" = "all"): Promise<InstallerOrdersData> {
    const query = filter !== "all" ? `?filter=${filter}` : "";
    return requestJson<InstallerOrdersData>(`/api/installer/orders${query}`);
  },

  async getInstallerOrder(orderId: string): Promise<InstallerOrderDetailData & { canAccept: boolean; canReject: boolean }> {
    const result = await requestJson<{
      order: OrderDetailData;
      canAccept: boolean;
      canReject: boolean;
      myProposal: InstallerOrderDetailData["myProposal"];
      canPropose: boolean;
      pendingProposalCount: number;
      proposalMaxActivePerOrder: number;
      proposalEnabled: boolean;
      freeSlots: AvailabilitySlotData[];
      referredShopName: string | null;
      /* ── بیلد 017 ── */
      canStartWork?: boolean;
      canFinishWork?: boolean;
      startBlockReason?: string | null;
      photoRequirements?: InstallerOrderDetailData["photoRequirements"];
      supplementaryInvoices?: InstallerOrderDetailData["supplementaryInvoices"];
      escrowHold?: InstallerOrderDetailData["escrowHold"];
      walletLockedNotice?: string | null;
    }>(
      `/api/installer/orders/${encodeURIComponent(orderId)}`,
    );
    return {
      ...result.order,
      canAccept: result.canAccept,
      canReject: result.canReject,
      canPropose: result.canPropose,
      myProposal: result.myProposal,
      pendingProposalCount: result.pendingProposalCount,
      proposalMaxActivePerOrder: result.proposalMaxActivePerOrder,
      proposalEnabled: result.proposalEnabled,
      freeSlots: result.freeSlots,
      referredShopName: result.referredShopName,
      /* بیلد 017 — وضعیت امانی و عملیات نصاب */
      canStartWork: result.canStartWork ?? false,
      canFinishWork: result.canFinishWork ?? false,
      startBlockReason: result.startBlockReason ?? null,
      photoRequirements: result.photoRequirements ?? { beforeMin: 1, afterMin: 1 },
      supplementaryInvoices: result.supplementaryInvoices ?? [],
      escrowHold: result.escrowHold ?? null,
      walletLockedNotice: result.walletLockedNotice ?? null,
    };
  },

  /** قبول سفارش با شیفت الزامی — بدون شیفت سرور پیام هدایت به تقویم می‌دهد */
  async acceptOrder(orderId: string, slotId: string): Promise<void> {
    await requestJson(`/api/installer/orders/${encodeURIComponent(orderId)}/accept`, {
      method: "POST",
      body: JSON.stringify({ slotId }),
    });
  },

  async rejectOrder(orderId: string, reason: string): Promise<void> {
    await requestJson(`/api/installer/orders/${encodeURIComponent(orderId)}/reject`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    });
  },

  /* ── بیلد 016 — تقویم ظرفیت نصاب ── */
  async listAvailability(): Promise<InstallerAvailabilityData> {
    return requestJson<InstallerAvailabilityData>("/api/installer/availability");
  },

  async createSlot(input: { date: string; startTime: string; endTime: string; note?: string }): Promise<AvailabilitySlotData> {
    const result = await requestJson<{ slot: AvailabilitySlotData }>("/api/installer/availability", {
      method: "POST",
      body: JSON.stringify(input),
    });
    return result.slot;
  },

  async patchSlot(slotId: string, input: { startTime?: string; endTime?: string; note?: string | null; status?: "AVAILABLE" | "BLOCKED" }): Promise<AvailabilitySlotData> {
    const result = await requestJson<{ slot: AvailabilitySlotData }>(
      `/api/installer/availability/${encodeURIComponent(slotId)}`,
      { method: "PATCH", body: JSON.stringify(input) },
    );
    return result.slot;
  },

  async deleteSlot(slotId: string): Promise<void> {
    await requestJson(`/api/installer/availability/${encodeURIComponent(slotId)}`, { method: "DELETE" });
  },

  /* ── بیلد 016 — پیشنهاد قیمت ── */
  async createProposal(orderId: string, input: CreateProposalInput): Promise<{ id: string }> {
    const result = await requestJson<{ proposal: { id: string } }>(
      `/api/installer/orders/${encodeURIComponent(orderId)}/proposal`,
      { method: "POST", body: JSON.stringify(input) },
    );
    return result.proposal;
  },

  async withdrawProposal(proposalId: string): Promise<void> {
    await requestJson(`/api/proposals/${encodeURIComponent(proposalId)}/withdraw`, { method: "POST" });
  },

  /* ── بیلد 016 — انتخاب پیشنهاد توسط مشتری ── */
  async acceptProposal(proposalId: string): Promise<string> {
    const result = await requestJson<{ message: string }>(
      `/api/customer/proposals/${encodeURIComponent(proposalId)}/accept`,
      { method: "POST" },
    );
    return result.message;
  },

  async rejectProposal(proposalId: string): Promise<void> {
    await requestJson(`/api/customer/proposals/${encodeURIComponent(proposalId)}/reject`, { method: "POST" });
  },

  /* ── ادمین ── */
  async listAdmin(filters: {
    status?: OrderStatus | "";
    tradeCode?: string;
    pricingMethod?: OrderPricingMethod | "";
    from?: string;
    to?: string;
    priorityStatus?: "SHOP_EXCLUSIVE" | "CITY_WIDE" | "ALL" | "";
    /* ── بیلد 017 — فیلتر وضعیت امانی و اعتراض باز ── */
    escrowStatus?: OrderEscrowStatus | "";
    hasOpenObjection?: boolean;
    /* ── بیلد 022 — نوع سفارش: خدمت / محصول ── */
    type?: "SERVICE" | "PRODUCT" | "";
  }): Promise<AdminOrdersData> {
    const params = new URLSearchParams();
    if (filters.status) params.set("status", filters.status);
    if (filters.tradeCode) params.set("tradeCode", filters.tradeCode);
    if (filters.pricingMethod) params.set("pricingMethod", filters.pricingMethod);
    if (filters.from) params.set("from", filters.from);
    if (filters.to) params.set("to", filters.to);
    if (filters.priorityStatus) params.set("priorityStatus", filters.priorityStatus);
    if (filters.escrowStatus) params.set("escrowStatus", filters.escrowStatus);
    if (filters.hasOpenObjection) params.set("hasOpenObjection", "1");
    if (filters.type) params.set("type", filters.type);
    const query = params.toString();
    return requestJson<AdminOrdersData>(`/api/admin/orders${query ? `?${query}` : ""}`);
  },

  async getAdminOrder(orderId: string): Promise<AdminOrderDetailApiData> {
    return requestJson<AdminOrderDetailApiData>(
      `/api/admin/orders/${encodeURIComponent(orderId)}`,
    );
  },
};

/** مشاهده تقویم نصاب توسط ادمین (view only) + آمار هفتگی */
export interface AdminAvailabilityInstaller {
  id: string;
  displayName: string;
  fullName: string;
  mainTrade: string | null;
  city: string;
  status: string;
}

export interface AdminAvailabilityData {
  installer: AdminAvailabilityInstaller;
  slots: AvailabilitySlotData[];
}

export interface AdminAvailabilityOverview {
  stats: {
    activeInstallers: number;
    withSlotsThisWeek: number;
    withoutSlotsThisWeek: number;
    withoutSlotsNames: string[];
  };
}

export const availabilityAdminApi = {
  async overview(): Promise<AdminAvailabilityOverview> {
    return requestJson<AdminAvailabilityOverview>("/api/admin/availability");
  },
  async installerCalendar(installerUserId: string): Promise<AdminAvailabilityData> {
    return requestJson<AdminAvailabilityData>(
      `/api/admin/availability?installerId=${encodeURIComponent(installerUserId)}`,
    );
  },
};

/** گزارش‌های زنده ادمین — بیلد 016 */
export interface AdminReportsData {
  reports: {
    proposalsLast24h: number;
    acceptedProposalsLast24h: number;
    averageProposalByTrade: { tradeCode: string; averageAmount: number; count: number }[];
    priority: { activeShopPriority: number; releasedTotal: number; releasedLast24h: number };
    availability: { activeInstallers: number; withSlotsThisWeek: number; withoutSlotsThisWeek: number };
    ordersTotal: number;
    generatedAt: string;
  };
}

export async function fetchAdminReports(): Promise<AdminReportsData> {
  return requestJson<AdminReportsData>("/api/admin/reports");
}

/** پیکربندی عمومی موتور سفارش — فیلد orders از /api/platform/config */
export async function fetchOrdersPublicConfig(): Promise<OrdersPublicConfig> {
  const response = await fetch("/api/platform/config", { credentials: "same-origin" });
  const data = (await response.json().catch(() => null)) as (Partial<{ orders: OrdersPublicConfig }> & Record<string, unknown>) | null;
  if (!response.ok || !data || !data.orders) {
    throw new Error("خطای دریافت تنظیمات قیمت‌گذاری. دوباره تلاش کنید.");
  }
  return data.orders;
}
