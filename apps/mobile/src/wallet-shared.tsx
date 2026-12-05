import { Ionicons } from "@expo/vector-icons";
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useCallback, useEffect, useState, type ReactElement } from "react";

import { ConnectionBanner, PrimaryButton, SkeletonList } from "./ui";
import { COLORS, RADII, SPACING } from "./theme";
import { apiGet, apiPatch, apiPost, connectionErrorMessage } from "./lib/api-client";
import { formatJalaliDateTime, formatToman } from "./orders-shared";
import { toPersianDigits } from "@shared/installer-catalog";

/**
 * کیف پول یکپارچه سه‌نقشی موبایل — بیلد 023 (دستور مالک — قانون هم‌گام‌سازی طلایی).
 *
 * یک ماژول مشترک برای هر ۳ نقش (مشتری / نصاب / فروشگاه)؛ رفتار از `wallet.role`
 * پاسخ سرور تعیین می‌شود — دقیقاً همان قرارداد GET /api/wallet وب:
 *   - مشتری: موجودی، بازگشت وجه، پنل اعتبار اقساطی (BNPL) — بدون برداشت نقدی.
 *   - نصاب/فروشگاه: موجودی، درآمد، ثبت/ویرایش شبا (PATCH)، درخواست تسویه
 *     (POST با هدر X-Idempotency-Key)، فهرست درخواست‌ها + دفتر تراکنش‌ها.
 *   - فروشگاه: + کارت کوچک درآمد معرف (تب کامل در ReferralTab).
 *
 * هیچ داده نمایشی جعلی وجود ندارد؛ خطاها بنر قرمز صادقانه با تلاش مجدد.
 */

/* ─────────── قرارداد سرور — هم‌ساخت وب ─────────── */

type WalletRole = "CUSTOMER" | "INSTALLER" | "SHOP";
type WithdrawalStatus = "PENDING" | "APPROVED" | "REJECTED" | "SENT" | "FAILED";
type LedgerDirection = "CREDIT" | "DEBIT";

interface UnifiedWalletCore {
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

interface UnifiedShebaState {
  configured: boolean;
  shebaNumber: string;
  holderName: string;
  verified: boolean;
  verifiedAt: string | null;
}

interface UnifiedBnplState {
  enabled: boolean;
  approved: boolean;
  limit: number;
  label: string | null;
}

interface UnifiedReferralState {
  enabled: boolean;
  hasLink: boolean;
  registrations: number;
  totalEarned: number;
}

interface UnifiedWithdrawalRules {
  enabled: boolean;
  minAmount: number;
  roundToToman: number;
  maxPerRequest: number;
  processingDays: number;
  pendingRequests: number;
}

interface UnifiedWithdrawalItem {
  id: string;
  amount: number;
  status: WithdrawalStatus;
  requestedAt: string;
  decidedAt: string | null;
  sentAt: string | null;
  bankRefId: string | null;
  rejectionReason: string | null;
}

interface UnifiedLedgerEntry {
  id: string;
  kind: string;
  kindLabel: string;
  direction: LedgerDirection;
  amount: number;
  orderId: string | null;
  description: string;
  balanceAfter: number;
  createdAt: string;
}

/** پاسخ کامل GET /api/wallet — همه بخش‌های فرعی nullable طبق قرارداد */
interface UnifiedWalletResponse {
  ok: boolean;
  wallet: UnifiedWalletCore;
  sheba: UnifiedShebaState | null;
  bnpl: UnifiedBnplState | null;
  referral: UnifiedReferralState | null;
  withdrawal: UnifiedWithdrawalRules | null;
  withdrawals: UnifiedWithdrawalItem[];
  ledger: UnifiedLedgerEntry[];
  currencyNote: string | null;
}

/** PATCH /api/wallet/sheba — notice دقیق فارسی سرور */
interface ShebaPatchResponse {
  ok: boolean;
  notice: string;
}

/** POST /api/wallet/withdrawals — 201 با مانده پس از برداشت */
interface WithdrawalPostResponse {
  ok: boolean;
  withdrawal: { id: string; amount: number; status: WithdrawalStatus; requestedAt: string };
  availableBalanceAfter: number;
  notice: string;
}

/* ─────────── متادیتای وضعیت درخواست تسویه — بدون آبی/ایندگو (قانون برند) ─────────── */

const WITHDRAWAL_STATUS_META: Record<WithdrawalStatus, { label: string; bg: string; color: string; border: string }> = {
  PENDING: { label: "در انتظار ادمین", bg: "#fffbeb", color: "#b45309", border: "#fcd34d" },
  APPROVED: { label: "تأییدشده", bg: COLORS.tealLight, color: COLORS.tealDark, border: "#99f6e4" },
  REJECTED: { label: "ردشده", bg: "#fef2f2", color: "#b91c1c", border: "#fecaca" },
  SENT: { label: "واریز شد", bg: "#ecfdf5", color: "#047857", border: "#a7f3d0" },
  FAILED: { label: "ناموفق", bg: "#fef2f2", color: "#b91c1c", border: "#fecaca" },
};

const EMERALD_TEXT = "#047857";
const EMERALD_BG = "#ecfdf5";
const EMERALD_BORDER = "#a7f3d0";
const ROSE_TEXT = "#b91c1c";
const VIOLET_TEXT = "#6d28d9";
const VIOLET_BG = "#f5f3ff";
const VIOLET_BORDER = "#ddd6fe";

/* ─────────── ابزارها ─────────── */

type CryptoLike = { randomUUID?: () => string };

/** کلید Idempotency — در Hermes از crypto.randomUUID و در نبودش از fallback v4 */
function idempotencyKey(): string {
  const cryptoRef = (globalThis as { crypto?: CryptoLike }).crypto;
  if (cryptoRef && typeof cryptoRef.randomUUID === "function") {
    return cryptoRef.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const rand = (Math.random() * 16) | 0;
    const value = char === "x" ? rand : (rand & 0x3) | 0x8;
    return value.toString(16);
  });
}

/** نرمال‌سازی شبا: حذف فاصله + تبدیل ارقام فارسی/عربی + حروف بزرگ */
function normalizeSheba(raw: string): string {
  return raw
    .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/\s+/g, "")
    .toUpperCase();
}

/** استخراج عدد از ورودی متنی مبلغ */
function parseAmount(raw: string): number {
  const digits = raw.replace(/[^\d]/g, "");
  return digits ? Number(digits) : 0;
}

/* ─────────── کامپوننت اصلی ─────────── */

export function UnifiedWalletTab(): ReactElement {
  const [data, setData] = useState<UnifiedWalletResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* مودال شبا */
  const [shebaOpen, setShebaOpen] = useState(false);
  const [shebaInput, setShebaInput] = useState("");
  const [holderInput, setHolderInput] = useState("");
  const [shebaBusy, setShebaBusy] = useState(false);
  const [shebaError, setShebaError] = useState<string | null>(null);
  const [shebaNotice, setShebaNotice] = useState<string | null>(null);

  /* مودال تسویه */
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [amountInput, setAmountInput] = useState("");
  const [withdrawBusy, setWithdrawBusy] = useState(false);
  const [withdrawError, setWithdrawError] = useState<string | null>(null);
  const [withdrawNotice, setWithdrawNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const result = await apiGet<UnifiedWalletResponse>("/api/wallet");
      setData(result);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void load();
  }, [load]);

  const wallet = data?.wallet ?? null;
  const sheba = data?.sheba ?? null;
  const bnpl = data?.bnpl ?? null;
  const referral = data?.referral ?? null;
  const withdrawal = data?.withdrawal ?? null;
  const withdrawals = data?.withdrawals ?? [];
  const ledger = data?.ledger ?? [];
  const isEarner = wallet?.role === "INSTALLER" || wallet?.role === "SHOP";
  const isCustomer = wallet?.role === "CUSTOMER";
  const isShop = wallet?.role === "SHOP";

  /* گیت‌های دکمه تسویه — ترتیب دقیق قرارداد سرور */
  const withdrawalDisabledReason =
    withdrawal && !withdrawal.enabled
      ? "تسویه شبا فعلاً غیرفعال است."
      : withdrawal && withdrawal.pendingRequests > 0
        ? "شما یک درخواست در انتظار دارید. تا تسویه قبلی نتیجه نگیرد، درخواست جدید نمی‌توانید ثبت کنید."
        : sheba?.verified !== true
          ? "ابتدا شبا را ثبت و تأیید کنید"
          : null;

  async function submitSheba() {
    const shebaNumber = normalizeSheba(shebaInput);
    const holderName = holderInput.trim();
    if (!/^IR\d{24}$/.test(shebaNumber)) {
      setShebaError("شماره شبا معتبر نیست — باید IR و ۲۴ رقم باشد");
      return;
    }
    if (!holderName) {
      setShebaError("نام صاحب حساب را وارد کنید");
      return;
    }
    setShebaBusy(true);
    setShebaError(null);
    try {
      const result = await apiPatch<ShebaPatchResponse>("/api/wallet/sheba", { shebaNumber, holderName });
      setShebaNotice(result.notice ?? "شماره شبا ثبت شد — در انتظار تأیید ادمین.");
      setShebaOpen(false);
      setShebaInput("");
      setHolderInput("");
      void load();
    } catch (err) {
      setShebaError(connectionErrorMessage(err));
    } finally {
      setShebaBusy(false);
    }
  }

  async function submitWithdrawal() {
    const amount = parseAmount(amountInput);
    if (!amount || amount <= 0) {
      setWithdrawError("مبلغ برداشت را وارد کنید.");
      return;
    }
    setWithdrawBusy(true);
    setWithdrawError(null);
    try {
      const result = await apiPost<WithdrawalPostResponse>(
        "/api/wallet/withdrawals",
        { amount },
        undefined,
        { "X-Idempotency-Key": idempotencyKey() },
      );
      setWithdrawNotice(result.notice ?? "درخواست تسویه با موفقیت ثبت شد.");
      setWithdrawOpen(false);
      void load();
    } catch (err) {
      /* پیام‌های دقیق سرور (۴۲۲/۴۲۹) عیناً نمایش داده می‌شود */
      setWithdrawError(connectionErrorMessage(err));
    } finally {
      setWithdrawBusy(false);
    }
  }

  function openWithdrawModal() {
    setAmountInput(wallet ? String(Math.max(0, Math.round(wallet.availableBalance))) : "");
    setWithdrawError(null);
    setWithdrawOpen(true);
  }

  function openShebaModal() {
    setShebaInput(sheba?.configured ? sheba.shebaNumber : "");
    setHolderInput(sheba?.configured ? sheba.holderName : "");
    setShebaError(null);
    setShebaOpen(true);
  }

  return (
    <ScrollView
      nestedScrollEnabled
      showsVerticalScrollIndicator={false}
      contentContainerStyle={walletStyles.scrollContent}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.teal} colors={[COLORS.teal]} />
      }
    >
      <View style={walletStyles.sectionCard}>
        <View style={walletStyles.sectionHeaderRow}>
          <Ionicons name="wallet-outline" size={16} color={COLORS.navy} />
          <Text style={walletStyles.sectionCardTitle}>کیف پول</Text>
          {wallet ? (
            <View style={walletStyles.roleChip}>
              <Text style={walletStyles.roleChipText}>{wallet.roleLabel}</Text>
            </View>
          ) : null}
        </View>
        {wallet ? (
          <Text style={walletStyles.updatedAt}>بروزرسانی: {formatJalaliDateTime(wallet.updatedAt)}</Text>
        ) : null}

        {loading ? (
          <SkeletonList rows={2} />
        ) : error ? (
          <ConnectionBanner message={error} onRetry={() => void load()} busy={loading} />
        ) : wallet ? (
          <>
            {/* ── سه کارت KPI ── */}
            <View style={walletStyles.statRow}>
              <View style={[walletStyles.statCard, walletStyles.statTeal]}>
                <Text style={walletStyles.statLabel}>موجودی قابل برداشت</Text>
                <Text style={walletStyles.statValue}>{formatToman(wallet.availableBalance)}</Text>
              </View>
              <View style={[walletStyles.statCard, walletStyles.statAmber]}>
                <Text style={walletStyles.statLabel}>در انتظار تأیید</Text>
                <Text style={walletStyles.statValue}>{formatToman(wallet.pendingBalance)}</Text>
              </View>
            </View>
            <View style={[walletStyles.statCard, walletStyles.statSlate]}>
              <Text style={walletStyles.statLabel}>
                {isCustomer ? "مجموع بازگشتی" : "کل درآمد"}
              </Text>
              <Text style={walletStyles.statValue}>
                {formatToman(isCustomer ? wallet.totalRefunded : wallet.totalEarned)}
              </Text>
            </View>
            {isEarner ? (
              <Text style={walletStyles.statMeta}>
                مجموع برداشت‌شده: {formatToman(wallet.totalWithdrawn)} — کمیسیون پرداختی:{" "}
                {formatToman(wallet.totalCommissionPaid)}
              </Text>
            ) : null}

            {/* ── بخش شبا — فقط نصاب/فروشگاه ── */}
            {isEarner && sheba ? (
              <View style={[walletStyles.subCard, sheba.verified ? { borderColor: EMERALD_BORDER } : null]}>
                <View style={walletStyles.subCardHeader}>
                  <Ionicons name="card-outline" size={15} color={COLORS.navy} />
                  <Text style={walletStyles.subCardTitle}>شماره شبا برای دریافت پول</Text>
                  {sheba.configured && sheba.verified ? (
                    <View style={[walletStyles.statusChip, { backgroundColor: EMERALD_BG, borderColor: EMERALD_BORDER }]}>
                      <Text style={[walletStyles.statusChipText, { color: EMERALD_TEXT }]}>✔ تأییدشده</Text>
                    </View>
                  ) : sheba.configured ? (
                    <View style={[walletStyles.statusChip, { backgroundColor: COLORS.amberBg, borderColor: COLORS.amberBorder }]}>
                      <Text style={[walletStyles.statusChipText, { color: COLORS.amberText }]}>در انتظار تأیید ادمین</Text>
                    </View>
                  ) : null}
                </View>

                {!sheba.configured ? (
                  <>
                    <Text style={walletStyles.amberNote}>
                      ⚠️ برای دریافت پول، ابتدا شبا را ثبت و تأیید کنید
                    </Text>
                    <PrimaryButton
                      label="💳 ثبت شماره شبا"
                      color={COLORS.teal}
                      onPress={openShebaModal}
                      disabled={shebaBusy}
                    />
                  </>
                ) : (
                  <>
                    <Text style={walletStyles.ltrValue}>{sheba.shebaNumber}</Text>
                    <Text style={walletStyles.shebaHolder}>صاحب حساب: {sheba.holderName}</Text>
                    {sheba.verified && sheba.verifiedAt ? (
                      <Text style={walletStyles.ledgerMeta}>
                        تأیید: {formatJalaliDateTime(sheba.verifiedAt)}
                      </Text>
                    ) : null}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="ویرایش شماره شبا"
                      onPress={openShebaModal}
                      disabled={shebaBusy}
                      style={({ pressed }) => [
                        walletStyles.smallButton,
                        pressed && { opacity: 0.85 },
                        shebaBusy && { opacity: 0.6 },
                      ]}
                    >
                      <Ionicons name="pencil-outline" size={12} color={COLORS.navy} />
                      <Text style={walletStyles.smallButtonText}>ویرایش</Text>
                    </Pressable>
                    {sheba.verified ? (
                      <Text style={walletStyles.shebaEditHint}>
                        تغییر شبا، تأیید را صفر می‌کند
                      </Text>
                    ) : null}
                  </>
                )}
                {shebaNotice ? (
                  <Text style={walletStyles.emeraldNote}>✔ {shebaNotice}</Text>
                ) : null}
              </View>
            ) : null}

            {/* ── بخش تسویه شبا — فقط نصاب/فروشگاه ── */}
            {isEarner ? (
              <View style={walletStyles.subCard}>
                <View style={walletStyles.subCardHeader}>
                  <Ionicons name="cash-outline" size={15} color={COLORS.navy} />
                  <Text style={walletStyles.subCardTitle}>تسویه به شبا</Text>
                  {withdrawal && withdrawal.pendingRequests > 0 ? (
                    <View style={[walletStyles.statusChip, { backgroundColor: COLORS.amberBg, borderColor: COLORS.amberBorder }]}>
                      <Text style={[walletStyles.statusChipText, { color: COLORS.amberText }]}>
                        {toPersianDigits(withdrawal.pendingRequests)} درخواست در انتظار
                      </Text>
                    </View>
                  ) : null}
                </View>

                {withdrawal && !withdrawal.enabled ? (
                  <Text style={walletStyles.slateNote}>تسویه شبا فعلاً غیرفعال است.</Text>
                ) : withdrawal && withdrawal.pendingRequests > 0 ? (
                  <Text style={walletStyles.amberNote}>
                    شما یک درخواست در انتظار دارید. تا تسویه قبلی نتیجه نگیرد، درخواست جدید نمی‌توانید ثبت کنید.
                  </Text>
                ) : null}

                <PrimaryButton
                  label="💳 درخواست تسویه"
                  color={withdrawalDisabledReason ? COLORS.textMuted : COLORS.teal}
                  onPress={openWithdrawModal}
                  disabled={Boolean(withdrawalDisabledReason) || withdrawBusy}
                />
                {withdrawalDisabledReason ? (
                  <Text style={walletStyles.slateNote}>{withdrawalDisabledReason}</Text>
                ) : null}
                {withdrawNotice ? (
                  <Text style={walletStyles.emeraldNote}>✔ {withdrawNotice}</Text>
                ) : null}
                {withdrawError ? (
                  <Text style={walletStyles.roseNote}>⚠️ {withdrawError}</Text>
                ) : null}
              </View>
            ) : null}

            {/* ── فهرست درخواست‌های تسویه — نصاب/فروشگاه ── */}
            {isEarner && withdrawals.length > 0 ? (
              <View style={walletStyles.listBlock}>
                <View style={walletStyles.ledgerHeader}>
                  <Text style={walletStyles.ledgerTitle}>🧾 درخواست‌های تسویه</Text>
                  <Text style={walletStyles.ledgerCount}>{toPersianDigits(withdrawals.length)} ردیف</Text>
                </View>
                <ScrollView
                  style={walletStyles.ledgerScroll}
                  nestedScrollEnabled
                  showsVerticalScrollIndicator={false}
                >
                  {withdrawals.map((item) => {
                    const meta = WITHDRAWAL_STATUS_META[item.status] ?? WITHDRAWAL_STATUS_META.PENDING;
                    return (
                      <View key={item.id} style={walletStyles.ledgerRow}>
                        <View style={walletStyles.ledgerTopRow}>
                          <Text style={walletStyles.ledgerKind}>{formatToman(item.amount)}</Text>
                          <View style={[walletStyles.statusChip, { backgroundColor: meta.bg, borderColor: meta.border }]}>
                            <Text style={[walletStyles.statusChipText, { color: meta.color }]}>{meta.label}</Text>
                          </View>
                        </View>
                        <View style={walletStyles.ledgerMetaRow}>
                          <Text style={walletStyles.ledgerMeta}>
                            درخواست: {formatJalaliDateTime(item.requestedAt)}
                          </Text>
                          {item.decidedAt ? (
                            <Text style={walletStyles.ledgerMeta}>
                              بررسی: {formatJalaliDateTime(item.decidedAt)}
                            </Text>
                          ) : null}
                        </View>
                        {item.sentAt ? (
                          <Text style={walletStyles.ledgerMeta}>واریز: {formatJalaliDateTime(item.sentAt)}</Text>
                        ) : null}
                        {item.bankRefId ? (
                          <Text style={walletStyles.ledgerMeta}>شماره پیگیری بانک: {item.bankRefId}</Text>
                        ) : null}
                        {item.status === "REJECTED" && item.rejectionReason ? (
                          <Text style={walletStyles.rejectionReason}>دلیل رد: {item.rejectionReason}</Text>
                        ) : null}
                      </View>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}

            {/* ── پنل اعتبار اقساطی — فقط مشتری ── */}
            {isCustomer ? (
              <>
                {bnpl && bnpl.enabled && bnpl.approved ? (
                  <View style={[walletStyles.subCard, { backgroundColor: VIOLET_BG, borderColor: VIOLET_BORDER }]}>
                    <View style={walletStyles.subCardHeader}>
                      <Ionicons name="sparkles-outline" size={15} color={VIOLET_TEXT} />
                      <Text style={[walletStyles.subCardTitle, { color: VIOLET_TEXT }]}>اعتبار اقساطی</Text>
                    </View>
                    <Text style={[walletStyles.statValue, { color: VIOLET_TEXT }]}>
                      اعتبار اقساطی شما: {formatToman(bnpl.limit)} تومان
                    </Text>
                    {bnpl.label ? <Text style={walletStyles.slateNote}>{bnpl.label}</Text> : null}
                  </View>
                ) : bnpl && bnpl.enabled && !bnpl.approved ? (
                  <View style={walletStyles.subCard}>
                    <View style={walletStyles.subCardHeader}>
                      <Ionicons name="sparkles-outline" size={15} color={COLORS.textSecondary} />
                      <Text style={walletStyles.subCardTitle}>اعتبار اقساطی</Text>
                    </View>
                    <Text style={walletStyles.slateNote}>اعتبار اقساطی برای حساب شما فعال نیست</Text>
                    <PrimaryButton label="درخواست اعتبار" color={COLORS.textMuted} onPress={() => undefined} disabled />
                  </View>
                ) : null}
                <Text style={walletStyles.slateNote}>
                  مشتری برداشت نقدی ندارد — مبالغ فقط به‌صورت بازگشت وجه یا اعتبار اقساطی استفاده می‌شود.
                </Text>
              </>
            ) : null}

            {/* ── کارت کوچک درآمد معرف — فقط فروشگاه ── */}
            {isShop && referral && referral.enabled ? (
              <View style={[walletStyles.subCard, { backgroundColor: EMERALD_BG, borderColor: EMERALD_BORDER }]}>
                <View style={walletStyles.subCardHeader}>
                  <Ionicons name="link-outline" size={15} color={EMERALD_TEXT} />
                  <Text style={[walletStyles.subCardTitle, { color: EMERALD_TEXT }]}>درآمد از معرف</Text>
                </View>
                <Text style={walletStyles.referralMiniLine}>
                  ثبت‌نام‌ها: {toPersianDigits(referral.registrations)} — درآمد: {formatToman(referral.totalEarned)}
                </Text>
                <Text style={walletStyles.slateNote}>لینک معرف شما در تب «لینک معرف» است.</Text>
              </View>
            ) : null}

            {/* ── دفتر تراکنش‌ها ── */}
            <View style={walletStyles.ledgerHeader}>
              <Text style={walletStyles.ledgerTitle}>📜 دفتر تراکنش‌ها</Text>
              <Text style={walletStyles.ledgerCount}>{toPersianDigits(ledger.length)} ردیف</Text>
            </View>
            {ledger.length === 0 ? (
              <Text style={walletStyles.ledgerEmpty}>
                هنوز تراکنشی ثبت نشده است — با اولین سفارش، گردش مالی اینجا نمایش داده می‌شود.
              </Text>
            ) : (
              <ScrollView
                style={walletStyles.ledgerScroll}
                nestedScrollEnabled
                showsVerticalScrollIndicator={false}
              >
                {ledger.map((entry) => (
                  <View key={entry.id} style={walletStyles.ledgerRow}>
                    <View style={walletStyles.ledgerTopRow}>
                      <Text style={walletStyles.ledgerKind}>{entry.kindLabel}</Text>
                      <Text
                        style={[
                          walletStyles.ledgerAmount,
                          entry.direction === "DEBIT"
                            ? walletStyles.ledgerAmountNegative
                            : walletStyles.ledgerAmountPositive,
                        ]}
                      >
                        {entry.direction === "DEBIT" ? "−" : "+"}
                        {formatToman(Math.abs(entry.amount))}
                      </Text>
                    </View>
                    <Text style={walletStyles.ledgerDescription} numberOfLines={2}>
                      {entry.description}
                      {entry.orderId ? ` — سفارش: ${entry.orderId.slice(0, 8).toUpperCase()}` : ""}
                    </Text>
                    <View style={walletStyles.ledgerMetaRow}>
                      <Text style={walletStyles.ledgerMeta}>{formatJalaliDateTime(entry.createdAt)}</Text>
                      <Text style={walletStyles.ledgerMeta}>مانده: {formatToman(entry.balanceAfter)}</Text>
                    </View>
                  </View>
                ))}
              </ScrollView>
            )}

            {/* ── یادداشت واحد پولی ── */}
            {data?.currencyNote ? (
              <Text style={walletStyles.currencyNote}>{data.currencyNote}</Text>
            ) : null}
          </>
        ) : null}
      </View>

      {/* ── مودال ثبت/ویرایش شبا ── */}
      <Modal visible={shebaOpen} animationType="slide" transparent onRequestClose={() => setShebaOpen(false)}>
        <View style={walletStyles.backdrop}>
          <View style={walletStyles.modalCard}>
            <View style={walletStyles.sectionHeaderRow}>
              <Ionicons name="card-outline" size={16} color={COLORS.navy} />
              <Text style={walletStyles.modalTitle}>ثبت شماره شبا</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="بستن فرم شبا"
                onPress={() => setShebaOpen(false)}
                disabled={shebaBusy}
                hitSlop={8}
                style={walletStyles.closeButton}
              >
                <Ionicons name="close" size={18} color={COLORS.textSecondary} />
              </Pressable>
            </View>
            <Text style={walletStyles.slateNote}>
              شماره شبا باید IR و ۲۴ رقم باشد؛ نام باید دقیقاً مطابق مالک حساب بانکی باشد.
            </Text>
            <TextInput
              value={shebaInput}
              onChangeText={(text) => setShebaInput(text)}
              placeholder="IR____________________________"
              placeholderTextColor={COLORS.textMuted}
              autoCapitalize="characters"
              autoCorrect={false}
              editable={!shebaBusy}
              textAlign="left"
              style={walletStyles.ltrInput}
            />
            <TextInput
              value={holderInput}
              onChangeText={(text) => setHolderInput(text)}
              placeholder="نام صاحب حساب"
              placeholderTextColor={COLORS.textMuted}
              autoCorrect={false}
              editable={!shebaBusy}
              style={walletStyles.input}
            />
            {shebaError ? <Text style={walletStyles.roseNote}>⚠️ {shebaError}</Text> : null}
            <PrimaryButton
              label={shebaBusy ? "در حال ثبت..." : "ثبت شبا"}
              color={COLORS.teal}
              onPress={() => void submitSheba()}
              disabled={shebaBusy}
            />
          </View>
        </View>
      </Modal>

      {/* ── مودال درخواست تسویه ── */}
      <Modal visible={withdrawOpen} animationType="slide" transparent onRequestClose={() => setWithdrawOpen(false)}>
        <View style={walletStyles.backdrop}>
          <View style={walletStyles.modalCard}>
            <View style={walletStyles.sectionHeaderRow}>
              <Ionicons name="cash-outline" size={16} color={COLORS.navy} />
              <Text style={walletStyles.modalTitle}>درخواست تسویه به شبا</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="بستن فرم تسویه"
                onPress={() => setWithdrawOpen(false)}
                disabled={withdrawBusy}
                hitSlop={8}
                style={walletStyles.closeButton}
              >
                <Ionicons name="close" size={18} color={COLORS.textSecondary} />
              </Pressable>
            </View>

            <TextInput
              value={amountInput}
              onChangeText={(text) => setAmountInput(text)}
              placeholder="مبلغ به تومان"
              placeholderTextColor={COLORS.textMuted}
              keyboardType="number-pad"
              editable={!withdrawBusy}
              textAlign="left"
              style={walletStyles.ltrInput}
            />

            {/* چیپ‌های سریع مبلغ */}
            <View style={walletStyles.quickRow}>
              {withdrawal ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="درج حداقل مبلغ برداشت"
                  onPress={() => setAmountInput(String(withdrawal.minAmount))}
                  disabled={withdrawBusy}
                  style={({ pressed }) => [walletStyles.quickChip, pressed && { opacity: 0.85 }]}
                >
                  <Text style={walletStyles.quickChipText}>حداقل مبلغ</Text>
                </Pressable>
              ) : null}
              {wallet ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="درج کل موجودی قابل برداشت"
                  onPress={() => setAmountInput(String(Math.max(0, Math.round(wallet.availableBalance))))}
                  disabled={withdrawBusy}
                  style={({ pressed }) => [walletStyles.quickChip, pressed && { opacity: 0.85 }]}
                >
                  <Text style={walletStyles.quickChipText}>کل موجودی</Text>
                </Pressable>
              ) : null}
            </View>

            {/* قواعد تسویه — دقیقاً از تنظیمات سرور */}
            {withdrawal ? (
              <View style={walletStyles.rulesBox}>
                <Text style={walletStyles.rulesLine}>• حداقل برداشت: {formatToman(withdrawal.minAmount)}</Text>
                <Text style={walletStyles.rulesLine}>• مضرب برداشت: {formatToman(withdrawal.roundToToman)}</Text>
                <Text style={walletStyles.rulesLine}>• حداکثر هر درخواست: {formatToman(withdrawal.maxPerRequest)}</Text>
                <Text style={walletStyles.rulesLine}>
                  • زمان پرداخت: {toPersianDigits(withdrawal.processingDays)} روز کاری
                </Text>
              </View>
            ) : null}

            {withdrawError ? <Text style={walletStyles.roseNote}>⚠️ {withdrawError}</Text> : null}
            <PrimaryButton
              label={withdrawBusy ? "در حال ثبت..." : "ثبت درخواست تسویه"}
              color={COLORS.teal}
              onPress={() => void submitWithdrawal()}
              disabled={withdrawBusy}
            />
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

/* ─────────── استایل‌های مستقل ماژول — هم‌ساخت الگوی پنل نصاب ─────────── */

const walletStyles = StyleSheet.create({
  scrollContent: { paddingBottom: SPACING.md },
  sectionCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    marginTop: SPACING.md,
    gap: SPACING.sm + 2,
  },
  sectionHeaderRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
    marginBottom: 4,
  },
  sectionCardTitle: { fontSize: 14, fontWeight: "900", color: COLORS.navy, flex: 1, textAlign: "right" },
  updatedAt: { fontSize: 10, color: COLORS.textMuted, textAlign: "right" },
  roleChip: {
    backgroundColor: COLORS.tealLight,
    borderWidth: 1,
    borderColor: "#99f6e4",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  roleChipText: { fontSize: 10.5, fontWeight: "900", color: COLORS.tealDark },

  /* کارت‌های KPI */
  statRow: { flexDirection: "row-reverse", gap: SPACING.sm },
  statCard: {
    flex: 1,
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: SPACING.md,
    gap: 4,
  },
  statTeal: { backgroundColor: COLORS.tealLight, borderColor: "#99f6e4" },
  statAmber: { backgroundColor: COLORS.amberBg, borderColor: COLORS.amberBorder },
  statSlate: { backgroundColor: COLORS.slateLight, borderColor: COLORS.border },
  statLabel: { fontSize: 11, fontWeight: "700", color: COLORS.textSecondary, textAlign: "right" },
  statValue: { fontSize: 13.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  statMeta: { fontSize: 10.5, lineHeight: 17, color: COLORS.textMuted, textAlign: "right" },

  /* کارت‌های بخش‌های فرعی */
  subCard: {
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  subCardHeader: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  subCardTitle: { flex: 1, fontSize: 12.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  slateNote: { fontSize: 11, lineHeight: 19, color: COLORS.textSecondary, textAlign: "right" },
  amberNote: {
    fontSize: 11.5,
    lineHeight: 20,
    fontWeight: "800",
    color: COLORS.amberText,
    backgroundColor: COLORS.amberBg,
    borderColor: COLORS.amberBorder,
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
    textAlign: "right",
  },
  emeraldNote: {
    fontSize: 11.5,
    lineHeight: 20,
    fontWeight: "800",
    color: EMERALD_TEXT,
    backgroundColor: EMERALD_BG,
    borderColor: EMERALD_BORDER,
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
    textAlign: "right",
  },
  roseNote: {
    fontSize: 11.5,
    lineHeight: 20,
    fontWeight: "800",
    color: ROSE_TEXT,
    backgroundColor: "#fef2f2",
    borderColor: "#fecaca",
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
    textAlign: "right",
  },
  referralMiniLine: { fontSize: 12.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },

  /* شبا */
  ltrValue: {
    fontSize: 13,
    fontWeight: "900",
    color: COLORS.navy,
    textAlign: "left",
    letterSpacing: 1,
    fontVariant: ["tabular-nums"],
  },
  shebaHolder: { fontSize: 11.5, fontWeight: "700", color: COLORS.textSecondary, textAlign: "right" },
  shebaEditHint: { fontSize: 10, lineHeight: 16, color: COLORS.textMuted, textAlign: "right" },
  smallButton: {
    minHeight: 44,
    alignSelf: "flex-start",
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 6,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.slateLight,
    paddingHorizontal: SPACING.md,
  },
  smallButtonText: { fontSize: 12, fontWeight: "900", color: COLORS.navy },

  /* چیپ وضعیت */
  statusChip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusChipText: { fontSize: 10.5, fontWeight: "900" },

  /* فهرست‌ها */
  listBlock: { gap: 4 },
  ledgerHeader: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
  },
  ledgerTitle: { fontSize: 12.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  ledgerCount: { fontSize: 10.5, color: COLORS.textMuted },
  ledgerScroll: { maxHeight: 320 },
  ledgerRow: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingVertical: 10,
    gap: 4,
  },
  ledgerTopRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  ledgerKind: { fontSize: 12, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  ledgerAmount: { fontSize: 12.5, fontWeight: "900", fontVariant: ["tabular-nums"] },
  ledgerAmountPositive: { color: EMERALD_TEXT },
  ledgerAmountNegative: { color: COLORS.danger },
  ledgerDescription: { fontSize: 11, lineHeight: 18, color: COLORS.textSecondary, textAlign: "right" },
  ledgerMetaRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  ledgerMeta: { fontSize: 10, color: COLORS.textMuted },
  ledgerEmpty: {
    fontSize: 11,
    lineHeight: 19,
    color: COLORS.textMuted,
    textAlign: "right",
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  rejectionReason: { fontSize: 10.5, lineHeight: 17, fontWeight: "800", color: ROSE_TEXT, textAlign: "right" },

  /* یادداشت واحد پولی */
  currencyNote: {
    fontSize: 10.5,
    lineHeight: 18,
    color: COLORS.amberText,
    backgroundColor: COLORS.amberBg,
    borderColor: COLORS.amberBorder,
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
    textAlign: "right",
  },

  /* مودال — الگوی bottom-sheet استاندارد اپ */
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.5)", justifyContent: "flex-end" },
  modalCard: {
    backgroundColor: COLORS.white,
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    padding: SPACING.lg,
    gap: SPACING.sm + 2,
    maxHeight: "80%",
  },
  modalTitle: { flex: 1, fontSize: 14, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: 999,
    backgroundColor: COLORS.slateLight,
    alignItems: "center",
    justifyContent: "center",
  },
  ltrInput: {
    minHeight: 48,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.slateLight,
    paddingHorizontal: SPACING.md,
    fontSize: 13,
    fontWeight: "800",
    color: COLORS.navy,
    textAlign: "left",
    fontVariant: ["tabular-nums"],
  },
  input: {
    minHeight: 48,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.slateLight,
    paddingHorizontal: SPACING.md,
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.navy,
    textAlign: "right",
  },
  quickRow: { flexDirection: "row-reverse", gap: SPACING.sm },
  quickChip: {
    minHeight: 44,
    flex: 1,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: "#99f6e4",
    backgroundColor: COLORS.tealLight,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: SPACING.sm,
  },
  quickChipText: { fontSize: 11.5, fontWeight: "900", color: COLORS.tealDark, textAlign: "center" },
  rulesBox: {
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.slateLight,
    padding: SPACING.md,
    gap: 4,
  },
  rulesLine: { fontSize: 11, lineHeight: 18, color: COLORS.textSecondary, textAlign: "right" },
});
