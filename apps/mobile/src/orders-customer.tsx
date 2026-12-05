import { Ionicons } from "@expo/vector-icons";
import * as FileSystem from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { Alert, Image, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { useCallback, useEffect, useMemo, useState } from "react";

import { toPersianDigits } from "@shared/installer-catalog";
import {
  CALCULATOR_UNIT_FA,
  ORDER_PRICING_METHOD_FA,
  ORDER_PAYMENT_PENDING_FA,
  calculateOrderEstimate,
  inPersonDepositNotice,
  installmentAmount,
  isBnplEligible,
  type OrderEstimateResult,
  type OrderPricingMethod,
  PRICE_PROPOSAL_STATUS_FA,
  PROPOSAL_ACCEPT_NEXT_STEP_FA,
  shopPriorityCustomerHintFA,
} from "@shared/order-core";
import { PLATFORM_SETTINGS_LIMITS, type CalculatorTradePricing } from "@shared/platform-settings";
import { AVAILABLE_TRADES } from "@shared/trades";

import { AppTextField, ConnectionBanner, HonestNotice, PrimaryButton, SegmentedTabs, SkeletonList } from "./ui";
import { COLORS, RADII, SPACING } from "./theme";
import { apiGet, apiPost, connectionErrorMessage } from "./lib/api-client";
import { base64SizeKb, compressImageTo200KB } from "./image-compressor";
import {
  OrderBnplChip,
  OrderMethodChip,
  OrderNumberText,
  OrderPayloadDetails,
  OrderStatusChip,
  OrderTimelineView,
  formatJalaliDateTime,
  formatToman,
  type OrderCardData,
  type OrderDetailData,
  type OrdersPublicConfig,
  type WizardInstallerCard,
  OrderPriorityChip,
  ProposalStatusChip,
  type CustomerOrderCardData,
  type CustomerProposalData,
} from "./orders-shared";

/**
 * بخش «سفارش‌های من» مشتری موبایل — بیلد 015 (دستور مالک، گام ۵).
 *
 * سه نما در همین سکشن جابه‌جا می‌شوند (بدون مسیر جدید):
 *  ۱) فهرست سفارش‌ها با تب «فعال/تاریخی» — GET /api/customer/orders
 *  ۲) جزئیات سفارش — GET /api/customer/orders/[id] + لغو واقعی
 *     (POST /api/customer/orders/[id]/cancel) تا قبل از پذیرش نصاب
 *  ۳) ویزارد ثبت سفارش — سه روش قیمت‌گذاری با پیکربندی ۱۰۰٪ از تنظیمات ادمین
 *     (GET /api/platform/config) و ثبت واقعی روی POST /api/orders
 *
 * صادقانه رزرو شده: پرداخت امانی حضوری و پرداخت مبلغ سفارش (بیلد 017) و
 * تسویه واقعی اقساط (گام ۹) — پیام‌های شفاف سرور (paymentPendingNotice) نشان
 * داده می‌شود و هیچ دکمه پرداخت جعلی‌ای وجود ندارد.
 */

/* ─────────── helpers محلی ─────────── */

/** سقف حجم ویدئو dataURL — آینه همین محدودیت سرور (POST /api/orders) */
const MAX_VIDEO_DATAURL_CHARS = 8_000_000;

/** تبدیل ارقام فارسی/عربی ورودی موبایل به عدد — همان رفتار فرم وب */
function parsePersianNumber(text: string): number {
  const normalized = text
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[^\d]/g, "");
  const value = Math.floor(Number(normalized || "0"));
  return Number.isFinite(value) ? value : 0;
}

interface PhotoDraft {
  dataUrl: string;
  originalKb: number;
  compressedKb: number;
}

interface VideoDraft {
  dataUrl: string;
  seconds: number;
  kb: number;
}

/* ─────────── سکشن اصلی تب «سفارش‌ها» ─────────── */

export function CustomerOrdersSection() {
  const [detailId, setDetailId] = useState<string | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  if (detailId) {
    return (
      <CustomerOrderDetail
        orderId={detailId}
        onBack={() => setDetailId(null)}
        onChanged={() => setRefreshKey((k) => k + 1)}
      />
    );
  }

  if (wizardOpen) {
    return (
      <CustomerOrderWizard
        onClose={() => setWizardOpen(false)}
        onCreated={() => setRefreshKey((k) => k + 1)}
      />
    );
  }

  return <CustomerOrdersList refreshKey={refreshKey} onOpenDetail={setDetailId} onNewOrder={() => setWizardOpen(true)} />;
}

/* ─────────── ۱) فهرست سفارش‌ها — تب فعال/تاریخی ─────────── */

type OrdersListTab = "active" | "history";

interface OrdersListData {
  active: CustomerOrderCardData[];
  history: OrderCardData[];
}

function CustomerOrdersList({
  refreshKey,
  onOpenDetail,
  onNewOrder,
}: {
  refreshKey: number;
  onOpenDetail: (id: string) => void;
  onNewOrder: () => void;
}) {
  const [tab, setTab] = useState<OrdersListTab>("active");
  const [data, setData] = useState<OrdersListData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGet<{ ok: boolean; active: CustomerOrderCardData[]; history: OrderCardData[] }>(
        "/api/customer/orders",
      );
      setData({ active: result.active, history: result.history });
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const rows: CustomerOrderCardData[] = data ? (tab === "active" ? data.active : (data.history as CustomerOrderCardData[])) : [];

  return (
    <View style={styles.sectionCard}>
      <View style={styles.headerRow}>
        <View style={styles.headerTitleRow}>
          <Ionicons name="receipt-outline" size={16} color={COLORS.navy} />
          <Text style={styles.sectionTitle}>سفارش‌های من</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="ثبت سفارش جدید"
          onPress={onNewOrder}
          style={({ pressed }) => [styles.newOrderButton, pressed && { opacity: 0.85 }]}
        >
          <Ionicons name="add" size={14} color="#ffffff" />
          <Text style={styles.newOrderButtonText}>سفارش جدید</Text>
        </Pressable>
      </View>

      <SegmentedTabs
        options={[
          { id: "active" as OrdersListTab, label: "فعال" },
          { id: "history" as OrdersListTab, label: "تاریخی" },
        ]}
        value={tab}
        onChange={setTab}
        accentColor={COLORS.navy}
      />

      {loading ? (
        <SkeletonList rows={3} />
      ) : error ? (
        <ConnectionBanner message={error} onRetry={() => void load()} busy={loading} />
      ) : rows.length === 0 ? (
        <View style={styles.emptyBox}>
          <Ionicons name={tab === "active" ? "clipboard-outline" : "archive-outline"} size={22} color={COLORS.textMuted} />
          <Text style={styles.emptyText}>
            {tab === "active" ? "هنوز سفارش فعالی ثبت نشده است" : "سفارش تاریخی وجود ندارد"}
          </Text>
          {tab === "active" ? (
            <Text style={styles.emptyHint}>با دکمه «+ سفارش جدید» اولین درخواست نصب را ثبت کنید.</Text>
          ) : null}
        </View>
      ) : (
        <View style={styles.cardList}>
          {rows.map((order) => (
            <CustomerOrderCard key={order.id} order={order} onOpen={() => onOpenDetail(order.id)} />
          ))}
        </View>
      )}
    </View>
  );
}

function CustomerOrderCard({ order, onOpen }: { order: CustomerOrderCardData; onOpen: () => void }) {
  const amountText = order.estimatedAmount != null
    ? formatToman(order.estimatedAmount)
    : order.depositAmount != null
      ? `بیعانه بازدید: ${formatToman(order.depositAmount)}`
      : "مبلغ پس از قیمت‌دهی نصاب مشخص می‌شود";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`جزئیات سفارش ${order.orderNumber}`}
      onPress={onOpen}
      style={({ pressed }) => [styles.orderCard, pressed && { opacity: 0.9 }]}
    >
      <View style={styles.orderCardTopRow}>
        <OrderNumberText value={order.orderNumber} />
        <OrderStatusChip status={order.status} />
      </View>
      <View style={styles.orderCardChipRow}>
        <OrderMethodChip method={order.pricingMethod} />
        {order.bnplRequested ? <OrderBnplChip /> : null}
        {order.pendingProposalCount > 0 ? (
          <View style={styles.proposalCountChip}>
            <Text style={styles.proposalCountText}>📬 {toPersianDigits(order.pendingProposalCount)} پیشنهاد</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.orderCardTrade}>{order.tradeLabel}</Text>
      <Text style={styles.orderCardInstaller}>
        {order.installerName ? `🔧 نصاب: ${order.installerName}` : "⏳ در انتظار پیشنهاد نصاب‌ها"}
      </Text>
      <Text style={styles.orderCardAmount}>{amountText}</Text>
      {order.scheduledSlotLabel ? <Text style={styles.slotLine}>📅 شیفت: {order.scheduledSlotLabel}</Text> : null}
      <View style={styles.orderCardFooter}>
        <Text style={styles.orderCardDate}>{formatJalaliDateTime(order.createdAt)}</Text>
        <View style={styles.detailLink}>
          <Text style={styles.detailLinkText}>مشاهده جزئیات</Text>
          <Ionicons name="chevron-back" size={14} color={COLORS.tealDark} />
        </View>
      </View>
    </Pressable>
  );
}

/* ─────────── ۲) جزئیات سفارش مشتری + لغو ─────────── */

function CustomerOrderDetail({
  orderId,
  onBack,
  onChanged,
}: {
  orderId: string;
  onBack: () => void;
  onChanged: () => void;
}) {
  const [order, setOrder] = useState<OrderDetailData | null>(null);
  const [proposals, setProposals] = useState<CustomerProposalData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** بیلد ۰۱۶ — انتخاب/رد پیشنهاد قیمت (بازدید تصویری) */
  const [proposalBusyId, setProposalBusyId] = useState<string | null>(null);

  // لغو سفارش — فقط تا قبل از پذیرش نصاب (canCancel از سرور)
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGet<{
        ok: boolean;
        order: OrderDetailData;
        proposals?: CustomerProposalData[];
        proposalsActiveCount?: number;
      }>(`/api/customer/orders/${orderId}`);
      setOrder(result.order);
      setProposals(result.proposals ?? []);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    void load();
  }, [load]);

  /* ── بیلد ۰۱۶ — انتخاب/رد پیشنهاد قیمت ── */
  async function acceptProposal(proposal: CustomerProposalData) {
    setProposalBusyId(proposal.id);
    try {
      const result = await apiPost<{ ok: boolean; message: string }>(
        `/api/customer/proposals/${proposal.id}/accept`,
      );
      Alert.alert("پیشنهاد پذیرفته شد", result.message || PROPOSAL_ACCEPT_NEXT_STEP_FA);
      await load();
      onChanged();
    } catch (err) {
      Alert.alert("خطا", connectionErrorMessage(err));
    } finally {
      setProposalBusyId(null);
    }
  }

  async function rejectProposal(proposal: CustomerProposalData) {
    setProposalBusyId(proposal.id);
    try {
      await apiPost(`/api/customer/proposals/${proposal.id}/reject`);
      Alert.alert("پیشنهاد رد شد", "سایر پیشنهادها پابرجا هستند.");
      await load();
      onChanged();
    } catch (err) {
      Alert.alert("خطا", connectionErrorMessage(err));
    } finally {
      setProposalBusyId(null);
    }
  }

  function confirmCancel() {
    Alert.alert("لغو سفارش", "این سفارش لغو شود؟ لغو سفارش قابل بازگشت نیست.", [
      { text: "انصراف", style: "cancel" },
      { text: "لغو سفارش", style: "destructive", onPress: () => void doCancel() },
    ]);
  }

  async function doCancel() {
    setCancelling(true);
    setCancelError(null);
    try {
      await apiPost(`/api/customer/orders/${orderId}/cancel`, {
        reason: cancelReason.trim() || "لغو توسط مشتری",
      });
      Alert.alert("سفارش لغو شد", "سفارش با وضعیت «لغو شده» در تب تاریخی ثبت شد.");
      setCancelOpen(false);
      await load();
      onChanged();
    } catch (err) {
      setCancelError(connectionErrorMessage(err));
    } finally {
      setCancelling(false);
    }
  }

  return (
    <View style={styles.sectionCard}>
      <View style={styles.headerRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="بازگشت به فهرست سفارش‌ها"
          onPress={onBack}
          hitSlop={8}
          style={({ pressed }) => [styles.backPill, pressed && { opacity: 0.85 }]}
        >
          <Ionicons name="arrow-forward" size={16} color={COLORS.navy} />
          <Text style={styles.backPillText}>فهرست</Text>
        </Pressable>
        <Text style={styles.sectionTitle}>جزئیات سفارش</Text>
        <View style={{ width: 62 }} />
      </View>

      {loading ? (
        <SkeletonList rows={2} />
      ) : error ? (
        <ConnectionBanner message={error} onRetry={() => void load()} busy={loading} />
      ) : order ? (
        <View style={styles.detailBody}>
          <View style={styles.orderCardTopRow}>
            <OrderNumberText value={order.orderNumber} />
            <OrderStatusChip status={order.status} />
          </View>
          <View style={styles.orderCardChipRow}>
            <OrderMethodChip method={order.pricingMethod} />
            {order.bnplRequested ? <OrderBnplChip /> : null}
            <OrderPriorityChip status={order.priorityStatus} timeLeft={order.priorityTimeLeft} />
          </View>

          {/* ⏱️ خط راهنمای قانون ۲ ساعته — بیلد ۰۱۶ */}
          {order.status === "AWAITING_INSTALLER" ? (
            <View style={styles.priorityHintBox}>
              <Text style={styles.priorityHintText}>⏱️ {shopPriorityCustomerHintFA(order.referredShopName, 120)}</Text>
            </View>
          ) : null}

          <View style={styles.infoGrid}>
            <InfoRow label="شغل" value={order.tradeLabel} />
            <InfoRow label="نصاب" value={order.installerName ?? "در انتظار انتخاب پیشنهاد"} />
            {order.referredShopName ? <InfoRow label="🏪 فروشگاه مرتبط" value={order.referredShopName} /> : null}
            {order.scheduledSlotLabel ? <InfoRow label="📅 شیفت زمان‌بندی" value={order.scheduledSlotLabel} /> : null}
            <InfoRow label="تاریخ ثبت" value={formatJalaliDateTime(order.createdAt)} />
            {order.acceptedAt ? <InfoRow label="تاریخ پذیرش" value={formatJalaliDateTime(order.acceptedAt)} /> : null}
            {order.completedAt ? <InfoRow label="تاریخ اتمام" value={formatJalaliDateTime(order.completedAt)} /> : null}
            {order.estimatedAmount != null ? <InfoRow label="مبلغ تخمینی" value={formatToman(order.estimatedAmount)} highlight /> : null}
            {order.depositAmount != null ? <InfoRow label="بیعانه بازدید" value={formatToman(order.depositAmount)} highlight /> : null}
          </View>

          <HonestNotice title="وضعیت پرداخت" body={order.paymentPendingNotice || ORDER_PAYMENT_PENDING_FA} />

          {/* ── 📬 پیشنهادهای دریافتی — بیلد ۰۱۶ ── */}
          {proposals.length > 0 ? (
            <View style={styles.blockBox}>
              <Text style={styles.blockTitle}>
                📬 پیشنهادهای دریافتی ({toPersianDigits(proposals.filter((p) => p.status === "PENDING").length)} فعال از {toPersianDigits(proposals.length)})
              </Text>
              <View style={styles.proposalList}>
                {proposals.map((proposal) => (
                  <ProposalCardView
                    key={proposal.id}
                    proposal={proposal}
                    canDecide={proposal.status === "PENDING" && order.status === "AWAITING_INSTALLER"}
                    busy={proposalBusyId === proposal.id}
                    onAccept={() => void acceptProposal(proposal)}
                    onReject={() => void rejectProposal(proposal)}
                  />
                ))}
              </View>
            </View>
          ) : order.pricingMethod === "PHOTO_VISIT" && order.status === "AWAITING_INSTALLER" ? (
            <View style={styles.emptyProposalsBox}>
              <Text style={styles.emptyProposalsText}>
                هنوز پیشنهادی دریافت نکرده‌اید — نصاب‌های شغل موردنظر پس از دیدن عکس‌های شما قیمت می‌دهند.
              </Text>
            </View>
          ) : null}

          {order.payload ? (
            <View style={styles.blockBox}>
              <Text style={styles.blockTitle}>جزئیات درخواست</Text>
              <OrderPayloadDetails payload={order.payload} />
            </View>
          ) : null}

          <View style={styles.blockBox}>
            <Text style={styles.blockTitle}>تایم‌لاین وضعیت</Text>
            <OrderTimelineView events={order.timeline} />
          </View>

          {order.canCancel ? (
            <View style={styles.cancelBox}>
              {cancelOpen ? (
                <>
                  <AppTextField
                    label="دلیل لغو (اختیاری)"
                    placeholder="مثلاً: زمان‌بندی مناسب نیست"
                    value={cancelReason}
                    onChangeText={setCancelReason}
                    multiline
                    style={styles.multiline}
                  />
                  {cancelError ? <Text style={styles.errorText}>{cancelError}</Text> : null}
                  <View style={styles.cancelButtonsRow}>
                    <PrimaryButton
                      label={cancelling ? "در حال لغو..." : "تأیید لغو سفارش"}
                      color={COLORS.coral}
                      onPress={confirmCancel}
                      disabled={cancelling}
                      style={styles.flexButton}
                    />
                    <PrimaryButton
                      label="انصراف"
                      color={COLORS.textMuted}
                      onPress={() => {
                        setCancelOpen(false);
                        setCancelError(null);
                      }}
                      disabled={cancelling}
                      style={styles.flexButton}
                    />
                  </View>
                </>
              ) : (
                <PrimaryButton label="لغو سفارش" color={COLORS.coral} onPress={() => setCancelOpen(true)} />
              )}
              <Text style={styles.cancelHint}>
                لغو سفارش فقط تا قبل از پذیرش نصاب ممکن است؛ پس از پذیرش، هماهنگی مستقیم با نصاب انجام می‌شود.
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** کارت پیشنهاد قیمت مشتری موبایل — بیلد ۰۱۶؛ با شاخص‌های اعتبار نصاب (بدون داده تماسی) */
function ProposalCardView({
  proposal,
  canDecide,
  busy,
  onAccept,
  onReject,
}: {
  proposal: CustomerProposalData;
  canDecide: boolean;
  busy: boolean;
  onAccept: () => void;
  onReject: () => void;
}) {
  const accepted = proposal.status === "ACCEPTED";
  return (
    <View style={[styles.proposalCard, accepted && styles.proposalCardAccepted]}>
      <View style={styles.proposalTopRow}>
        <Text style={styles.proposalName}>
          👷 {proposal.installerName ?? "نصاب"}
          {proposal.affiliatedShopName ? ` 🏪 منتخب ${proposal.affiliatedShopName}` : ""}
        </Text>
        <ProposalStatusChip status={proposal.status} />
      </View>
      <Text style={styles.proposalMeta}>
        ⭐ {proposal.rating != null ? toPersianDigits(proposal.rating.toFixed(1)) : "—"}
        {proposal.ratingCount != null ? ` (${toPersianDigits(proposal.ratingCount)} نظر)` : ""}
        {proposal.membershipDays != null ? ` — عضو نیروکار از ${toPersianDigits(proposal.membershipDays)} روز پیش` : ""}
      </Text>
      <View style={styles.trustRow}>
        {proposal.punctualityScore != null ? (
          <Text style={styles.trustText}>خوش‌قولی {toPersianDigits(proposal.punctualityScore)}٪</Text>
        ) : null}
        {proposal.satisfactionScore != null ? (
          <Text style={styles.trustText}>رضایت {toPersianDigits(proposal.satisfactionScore)}٪</Text>
        ) : null}
        {proposal.qualityScore != null ? (
          <Text style={styles.trustText}>کیفیت {toPersianDigits(proposal.qualityScore)}٪</Text>
        ) : null}
        {proposal.completedJobs != null && proposal.completedJobs > 0 ? (
          <Text style={styles.trustText}>{toPersianDigits(proposal.completedJobs)} کار موفق</Text>
        ) : null}
      </View>
      <View style={styles.proposalAmountBox}>
        <Text style={styles.proposalAmountLabel}>مبلغ پیشنهادی</Text>
        <Text style={styles.proposalAmountValue}>{formatToman(proposal.amount)}</Text>
      </View>
      {proposal.estimatedDurationMinutes ? (
        <Text style={styles.proposalMeta}>مدت تخمینی: حدود {toPersianDigits(Math.round(proposal.estimatedDurationMinutes / 60))} ساعت</Text>
      ) : null}
      {proposal.slotLabel ? <Text style={styles.proposalSlot}>📅 شیفت پیشنهادی: {proposal.slotLabel}</Text> : null}
      {proposal.expiresAt ? <Text style={styles.proposalMeta}>اعتبار تا {formatJalaliDateTime(proposal.expiresAt)}</Text> : null}
      {proposal.introMessage ? <Text style={styles.proposalMessage}>{proposal.introMessage}</Text> : null}
      {accepted ? (
        <View style={styles.acceptedBox}>
          <Text style={styles.acceptedText}>✅ این پیشنهاد پذیرفته شد. {PROPOSAL_ACCEPT_NEXT_STEP_FA}</Text>
        </View>
      ) : canDecide ? (
        <View style={styles.proposalActionsRow}>
          <PrimaryButton
            label={busy ? "..." : "✅ انتخاب این پیشنهاد"}
            color={COLORS.teal}
            onPress={() => {
              Alert.alert("پذیرش پیشنهاد", `پیشنهاد ${proposal.installerName ?? ""} به مبلغ ${formatToman(proposal.amount)} پذیرفته شود؟`, [
                { text: "انصراف", style: "cancel" },
                { text: "پذیرش", style: "default", onPress: onAccept },
              ]);
            }}
            disabled={busy}
            style={styles.flexButton}
          />
          <PrimaryButton
            label="رد کردن"
            color={COLORS.coral}
            onPress={onReject}
            disabled={busy}
            style={styles.flexButton}
          />
        </View>
      ) : null}
    </View>
  );
}

function InfoRow({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={[styles.infoValue, highlight && styles.infoValueHighlight]}>{value}</Text>
    </View>
  );
}

/* ─────────── ۳) ویزارد ثبت سفارش — سه روش قیمت‌گذاری ─────────── */

type WizardStep = "method" | "form" | "installer" | "review";

const WIZARD_STEP_LABEL: Record<WizardStep, string> = {
  method: "۱. روش قیمت‌گذاری",
  form: "۲. جزئیات درخواست",
  installer: "۳. انتخاب نصاب",
  review: "۴. مرور و ثبت",
};

/** روش سفارش → کلید روشن/خاموش تنظیمات ادمین (همان نگاشت سرور) */
function methodEnabled(method: OrderPricingMethod, config: OrdersPublicConfig): boolean {
  if (method === "CALCULATOR") return config.pricingMethodsEnabled.SMART_CALCULATOR;
  if (method === "PHOTO_VISIT") return config.pricingMethodsEnabled.PHOTO_VIDEO_VISIT && config.pricing.photoVisit.enabled;
  return config.pricingMethodsEnabled.ON_SITE_DEPOSIT && config.pricing.inPersonVisit.enabled;
}

function CustomerOrderWizard({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [step, setStep] = useState<WizardStep>("method");

  // پیکربندی عمومی موتور سفارش — هر بار باز شدن از سرور تازه خوانده می‌شود
  const [config, setConfig] = useState<OrdersPublicConfig | null>(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [configError, setConfigError] = useState<string | null>(null);

  const loadConfig = useCallback(async () => {
    setConfigLoading(true);
    setConfigError(null);
    try {
      const result = await apiGet<{ ok: boolean; orders: OrdersPublicConfig }>("/api/platform/config");
      setConfig(result.orders);
    } catch (err) {
      setConfigError(connectionErrorMessage(err));
    } finally {
      setConfigLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  // انتخاب روش و شغل
  const [method, setMethod] = useState<OrderPricingMethod | null>(null);
  const [tradeCode, setTradeCode] = useState<string | null>(null);

  // ماشین‌حساب هوشمند
  const [quantityText, setQuantityText] = useState("");
  const [selectedExtras, setSelectedExtras] = useState<string[]>([]);

  // بازدید تصویری
  const [description, setDescription] = useState("");
  const [photos, setPhotos] = useState<PhotoDraft[]>([]);
  const [video, setVideo] = useState<VideoDraft | null>(null);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);

  // بازدید حضوری
  const [address, setAddress] = useState("");
  const [timeWindow, setTimeWindow] = useState("");
  const [visitDescription, setVisitDescription] = useState("");

  // انتخاب نصاب
  const [installerPick, setInstallerPick] = useState<{ id: string; name: string } | "pool" | null>(null);
  const [installers, setInstallers] = useState<WizardInstallerCard[]>([]);
  const [installersLoading, setInstallersLoading] = useState(false);
  const [installersError, setInstallersError] = useState<string | null>(null);

  // مرور و ثبت
  const [bnpl, setBnpl] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);

  const tradeConfig: CalculatorTradePricing | null = config && tradeCode ? (config.pricing.calculator[tradeCode] ?? null) : null;

  const quantity = parsePersianNumber(quantityText);
  const quantityOutOfRange = quantity > PLATFORM_SETTINGS_LIMITS.calculatorQuantity.max;

  const estimate: OrderEstimateResult | null = useMemo(() => {
    if (!tradeConfig || method !== "CALCULATOR") return null;
    if (quantity < PLATFORM_SETTINGS_LIMITS.calculatorQuantity.min || quantityOutOfRange) return null;
    return calculateOrderEstimate(tradeConfig, quantity, selectedExtras);
  }, [tradeConfig, method, quantity, quantityOutOfRange, selectedExtras]);

  const bnplEligible = config ? isBnplEligible(estimate?.total ?? null, config.bnpl) : false;

  /* اعتبارسنجی مرحله فرم — سرور مرجع نهایی است */
  const formValid = useMemo(() => {
    if (!method || !tradeCode) return false;
    if (method === "CALCULATOR") return Boolean(estimate && estimate.total > 0);
    if (method === "PHOTO_VISIT") {
      const trimmed = description.trim();
      return trimmed.length >= 10 && trimmed.length <= 500 && photos.length > 0;
    }
    return address.trim().length >= 10 && timeWindow.trim().length > 0;
  }, [method, tradeCode, estimate, description, photos.length, address, timeWindow]);

  const installerRequired = method === "CALCULATOR";
  const installerChosen = installerRequired
    ? Boolean(installerPick && installerPick !== "pool")
    : Boolean(installerPick);

  // بارگذاری ویترین نصاب‌ها هنگام ورود به مرحله انتخاب نصاب
  const loadInstallers = useCallback(async () => {
    if (!tradeCode) return;
    setInstallersLoading(true);
    setInstallersError(null);
    try {
      const result = await apiGet<{ ok: boolean; installers: WizardInstallerCard[] }>(
        `/api/showcase/installers?trade=${tradeCode}`,
      );
      setInstallers(result.installers);
    } catch (err) {
      setInstallersError(connectionErrorMessage(err));
    } finally {
      setInstallersLoading(false);
    }
  }, [tradeCode]);

  useEffect(() => {
    if (step === "installer") void loadInstallers();
  }, [step, loadInstallers]);

  /* ── انتخاب و فشرده‌سازی عکس (تضمینی ≤۲۰۰KB — همان فشرده‌ساز وب) ── */
  async function handlePickPhoto() {
    if (!config) return;
    const remaining = config.pricing.photoVisit.maxPhotos - photos.length;
    if (remaining <= 0) {
      setMediaError(`حداکثر ${toPersianDigits(config.pricing.photoVisit.maxPhotos)} عکس مجاز است.`);
      return;
    }
    setMediaBusy(true);
    setMediaError(null);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setMediaError("اجازه دسترسی به گالری داده نشد — از تنظیمات سیستم اجازه دهید.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.6,
      });
      if (result.canceled || result.assets.length === 0) return;
      const compressed = await compressImageTo200KB(result.assets[0].uri);
      setPhotos((previous) => [
        ...previous,
        { dataUrl: compressed.dataUrl, originalKb: compressed.originalKb, compressedKb: compressed.compressedKb },
      ]);
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : "پردازش تصویر ناموفق بود");
    } finally {
      setMediaBusy(false);
    }
  }

  /* ── انتخاب ویدئوی کوتاه — سقف زمانی از تنظیمات ادمین ── */
  async function handlePickVideo() {
    if (!config) return;
    const maxSeconds = config.pricing.photoVisit.maxVideoSeconds;
    setMediaBusy(true);
    setMediaError(null);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setMediaError("اجازه دسترسی به گالری داده نشد — از تنظیمات سیستم اجازه دهید.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Videos,
        videoMaxDuration: maxSeconds,
      });
      if (result.canceled || result.assets.length === 0) return;
      const asset = result.assets[0];

      // بررسی صادقانه طول ویدئو — asset.duration به میلی‌ثانیه است
      const seconds = typeof asset.duration === "number" ? asset.duration / 1000 : 0;
      if (seconds > maxSeconds + 0.5) {
        setMediaError(
          `ویدئو باید حداکثر ${toPersianDigits(maxSeconds)} ثانیه باشد — این ویدئو ${toPersianDigits(Math.round(seconds))} ثانیه است.`,
        );
        return;
      }

      // خواندن واقعی فایل و ساخت dataURL — همان قرارداد وب
      const base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 });
      const dataUrl = `data:video/mp4;base64,${base64}`;
      if (dataUrl.length > MAX_VIDEO_DATAURL_CHARS) {
        setMediaError(
          "حجم ویدئو بیش از حد مجاز است — ویدئوی کوتاه‌تر انتخاب کنید (سقف زمانی ویدئو را رعایت کنید).",
        );
        return;
      }
      setVideo({ dataUrl, seconds: Math.round(seconds), kb: base64SizeKb(base64) });
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : "پردازش ویدئو ناموفق بود");
    } finally {
      setMediaBusy(false);
    }
  }

  /* ── ثبت واقعی سفارش — POST /api/orders (مبلغ رسمی روی سرور محاسبه می‌شود) ── */
  async function handleCreate() {
    if (!method || !tradeCode) return;
    if (installerRequired && (!installerPick || installerPick === "pool")) {
      setSubmitError("برای ثبت سفارش با ماشین‌حساب، انتخاب نصاب از ویترین الزامی است.");
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const result = await apiPost<{ ok: boolean; order: { id: string; orderNumber: string } }>("/api/orders", {
        installerId: installerPick && installerPick !== "pool" ? installerPick.id : null,
        tradeCode,
        pricingMethod: method,
        ...(method === "CALCULATOR" && estimate
          ? { calculator: { quantity: estimate.quantity, extras: estimate.extras.map((extra) => extra.label) } }
          : null),
        ...(method === "PHOTO_VISIT"
          ? {
              photoVisit: {
                description: description.trim(),
                photos: photos.map((photo) => photo.dataUrl),
                videoUrl: video?.dataUrl ?? null,
              },
            }
          : null),
        ...(method === "IN_PERSON_VISIT"
          ? { inPersonVisit: { address: address.trim(), timeWindow: timeWindow.trim(), description: visitDescription.trim() } }
          : null),
        bnplRequested: bnpl,
      });
      setCreated(result.order.orderNumber);
      onCreated();
    } catch (err) {
      setSubmitError(connectionErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  /* ── صفحه موفقیت ── */
  if (created) {
    return (
      <View style={styles.sectionCard}>
        <View style={styles.successBox}>
          <Ionicons name="checkmark-circle" size={44} color="#047857" />
          <Text style={styles.successTitle}>سفارش شما ثبت شد</Text>
          <Text style={styles.successNumber}>
            شماره سفارش: <OrderNumberText value={created} style={styles.successNumberValue} />
          </Text>
          <Text style={styles.successBody}>
            سفارش شما در کارتابل نصاب قرار گرفت. پیشرفت وضعیت را از همین بخش «سفارش‌های من» دنبال کنید.
          </Text>
          <PrimaryButton label="متوجه شدم" onPress={onClose} color={COLORS.teal} style={styles.successButton} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.sectionCard}>
      {/* سربرگ ویزارد */}
      <View style={styles.headerRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={created ? "بستن" : "بازگشت یا انصراف از ثبت سفارش"}
          onPress={() => {
            if (step === "method") {
              onClose();
            } else if (step === "form") {
              setStep("method");
              setMethod(null);
            } else if (step === "installer") {
              setStep("form");
            } else {
              setStep("installer");
            }
          }}
          hitSlop={8}
          style={({ pressed }) => [styles.backPill, pressed && { opacity: 0.85 }]}
        >
          <Ionicons name="arrow-forward" size={16} color={COLORS.navy} />
          <Text style={styles.backPillText}>
            {step === "method" ? "انصراف" : step === "review" ? "انتخاب نصاب" : "مرحله قبل"}
          </Text>
        </Pressable>
        <Text style={styles.sectionTitle}>{created ? "ثبت شد ✅" : "ثبت سفارش جدید"}</Text>
        <View style={{ width: 62 }} />
      </View>
      {config && !created ? <Text style={styles.stepLabel}>{WIZARD_STEP_LABEL[step]}</Text> : null}

      {configLoading ? (
        <SkeletonList rows={2} />
      ) : configError ? (
        <ConnectionBanner message={configError} onRetry={() => void loadConfig()} busy={configLoading} />
      ) : !config ? null : (
        <View style={styles.wizardBody}>
          {/* ── مرحله ۱: انتخاب روش قیمت‌گذاری ── */}
          {step === "method" ? (
            <View style={styles.methodList}>
              {(Object.keys(ORDER_PRICING_METHOD_FA) as OrderPricingMethod[]).map((key) => {
                const enabled = methodEnabled(key, config);
                const info = ORDER_PRICING_METHOD_FA[key];
                return (
                  <Pressable
                    key={key}
                    accessibilityRole="button"
                    accessibilityLabel={info.title}
                    accessibilityState={{ disabled: !enabled }}
                    disabled={!enabled}
                    onPress={() => {
                      setMethod(key);
                      setStep("form");
                    }}
                    style={({ pressed }) => [
                      styles.methodCard,
                      !enabled && styles.methodCardDisabled,
                      pressed && enabled && { opacity: 0.9 },
                    ]}
                  >
                    <Text style={styles.methodEmoji}>{info.emoji}</Text>
                    <View style={styles.methodTextWrap}>
                      <Text style={styles.methodTitle}>{info.title}</Text>
                      <Text style={styles.methodDescription}>{info.description}</Text>
                      {!enabled ? (
                        <Text style={styles.methodDisabledNote}>غیرفعال — توسط مدیریت پلتفرم</Text>
                      ) : null}
                      {key === "IN_PERSON_VISIT" && enabled ? (
                        <Text style={styles.methodDepositNote}>
                          بیعانه {formatToman(config.pricing.inPersonVisit.depositDefault)} — پرداخت واقعی در بیلد 017
                        </Text>
                      ) : null}
                    </View>
                    <Ionicons name="chevron-back" size={16} color={COLORS.textMuted} />
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {/* ── مرحله ۲: شغل + فرم همان روش ── */}
          {step === "form" && method ? (
            <View style={styles.formBody}>
              <Text style={styles.fieldGroupLabel}>شغل مورد نیاز</Text>
              <View style={styles.tradeWrap}>
                {AVAILABLE_TRADES.map((trade) => {
                  const active = tradeCode === trade.key;
                  return (
                    <Pressable
                      key={trade.key}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: active }}
                      onPress={() => {
                        setTradeCode(trade.key);
                        setSelectedExtras([]);
                      }}
                      style={({ pressed }) => [
                        styles.tradeChip,
                        active && styles.tradeChipActive,
                        pressed && { opacity: 0.85 },
                      ]}
                    >
                      <Text style={[styles.tradeChipText, active && styles.tradeChipTextActive]}>
                        {trade.emoji ? `${trade.emoji} ` : ""}
                        {trade.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* روش ۱: ماشین‌حساب هوشمند */}
              {method === "CALCULATOR" ? (
                tradeCode ? (
                  tradeConfig ? (
                    <View style={styles.formCard}>
                      <AppTextField
                        label={`${CALCULATOR_UNIT_FA[tradeConfig.unitType]} را وارد کنید`}
                        placeholder={tradeConfig.unitType === "count" ? "مثلاً ۲" : "مثلاً ۲۰"}
                        keyboardType="number-pad"
                        value={quantityText}
                        onChangeText={setQuantityText}
                      />
                      {quantityOutOfRange ? (
                        <Text style={styles.errorText}>
                          متراژ/تعداد باید عددی بین {toPersianDigits(PLATFORM_SETTINGS_LIMITS.calculatorQuantity.min)} تا{" "}
                          {toPersianDigits("۱۰۰٬۰۰۰")} باشد.
                        </Text>
                      ) : null}
                      {tradeConfig.extras.length > 0 ? (
                        <View style={styles.extrasWrap}>
                          <Text style={styles.fieldGroupLabel}>گزینه‌های اضافه (به‌ازای هر واحد)</Text>
                          {tradeConfig.extras.map((extra) => {
                            const active = selectedExtras.includes(extra.label);
                            return (
                              <Pressable
                                key={extra.label}
                                accessibilityRole="checkbox"
                                accessibilityState={{ checked: active }}
                                onPress={() =>
                                  setSelectedExtras((previous) =>
                                    active ? previous.filter((label) => label !== extra.label) : [...previous, extra.label],
                                  )
                                }
                                style={({ pressed }) => [
                                  styles.extraRow,
                                  active && styles.extraRowActive,
                                  pressed && { opacity: 0.9 },
                                ]}
                              >
                                <View
                                  style={[styles.extraCheckbox, active && styles.extraCheckboxActive]}
                                >
                                  {active ? <Ionicons name="checkmark" size={13} color="#ffffff" /> : null}
                                </View>
                                <Text style={styles.extraLabel}>{extra.label}</Text>
                                <Text style={styles.extraValue}>+{formatToman(extra.priceDelta)}</Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      ) : null}

                      {estimate ? (
                        <View style={styles.estimateBox}>
                          <View style={styles.estimateRow}>
                            <Text style={styles.estimateLabel}>قیمت پایه هر واحد</Text>
                            <Text style={styles.estimateValue}>{formatToman(tradeConfig.basePrice)}</Text>
                          </View>
                          <View style={styles.estimateRow}>
                            <Text style={styles.estimateLabel}>گزینه‌های انتخابی (هر واحد)</Text>
                            <Text style={styles.estimateValue}>
                              {formatToman(estimate.extras.reduce((sum, extra) => sum + extra.priceDelta, 0))}
                            </Text>
                          </View>
                          <View style={styles.estimateTotalRow}>
                            <Text style={styles.estimateTotalLabel}>
                              تخمین کل ({toPersianDigits(estimate.quantity)} ×)
                            </Text>
                            <Text style={styles.estimateTotalValue}>{formatToman(estimate.total)}</Text>
                          </View>
                        </View>
                      ) : null}
                      <Text style={styles.hintText}>
                        نرخ‌ها لحظه‌ای از تنظیمات پلتفرم خوانده می‌شود و مبلغ رسمی روی سرور ثبت می‌گردد.
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.amberBox}>
                      <Text style={styles.amberText}>
                        قیمت‌گذاری این شغل هنوز در تنظیمات پلتفرم ثبت نشده است — از مدیریت بخواهید در «مدل قیمت‌گذاری» ثبتش کند.
                      </Text>
                    </View>
                  )
                ) : null
              ) : null}

              {/* روش ۲: بازدید تصویری */}
              {method === "PHOTO_VISIT" ? (
                <View style={styles.formCard}>
                  <AppTextField
                    label="توضیح کوتاه کار"
                    placeholder="مثلاً: پذیرایی ۲۵ متری، دو دیوار کاغذدیواری می‌خواهد…"
                    value={description}
                    onChangeText={(value) => setDescription(value.slice(0, 500))}
                    multiline
                    style={styles.multiline}
                  />
                  <Text style={styles.charCounter}>{toPersianDigits(description.length)} / ۵۰۰ کاراکتر</Text>

                  <Text style={styles.fieldGroupLabel}>
                    عکس‌های محل کار (حداکثر {toPersianDigits(config.pricing.photoVisit.maxPhotos)} عکس — فشرده‌سازی ۲۰۰KB)
                  </Text>
                  <PrimaryButton
                    label={mediaBusy ? "در حال پردازش فایل..." : "انتخاب عکس از گالری"}
                    color={COLORS.navy}
                    onPress={() => void handlePickPhoto()}
                    disabled={mediaBusy || photos.length >= config.pricing.photoVisit.maxPhotos}
                    style={styles.pickMediaButton}
                  />
                  {photos.length > 0 ? (
                    <View style={styles.photoGrid}>
                      {photos.map((photo, index) => (
                        <View key={index} style={styles.photoCell}>
                          <Image source={{ uri: photo.dataUrl }} style={styles.photoThumb} resizeMode="cover" />
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`حذف عکس ${toPersianDigits(index + 1)}`}
                            onPress={() => setPhotos((previous) => previous.filter((_, i) => i !== index))}
                            hitSlop={6}
                            style={styles.photoRemove}
                          >
                            <Ionicons name="close" size={12} color={COLORS.danger} />
                          </Pressable>
                          <Text style={styles.photoKb}>
                            {toPersianDigits(photo.originalKb)}KB ← {toPersianDigits(photo.compressedKb)}KB ✅
                          </Text>
                        </View>
                      ))}
                    </View>
                  ) : null}

                  <Text style={styles.fieldGroupLabel}>
                    ویدئوی کوتاه (اختیاری — حداکثر {toPersianDigits(config.pricing.photoVisit.maxVideoSeconds)} ثانیه)
                  </Text>
                  {video ? (
                    <View style={styles.videoRow}>
                      <Text style={styles.videoMeta}>
                        🎬 ویدئو آماده شد — {toPersianDigits(video.seconds)} ثانیه — {toPersianDigits(video.kb)}KB
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="حذف ویدئو"
                        onPress={() => setVideo(null)}
                        hitSlop={6}
                        style={styles.videoRemove}
                      >
                        <Ionicons name="trash-outline" size={15} color={COLORS.danger} />
                        <Text style={styles.videoRemoveText}>حذف ویدئو</Text>
                      </Pressable>
                    </View>
                  ) : (
                    <PrimaryButton
                      label={mediaBusy ? "در حال پردازش فایل..." : "انتخاب ویدئو از گالری"}
                      color={COLORS.navy}
                      onPress={() => void handlePickVideo()}
                      disabled={mediaBusy}
                      style={styles.pickMediaButton}
                    />
                  )}
                  {mediaError ? <Text style={styles.errorText}>{mediaError}</Text> : null}
                  <Text style={styles.hintText}>
                    ویدئو و عکس‌ها مستقیماً برای نصاب ارسال می‌شود؛ شماره تماس و آدرس دقیق تا پرداخت امانی قفل می‌ماند.
                  </Text>
                </View>
              ) : null}

              {/* روش ۳: بازدید حضوری */}
              {method === "IN_PERSON_VISIT" ? (
                <View style={styles.formCard}>
                  <AppTextField
                    label="آدرس دقیق محل کار *"
                    placeholder="شهر، خیابان، کوچه، پلاک، واحد"
                    value={address}
                    onChangeText={setAddress}
                    multiline
                    style={styles.multiline}
                  />
                  {address.length > 0 && address.trim().length < 10 ? (
                    <Text style={styles.errorText}>آدرس حداقل ۱۰ کاراکتر باشد</Text>
                  ) : null}
                  <AppTextField
                    label="بازه زمانی پیشنهادی بازدید *"
                    placeholder="مثلاً: عصرها بین ۴ تا ۸"
                    value={timeWindow}
                    onChangeText={(value) => setTimeWindow(value.slice(0, 200))}
                  />
                  <AppTextField
                    label="توضیحات (اختیاری)"
                    placeholder="جزئیات کار برای نصاب"
                    value={visitDescription}
                    onChangeText={(value) => setVisitDescription(value.slice(0, 500))}
                    multiline
                    style={styles.multiline}
                  />
                  <View style={styles.amberBox}>
                    <Text style={styles.amberText}>
                      {inPersonDepositNotice(
                        config.pricing.inPersonVisit.depositDefault,
                        config.pricing.inPersonVisit.depositSplitOnForfeit,
                      )}
                    </Text>
                  </View>
                  <Text style={styles.hintText}>پرداخت واقعی بیعانه در بیلد 017 (پرداخت امانی) فعال می‌شود.</Text>
                </View>
              ) : null}

              <PrimaryButton
                label="ادامه و انتخاب نصاب از ویترین"
                color={COLORS.teal}
                onPress={() => setStep("installer")}
                disabled={!formValid}
              />
            </View>
          ) : null}

          {/* ── مرحله ۳: انتخاب نصاب ── */}
          {step === "installer" ? (
            <View style={styles.formBody}>
              {!installerRequired ? (
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ checked: installerPick === "pool" }}
                  onPress={() => setInstallerPick("pool")}
                  style={({ pressed }) => [
                    styles.installerCard,
                    installerPick === "pool" && styles.installerCardActive,
                    pressed && { opacity: 0.9 },
                  ]}
                >
                  <Ionicons
                    name={installerPick === "pool" ? "checkmark-circle" : "people-outline"}
                    size={20}
                    color={installerPick === "pool" ? "#047857" : COLORS.teal}
                  />
                  <View style={styles.installerTextWrap}>
                    <Text style={styles.installerName}>ارسال عمومی به نصاب‌های این شغل</Text>
                    <Text style={styles.installerMeta}>هر نصاب فعالِ همان شغل در کارتابل خود می‌بیند و می‌پذیرد</Text>
                  </View>
                </Pressable>
              ) : null}

              {installersLoading ? (
                <SkeletonList rows={2} />
              ) : installersError ? (
                <ConnectionBanner message={installersError} onRetry={() => void loadInstallers()} busy={installersLoading} />
              ) : installers.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Ionicons name="search-outline" size={20} color={COLORS.textMuted} />
                  <Text style={styles.emptyText}>
                    فعلاً نصابی برای این شغل در ویترین نیست — گزینه «ارسال عمومی» یا شغل دیگری را امتحان کنید.
                  </Text>
                </View>
              ) : (
                installers.map((installer) => {
                  const active = installerPick !== "pool" && installerPick?.id === installer.id;
                  return (
                    <Pressable
                      key={installer.id}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: active }}
                      onPress={() => setInstallerPick({ id: installer.id, name: installer.fullName })}
                      style={({ pressed }) => [
                        styles.installerCard,
                        active && styles.installerCardActive,
                        pressed && { opacity: 0.9 },
                      ]}
                    >
                      <View style={styles.installerTextWrap}>
                        <Text style={styles.installerName}>{installer.fullName}</Text>
                        <Text style={styles.installerMeta}>
                          ⭐ {toPersianDigits(installer.rating.toFixed(1).replace(".", "٫"))} — {installer.trustLabel} —{" "}
                          {toPersianDigits(installer.completedJobs)} نصب موفق
                        </Text>
                      </View>
                      {active ? <Ionicons name="checkmark-circle" size={20} color="#047857" /> : null}
                    </Pressable>
                  );
                })
              )}

              {installerRequired ? (
                <Text style={styles.hintText}>سفارش ماشین‌حساب برای نصاب مشخص ثبت می‌شود؛ انتخاب نصاب الزامی است.</Text>
              ) : null}
              <PrimaryButton
                label="مرحله بعد — مرور و ثبت"
                color={COLORS.teal}
                onPress={() => setStep("review")}
                disabled={!installerChosen}
              />
            </View>
          ) : null}

          {/* ── مرحله ۴: مرور و ثبت ── */}
          {step === "review" && method ? (
            <View style={styles.formBody}>
              <View style={styles.reviewBox}>
                <ReviewRow label="روش قیمت‌گذاری" value={ORDER_PRICING_METHOD_FA[method].title} />
                <ReviewRow
                  label="شغل"
                  value={AVAILABLE_TRADES.find((trade) => trade.key === tradeCode)?.label ?? "—"}
                />
                <ReviewRow
                  label="نصاب"
                  value={
                    installerPick === "pool"
                      ? "ارسال عمومی به نصاب‌های شغل"
                      : (installerPick?.name ?? "—")
                  }
                />
                {estimate ? <ReviewRow label="مبلغ تخمینی" value={formatToman(estimate.total)} highlight /> : null}
                {method === "IN_PERSON_VISIT" ? (
                  <ReviewRow label="بیعانه بازدید" value={formatToman(config.pricing.inPersonVisit.depositDefault)} highlight />
                ) : null}
              </View>

              {/* toggle خرید اقساطی — فقط وقتی BNPL فعال است و مبلغ تخمینی در بازه تنظیمات است */}
              {bnplEligible && estimate ? (
                <View style={styles.bnplBox}>
                  <View style={styles.bnplTextWrap}>
                    <Text style={styles.bnplTitle}>
                      💳 خرید اقساطی {toPersianDigits(config.bnpl.installmentsCount)} قسط بدون چک و ضامن
                    </Text>
                    <Text style={styles.bnplBody}>
                      {config.bnpl.label} — هر قسط حدوداً{" "}
                      {formatToman(installmentAmount(estimate.total, config.bnpl.installmentsCount))} — با اتصال به تارا،
                      اسنپ‌پی، دیجی‌پی (فعال‌سازی پرداخت واقعی در گام ۹)
                    </Text>
                  </View>
                  <Switch
                    accessibilityLabel="سوئیچ خرید اقساطی بدون ضامن"
                    value={bnpl}
                    onValueChange={setBnpl}
                    trackColor={{ false: COLORS.border, true: COLORS.teal }}
                    thumbColor="#ffffff"
                  />
                </View>
              ) : null}

              {method === "IN_PERSON_VISIT" ? (
                <View style={styles.amberBox}>
                  <Text style={styles.amberText}>
                    {inPersonDepositNotice(
                      config.pricing.inPersonVisit.depositDefault,
                      config.pricing.inPersonVisit.depositSplitOnForfeit,
                    )}
                  </Text>
                </View>
              ) : null}

              {submitError ? <Text style={styles.errorText}>{submitError}</Text> : null}
              <PrimaryButton
                label={submitting ? "در حال ثبت سفارش..." : "ثبت سفارش"}
                color={COLORS.teal}
                onPress={() => void handleCreate()}
                disabled={submitting}
              />
              <Text style={styles.hintText}>
                مبلغ تخمینی نمایشی است؛ مبلغ رسمی سفارش روی سرور محاسبه و ثبت می‌شود.
              </Text>
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}

function ReviewRow({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={[styles.infoValue, highlight && styles.infoValueHighlight]}>{value}</Text>
    </View>
  );
}

/* ─────────── استایل‌ها ─────────── */

const styles = StyleSheet.create({
  sectionCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm + 2,
  },
  headerRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  headerTitleRow: { flexDirection: "row-reverse", alignItems: "center", gap: 8, flex: 1 },
  sectionTitle: { fontSize: 13.5, fontWeight: "900", color: COLORS.navy, flex: 1, textAlign: "right" },
  newOrderButton: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 4,
    backgroundColor: COLORS.teal,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  newOrderButtonText: { fontSize: 11.5, fontWeight: "900", color: "#ffffff" },
  backPill: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 4,
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  backPillText: { fontSize: 11.5, fontWeight: "800", color: COLORS.navy },
  stepLabel: { fontSize: 11.5, fontWeight: "800", color: COLORS.textSecondary, textAlign: "right" },

  cardList: { gap: SPACING.sm },
  orderCard: {
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: 6,
  },
  orderCardTopRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  orderCardChipRow: { flexDirection: "row-reverse", alignItems: "center", gap: 6 },
  orderCardTrade: { fontSize: 13, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  orderCardInstaller: { fontSize: 11.5, color: COLORS.textSecondary, textAlign: "right" },
  orderCardAmount: { fontSize: 12.5, fontWeight: "800", color: COLORS.tealDark, textAlign: "right" },
  orderCardFooter: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 2,
  },
  orderCardDate: { fontSize: 10.5, color: COLORS.textMuted },
  detailLink: { flexDirection: "row-reverse", alignItems: "center", gap: 2 },
  detailLinkText: { fontSize: 11, fontWeight: "900", color: COLORS.tealDark },

  emptyBox: {
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.lg,
    paddingVertical: SPACING.xl,
    paddingHorizontal: SPACING.md,
  },
  emptyText: { fontSize: 12, fontWeight: "800", color: COLORS.textMuted, textAlign: "center" },
  emptyHint: { fontSize: 10.5, color: COLORS.textMuted, textAlign: "center" },

  detailBody: { gap: SPACING.sm + 2 },
  infoGrid: { gap: 6 },
  infoRow: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 9,
    gap: SPACING.sm,
  },
  infoLabel: { fontSize: 11, fontWeight: "700", color: COLORS.textMuted },
  infoValue: { flex: 1, fontSize: 12.5, fontWeight: "900", color: COLORS.navy, textAlign: "left" },
  infoValueHighlight: { color: COLORS.tealDark },
  blockBox: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  blockTitle: { fontSize: 12.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },

  cancelBox: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.md,
    gap: SPACING.sm,
  },
  cancelButtonsRow: { flexDirection: "row-reverse", gap: SPACING.sm },
  flexButton: { flex: 1 },
  cancelHint: { fontSize: 10.5, lineHeight: 17, color: COLORS.textMuted, textAlign: "right" },
  errorText: { fontSize: 11.5, fontWeight: "800", color: COLORS.danger, textAlign: "right" },
  multiline: { minHeight: 80 },

  /* ویزارد */
  wizardBody: { gap: SPACING.sm + 2 },
  formBody: { gap: SPACING.md },
  methodList: { gap: SPACING.sm },
  methodCard: {
    flexDirection: "row-reverse",
    alignItems: "flex-start",
    gap: SPACING.sm + 2,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    padding: SPACING.md,
  },
  methodCardDisabled: { opacity: 0.5, backgroundColor: COLORS.slateLight },
  methodEmoji: { fontSize: 22 },
  methodTextWrap: { flex: 1, minWidth: 0, gap: 4 },
  methodTitle: { fontSize: 13.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  methodDescription: { fontSize: 11.5, lineHeight: 19, color: COLORS.textSecondary, textAlign: "right" },
  methodDisabledNote: { fontSize: 11, fontWeight: "800", color: COLORS.danger, textAlign: "right" },
  methodDepositNote: { fontSize: 11, fontWeight: "800", color: COLORS.amberText, textAlign: "right" },

  fieldGroupLabel: { fontSize: 12.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  tradeWrap: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 },
  tradeChip: {
    backgroundColor: COLORS.slateLight,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  tradeChipActive: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  tradeChipText: { fontSize: 12, fontWeight: "700", color: COLORS.textSecondary },
  tradeChipTextActive: { color: "#ffffff", fontWeight: "800" },

  formCard: { gap: SPACING.sm + 2 },
  extrasWrap: { gap: SPACING.sm },
  extraRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    backgroundColor: COLORS.white,
  },
  extraRowActive: { borderColor: COLORS.teal, backgroundColor: COLORS.tealLight },
  extraCheckbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.white,
  },
  extraCheckboxActive: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  extraLabel: { flex: 1, minWidth: 0, fontSize: 12.5, fontWeight: "700", color: COLORS.text, textAlign: "right" },
  extraValue: { fontSize: 12, fontWeight: "800", color: COLORS.tealDark },
  estimateBox: {
    backgroundColor: COLORS.tealLight,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 6,
  },
  estimateRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
  },
  estimateLabel: { fontSize: 12, fontWeight: "700", color: COLORS.textSecondary },
  estimateValue: { fontSize: 12.5, fontWeight: "800", color: COLORS.navy },
  estimateTotalRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: "rgba(15,118,110,0.25)",
    paddingTop: 6,
  },
  estimateTotalLabel: { fontSize: 13, fontWeight: "900", color: COLORS.navy },
  estimateTotalValue: { fontSize: 13.5, fontWeight: "900", color: COLORS.tealDark },
  hintText: { fontSize: 10.5, lineHeight: 17, color: COLORS.textMuted, textAlign: "right" },
  charCounter: { fontSize: 10.5, color: COLORS.textMuted, textAlign: "right", marginTop: -6 },

  pickMediaButton: { height: 44 },
  photoGrid: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  photoCell: { width: "31%", gap: 4 },
  photoThumb: {
    width: "100%",
    aspectRatio: 1,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.slateLight,
  },
  photoRemove: {
    position: "absolute",
    top: 4,
    left: 4,
    width: 22,
    height: 22,
    borderRadius: 999,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: "#fecaca",
    alignItems: "center",
    justifyContent: "center",
  },
  photoKb: { fontSize: 9, fontWeight: "700", color: "#047857", textAlign: "center" },
  videoRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  videoMeta: { flex: 1, minWidth: 0, fontSize: 11.5, fontWeight: "800", color: COLORS.tealDark, textAlign: "right" },
  videoRemove: { flexDirection: "row-reverse", alignItems: "center", gap: 4 },
  videoRemoveText: { fontSize: 11, fontWeight: "800", color: COLORS.danger },

  amberBox: {
    backgroundColor: COLORS.amberBg,
    borderColor: COLORS.amberBorder,
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  amberText: { fontSize: 11.5, lineHeight: 21, color: COLORS.amberText, fontWeight: "700", textAlign: "right" },

  installerCard: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    padding: SPACING.md,
  },
  installerCardActive: { borderColor: COLORS.teal, backgroundColor: COLORS.tealLight },
  installerTextWrap: { flex: 1, minWidth: 0, gap: 3 },
  installerName: { fontSize: 13, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  installerMeta: { fontSize: 10.5, color: COLORS.textSecondary, textAlign: "right" },

  reviewBox: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 6,
  },
  bnplBox: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.md,
    borderWidth: 1,
    borderColor: "#a7f3d0",
    backgroundColor: "#ecfdf5",
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  bnplTextWrap: { flex: 1, minWidth: 0, gap: 4 },
  bnplTitle: { fontSize: 12.5, fontWeight: "900", color: "#047857", textAlign: "right" },
  bnplBody: { fontSize: 11, lineHeight: 19, color: "#047857", textAlign: "right" },

  successBox: { alignItems: "center", gap: SPACING.md, paddingVertical: SPACING.md },
  successTitle: { fontSize: 15, fontWeight: "900", color: COLORS.navy },
  successNumber: { fontSize: 13, color: COLORS.textSecondary },
  successNumberValue: { color: COLORS.tealDark, fontSize: 14 },
  successBody: {
    fontSize: 11.5,
    lineHeight: 20,
    color: COLORS.textSecondary,
    textAlign: "center",
    paddingHorizontal: SPACING.sm,
  },
  successButton: { alignSelf: "stretch" },

  /* ── بیلد ۰۱۶ — پیشنهادهای دریافتی مشتری ── */
  proposalCountChip: {
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.teal,
    backgroundColor: COLORS.tealLight,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  proposalCountText: { fontSize: 10.5, fontWeight: "800", color: COLORS.tealDark },
  slotLine: { fontSize: 11, fontWeight: "800", color: COLORS.tealDark, textAlign: "right" },
  priorityHintBox: {
    backgroundColor: "#f0fdfa",
    borderColor: "#99f6e4",
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  priorityHintText: { fontSize: 11, lineHeight: 19, fontWeight: "700", color: "#0f766e", textAlign: "right" },
  proposalList: { gap: SPACING.sm },
  proposalCard: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: 6,
  },
  proposalCardAccepted: { backgroundColor: "#ecfdf5", borderColor: "#a7f3d0" },
  proposalTopRow: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 6, flexWrap: "wrap" },
  proposalName: { fontSize: 12.5, fontWeight: "900", color: COLORS.navy, textAlign: "right", flexShrink: 1 },
  proposalMeta: { fontSize: 10.5, color: COLORS.textSecondary, textAlign: "right" },
  trustRow: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 6 },
  trustText: {
    fontSize: 10,
    fontWeight: "800",
    color: COLORS.textSecondary,
    backgroundColor: COLORS.white,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: "hidden",
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  proposalAmountBox: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.tealLight,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
  },
  proposalAmountLabel: { fontSize: 12, fontWeight: "800", color: COLORS.navy },
  proposalAmountValue: { fontSize: 13, fontWeight: "900", color: COLORS.tealDark },
  proposalSlot: { fontSize: 11.5, fontWeight: "800", color: COLORS.navy, textAlign: "right" },
  proposalMessage: { fontSize: 11.5, lineHeight: 19, color: COLORS.textSecondary, textAlign: "right" },
  proposalActionsRow: { flexDirection: "row-reverse", gap: SPACING.sm },
  acceptedBox: {
    backgroundColor: "#d1fae5",
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  acceptedText: { fontSize: 11.5, lineHeight: 19, fontWeight: "800", color: "#047857", textAlign: "right" },
  emptyProposalsBox: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: COLORS.border,
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
  },
  emptyProposalsText: { fontSize: 11.5, lineHeight: 19, color: COLORS.textSecondary, textAlign: "center" },
});
