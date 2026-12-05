"use client";

/**
 * سرویس کلاینت کیف پول یکپارچه ۳ نقش — بیلد 023 (بخش ۶ دستور مالک).
 * همه فراخوانی‌ها به API Routes واقعی؛ خطاهای فارسی سرور عیناً propagate می‌شوند.
 */

import { sessionRoleToWalletRole } from "@shared/wallet-core";
import type { WalletRole, WalletLedgerKind } from "@shared/order-core";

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

/* ─────────── انواع پاسخ GET /api/wallet ─────────── */

export interface UnifiedWalletData {
  role: WalletRole;
  roleLabel: string;
  availableBalance: number;
  pendingBalance: number;
  totalEarned: number;
  totalWithdrawn: number;
  totalCommissionPaid: number;
  totalRefunded: number;
  updatedAt: string;
}

export interface WalletShebaData {
  configured: boolean;
  shebaNumber: string | null;
  holderName: string | null;
  verified: boolean;
  verifiedAt: string | null;
}

export interface WalletBnplData {
  enabled: boolean;
  approved: boolean;
  limit: number;
  label: string;
}

export interface WalletReferralSummary {
  enabled: boolean;
  hasLink: boolean;
  registrations: number;
  totalEarned: number;
}

export interface WalletWithdrawalRules {
  enabled: boolean;
  minAmount: number;
  roundToToman: number;
  maxPerRequest: number;
  processingDays: string;
  pendingRequests: number;
}

export interface WalletWithdrawalRow {
  id: string;
  amount: number;
  status: string;
  requestedAt: string;
  decidedAt: string | null;
  sentAt: string | null;
  bankRefId: string | null;
  rejectionReason: string | null;
}

export interface WalletLedgerRow {
  id: string;
  kind: string;
  kindLabel: string;
  direction: string;
  amount: number;
  orderId: string | null;
  description: string;
  balanceAfter: number;
  createdAt: string;
}

export interface UnifiedWalletResponse {
  ok: true;
  wallet: UnifiedWalletData;
  sheba: WalletShebaData | null;
  bnpl: WalletBnplData | null;
  referral: WalletReferralSummary | null;
  withdrawal: WalletWithdrawalRules | null;
  withdrawals: WalletWithdrawalRow[];
  ledger: WalletLedgerRow[];
  currencyNote: string | null;
}

/** GET /api/wallet — کیف پول نقش فعلی (مشتری/نصاب/فروشگاه) */
export async function fetchUnifiedWallet(): Promise<UnifiedWalletResponse> {
  return requestJson<UnifiedWalletResponse>("/api/wallet");
}

/* ─────────── تسویه شبا ─────────── */

/** PATCH /api/wallet/sheba — ثبت/تغییر شبا */
export async function saveWalletSheba(shebaNumber: string, holderName: string): Promise<{ ok: true; notice: string }> {
  return requestJson<{ ok: true; notice: string }>("/api/wallet/sheba", {
    method: "PATCH",
    body: JSON.stringify({ shebaNumber, holderName }),
  });
}

/** POST /api/wallet/withdrawals — ثبت درخواست تسویه */
export async function requestWalletWithdrawal(amount: number, idempotencyKey?: string): Promise<{
  ok: true;
  withdrawal: { id: string; amount: number; status: string; requestedAt: string };
  availableBalanceAfter: number;
  notice: string;
}> {
  return requestJson("/api/wallet/withdrawals", {
    method: "POST",
    headers: idempotencyKey ? { "X-Idempotency-Key": idempotencyKey } : undefined,
    body: JSON.stringify({ amount }),
  });
}

/** GET /api/wallet/withdrawals — فهرست درخواست‌های تسویه */
export async function fetchWalletWithdrawals(): Promise<{ ok: true; withdrawals: WalletWithdrawalRow[] }> {
  return requestJson<{ ok: true; withdrawals: WalletWithdrawalRow[] }>("/api/wallet/withdrawals");
}

/* ─────────── لینک معرف فروشگاه ─────────── */

export interface ReferralLinkData {
  ok: true;
  code: string;
  url: string;
  windowDays: number;
  sharePercent: number;
}

/** GET /api/shop/referral-link — لینک معرف (تولید idempotent) */
export async function fetchReferralLink(): Promise<ReferralLinkData> {
  return requestJson<ReferralLinkData>("/api/shop/referral-link");
}

export interface ReferralStatsData {
  ok: true;
  stats: {
    clicks24h: number;
    clicks7d: string;
    clicksTotal: number;
    registrations: number;
    totalEarned: number;
    earnings: {
      id: string;
      orderId: string;
      commissionBaseAmount: number;
      shopSharePercent: number;
      shopShareAmount: number;
      createdAt: string;
    }[];
  };
}

/** GET /api/shop/referral-earnings — آمار و درآمدهای معرف */
export async function fetchReferralEarnings(): Promise<ReferralStatsData> {
  return requestJson<ReferralStatsData>("/api/shop/referral-earnings");
}

/** آدرس تصویر QR معرف — از API وب؛ موبایل بدون افزودن کتابخانه QR استفاده می‌کند */
export function referralQrUrl(): string {
  return "/api/shop/referral-qr";
}

/* ─────────── ادمین — مالی ─────────── */

export interface AdminFinanceOverview {
  ok: true;
  kpi: {
    totalEscrowHeld: number;
    escrowHeldCount: number;
    totalReleased: number;
    totalRefunded: number;
    platformCommissionTotal: number;
    referralPaidTotal: number;
    pendingWithdrawalsCount: number;
    pendingWithdrawalsAmount: number;
    totalWalletLiability: number;
    commissionToday: number;
  };
  chart: { date: string; amount: number }[];
  paymentMode: string;
}

export async function fetchAdminFinanceOverview(): Promise<AdminFinanceOverview> {
  return requestJson<AdminFinanceOverview>("/api/admin/finance/overview");
}

export interface AdminWithdrawalRow {
  id: string;
  amount: number;
  status: string;
  role: string;
  userName: string;
  userPhone: string;
  shebaMasked: string;
  holderName: string;
  requestedAt: string;
  decidedAt: string | null;
  sentAt: string | null;
  bankRefId: string | null;
  rejectionReason: string | null;
  adminNote: string | null;
}

export async function fetchAdminWithdrawals(filters: { status?: string; role?: string; from?: string; to?: string }): Promise<{
  ok: true;
  withdrawals: AdminWithdrawalRow[];
}> {
  const params = new URLSearchParams();
  if (filters.status) params.set("status", filters.status);
  if (filters.role) params.set("role", filters.role);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  return requestJson(`/api/admin/finance/withdrawals?${params.toString()}`);
}

export interface AdminShebaRow {
  walletId: string;
  userId: string;
  role: string;
  userName: string;
  userPhone: string;
  shebaMasked: string;
  shebaNumber: string;
  holderName: string;
  updatedAt: string;
  mod97Valid: boolean;
}

export async function fetchAdminShebas(): Promise<{ ok: true; shebas: AdminShebaRow[] }> {
  return requestJson<{ ok: true; shebas: AdminShebaRow[] }>("/api/admin/finance/shebas");
}

export async function decideAdminWithdrawal(id: string, action: "APPROVE" | "REJECT", rejectionReason?: string): Promise<{ ok: true; status: string; notice: string }> {
  return requestJson(`/api/admin/withdrawals/${id}/decide`, {
    method: "POST",
    body: JSON.stringify({ action, rejectionReason }),
  });
}

export async function markWithdrawalSent(id: string, bankRefId: string, transactionDate: string): Promise<{ ok: true; status: string; notice: string }> {
  return requestJson(`/api/admin/withdrawals/${id}/mark-sent`, {
    method: "POST",
    body: JSON.stringify({ bankRefId, transactionDate }),
  });
}

export async function decideAdminSheba(walletId: string, action: "VERIFY" | "REJECT", reason?: string): Promise<{ ok: true; status: string; notice?: string }> {
  return requestJson("/api/admin/wallet/sheba-decide", {
    method: "POST",
    body: JSON.stringify({ walletId, action, reason }),
  });
}

export interface AdminLedgerRow {
  id: string;
  kind: string;
  direction: string;
  role: string;
  userName: string;
  amount: number;
  orderId: string | null;
  description: string;
  balanceAfter: number;
  createdAt: string;
}

export async function fetchAdminLedger(filters: { kind?: string; role?: string; from?: string; to?: string }): Promise<{
  ok: true;
  entries: AdminLedgerRow[];
}> {
  const params = new URLSearchParams();
  if (filters.kind) params.set("kind", filters.kind);
  if (filters.role) params.set("role", filters.role);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  return requestJson(`/api/admin/finance/ledger?${params.toString()}`);
}

export interface AdminCommissionRow {
  id: string;
  orderNumber: string;
  orderType: string;
  status: string;
  amountCaptured: number;
  amountReleased: number;
  commissionPercentSnapshot: number;
  platformShareAmount: number;
  shopShareAmount: number;
  installerShareAmount: number;
  createdAt: string;
  releasedAt: string | null;
}

export async function fetchAdminCommissions(status?: string): Promise<{ ok: true; commissions: AdminCommissionRow[] }> {
  return requestJson(`/api/admin/finance/commissions${status ? `?status=${status}` : ""}`);
}

export interface AdminReferralRow {
  shopId: string;
  shopName: string;
  code: string | null;
  registrations: number;
  activeRegistrations: number;
  expiredRegistrations: number;
  ordersFromReferral: number;
  totalCommissionShared: number;
}

export async function fetchAdminReferralReport(): Promise<{ ok: true; referrals: AdminReferralRow[] }> {
  return requestJson<{ ok: true; referrals: AdminReferralRow[] }>("/api/admin/finance/referrals");
}

export async function testZarinpalConnection(): Promise<{ ok: boolean; message: string; sandbox: boolean; mode: string }> {
  return requestJson("/api/admin/payment-zarinpal-test", { method: "POST" });
}

/* سازگاری تایپ با هسته مشترک */
export type { WalletLedgerKind, WalletRole };
export { sessionRoleToWalletRole };
