/**
 * سرویس کلاینت پنل وانت بار — بیلد 027 (S1..S5 سند مادر).
 * همه درخواست‌ها با کوکی نشست و فقط روی پروندهٔ خود وانت بار؛ مسیرهای
 * /api/vanetbar/* با requireProviderKind محافظت می‌شوند (403 نقش مقابل).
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

/* ── داشبورد ── */

export interface VanetbarDashboard {
  fullName: string;
  status: string;
  vehicle: {
    type: string | null;
    loadCapacityKg: number | null;
    plateNumber: string | null;
    verified: boolean;
    verifiedAt: string | null;
    rejectionReason: string | null;
    insuranceExpiryDate: string | null;
    inspectionExpiryDate: string | null;
  };
  serviceAreas: string[];
  stats: {
    activeTrips: number;
    completedTrips: number;
    totalEarned: number;
    walletAvailable: number;
    walletPending: number;
    ratingAverage: number | null;
    ratingCount: number;
    openComplaints: number;
    unreadNotifications: number;
    pendingRequests: number;
  };
  expiryWarning: string | null;
}

export const vanetbarApi = {
  async getDashboard(): Promise<VanetbarDashboard> {
    const data = await requestJson<{ ok: boolean } & VanetbarDashboard>("/api/me/dashboard/vanetbar");
    return data;
  },

  /* ── پروفایل نقلیه ── */

  async getProfile(): Promise<{
    profile: {
      id: string;
      fullName: string;
      phone: string;
      status: string;
      mainTrade: string;
      providerKind: string;
      vehicle: {
        type: string | null;
        plateNumber: string | null;
        loadCapacityKg: number | null;
        dimensions: string | null;
        helperCount: number;
        photoUrl: string | null;
        insuranceExpiryDate: string | null;
        inspectionExpiryDate: string | null;
        docs: { license: string | null; vehicleCard: string | null; insurance: string | null; inspection: string | null };
      };
      serviceAreas: string[];
      workHours: string | null;
      verification: {
        verified: boolean;
        verifiedAt: string | null;
        verifiedByName: string | null;
        rejectionReason: string | null;
        required: boolean;
      };
      ratingAverage: number | null;
      ratingCount: number;
      expiryWarning: string | null;
    };
    options: { vehicleTypes: string[]; serviceAreas: string[]; maxDocKb: number; expiryWarningDays: number };
  }> {
    return requestJson("/api/vanetbar/profile");
  },

  async updateProfile(input: Record<string, unknown>): Promise<void> {
    await requestJson("/api/vanetbar/profile", { method: "PUT", body: JSON.stringify(input) });
  },

  async submitDocs(input: Record<string, unknown>): Promise<string> {
    const data = await requestJson<{ message: string }>("/api/vanetbar/vehicle-docs", {
      method: "POST",
      body: JSON.stringify(input),
    });
    return data.message;
  },

  /* ── کارتابل حمل ── */

  async getOrders(): Promise<{
    awaiting: {
      id: string;
      orderNumber: string;
      createdAt: string;
      customerNameMasked: string | null;
      method: string;
      estimatedAmount: number | null;
      payload: {
        originArea: string;
        destinationArea: string;
        loadTypeLabel: string;
        loadDescription: string;
        itemsCount: number;
        itemsDimensions: string;
        originFloor: number;
        destinationFloor: number;
        originElevator: boolean;
        destinationElevator: boolean;
        helperNeeded: boolean;
        transportDate: string;
        timeWindowLabel: string;
        estimatedDistanceKm: number;
        photos: string[];
      };
      myProposal: { id: string; amount: number; status: string } | null;
      pendingProposalCount: number;
      atCapacity: boolean;
      contactLocked: boolean;
    }[];
    ongoing: {
      id: string;
      orderNumber: string;
      status: string;
      pricingMethod: string;
      estimatedAmount: number | null;
      escrowStatus: string;
      escrowAmount: number | null;
      createdAt: string;
      payload: { originArea: string; destinationArea: string; loadTypeLabel: string; itemsCount: number | null; helperNeeded: boolean; transportDate: string | null; timeWindowLabel: string | null };
      customerContact: { name: string | null; phone: string | null; area: string | null } | null;
      contactLocked: boolean;
      photosBefore: number;
      photosAfter: number;
    }[];
    history: (Omit<VanetbarApiOngoing, never> & { completedAt: string | null })[];
    canWork: boolean;
    canWorkReasonFa: string | null;
  }> {
    return requestJson("/api/vanetbar/orders");
  },

  async propose(orderId: string, input: { amount: number; introMessage?: string }): Promise<void> {
    await requestJson(`/api/vanetbar/orders/${orderId}/proposal`, { method: "POST", body: JSON.stringify(input) });
  },

  async accept(orderId: string): Promise<string> {
    const data = await requestJson<{ message: string }>(`/api/vanetbar/orders/${orderId}/accept`, { method: "POST", body: JSON.stringify({}) });
    return data.message;
  },

  async reject(orderId: string): Promise<string> {
    const data = await requestJson<{ message: string }>(`/api/vanetbar/orders/${orderId}/reject`, { method: "POST", body: JSON.stringify({}) });
    return data.message;
  },

  async setStatus(orderId: string, status: "IN_PROGRESS" | "AWAITING_CUSTOMER_APPROVAL"): Promise<void> {
    await requestJson(`/api/vanetbar/orders/${orderId}/status`, { method: "POST", body: JSON.stringify({ status }) });
  },

  async uploadPhotos(orderId: string, phase: "BEFORE" | "AFTER", photos: string[]): Promise<void> {
    await requestJson(`/api/vanetbar/orders/${orderId}/photos`, { method: "POST", body: JSON.stringify({ phase, photos }) });
  },

  /* ── تقویم اسلات ── */

  async listAvailability(): Promise<{
    slots: { id: string; date: string; startTime: string; endTime: string; status: string; orderId: string | null; removable: boolean }[];
    config: { maxSlotsPerDay: number; advanceBookingDays: number };
  }> {
    return requestJson("/api/vanetbar/availability");
  },

  async createSlot(input: { date: string; startTime: string; endTime: string }): Promise<void> {
    await requestJson("/api/vanetbar/availability", { method: "POST", body: JSON.stringify(input) });
  },

  async deleteSlot(id: string): Promise<void> {
    await requestJson(`/api/vanetbar/availability/${id}`, { method: "DELETE" });
  },
};

interface VanetbarApiOngoing {
  id: string;
  orderNumber: string;
  status: string;
  pricingMethod: string;
  estimatedAmount: number | null;
  escrowStatus: string;
  escrowAmount: number | null;
  createdAt: string;
  payload: { originArea: string; destinationArea: string; loadTypeLabel: string; itemsCount: number | null; helperNeeded: boolean; transportDate: string | null; timeWindowLabel: string | null };
  customerContact: { name: string | null; phone: string | null; area: string | null } | null;
  contactLocked: boolean;
  photosBefore: number;
  photosAfter: number;
}
