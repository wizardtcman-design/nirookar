import { Ionicons } from "@expo/vector-icons";
import * as FileSystem from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { Alert, Image, Linking, Modal, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { useCallback, useEffect, useMemo, useState } from "react";

import { toPersianDigits } from "@shared/installer-catalog";
import { PostCompletionActionsMobile } from "./ratings-complaints";
import { formatJalaliDate } from "@shared/membership";
import { PRODUCT_ORDER_STATUS_FA } from "@shared/shop-products";
import {
  CALCULATOR_UNIT_FA,
  ESCROW_CONTACT_LOCK_CUSTOMER_FA,
  ESCROW_DEPOSIT_UNLOCK_FA,
  ESCROW_PAY_PROMPT_FA,
  ORDER_PRICING_METHOD_FA,
  ORDER_PAYMENT_PENDING_FA,
  calculateOrderEstimate,
  formatApprovalCountdownFA,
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
import { apiGet, apiPost, connectionErrorMessage, getApiBaseUrl } from "./lib/api-client";
import { base64SizeKb, compressImageTo200KB } from "./image-compressor";
import { copyToClipboard } from "./clipboard";
import {
  ContactActionButton,
  EscrowStatusChip,
  PaymentStatusChip,
  SandboxPaymentModal,
  SupplementaryInvoiceStatusChip,
  escrowStyles,
  paymentKindLabel,
  type CancelPreviewData,
  type EscrowHoldData,
  type ObjectionData,
  type PaymentIntentData,
  type PaymentReceiptData,
  type SupplementaryInvoiceData,
} from "./escrow-shared";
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
 * بخش «سفارش‌های من» مشتری موبایل — بیلد 017 (دستور مالک، گام ۵ + امانی).
 *
 * سه نما در همین سکشن جابه‌جا می‌شوند (بدون مسیر جدید):
 *  ۱) فهرست سفارش‌ها با تب «فعال/تاریخی» — GET /api/customer/orders + بِج امانی
 *     + دکمه «💰 پرداخت امانی» (درگاه شبیه‌سازی بومی یا درگاه واقعی)
 *  ۲) جزئیات سفارش — GET /api/customer/orders/[id] + کارت تماس نصاب پس از
 *     پرداخت، شمارش معکوس تأیید، گالری عکس قبل/بعد، گارانتی، فاکتور متمم،
 *     رسیدهای پرداخت و لغو با پیش‌نمایش شفاف تسویه
 *  ۳) ویزارد ثبت سفارش — سه روش قیمت‌گذاری با پیکربندی ۱۰۰٪ از تنظیمات ادمین
 *
 * هیچ دکمه پرداخت جعلی‌ای وجود ندارد؛ خطاهای سرور عیناً نمایش داده می‌شوند.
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
  const [productDetailId, setProductDetailId] = useState<string | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  /* بیلد ۰۲۲ — جزئیات سفارش محصول (مسیر مستقل بازار) */
  if (productDetailId) {
    return (
      <CustomerProductOrderDetail
        orderId={productDetailId}
        onBack={() => setProductDetailId(null)}
        onChanged={() => setRefreshKey((k) => k + 1)}
      />
    );
  }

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

  return (
    <CustomerOrdersList
      refreshKey={refreshKey}
      onOpenDetail={setDetailId}
      onOpenProductDetail={setProductDetailId}
      onNewOrder={() => setWizardOpen(true)}
    />
  );
}

/* ─────────── ۱) فهرست سفارش‌ها — تب خدمت/محصول + فعال/تاریخی ─────────── */

type OrdersListTab = "active" | "history";
/** بیلد ۰۲۲ — نوع سفارش: خدمت (سه روش) یا محصول (بازار باسلامی) */
type OrdersScope = "service" | "product";

interface OrdersListData {
  active: CustomerOrderCardData[];
  history: OrderCardData[];
  /* بیلد ۰۲۲ — سفارش‌های محصول */
  productOrders?: ProductOrderCardData[];
  productOrdersHistory?: ProductOrderCardData[];
}

/** کارت سفارش محصول — پاسخ GET /api/customer/orders (بیلد ۰۲۲) */
export interface ProductOrderCardData {
  id: string;
  orderNumber: string;
  orderType: "PRODUCT";
  status: string;
  statusLabel: string;
  escrowStatus: string;
  shopName: string;
  productTotal: number;
  productDiscount: number;
  productShipping: number;
  trackingNumber: string | null;
  itemCount: number;
  itemPreviews: { productTitle: string; productPhoto: string | null; quantity: number; lineTotal: number }[];
  createdAt: string;
  completedAt: string | null;
  bnplRequested: boolean;
}

function CustomerOrdersList({
  refreshKey,
  onOpenDetail,
  onOpenProductDetail,
  onNewOrder,
}: {
  refreshKey: number;
  onOpenDetail: (id: string) => void;
  onOpenProductDetail: (id: string) => void;
  onNewOrder: () => void;
}) {
  const [scope, setScope] = useState<OrdersScope>("service");
  const [tab, setTab] = useState<OrdersListTab>("active");
  const [data, setData] = useState<OrdersListData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  /* ── بیلد 017 — جریان پرداخت امانی از روی کارت ── */
  const [paymentIntent, setPaymentIntent] = useState<PaymentIntentData | null>(null);
  const [payingOrderNumber, setPayingOrderNumber] = useState<string | null>(null);
  const [payingIsDeposit, setPayingIsDeposit] = useState(false);
  const [payingBusy, setPayingBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGet<OrdersListData>("/api/customer/orders");
      setData({
        active: result.active,
        history: result.history,
        productOrders: result.productOrders ?? [],
        productOrdersHistory: result.productOrdersHistory ?? [],
      });
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  /** آغاز پرداخت امانی — POST /api/payments/intents → درگاه شبیه‌سازی بومی (خدمت یا محصول) */
  async function startEscrowPayment(order: { id: string; orderNumber: string }) {
    setPayingBusy(true);
    try {
      const result = await apiPost<{ ok: boolean; intent: PaymentIntentData; orderNumber: string }>(
        "/api/payments/intents",
        { orderId: order.id },
      );
      setPayingOrderNumber(result.orderNumber ?? order.orderNumber);
      setPayingIsDeposit(result.intent.kind === "VISIT_DEPOSIT");
      setPaymentIntent(result.intent);
    } catch (err) {
      Alert.alert("آغاز پرداخت ناموفق", connectionErrorMessage(err));
    } finally {
      setPayingBusy(false);
    }
  }

  function closePaymentModal(refresh: boolean) {
    setPaymentIntent(null);
    setPayingOrderNumber(null);
    setPayingIsDeposit(false);
    if (refresh) void load();
  }

  const rows: CustomerOrderCardData[] =
    data && scope === "service"
      ? tab === "active"
        ? data.active
        : (data.history as CustomerOrderCardData[])
      : [];
  const productRows: ProductOrderCardData[] = data
    ? tab === "active"
      ? data.productOrders ?? []
      : data.productOrdersHistory ?? []
    : [];

  return (
    <View style={styles.sectionCard}>
      <View style={styles.headerRow}>
        <View style={styles.headerTitleRow}>
          <Ionicons name="receipt-outline" size={16} color={COLORS.navy} />
          <Text style={styles.sectionTitle}>سفارش‌های من</Text>
        </View>
        {scope === "service" ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="ثبت سفارش جدید"
            onPress={onNewOrder}
            style={({ pressed }) => [styles.newOrderButton, pressed && { opacity: 0.85 }]}
          >
            <Ionicons name="add" size={14} color="#ffffff" />
            <Text style={styles.newOrderButtonText}>سفارش جدید</Text>
          </Pressable>
        ) : null}
      </View>

      {/* بیلد ۰۲۲ — تب نوع سفارش: خدمت / محصول */}
      <SegmentedTabs
        options={[
          { id: "service" as OrdersScope, label: "🔧 خدمت" },
          { id: "product" as OrdersScope, label: "🛍️ محصول" },
        ]}
        value={scope}
        onChange={setScope}
        accentColor={COLORS.teal}
      />

      {scope === "product" ? (
        /* ── بیلد ۰۲۲ — سفارش‌های محصول ── */
        <>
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
          ) : productRows.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name={tab === "active" ? "cube-outline" : "archive-outline"} size={22} color={COLORS.textMuted} />
              <Text style={styles.emptyText}>
                {tab === "active" ? "سفارش محصول فعالی ندارید" : "سفارش محصول تاریخی وجود ندارد"}
              </Text>
              <Text style={styles.emptyHint}>از تب «🔍 کشف» یا ویترین فروشگاه‌ها محصول اضافه کنید.</Text>
            </View>
          ) : (
            <View style={styles.cardList}>
              {productRows.map((order) => (
                <ProductOrderCard
                  key={order.id}
                  order={order}
                  payBusy={payingBusy}
                  onOpen={() => onOpenProductDetail(order.id)}
                  onPay={() => void startEscrowPayment(order)}
                />
              ))}
            </View>
          )}
        </>
      ) : (
        /* ── سفارش‌های خدمت (بیلد ۰۱۵ — بدون تغییر) ── */
        <>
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
                <CustomerOrderCard
                  key={order.id}
                  order={order}
                  payBusy={payingBusy}
                  onOpen={() => onOpenDetail(order.id)}
                  onPay={() => void startEscrowPayment(order)}
                />
              ))}
            </View>
          )}
        </>
      )}

      {/* ── بیلد 017 — درگاه پرداخت شبیه‌سازی بومی ── */}
      {paymentIntent ? (
        <SandboxPaymentModal
          intent={paymentIntent}
          orderNumber={payingOrderNumber}
          extraTransparency={payingIsDeposit ? ESCROW_DEPOSIT_UNLOCK_FA : null}
          onClosed={() => closePaymentModal(true)}
          onPaid={() => closePaymentModal(true)}
        />
      ) : null}
    </View>
  );
}

function CustomerOrderCard({
  order,
  onOpen,
  onPay,
  payBusy,
}: {
  order: CustomerOrderCardData;
  onOpen: () => void;
  onPay: () => void;
  payBusy: boolean;
}) {
  const amountText = order.estimatedAmount != null
    ? formatToman(order.estimatedAmount)
    : order.depositAmount != null
      ? `بیعانه بازدید: ${formatToman(order.depositAmount)}`
      : "مبلغ پس از قیمت‌دهی نصاب مشخص می‌شود";
  const canPayEscrow = order.status === "INSTALLER_ACCEPTED" && (order.escrowStatus ?? "NONE") === "NONE";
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
        <EscrowStatusChip status={order.escrowStatus} />
        {order.bnplRequested ? <OrderBnplChip /> : null}
        {order.pendingProposalCount > 0 ? (
          <View style={styles.proposalCountChip}>
            <Text style={styles.proposalCountText}>📬 {toPersianDigits(order.pendingProposalCount)} پیشنهاد</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.orderCardTrade}>{order.serviceKind === "TRANSPORT" ? "🚚 سفر حمل وانت بار" : order.tradeLabel}</Text>
      <Text style={styles.orderCardInstaller}>
        {order.serviceKind === "TRANSPORT"
          ? (order.installerName ? `🚚 وانت بار: ${order.installerName}` : "⏳ در انتظار پیشنهاد وانت بارها")
          : (order.installerName ? `🔧 نصاب: ${order.installerName}` : "⏳ در انتظار پیشنهاد نصاب‌ها")}
      </Text>
      <Text style={styles.orderCardAmount}>{amountText}</Text>
      {canPayEscrow ? (
        <PrimaryButton
          label={payBusy ? "در حال آماده‌سازی پرداخت..." : "💰 پرداخت امانی"}
          color={COLORS.teal}
          onPress={onPay}
          disabled={payBusy}
          style={styles.payButton}
        />
      ) : null}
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

/* ─────────── ۲الف) سفارش‌های محصول — کارت + جزئیات (بیلد ۰۲۲) ─────────── */

/** رنگ بِج وضعیت سفارش محصول — بدون آبی/ایندگو (قانون طراحی) */
const PRODUCT_ORDER_STATUS_COLORS: Record<string, { bg: string; color: string; border: string }> = {
  PENDING_PAYMENT: { bg: "#fffbeb", color: "#b45309", border: "#fcd34d" },
  PAID: { bg: "#ecfdf5", color: "#047857", border: "#a7f3d0" },
  PREPARING: { bg: "#f5f3ff", color: "#6d28d9", border: "#ddd6fe" },
  SHIPPED: { bg: COLORS.tealLight, color: COLORS.tealDark, border: "#99f6e4" },
  DELIVERED: { bg: COLORS.tealLight, color: COLORS.tealDark, border: "#99f6e4" },
  AWAITING_CUSTOMER_APPROVAL: { bg: "#fefce8", color: "#854d0e", border: "#fde047" },
  COMPLETED: { bg: "#ecfdf5", color: "#047857", border: "#a7f3d0" },
  CANCELLED: { bg: "#fef2f2", color: "#b91c1c", border: "#fecaca" },
};

function ProductOrderStatusChip({ status, statusLabel }: { status: string; statusLabel?: string }) {
  const colors = PRODUCT_ORDER_STATUS_COLORS[status] ?? PRODUCT_ORDER_STATUS_COLORS.PENDING_PAYMENT;
  return (
    <View style={[styles.productStatusChip, { backgroundColor: colors.bg, borderColor: colors.border }]}>
      <Text style={[styles.productStatusChipText, { color: colors.color }]}>
        {statusLabel ?? PRODUCT_ORDER_STATUS_FA[status as keyof typeof PRODUCT_ORDER_STATUS_FA] ?? status}
      </Text>
    </View>
  );
}

/** کارت سفارش محصول کارتابل مشتری — هم‌ساخت وب (بیلد ۰۲۲) */
function ProductOrderCard({
  order,
  onOpen,
  onPay,
  payBusy,
}: {
  order: ProductOrderCardData;
  onOpen: () => void;
  onPay: () => void;
  payBusy: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`جزئیات سفارش محصول ${order.orderNumber}`}
      onPress={onOpen}
      style={({ pressed }) => [styles.orderCard, pressed && { opacity: 0.9 }]}
    >
      <View style={styles.orderCardTopRow}>
        <OrderNumberText value={order.orderNumber} />
        <ProductOrderStatusChip status={order.status} statusLabel={order.statusLabel} />
      </View>
      <View style={styles.orderCardChipRow}>
        <View style={styles.shopChip}>
          <Text style={styles.shopChipText}>🏪 {order.shopName}</Text>
        </View>
        <EscrowStatusChip status={order.escrowStatus} />
        {order.bnplRequested ? <OrderBnplChip /> : null}
      </View>
      {order.itemPreviews.map((item, index) => (
        <Text key={`${order.id}-${index}`} style={styles.orderCardTrade} numberOfLines={1}>
          🧺 {item.productTitle} × {toPersianDigits(item.quantity)} — {formatToman(item.lineTotal)}
        </Text>
      ))}
      {order.trackingNumber ? (
        <Text style={styles.orderCardInstaller}>
          🚚 شماره پیگیری: <Text style={styles.ltrInline}>{order.trackingNumber}</Text>
        </Text>
      ) : null}
      <Text style={styles.orderCardAmount}>{formatToman(order.productTotal)}</Text>
      {order.status === "PENDING_PAYMENT" ? (
        <PrimaryButton
          label={payBusy ? "در حال آماده‌سازی پرداخت..." : "💰 پرداخت امانی"}
          color={COLORS.teal}
          onPress={onPay}
          disabled={payBusy}
          style={styles.payButton}
        />
      ) : null}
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

/* ── جزئیات سفارش محصول — GET /api/customer/orders/[id] (شکل orderType=PRODUCT) ── */

interface ProductOrderDetailData {
  ok: boolean;
  order: {
    id: string;
    orderNumber: string;
    status: string;
    statusLabel: string;
    escrowStatus: string;
    shopName: string;
    productSubtotal: number;
    productShipping: number;
    productDiscount: number;
    productTotal: number;
    shippingAddress: string;
    shippingPhone: string;
    shippingNotes: string | null;
    trackingNumber: string | null;
    bnplRequested: boolean;
    customerApprovalDeadline: string | null;
    createdAt: string;
    shippedAt: string | null;
    deliveredAt: string | null;
    completedAt: string | null;
    items: {
      id: string;
      productTitle: string;
      productPhoto: string | null;
      unitPrice: number;
      unitPriceAfterDiscount: number;
      quantity: number;
      lineTotal: number;
    }[];
    payments: { id: string; amount: number; kind: string; status: string; refId: string | null; createdAt: string }[];
    escrowHold: { id: string; amountCaptured: number; status: string; platformShareAmount: number; shopShareAmount: number; orderType: string } | null;
    timeline: {
      id: string;
      eventType: string;
      fromStatus: string | null;
      toStatus: string;
      toStatusLabel: string;
      actorName: string;
      note: string;
      createdAt: string;
    }[];
    objections: { id: string; reason: string; status: string; objectionType: string; createdAt: string }[];
  };
  actions: { canConfirmReceipt: boolean; canRequestReturn: boolean; allowedTransitions: string[]; returnWindowHours: number };
  escrowBanner: string;
}

function CustomerProductOrderDetail({
  orderId,
  onBack,
  onChanged,
}: {
  orderId: string;
  onBack: () => void;
  onChanged: () => void;
}) {
  const [detail, setDetail] = useState<ProductOrderDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [objectOpen, setObjectOpen] = useState(false);
  const [objectReason, setObjectReason] = useState("");
  const [objectBusy, setObjectBusy] = useState(false);
  const [objectError, setObjectError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiGet<ProductOrderDetailData>(`/api/customer/orders/${encodeURIComponent(orderId)}`);
      setDetail(data);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    void load();
  }, [load]);

  /* تأیید دریافت محصول → آزادسازی امانی (POST /api/orders/[id]/approve) */
  async function confirmReceipt() {
    setBusy(true);
    setActionError(null);
    setActionMessage(null);
    try {
      await apiPost(`/api/orders/${encodeURIComponent(orderId)}/approve`);
      setActionMessage("✅ دریافت محصول تأیید شد — مبلغ امانی برای فروشگاه آزاد می‌شود. سپاس از اعتماد شما.");
      await load();
      onChanged();
    } catch (err) {
      setActionError(connectionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  /* مرجوعی با دلیل (POST /api/orders/[id]/object) */
  async function requestReturn() {
    if (objectReason.trim().length < 10) {
      setObjectError("دلیل اعتراض باید حداقل ۱۰ کاراکتر باشد.");
      return;
    }
    setBusy(true);
    setObjectError(null);
    try {
      await apiPost(`/api/orders/${encodeURIComponent(orderId)}/object`, { reason: objectReason.trim() });
      setObjectOpen(false);
      setObjectReason("");
      setActionMessage("⚠️ درخواست مرجوعی ثبت شد — تسویه امانی تا داوری ادمین نگه داشته می‌شود.");
      await load();
      onChanged();
    } catch (err) {
      setObjectError(connectionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <SkeletonList rows={3} />;
  if (error) {
    return (
      <View style={styles.sectionCard}>
        <ConnectionBanner message={error} onRetry={() => void load()} busy={loading} />
        <PrimaryButton label="← بازگشت" color={COLORS.textMuted} onPress={onBack} />
      </View>
    );
  }
  if (!detail) return null;

  const order = detail.order;

  return (
    <View style={styles.sectionCard}>
      <View style={styles.headerRow}>
        <Pressable accessibilityRole="button" onPress={onBack} hitSlop={10} style={styles.detailBackButton}>
          <Ionicons name="arrow-forward" size={18} color={COLORS.navy} />
        </Pressable>
        <Text style={styles.sectionTitle}>سفارش محصول {order.orderNumber}</Text>
        <ProductOrderStatusChip status={order.status} statusLabel={order.statusLabel} />
      </View>

      {/* بنر امانی سرور — عیناً */}
      <View style={styles.productEscrowBanner}>
        <Text style={styles.productEscrowBannerText}>{detail.escrowBanner}</Text>
      </View>

      {/* شمارش معکوس تأیید خودکار */}
      {order.customerApprovalDeadline && (order.escrowStatus === "HELD") ? (
        <ApprovalCountdown deadline={order.customerApprovalDeadline} />
      ) : null}

      <View style={styles.orderCardChipRow}>
        <View style={styles.shopChip}>
          <Text style={styles.shopChipText}>🏪 {order.shopName}</Text>
        </View>
        <EscrowStatusChip status={order.escrowStatus} />
        {order.bnplRequested ? <OrderBnplChip /> : null}
      </View>

      {/* اقلام */}
      <Text style={styles.productBlockTitle}>🧺 اقلام سفارش</Text>
      {order.items.map((item) => (
        <View key={item.id} style={styles.productItemRow}>
          <View style={styles.productItemThumb}>
            {item.productPhoto ? <Image source={{ uri: item.productPhoto }} style={styles.productItemThumbImage} /> : null}
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={styles.productItemTitle} numberOfLines={2}>{item.productTitle}</Text>
            <Text style={styles.productItemMeta}>
              {toPersianDigits(item.quantity)} × {formatToman(item.unitPriceAfterDiscount)}
            </Text>
          </View>
          <Text style={styles.productItemLineTotal}>{formatToman(item.lineTotal)}</Text>
        </View>
      ))}

      {/* جمع‌ها */}
      <View style={styles.productTotalsBox}>
        <View style={styles.productTotalRow}>
          <Text style={styles.productTotalLabel}>جمع اقلام</Text>
          <Text style={styles.productTotalValue}>{formatToman(order.productSubtotal)}</Text>
        </View>
        {order.productDiscount > 0 ? (
          <View style={styles.productTotalRow}>
            <Text style={styles.productTotalLabel}>تخفیف</Text>
            <Text style={[styles.productTotalValue, { color: "#047857" }]}>− {formatToman(order.productDiscount)}</Text>
          </View>
        ) : null}
        <View style={styles.productTotalRow}>
          <Text style={styles.productTotalLabel}>هزینه ارسال</Text>
          <Text style={styles.productTotalValue}>{formatToman(order.productShipping)}</Text>
        </View>
        <View style={[styles.productTotalRow, styles.productTotalFinalRow]}>
          <Text style={styles.productTotalFinalLabel}>مبلغ کل</Text>
          <Text style={styles.productTotalFinalValue}>{formatToman(order.productTotal)}</Text>
        </View>
      </View>

      {/* ارسال */}
      <Text style={styles.productBlockTitle}>🚚 ارسال</Text>
      <View style={styles.productShippingBox}>
        <Text style={styles.productShippingText}>آدرس گیرنده: {order.shippingAddress}</Text>
        <Text style={styles.productShippingText}>تماس گیرنده: {order.shippingPhone}</Text>
        {order.shippingNotes ? <Text style={styles.productShippingText}>یادداشت: {order.shippingNotes}</Text> : null}
        {order.trackingNumber ? (
          <Text style={styles.productShippingText}>
            شماره پیگیری: <Text style={styles.ltrInline}>{order.trackingNumber}</Text>
          </Text>
        ) : null}
        {order.shippedAt ? <Text style={styles.productShippingMeta}>زمان ارسال: {formatJalaliDateTime(order.shippedAt)}</Text> : null}
        {order.deliveredAt ? <Text style={styles.productShippingMeta}>تحویل: {formatJalaliDateTime(order.deliveredAt)}</Text> : null}
      </View>

      {/* حساب امانی */}
      {order.escrowHold ? (
        <View style={styles.productEscrowBox}>
          <Text style={styles.productEscrowBoxTitle}>🔒 حساب امانی — {order.escrowHold.status}</Text>
          <Text style={styles.productEscrowBoxText}>مبلغ نگهداری‌شده: {formatToman(order.escrowHold.amountCaptured)}</Text>
        </View>
      ) : null}

      {/* مرجوعی باز */}
      {order.objections.length > 0 ? (
        <View style={styles.productObjectionBox}>
          <Text style={styles.productEscrowBoxTitle}>⚠️ درخواست مرجوعی شما</Text>
          {order.objections.map((objection) => (
            <Text key={objection.id} style={styles.productEscrowBoxText}>
              {objection.reason} — {objection.status === "OPEN" ? "در انتظار داوری" : "رسیدگی‌شده"}
            </Text>
          ))}
        </View>
      ) : null}

      {/* اقدامات مشتری */}
      {detail.actions.canConfirmReceipt || detail.actions.canRequestReturn ? (
        <>
          <Text style={styles.productBlockTitle}>⚡ اقدامات شما</Text>
          {detail.actions.canConfirmReceipt ? (
            <PrimaryButton
              label="✅ محصول را دریافت کردم"
              color="#047857"
              onPress={() => void confirmReceipt()}
              disabled={busy}
            />
          ) : null}
          {detail.actions.canRequestReturn ? (
            <PrimaryButton
              label="⚠️ درخواست مرجوعی"
              color={COLORS.coral}
              onPress={() => setObjectOpen(true)}
              disabled={busy}
            />
          ) : null}
          <Text style={styles.productReturnWindowHint}>
            مهلت مرجوعی: {toPersianDigits(detail.actions.returnWindowHours)} ساعت پس از تحویل.
          </Text>
        </>
      ) : null}

      {actionMessage ? <Text style={styles.actionMessageText}>{actionMessage}</Text> : null}
      {actionError ? <Text style={styles.actionErrorText}>{actionError}</Text> : null}

      {/* تایم‌لاین بازار */}
      <Text style={styles.productBlockTitle}>🕓 تایم‌لاین سفارش</Text>
      <View style={styles.productTimelineWrap}>
        {order.timeline.map((event) => (
          <View key={event.id} style={styles.productTimelineRow}>
            <View style={styles.productTimelineDot} />
            <View style={styles.productTimelineBody}>
              <Text style={styles.productTimelineTitle}>{event.toStatusLabel}</Text>
              <Text style={styles.productTimelineMeta}>
                {event.actorName} — {formatJalaliDateTime(event.createdAt)}
              </Text>
              {event.note ? <Text style={styles.productTimelineNote}>{event.note}</Text> : null}
            </View>
          </View>
        ))}
      </View>

      {/* مودال مرجوعی */}
      {objectOpen ? (
        <Modal visible animationType="slide" transparent onRequestClose={() => (!objectBusy ? setObjectOpen(false) : undefined)}>
          <View style={escrowStyles.modalBackdrop}>
            <View style={escrowStyles.modalCard}>
              <Text style={styles.sheetFormTitle}>⚠️ درخواست مرجوعی محصول</Text>
              <Text style={styles.sheetFormHint}>
                پس از ثبت مرجوعی، تسویه امانی تا داوری ادمین متوقف می‌ماند. دلیل باید حداقل ۱۰ کاراکتر باشد.
              </Text>
              <AppTextField
                label="دلیل مرجوعی"
                placeholder="مثلاً: رنگ کالا با عکس ویترین تفاوت دارد"
                value={objectReason}
                onChangeText={setObjectReason}
                multiline
                style={styles.multiline}
              />
              {objectError ? <Text style={styles.actionErrorText}>{objectError}</Text> : null}
              <PrimaryButton
                label={objectBusy ? "در حال ثبت..." : "ثبت درخواست مرجوعی"}
                color={COLORS.coral}
                onPress={() => void requestReturn()}
                disabled={objectBusy || objectReason.trim().length < 10}
              />
              <PrimaryButton
                label="انصراف"
                color={COLORS.textMuted}
                onPress={() => {
                  setObjectOpen(false);
                  setObjectError(null);
                }}
                disabled={objectBusy}
              />
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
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

  /* ── بیلد 017 — داده‌های امانی جزئیات سفارش ── */
  const [payments, setPayments] = useState<PaymentReceiptData[]>([]);
  const [invoices, setInvoices] = useState<SupplementaryInvoiceData[]>([]);
  const [objections, setObjections] = useState<ObjectionData[]>([]);
  const [escrowHold, setEscrowHold] = useState<EscrowHoldData | null>(null);
  const [paymentIntent, setPaymentIntent] = useState<PaymentIntentData | null>(null);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [approveBusy, setApproveBusy] = useState(false);
  const [busyInvoiceId, setBusyInvoiceId] = useState<string | null>(null);
  const [copiedPhone, setCopiedPhone] = useState(false);

  // مودال اعتراض مشتری
  const [objectOpen, setObjectOpen] = useState(false);
  const [objectReason, setObjectReason] = useState("");
  const [objectBusy, setObjectBusy] = useState(false);
  const [objectError, setObjectError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGet<{
        ok: boolean;
        order: OrderDetailData;
        proposals?: CustomerProposalData[];
        proposalsActiveCount?: number;
        /** بیلد 017 — رسیدها، فاکتور متمم، اعتراض‌ها و حساب امانی */
        payments?: PaymentReceiptData[];
        supplementaryInvoices?: SupplementaryInvoiceData[];
        objections?: ObjectionData[];
        escrowHold?: EscrowHoldData | null;
      }>(`/api/customer/orders/${orderId}`);
      setOrder(result.order);
      setProposals(result.proposals ?? []);
      setPayments(result.payments ?? []);
      setInvoices(result.supplementaryInvoices ?? []);
      setObjections(result.objections ?? []);
      setEscrowHold(result.escrowHold ?? null);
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

  /* ── بیلد 017 — پرداخت امانی از جزئیات ── */
  async function startEscrowPayment() {
    setPaymentBusy(true);
    try {
      const result = await apiPost<{ ok: boolean; intent: PaymentIntentData; orderNumber: string }>(
        "/api/payments/intents",
        { orderId },
      );
      setPaymentIntent(result.intent);
    } catch (err) {
      Alert.alert("آغاز پرداخت ناموفق", connectionErrorMessage(err));
    } finally {
      setPaymentBusy(false);
    }
  }

  /* ── بیلد 017 — تأیید کار مشتری → تسویه امانی ── */
  async function doApprove() {
    setApproveBusy(true);
    try {
      await apiPost<{ ok: boolean; status: string }>(`/api/orders/${orderId}/approve`);
      Alert.alert("کار تأیید شد ✅", "تسویه امانی برای نصاب انجام شد — از پرداخت شما سپاسگزاریم.");
      await load();
      onChanged();
    } catch (err) {
      // پیام سرور (مثلاً «پرداخت شما معتبر نیست.») عیناً نشان داده می‌شود
      Alert.alert("تأیید ناموفق", connectionErrorMessage(err));
      await load();
    } finally {
      setApproveBusy(false);
    }
  }

  /* ── بیلد 017 — ثبت اعتراض (≥۱۰ کاراکتر) → توقف تسویه تا داوری ── */
  async function doObject() {
    const reason = objectReason.trim();
    if (reason.length < 10) {
      setObjectError("دلیل اعتراض باید حداقل ۱۰ کاراکتر باشد.");
      return;
    }
    setObjectBusy(true);
    setObjectError(null);
    try {
      await apiPost<{ ok: boolean; objectionId: string }>(`/api/orders/${orderId}/object`, { reason });
      Alert.alert("اعتراض ثبت شد", "تا داوری ادمین، تسویه امانی متوقف می‌ماند.");
      setObjectOpen(false);
      setObjectReason("");
      await load();
      onChanged();
    } catch (err) {
      setObjectError(connectionErrorMessage(err));
    } finally {
      setObjectBusy(false);
    }
  }

  /* ── بیلد 017 — پاسخ فاکتور متمم ── */
  async function approveInvoice(invoice: SupplementaryInvoiceData) {
    setBusyInvoiceId(invoice.id);
    try {
      const result = await apiPost<{ ok: boolean; paymentIntent: PaymentIntentData }>(
        `/api/supplementary-invoices/${invoice.id}/decide`,
        { decision: "APPROVE" },
      );
      setPaymentIntent(result.paymentIntent);
    } catch (err) {
      Alert.alert("خطا", connectionErrorMessage(err));
    } finally {
      setBusyInvoiceId(null);
    }
  }

  async function rejectInvoice(invoice: SupplementaryInvoiceData) {
    setBusyInvoiceId(invoice.id);
    try {
      await apiPost(`/api/supplementary-invoices/${invoice.id}/decide`, { decision: "REJECT" });
      Alert.alert("فاکتور متمم رد شد", "نصاب از پاسخ شما مطلع می‌شود.");
      await load();
    } catch (err) {
      Alert.alert("خطا", connectionErrorMessage(err));
    } finally {
      setBusyInvoiceId(null);
    }
  }

  /* ── بیلد 017 — کپی شماره تماس نصاب ── */
  async function handleCopyInstallerPhone(phone: string) {
    const done = await copyToClipboard(phone);
    if (done) {
      setCopiedPhone(true);
      setTimeout(() => setCopiedPhone(false), 2500);
    } else {
      Alert.alert("کپی ناموفق", "کپی خودکار در این دستگاه در دسترس نیست — شماره را به‌صورت دستی یادداشت کنید.");
    }
  }

  /* ── بیلد 017 — مشاهده گواهی گارانتی در مرورگر ── */
  async function openWarrantyPage(serial: string) {
    const base = await getApiBaseUrl();
    if (!base) {
      Alert.alert(
        "آدرس سرور تنظیم نشده است",
        "برای مشاهده گواهی گارانتی در مرورگر، ابتدا از «تنظیمات توسعه‌دهنده» آدرس API را وارد کنید.",
      );
      return;
    }
    void Linking.openURL(`${base}/#/warranty/${encodeURIComponent(serial)}`).catch(() => {
      Alert.alert("باز کردن مرورگر ناموفق بود", "دوباره تلاش کنید.");
    });
  }

  function confirmCancel() {
    // بیلد 017 — با پرداخت امانی HELD، پیش‌نمایش شفاف تسویه پیش از لغو نشان داده می‌شود
    if (order && (order.escrowStatus ?? "NONE") === "HELD") {
      void (async () => {
        setCancelling(true);
        setCancelError(null);
        try {
          const result = await apiGet<{ ok: boolean; preview: CancelPreviewData; canCancelNow: boolean }>(
            `/api/orders/${orderId}/cancel-preview`,
          );
          setCancelling(false);
          Alert.alert("لغو سفارش — پیش‌نمایش تسویه", result.preview.message || "این سفارش لغو شود؟", [
            { text: "انصراف", style: "cancel" },
            { text: "لغو سفارش", style: "destructive", onPress: () => void doCancel() },
          ]);
        } catch (err) {
          setCancelling(false);
          setCancelError(connectionErrorMessage(err));
        }
      })();
      return;
    }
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

  /* ── بیلد 017 — مقادیر مشتق امانی ── */
  const escrow = order?.escrowExtras ?? null;
  const escrowUnlocked = escrow?.unlocked ?? false;
  const installerRealPhone =
    order?.installerPhone && !order.installerPhone.includes("🔒") ? order.installerPhone : null;
  const visitAddress =
    order?.payload && order.payload.method === "IN_PERSON_VISIT" ? order.payload.address : null;
  const openObjection = objections.find((entry) => entry.status === "OPEN") ?? null;
  const canPayEscrow = order?.status === "INSTALLER_ACCEPTED" && (order.escrowStatus ?? "NONE") === "NONE";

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

          {/* ── بیلد 017 — فراخوان پرداخت امانی ── */}
          {canPayEscrow ? (
            <View style={styles.payPromptBox}>
              <Text style={styles.payPromptText}>💰 {ESCROW_PAY_PROMPT_FA}</Text>
              <PrimaryButton
                label={paymentBusy ? "در حال آماده‌سازی پرداخت..." : "💰 پرداخت امانی"}
                color={COLORS.teal}
                onPress={() => void startEscrowPayment()}
                disabled={paymentBusy}
              />
            </View>
          ) : null}

          {/* ── بیلد 017 — کارت تماس نصاب (قفل تا پرداخت امانی) ── */}
          {order.installerName && !canPayEscrow ? (
            escrowUnlocked && installerRealPhone ? (
              <View style={[escrowStyles.contactCard, escrowStyles.contactCardUnlocked]}>
                <Text style={[escrowStyles.contactTitle, escrowStyles.contactTitleUnlocked]}>
                  🤝 شماره تماس نصاب باز شد
                </Text>
                <Text style={[escrowStyles.contactBody, escrowStyles.contactValueLtr]}>{installerRealPhone}</Text>
                <View style={escrowStyles.contactActionsRow}>
                  <ContactActionButton
                    icon="call"
                    label="📞 تماس"
                    color="#047857"
                    onPress={() => void Linking.openURL(`tel:${installerRealPhone}`)}
                  />
                  {visitAddress ? (
                    <ContactActionButton
                      icon="map"
                      label="🗺️ مسیریابی"
                      color={COLORS.teal}
                      onPress={() =>
                        void Linking.openURL(
                          `https://www.google.com/maps?q=${encodeURIComponent(visitAddress)}`,
                        )
                      }
                    />
                  ) : null}
                  <ContactActionButton
                    icon="copy-outline"
                    label="📋 کپی"
                    color={COLORS.navy}
                    onPress={() => void handleCopyInstallerPhone(installerRealPhone)}
                  />
                </View>
                {copiedPhone ? (
                  <Text style={escrowStyles.contactCopyNote}>✅ شماره تماس در کلیپ‌بورد کپی شد</Text>
                ) : null}
              </View>
            ) : (
              <View style={[escrowStyles.contactCard, escrowStyles.contactCardLocked]}>
                <Text style={[escrowStyles.contactTitle, escrowStyles.contactTitleLocked]}>🔒 اطلاعات تماس نصاب</Text>
                <Text style={escrowStyles.contactBody}>
                  {order.installerPhone || ESCROW_CONTACT_LOCK_CUSTOMER_FA}
                </Text>
              </View>
            )
          ) : null}

          {/* ── بیلد 017 — خلاصه حساب امانی ── */}
          {escrowHold && escrowHold.status === "HELD" ? (
            <View style={escrowStyles.holdSummaryBox}>
              <Text style={escrowStyles.holdSummaryText}>
                🔒 مبلغ در امانی: {formatToman(escrowHold.amountCaptured)} — پس از تأیید شما به نصاب پرداخت می‌شود
              </Text>
            </View>
          ) : null}

          {/* ── بیلد 017 — مرحله تأیید مشتری با شمارش معکوس ── */}
          {order.status === "AWAITING_CUSTOMER_APPROVAL" && escrow?.customerApprovalDeadline ? (
            <View style={escrowStyles.approvalBox}>
              <Text style={escrowStyles.approvalTitle}>✅ کار انجام شد — تأیید شما تسویه امانی را نهایی می‌کند</Text>
              <ApprovalCountdown deadline={escrow.customerApprovalDeadline} />
              {openObjection ? (
                <View style={styles.objectionChip}>
                  <Text style={styles.objectionChipText}>
                    ⚠️ اعتراض شما ثبت شد — تا داوری ادمین تسویه متوقف است
                  </Text>
                </View>
              ) : (
                <>
                  <Text style={escrowStyles.approvalHint}>
                    اگر کار مطابق توافق است تأیید کنید؛ در غیر این صورت اعتراض خود را ثبت کنید تا تسویه متوقف شود.
                  </Text>
                  <View style={styles.cancelButtonsRow}>
                    <PrimaryButton
                      label={approveBusy ? "در حال ثبت..." : "✅ کار را تأیید می‌کنم"}
                      color="#047857"
                      onPress={() => void doApprove()}
                      disabled={approveBusy || objectBusy}
                      style={styles.flexButton}
                    />
                    <PrimaryButton
                      label="⚠️ اعتراض دارم"
                      color={COLORS.coral}
                      onPress={() => setObjectOpen(true)}
                      disabled={approveBusy || objectBusy}
                      style={styles.flexButton}
                    />
                  </View>
                </>
              )}
            </View>
          ) : null}

          {/* ── بیلد 017 — گالری عکس قبل/بعد ── */}
          {escrow ? (
            <View style={styles.blockBox}>
              <Text style={styles.blockTitle}>📸 مستندات عکس کار</Text>

              <Text style={styles.gallerySectionTitle}>📸 قبل از کار</Text>
              {escrow.photosBefore.length > 0 ? (
                <>
                  <View style={escrowStyles.photoRowGrid}>
                    {escrow.photosBefore.map((photo, index) => (
                      <View key={`before-${index}`} style={escrowStyles.photoThumbBox}>
                        <Image source={{ uri: photo }} style={escrowStyles.photoThumbFull} resizeMode="cover" />
                      </View>
                    ))}
                  </View>
                  {escrow.photosBeforeUploadedAt ? (
                    <Text style={styles.galleryDate}>ثبت: {formatJalaliDateTime(escrow.photosBeforeUploadedAt)}</Text>
                  ) : null}
                </>
              ) : (
                <Text style={styles.galleryEmpty}>
                  هنوز عکسی ثبت نشده است — پس از شروع کار، عکس‌های «قبل از کار» نصاب اینجا نمایش داده می‌شود.
                </Text>
              )}

              <Text style={styles.gallerySectionTitle}>🖼️ پس از کار</Text>
              {escrow.photosAfter.length > 0 ? (
                <>
                  <View style={escrowStyles.photoRowGrid}>
                    {escrow.photosAfter.map((photo, index) => (
                      <View key={`after-${index}`} style={escrowStyles.photoThumbBox}>
                        <Image source={{ uri: photo }} style={escrowStyles.photoThumbFull} resizeMode="cover" />
                      </View>
                    ))}
                  </View>
                  {escrow.photosAfterUploadedAt ? (
                    <Text style={styles.galleryDate}>ثبت: {formatJalaliDateTime(escrow.photosAfterUploadedAt)}</Text>
                  ) : null}
                </>
              ) : (
                <Text style={styles.galleryEmpty}>
                  عکس‌های «پس از کار» پس از پایان کار نصاب و پیش از تأیید شما اینجا نمایش داده می‌شود.
                </Text>
              )}
            </View>
          ) : null}

          {/* ── بیلد 025 — امتیاز و شکایت پس از تکمیل (همگام با وب) ── */}
          {order.status === "COMPLETED" && (order.escrowStatus ?? "NONE") === "RELEASED" ? (
            <PostCompletionActionsMobile
              orderId={order.id}
              orderNumber={order.orderNumber}
              orderType="SERVICE"
              onChanged={() => void load()}
            />
          ) : null}

          {/* ── بیلد 017 — گواهی گارانتی نصب ── */}
          {escrow?.warranty ? (
            <View style={styles.warrantyCard}>
              <Text style={styles.warrantyTitle}>🛡️ گواهی گارانتی نصب</Text>
              <View style={styles.warrantyRow}>
                <Text style={styles.warrantyLabel}>شماره گواهی</Text>
                <Text style={[styles.warrantyValue, styles.ltrValue]}>{escrow.warranty.serial}</Text>
              </View>
              <View style={styles.warrantyRow}>
                <Text style={styles.warrantyLabel}>مدت گارانتی</Text>
                <Text style={styles.warrantyValue}>{toPersianDigits(escrow.warranty.months)} ماه</Text>
              </View>
              <View style={styles.warrantyRow}>
                <Text style={styles.warrantyLabel}>اعتبار تا</Text>
                <Text style={styles.warrantyValue}>
                  {formatJalaliDate(
                    new Date(new Date(escrow.warranty.issuedAt).getTime() + escrow.warranty.months * 30 * 86_400_000),
                  )}
                </Text>
              </View>
              <PrimaryButton
                label="🌐 مشاهده گواهی در مرورگر"
                color={COLORS.navy}
                onPress={() => void openWarrantyPage(escrow.warranty!.serial)}
              />
            </View>
          ) : null}

          {/* ── بیلد 017 — فاکتورهای متمم نصاب ── */}
          {invoices.length > 0 ? (
            <View style={styles.blockBox}>
              <Text style={styles.blockTitle}>🧾 فاکتورهای متمم نصاب</Text>
              {invoices.map((invoice) => (
                <View key={invoice.id} style={styles.invoiceCard}>
                  <View style={styles.invoiceTopRow}>
                    <Text style={styles.invoiceAmount}>{formatToman(invoice.amount)}</Text>
                    <SupplementaryInvoiceStatusChip status={invoice.status} />
                  </View>
                  <Text style={styles.invoiceReason}>{invoice.reason}</Text>
                  <Text style={styles.invoiceDate}>
                    ثبت: {formatJalaliDateTime(invoice.createdAt)}
                    {invoice.decidedAt ? ` — پاسخ: ${formatJalaliDateTime(invoice.decidedAt)}` : ""}
                  </Text>
                  {invoice.status === "PENDING" && !["COMPLETED", "CANCELLED"].includes(order.status) ? (
                    <View style={styles.cancelButtonsRow}>
                      <PrimaryButton
                        label={busyInvoiceId === invoice.id ? "در حال ثبت..." : "✅ تأیید و پرداخت مابه‌التفاوت"}
                        color="#047857"
                        onPress={() => void approveInvoice(invoice)}
                        disabled={busyInvoiceId !== null}
                        style={styles.flexButton}
                      />
                      <PrimaryButton
                        label="❌ رد کردن"
                        color={COLORS.coral}
                        onPress={() => void rejectInvoice(invoice)}
                        disabled={busyInvoiceId !== null}
                        style={styles.flexButton}
                      />
                    </View>
                  ) : null}
                </View>
              ))}
            </View>
          ) : null}

          {/* ── بیلد 017 — رسیدهای پرداخت ── */}
          {payments.length > 0 ? (
            <View style={styles.blockBox}>
              <Text style={styles.blockTitle}>🧾 رسیدهای پرداخت</Text>
              {payments.map((payment) => (
                <View key={payment.id} style={styles.receiptCard}>
                  <View style={styles.invoiceTopRow}>
                    <Text style={styles.invoiceAmount}>{formatToman(payment.amount)}</Text>
                    <PaymentStatusChip status={payment.status} />
                  </View>
                  <Text style={styles.receiptMeta}>
                    {paymentKindLabel(payment.kind)} — درگاه: {payment.gateway === "SANDBOX" ? "سندباکس نیروکار" : payment.gateway}
                  </Text>
                  {payment.refId ? <Text style={styles.receiptMeta}>شماره پیگیری: <Text style={styles.ltrValue}>{payment.refId}</Text></Text> : null}
                  {payment.cardMask ? <Text style={styles.receiptMeta}>کارت: <Text style={styles.ltrValue}>{payment.cardMask}</Text></Text> : null}
                  <Text style={styles.receiptMeta}>
                    {formatJalaliDateTime(payment.capturedAt ?? payment.createdAt)}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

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
                لغو سفارش تا پیش از شروع کار ممکن است. در سفارش‌های دارای پرداخت امانی، پیش از لغو، پیش‌نمایش شفاف تسویه مبلغ نشان داده می‌شود.
              </Text>
            </View>
          ) : null}

          {/* ── بیلد 025 — امتیاز و شکایت پس از تکمیل (همگام با وب) ── */}
          {order.status === "COMPLETED" && (order.escrowStatus ?? "NONE") === "RELEASED" ? (
            <PostCompletionActionsMobile
              orderId={order.id}
              orderNumber={order.orderNumber}
              orderType="PRODUCT"
              onChanged={() => void load()}
            />
          ) : null}
        </View>
      ) : null}

      {/* ── بیلد 017 — مودال ثبت اعتراض ── */}
      {objectOpen ? (
        <Modal visible animationType="slide" transparent onRequestClose={() => (objectBusy ? undefined : setObjectOpen(false))}>
          <View style={escrowStyles.modalBackdrop}>
            <View style={escrowStyles.modalCard}>
              <Text style={styles.sheetFormTitle}>⚠️ ثبت اعتراض روی کار انجام‌شده</Text>
              <Text style={styles.sheetFormHint}>
                پس از ثبت اعتراض، تسویه امانی تا داوری ادمین متوقف می‌ماند. دلیل اعتراض حداقل ۱۰ کاراکتر است.
              </Text>
              <AppTextField
                label="دلیل اعتراض"
                placeholder="مثلاً: بخشی از کار ناقص انجام شده است"
                value={objectReason}
                onChangeText={setObjectReason}
                multiline
                style={styles.multiline}
              />
              <Text style={styles.charCounterInline}>{toPersianDigits(objectReason.trim().length)} کاراکتر (حداقل ۱۰)</Text>
              {objectError ? <Text style={styles.errorText}>{objectError}</Text> : null}
              <PrimaryButton
                label={objectBusy ? "در حال ثبت اعتراض..." : "ثبت اعتراض"}
                color={COLORS.coral}
                onPress={() => void doObject()}
                disabled={objectBusy || objectReason.trim().length < 10}
              />
              <PrimaryButton
                label="انصراف"
                color={COLORS.textMuted}
                onPress={() => {
                  setObjectOpen(false);
                  setObjectError(null);
                }}
                disabled={objectBusy}
              />
            </View>
          </View>
        </Modal>
      ) : null}

      {/* ── بیلد 017 — درگاه پرداخت (امانی اصلی یا مابه‌التفاوت فاکتور متمم) ── */}
      {paymentIntent ? (
        <SandboxPaymentModal
          intent={paymentIntent}
          orderNumber={order?.orderNumber ?? null}
          extraTransparency={paymentIntent.kind === "VISIT_DEPOSIT" ? ESCROW_DEPOSIT_UNLOCK_FA : null}
          onClosed={() => {
            setPaymentIntent(null);
            void load();
            onChanged();
          }}
          onPaid={() => {
            setPaymentIntent(null);
            void load();
            onChanged();
          }}
        />
      ) : null}
    </View>
  );
}

/** شمارش معکوس تأیید خودکار — منبع حقیقت deadline سرور است؛ هر ثانیه از نو محاسبه می‌شود */
function ApprovalCountdown({ deadline }: { deadline: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);
  const text = formatApprovalCountdownFA(deadline, now);
  if (!text) {
    return <Text style={escrowStyles.approvalHint}>⏱️ مهلت تأیید به پایان رسیده است — تأیید خودکار انجام می‌شود.</Text>;
  }
  return <Text style={escrowStyles.approvalCountdown}>⏳ تأیید خودکار در {text}</Text>;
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
                          بیعانه {formatToman(config.pricing.inPersonVisit.depositDefault)} — پس از پذیرش نصاب، به‌صورت امانی پرداخت می‌شود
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
                  <Text style={styles.hintText}>پس از پذیرش نصاب، پرداخت امانی بیعانه از همین اپ انجام می‌شود و آدرس برای نصاب باز می‌گردد.</Text>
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

  /* ── بیلد 017 — پرداخت امانی، تماس، گالری، گارانتی، فاکتور متمم و رسیدها ── */
  payButton: { height: 42, marginTop: 2 },
  payPromptBox: {
    borderWidth: 1,
    borderColor: "#99f6e4",
    backgroundColor: "#f0fdfa",
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  payPromptText: { fontSize: 11.5, lineHeight: 19, fontWeight: "800", color: "#0f766e", textAlign: "right" },
  objectionChip: {
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#fde047",
    backgroundColor: "#fefce8",
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  objectionChipText: { fontSize: 10.5, fontWeight: "800", color: COLORS.amberText, textAlign: "center" },
  gallerySectionTitle: { fontSize: 11.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  galleryDate: { fontSize: 10, color: COLORS.textMuted, textAlign: "right" },
  galleryEmpty: {
    fontSize: 11,
    lineHeight: 18,
    color: COLORS.textMuted,
    textAlign: "right",
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    padding: SPACING.sm + 4,
  },
  warrantyCard: {
    borderWidth: 1,
    borderColor: "#a7f3d0",
    backgroundColor: "#ecfdf5",
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  warrantyTitle: { fontSize: 12.5, fontWeight: "900", color: "#047857", textAlign: "right" },
  warrantyRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  warrantyLabel: { fontSize: 11, fontWeight: "700", color: COLORS.textSecondary },
  warrantyValue: { flex: 1, fontSize: 12, fontWeight: "900", color: COLORS.navy, textAlign: "left" },
  ltrValue: { writingDirection: "ltr", fontVariant: ["tabular-nums"] },
  invoiceCard: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 6,
  },
  invoiceTopRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  invoiceAmount: { fontSize: 13, fontWeight: "900", color: COLORS.tealDark },
  invoiceReason: { fontSize: 11.5, lineHeight: 19, color: COLORS.text, textAlign: "right" },
  invoiceDate: { fontSize: 10, color: COLORS.textMuted, textAlign: "right" },
  receiptCard: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 6,
  },
  receiptMeta: { fontSize: 11, lineHeight: 18, color: COLORS.textSecondary, textAlign: "right" },
  sheetFormTitle: { fontSize: 13.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  sheetFormHint: { fontSize: 11, lineHeight: 18, color: COLORS.textSecondary, textAlign: "right" },
  charCounterInline: { fontSize: 10.5, color: COLORS.textMuted, textAlign: "right", marginTop: -6 },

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

  /* ── بیلد ۰۲۲ — سفارش‌های محصول (بازار باسلامی) ── */
  shopChip: { backgroundColor: COLORS.tealLight, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  shopChipText: { fontSize: 10, fontWeight: "900", color: COLORS.tealDark },
  productStatusChip: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 9, paddingVertical: 4 },
  productStatusChipText: { fontSize: 10, fontWeight: "900" },
  ltrInline: { writingDirection: "ltr", fontVariant: ["tabular-nums"] },
  detailBackButton: { padding: 4 },
  productEscrowBanner: {
    borderWidth: 1,
    borderColor: COLORS.amberBorder,
    backgroundColor: COLORS.amberBg,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  productEscrowBannerText: { fontSize: 11.5, fontWeight: "800", lineHeight: 19, color: COLORS.amberText, textAlign: "right" },
  productBlockTitle: { fontSize: 12.5, fontWeight: "900", color: COLORS.navy, marginTop: 4, textAlign: "right" },
  productItemRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.sm,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  productItemThumb: { width: 42, height: 42, borderRadius: 10, backgroundColor: COLORS.slateLight, overflow: "hidden" },
  productItemThumbImage: { width: 42, height: 42 },
  productItemTitle: { fontSize: 11.5, fontWeight: "800", color: COLORS.navy, lineHeight: 17 },
  productItemMeta: { fontSize: 10, color: COLORS.textSecondary, fontVariant: ["tabular-nums"] },
  productItemLineTotal: { fontSize: 11.5, fontWeight: "900", color: COLORS.tealDark, fontVariant: ["tabular-nums"] },
  productTotalsBox: { backgroundColor: COLORS.slateLight, borderRadius: RADII.md, padding: SPACING.md, gap: 4 },
  productTotalRow: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" },
  productTotalLabel: { fontSize: 11, color: COLORS.textSecondary, fontWeight: "700" },
  productTotalValue: { fontSize: 11.5, fontWeight: "900", color: COLORS.navy, fontVariant: ["tabular-nums"] },
  productTotalFinalRow: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 6, marginTop: 2 },
  productTotalFinalLabel: { fontSize: 12, fontWeight: "900", color: COLORS.navy },
  productTotalFinalValue: { fontSize: 13, fontWeight: "900", color: COLORS.tealDark, fontVariant: ["tabular-nums"] },
  productShippingBox: { backgroundColor: COLORS.slateLight, borderRadius: RADII.md, padding: SPACING.md, gap: 3 },
  productShippingText: { fontSize: 11, lineHeight: 18, color: COLORS.text, textAlign: "right" },
  productShippingMeta: { fontSize: 10, lineHeight: 16, color: COLORS.textMuted, textAlign: "right", fontVariant: ["tabular-nums"] },
  productEscrowBox: { backgroundColor: COLORS.tealLight, borderRadius: RADII.md, padding: SPACING.md, gap: 3 },
  productEscrowBoxTitle: { fontSize: 11.5, fontWeight: "900", color: COLORS.tealDark },
  productEscrowBoxText: { fontSize: 10.5, color: COLORS.tealDark, fontVariant: ["tabular-nums"], lineHeight: 17 },
  productObjectionBox: {
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "#fef2f2",
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 3,
  },
  productReturnWindowHint: { fontSize: 10, color: COLORS.textMuted, textAlign: "right", lineHeight: 16 },
  actionMessageText: {
    fontSize: 11.5,
    fontWeight: "800",
    color: COLORS.tealDark,
    backgroundColor: COLORS.tealLight,
    borderRadius: RADII.md,
    padding: SPACING.md,
    lineHeight: 18,
  },
  actionErrorText: { fontSize: 11.5, fontWeight: "800", color: COLORS.danger, lineHeight: 18, textAlign: "right" },
  productTimelineWrap: { gap: 8 },
  productTimelineRow: { flexDirection: "row-reverse", gap: SPACING.sm },
  productTimelineDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: COLORS.teal, marginTop: 6 },
  productTimelineBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
    paddingBottom: 6,
    borderRightWidth: 2,
    borderRightColor: COLORS.border,
    paddingRight: 10,
  },
  productTimelineTitle: { fontSize: 11.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  productTimelineMeta: { fontSize: 10, color: COLORS.textMuted, textAlign: "right", fontVariant: ["tabular-nums"] },
  productTimelineNote: { fontSize: 10.5, lineHeight: 16, color: COLORS.textSecondary, textAlign: "right" },
});
