"use client";

import type {
  CancelPreviewData,
  PaymentRowData,
} from "@/types/orders";

/**
 * سرویس کلاینت بیلد 017 — پرداخت امانی، عکس‌های قبل/بعد، فاکتور متمم،
 * کیف پول نصاب، اعلان‌ها و تست درگاه ادمین.
 * همه فراخوانی‌ها به API Routes واقعی؛ خطاهای فارسی سرور عیناً propagate می‌شوند.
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

/* ─────────── پرداخت امانی (سندباکس) ─────────── */

/** نیت پرداخت — پاسخ POST /api/payments/intents */
export interface PaymentIntentData {
  id: string;
  amount: number;
  kind: string;
  kindLabel: string;
  status: string;
  redirectUrl: string;
  expiresAt: string;
}

/** جزئیات نیت پرداخت — پاسخ GET /api/payments/intents/[id] (صفحه سندباکس/رسید) */
export interface PaymentIntentDetailData {
  id: string;
  orderId: string;
  orderNumber: string;
  amount: number;
  kind: string;
  kindLabel: string;
  status: string;
  statusLabel: string;
  badgeClass: string;
  gateway: string;
  refId: string | null;
  cardMask: string | null;
  createdAt: string;
  capturedAt: string | null;
  expiresAt: string;
  customerName: string;
  escrowStatus: string;
}

/** پاسخ تأیید پرداخت سندباکس */
export interface PaymentCallbackResult {
  status: string;
  refId: string | null;
  kind: string;
  escrowStatus: string;
}

export const escrowApi = {
  /* ── نیت پرداخت (مشتری) ── */
  async createIntent(orderId: string): Promise<{ intent: PaymentIntentData; orderNumber: string }> {
    return requestJson<{ intent: PaymentIntentData; orderNumber: string }>("/api/payments/intents", {
      method: "POST",
      body: JSON.stringify({ orderId }),
    });
  },

  async getIntent(intentId: string): Promise<PaymentIntentDetailData> {
    const result = await requestJson<{ intent: PaymentIntentDetailData }>(
      `/api/payments/intents/${encodeURIComponent(intentId)}`,
    );
    return result.intent;
  },

  /** تأیید/رد شبیه‌سازی پرداخت — سرور از authority ذخیره‌شده استفاده می‌کند */
  async sendCallback(intentId: string, success: boolean): Promise<PaymentCallbackResult> {
    return requestJson<PaymentCallbackResult>("/api/payments/callback", {
      method: "POST",
      body: JSON.stringify({ intentId, success }),
    });
  },

  /* ── تأیید کار و اعتراض (مشتری) ── */
  async approveOrder(orderId: string): Promise<{ status: string }> {
    return requestJson<{ status: string }>(`/api/orders/${encodeURIComponent(orderId)}/approve`, { method: "POST" });
  },

  async objectToOrder(orderId: string, reason: string): Promise<{ objectionId: string }> {
    return requestJson<{ objectionId: string }>(`/api/orders/${encodeURIComponent(orderId)}/object`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    });
  },

  /* ── لغو با پیش‌نمایش شفاف تسویه (مشتری) ── */
  async cancelPreview(orderId: string): Promise<{ preview: CancelPreviewData; canCancelNow: boolean }> {
    return requestJson<{ preview: CancelPreviewData; canCancelNow: boolean }>(
      `/api/orders/${encodeURIComponent(orderId)}/cancel-preview`,
    );
  },

  /* ── عکس‌های قبل/بعد و وضعیت کار (نصاب) ── */
  async uploadPhotosBefore(orderId: string, photos: string[]): Promise<{ count: number }> {
    return requestJson<{ count: number }>(`/api/orders/${encodeURIComponent(orderId)}/photos/before`, {
      method: "POST",
      body: JSON.stringify({ photos }),
    });
  },

  async uploadPhotosAfter(orderId: string, photos: string[], note?: string): Promise<{ count: number }> {
    return requestJson<{ count: number }>(`/api/orders/${encodeURIComponent(orderId)}/photos/after`, {
      method: "POST",
      body: JSON.stringify({ photos, ...(note ? { note } : {}) }),
    });
  },

  async setOrderStatus(orderId: string, action: "start" | "finish"): Promise<{ status: string; approvalDeadline?: string | null }> {
    return requestJson<{ status: string; approvalDeadline?: string | null }>(
      `/api/installer/orders/${encodeURIComponent(orderId)}/status`,
      { method: "POST", body: JSON.stringify({ action }) },
    );
  },

  /* ── فاکتور متمم ── */
  async createSupplementaryInvoice(
    orderId: string,
    input: { amount: number; reason: string; evidencePhotoUrl?: string | null },
  ): Promise<{ invoiceId: string }> {
    return requestJson<{ invoiceId: string }>(`/api/orders/${encodeURIComponent(orderId)}/supplementary-invoices`, {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  /** پاسخ مشتری به فاکتور متمم — APPROVE نیت پرداخت متمم می‌سازد */
  async decideSupplementaryInvoice(
    invoiceId: string,
    decision: "APPROVE" | "REJECT",
  ): Promise<{ status?: string; paymentIntent?: { id: string; amount: number; status: string; redirectUrl: string } }> {
    return requestJson<{ status?: string; paymentIntent?: { id: string; amount: number; status: string; redirectUrl: string } }>(
      `/api/supplementary-invoices/${encodeURIComponent(invoiceId)}/decide`,
      { method: "POST", body: JSON.stringify({ decision }) },
    );
  },

  /* ── لغو توسط نصاب (بازگشت کامل به مشتری سمت سرور) ── */
  async cancelByInstaller(orderId: string, reason: string): Promise<{ status: string }> {
    return requestJson<{ status: string }>(`/api/installer/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    });
  },

  /* ── اعلان‌های درون‌برنامه‌ای ── */
  async listNotifications(limit = 30): Promise<{
    unreadCount: number;
    notifications: {
      id: string;
      type: string;
      typeLabel: string;
      emoji: string;
      title: string;
      body: string;
      relatedOrderId: string | null;
      // ── بیلد 021 — اعلان گروهی ──
      broadcastId: string | null;
      imageUrl: string | null;
      linkType: string;
      linkTarget: string | null;
      isRead: boolean;
      createdAt: string;
    }[];
  }> {
    return requestJson(`/api/notifications?unread=1&limit=${limit}`);
  },

  async readNotifications(input: { ids?: string[]; all?: boolean }): Promise<{ unreadCount: number }> {
    return requestJson<{ unreadCount: number }>("/api/notifications/read", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },
};

/* ─────────── کیف پول نصاب ─────────── */

export interface InstallerWalletData {
  availableBalance: number;
  pendingBalance: number;
  totalEarned: number;
  totalWithdrawn: number;
  updatedAt: string;
}

export interface WalletLedgerRow {
  id: string;
  kind: string;
  kindLabel: string;
  amount: number;
  orderId: string | null;
  description: string | null;
  balanceAfter: number;
  createdAt: string;
}

export interface InstallerWalletResponse {
  wallet: InstallerWalletData;
  ledger: WalletLedgerRow[];
  payoutLockedNotice: string;
  currencyNote: string | null;
}

export async function fetchInstallerWallet(): Promise<InstallerWalletResponse> {
  return requestJson<InstallerWalletResponse>("/api/wallet");
}

/* ─────────── ادمین — تست درگاه ─────────── */

export interface PaymentTestResult {
  gateway: string;
  mode: string;
  liveConfigured: boolean;
  result: { requestOk: boolean; verifySuccess: boolean; refId: string | null; refundOk: boolean };
  message: string;
}

export async function runAdminPaymentTest(): Promise<PaymentTestResult> {
  return requestJson<PaymentTestResult>("/api/admin/payment-test", { method: "POST" });
}

/** رسیدهای پرداخت سفارش — خروجی مشترک جزئیات مشتری/ادمین */
export type { PaymentRowData };
