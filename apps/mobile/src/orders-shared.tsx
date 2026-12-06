import { Image, StyleSheet, Text, View } from "react-native";

import { toPersianDigits } from "@shared/installer-catalog";
import { formatJalaliDate } from "@shared/membership";
import type { CalculatorTradePricing } from "@shared/platform-settings";
import {
  AVAILABILITY_SLOT_STATUS_FA,
  CALCULATOR_UNIT_FA,
  ORDER_PRICING_METHOD_SHORT_FA,
  ORDER_STATUS_FA,
  ORDER_STATUS_TIMELINE_EMOJI,
  slotDateJalaliFA,
  slotDateWeekdayFA,
  type AvailabilitySlotStatus,
  type OrderEscrowStatus,
  type OrderPricingMethod,
  type OrderPricingPayload,
  type OrderPriorityStatus,
  type OrderStatus,
  type OrderTimelineEvent,
  type PriceProposalStatus,
} from "@shared/order-core";
import { PRICE_PROPOSAL_STATUS_FA } from "@shared/order-core";

import { COLORS, RADII, SPACING } from "./theme";

/**
 * بلوک‌های مشترک سفارش موبایل — بیلد 015 (گام ۵).
 *
 * قراردادهای API واقعی سرور (src/types/orders.ts وب) اینجا آینه شده‌اند —
 * قانون پروژه: موبایل فقط از @shared/* و ../src/* ایمپورت می‌کند، پس مدل‌های
 * «types/orders» وب کپی می‌شوند نه ایمپورت. هیچ داده نمایشی جعلی وجود ندارد؛
 * همه UIها (کارتابل مشتری/نصاب) از همین چیپ‌ها و رندرهای payload می‌خوانند
 * تا نمایش یکنواخت بماند.
 */

/* ─────────── مدل‌های API ─────────── */

/** کارت سفارش — پاسخ GET /api/customer/orders و GET /api/installer/orders */
export interface OrderCardData {
  id: string;
  orderNumber: string;
  tradeCode: string;
  tradeLabel: string;
  pricingMethod: OrderPricingMethod;
  status: OrderStatus;
  estimatedAmount: number | null;
  depositAmount: number | null;
  bnplRequested: boolean;
  customerName: string | null;
  installerName: string | null;
  createdAt: string;
  acceptedAt: string | null;
  completedAt: string | null;
  canCancel: boolean;
  addressLocked: boolean;
  phoneLocked: boolean;
  paymentPendingNotice: string;

  /* ── بیلد 027 — نوع خدمت (TRANSPORT = سفر حمل وانت بار) ── */
  serviceKind?: "SERVICE" | "TRANSPORT";

  /* ── بیلد 016 — قانون ۲ ساعته + تقویم ── */
  priorityStatus: OrderPriorityStatus;
  priorityUntil: string | null;
  priorityTimeLeft: string | null;
  referredShopName: string | null;
  referringShopId: string | null;
  scheduledSlotLabel: string | null;
  scheduledSlotId: string | null;

  /* ── بیلد 017 — پرداخت امانی ── */
  escrowStatus?: OrderEscrowStatus;
  escrowUnlocked?: boolean;
  /** مشتری: شماره نصاب پس از پرداخت امانی — تا قبل از آن رشته قفل سرور */
  installerPhone?: string | null;
}

/* ─────────── بیلد 016 — تقویم ظرفیت ─────────── */

export interface AvailabilitySlotData {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  status: "AVAILABLE" | "BOOKED" | "BLOCKED";
  orderId: string | null;
  orderNumber: string | null;
  note: string | null;
}

export interface InstallerAvailabilityData {
  slots: AvailabilitySlotData[];
  settings: { maxSlotsPerDay: number; slotDurationMinutes: number; advanceBookingDays: number };
  today: string;
  lastBookableDay: string;
  hasFreeSlotNext7Days: boolean;
}

/* ─────────── بیلد 016 — پیشنهاد قیمت ─────────── */

export interface MyProposalData {
  id: string;
  amount: number;
  status: string;
}

/** کارت کارتابل نصاب — بیلد 016 */
export interface InstallerAwaitingOrderData extends OrderCardData {
  myProposal: MyProposalData | null;
  pendingProposalCount: number;
  isFromMyShop: boolean;
  hasPhotos: boolean;
}

export interface InstallerOrderDetailData extends OrderDetailData {
  canPropose: boolean;
  myProposal: {
    id: string;
    amount: number;
    estimatedDurationMinutes: number | null;
    slotId: string | null;
    introMessage: string | null;
    status: string;
    expiresAt: string;
  } | null;
  pendingProposalCount: number;
  proposalMaxActivePerOrder: number;
  proposalEnabled: boolean;
  freeSlots: AvailabilitySlotData[];
  referredShopName: string | null;
}

/** پیشنهاد از دید مشتری — با شاخص‌های اعتبار نصاب (بدون داده تماسی) */
export interface CustomerProposalData {
  id: string;
  orderId: string;
  installerId: string;
  installerName: string | null;
  installerProfileId: string | null;
  rating: number | null;
  ratingCount: number | null;
  membershipDays: number | null;
  affiliatedShopName: string | null;
  completedJobs: number | null;
  punctualityScore: number | null;
  satisfactionScore: number | null;
  qualityScore: number | null;
  amount: number;
  estimatedDurationMinutes: number | null;
  slotLabel: string | null;
  slotId: string | null;
  introMessage: string | null;
  status: string;
  expiresAt: string | null;
  createdAt: string;
}

export interface CustomerOrderCardData extends OrderCardData {
  pendingProposalCount: number;
}

/** جزئیات کامل سفارش — پاسخ GET .../orders/[id] */
export interface OrderDetailData extends OrderCardData {
  payload: OrderPricingPayload | null;
  /** مشتری: آدرس واقعی برای روش حضوری؛ نصاب: رشته قفل صادقانه سرور */
  customerAddress: string | null;
  /** مشتری: شماره واقعی؛ نصاب: رشته قفل صادقانه سرور */
  customerPhone: string | null;
  timeline: OrderTimelineEvent[];
  /** بیلد 017 — امانی، عکس قبل/بعد، گارانتی، مهلت تأیید (بخش escrowExtras سرور) */
  escrowExtras?: {
    status: OrderEscrowStatus;
    unlocked: boolean;
    customerApprovalDeadline: string | null;
    customerApprovedAt: string | null;
    autoApprovedAt: string | null;
    photosBefore: string[];
    photosAfter: string[];
    photosBeforeUploadedAt: string | null;
    photosAfterUploadedAt: string | null;
    warranty: { months: number; issuedAt: string; serial: string } | null;
  };
}

/** پیکربندی عمومی موتور سفارش از GET /api/platform/config (فیلد orders) */
export interface OrdersPublicConfig {
  pricingMethodsEnabled: Record<"SMART_CALCULATOR" | "PHOTO_VIDEO_VISIT" | "ON_SITE_DEPOSIT", boolean>;
  pricing: {
    calculator: Record<string, CalculatorTradePricing>;
    photoVisit: { enabled: boolean; maxPhotos: number; maxVideoSeconds: number };
    inPersonVisit: {
      enabled: boolean;
      depositMin: number;
      depositMax: number;
      depositDefault: number;
      depositSplitOnForfeit: { platform: number; installer: number };
    };
  };
  bnpl: { enabled: boolean; installmentsCount: number; minAmount: number; maxAmount: number; label: string };
}

/** کارت نصاب ویترین برای مرحله انتخاب نصاب ویزارد — GET /api/showcase/installers?trade=KEY */
export interface WizardInstallerCard {
  id: string;
  fullName: string;
  rating: number;
  trustLabel: string;
  completedJobs: number;
  mainTrade: string | null;
  secondaryTrades: string[];
}

/* ─────────── قالب‌بندی ─────────── */

/** مبلغ تومان با ارقام و جداکننده فارسی — null → خط تیره */
export function formatToman(amount: number | null | undefined): string {
  if (amount == null) return "—";
  const text = Math.round(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, "٬");
  return `${toPersianDigits(text)} تومان`;
}

/** تاریخ و ساعت شمسی — الگوریتم جلالی مشترک (Hermes از locale fa-IR پشتیبانی مطمئن ندارد) */
export function formatJalaliDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${formatJalaliDate(date)} — ${toPersianDigits(`${hh}:${mm}`)}`;
}

/* ─────────── رنگ‌های وضعیت — بدون آبی/ایندگو (قانون طراحی برند) ─────────── */

export const ORDER_STATUS_COLORS: Record<OrderStatus, { bg: string; color: string; border: string }> = {
  AWAITING_INSTALLER: { bg: "#fffbeb", color: "#b45309", border: "#fcd34d" },
  INSTALLER_ACCEPTED: { bg: "#ecfdf5", color: "#047857", border: "#a7f3d0" },
  SCHEDULED: { bg: COLORS.tealLight, color: COLORS.tealDark, border: "#99f6e4" },
  IN_PROGRESS: { bg: COLORS.tealLight, color: COLORS.tealDark, border: "#99f6e4" },
  AWAITING_CUSTOMER_APPROVAL: { bg: "#fefce8", color: "#854d0e", border: "#fde047" },
  COMPLETED: { bg: "#ecfdf5", color: "#047857", border: "#a7f3d0" },
  CANCELLED: { bg: "#fef2f2", color: "#b91c1c", border: "#fecaca" },
};

/* ─────────── چیپ‌های مشترک کارت سفارش ─────────── */

export function OrderStatusChip({ status }: { status: OrderStatus }) {
  const colors = ORDER_STATUS_COLORS[status] ?? ORDER_STATUS_COLORS.AWAITING_INSTALLER;
  return (
    <View style={[styles.statusChip, { backgroundColor: colors.bg, borderColor: colors.border }]}>
      <Text style={[styles.statusChipText, { color: colors.color }]}>{ORDER_STATUS_FA[status]}</Text>
    </View>
  );
}

/** چیپ کوتاه روش قیمت‌گذاری */
export function OrderMethodChip({ method }: { method: OrderPricingMethod }) {
  return (
    <View style={styles.methodChip}>
      <Text style={styles.methodChipText}>{ORDER_PRICING_METHOD_SHORT_FA[method] ?? method}</Text>
    </View>
  );
}

/** چیپ «💳 اقساطی» — سفارش‌هایی که مشتری درخواست خرید اقساطی داده است */
export function OrderBnplChip() {
  return (
    <View style={styles.bnplChip}>
      <Text style={styles.bnplChipText}>💳 اقساطی</Text>
    </View>
  );
}

/** شماره سفارش — جهت LTR تا خط تیره و رقم‌ها به‌هم نریزند */
export function OrderNumberText({ value, style }: { value: string; style?: object }) {
  return <Text style={[styles.orderNumber, style]}>{value}</Text>;
}

/* ─────────── تایم‌لاین وضعیت ─────────── */

export function OrderTimelineView({ events }: { events: OrderTimelineEvent[] }) {
  if (events.length === 0) {
    return <Text style={styles.timelineEmpty}>هنوز رویدادی ثبت نشده است.</Text>;
  }
  return (
    <View style={styles.timelineList}>
      {events.map((event) => (
        <View key={event.id} style={styles.timelineRow}>
          <View style={styles.timelineDot} />
          <View style={styles.timelineBody}>
            <Text style={styles.timelineTitle}>
              {ORDER_STATUS_TIMELINE_EMOJI[event.toStatus] ?? "•"} {ORDER_STATUS_FA[event.toStatus]}
            </Text>
            {event.fromStatus ? (
              <Text style={styles.timelineFrom}>از وضعیت «{ORDER_STATUS_FA[event.fromStatus]}»</Text>
            ) : null}
            <Text style={styles.timelineDate}>{formatJalaliDateTime(event.createdAt)}</Text>
            {event.note ? <Text style={styles.timelineNote}>{event.note}</Text> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

/* ─────────── جزئیات payload سه روش ─────────── */

/**
 * رندر جزئیات payload به‌ازای هر روش — در کارتابل مشتری و نصاب یکسان.
 * در نمای نصاب، آدرس روش حضوری قبلاً روی سرور با رشته قفل جایگزین شده است.
 */
export function OrderPayloadDetails({ payload }: { payload: OrderPricingPayload }) {
  if (payload.method === "CALCULATOR") {
    const unitPrice = payload.basePrice + payload.extras.reduce((sum, extra) => sum + extra.priceDelta, 0);
    return (
      <View style={styles.payloadWrap}>
        <View style={styles.payloadGrid}>
          <PayloadRow label="مقدار" value={`${toPersianDigits(payload.quantity)} ${CALCULATOR_UNIT_FA[payload.unitType]}`} />
          <PayloadRow label="قیمت پایه هر واحد" value={formatToman(payload.basePrice)} />
          <PayloadRow label="قیمت هر واحد با گزینه‌ها" value={formatToman(unitPrice)} />
        </View>
        {payload.extras.length > 0 ? (
          <View style={styles.payloadExtrasBox}>
            {payload.extras.map((extra) => (
              <View key={extra.label} style={styles.payloadExtraRow}>
                <Text style={styles.payloadExtraLabel}>{extra.label}</Text>
                <Text style={styles.payloadExtraValue}>
                  +{formatToman(extra.priceDelta)} <Text style={styles.payloadExtraHint}>/هر واحد</Text>
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        <View style={styles.payloadTotalBox}>
          <Text style={styles.payloadTotalLabel}>مبلغ تخمینی سفارش</Text>
          <Text style={styles.payloadTotalValue}>{formatToman(payload.total)}</Text>
        </View>
      </View>
    );
  }

  if (payload.method === "PHOTO_VISIT") {
    return (
      <View style={styles.payloadWrap}>
        <Text style={styles.payloadDescription}>{payload.description}</Text>
        {payload.photos.length > 0 ? (
          <View style={styles.photoGrid}>
            {payload.photos.map((photo, index) => (
              <Image key={index} source={{ uri: photo }} style={styles.photoThumb} resizeMode="cover" />
            ))}
          </View>
        ) : null}
        <Text style={styles.photoMetaNote}>
          {payload.videoUrl
            ? "🎬 ویدئوی کوتاه بازدید پیوست شده است"
            : "🎥 ویدئویی ارسال نشده است"}
        </Text>
        <View style={styles.payloadInfoBox}>
          <Text style={styles.payloadInfoText}>
            مبلغ تخمینی پس از پیشنهاد قیمت نصاب و انتخاب مشتری مشخص می‌شود (موتور پیشنهاد — فعال).
          </Text>
        </View>
      </View>
    );
  }

  // IN_PERSON_VISIT
  return (
    <View style={styles.payloadWrap}>
      <View style={styles.payloadGrid}>
        <PayloadRow label="آدرس محل کار" value={payload.address} />
        <PayloadRow label="بازه زمانی پیشنهادی" value={payload.timeWindow} />
        <PayloadRow label="بیعانه بازدید" value={formatToman(payload.depositAmount)} highlight />
      </View>
      {payload.description ? <Text style={styles.payloadDescription}>{payload.description}</Text> : null}
      <View style={styles.payloadAmberBox}>
        <Text style={styles.payloadAmberText}>
          پرداخت بیعانه امانی با دکمه «💰 پرداخت امانی» انجام می‌شود؛ تا آن زمان آدرس در پنل نصاب قفل می‌ماند.
        </Text>
      </View>
    </View>
  );
}

function PayloadRow({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return (
    <>
      <Text style={styles.payloadRowLabel}>{label}</Text>
      <Text style={[styles.payloadRowValue, highlight && styles.payloadRowValueHighlight]}>{value}</Text>
    </>
  );
}

/* ─────────── بیلد 016 — چیپ‌های اولویت، شیفت و پیشنهاد ─────────── */

/** برچسب فارسی شیفت — «شنبه ۱۲ آبان — ساعت ۰۸:۰۰ تا ۱۲:۰۰» */
export function slotLabelFa(dateIso: string, startTime: string, endTime: string): string {
  return `${slotDateWeekdayFA(dateIso)} ${slotDateJalaliFA(dateIso)} — ساعت ${toPersianDigits(startTime)} تا ${toPersianDigits(endTime)}`;
}

/** Badge اولویت فروشگاه — 🎯 فیروزه‌ای داخل پنجره / 🌐 سبز آزادشده */
export function OrderPriorityChip({ status, timeLeft }: { status: OrderPriorityStatus; timeLeft?: string | null }) {
  if (status === "ALL") return null;
  const colors =
    status === "SHOP_EXCLUSIVE"
      ? { bg: "#f0fdfa", color: "#0f766e", border: "#99f6e4" }
      : { bg: "#ecfdf5", color: "#047857", border: "#a7f3d0" };
  const label = status === "SHOP_EXCLUSIVE" ? "🎯 اولویت فروشگاه" : "🌐 سفارش آزادشده";
  return (
    <View style={[styles.priorityChip, { backgroundColor: colors.bg, borderColor: colors.border }]}>
      <Text style={[styles.priorityChipText, { color: colors.color }]}>
        {label}
        {status === "SHOP_EXCLUSIVE" && timeLeft ? ` — ${timeLeft}` : ""}
      </Text>
    </View>
  );
}

/** Badge وضعیت شیفت — آزاد/رزروشده/مسدود */
export function SlotStatusChip({ status }: { status: AvailabilitySlotStatus }) {
  const colors =
    status === "AVAILABLE"
      ? { bg: "#ecfdf5", color: "#047857", border: "#a7f3d0" }
      : status === "BOOKED"
        ? { bg: "#f0fdfa", color: "#0f766e", border: "#99f6e4" }
        : { bg: "#f8fafc", color: "#64748b", border: COLORS.border };
  return (
    <View style={[styles.priorityChip, { backgroundColor: colors.bg, borderColor: colors.border }]}>
      <Text style={[styles.priorityChipText, { color: colors.color }]}>{AVAILABILITY_SLOT_STATUS_FA[status]}</Text>
    </View>
  );
}

/** Badge وضعیت پیشنهاد قیمت */
export function ProposalStatusChip({ status }: { status: string }) {
  const key = (status as PriceProposalStatus) ?? "PENDING";
  const isPending = key === "PENDING";
  const isAccepted = key === "ACCEPTED";
  const colors = isPending
    ? { bg: "#fffbeb", color: "#b45309", border: "#fcd34d" }
    : isAccepted
      ? { bg: "#ecfdf5", color: "#047857", border: "#a7f3d0" }
      : { bg: "#f8fafc", color: "#64748b", border: COLORS.border };
  return (
    <View style={[styles.priorityChip, { backgroundColor: colors.bg, borderColor: colors.border }]}>
      <Text style={[styles.priorityChipText, { color: colors.color }]}>{PRICE_PROPOSAL_STATUS_FA[key] ?? status}</Text>
    </View>
  );
}

/* ─────────── استایل‌ها ─────────── */

const styles = StyleSheet.create({
  statusChip: {
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  statusChipText: { fontSize: 10.5, fontWeight: "800" },
  methodChip: {
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.slateLight,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  methodChipText: { fontSize: 10.5, fontWeight: "700", color: COLORS.textSecondary },
  bnplChip: {
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#a7f3d0",
    backgroundColor: "#ecfdf5",
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  bnplChipText: { fontSize: 10.5, fontWeight: "800", color: "#047857" },
  priorityChip: {
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  priorityChipText: { fontSize: 10.5, fontWeight: "800" },
  orderNumber: {
    fontSize: 13,
    fontWeight: "900",
    color: COLORS.navy,
    writingDirection: "ltr",
    fontVariant: ["tabular-nums"],
  },

  timelineList: { gap: SPACING.md },
  timelineRow: { flexDirection: "row-reverse", gap: SPACING.sm + 2 },
  timelineDot: {
    width: 12,
    height: 12,
    borderRadius: 999,
    backgroundColor: COLORS.teal,
    borderWidth: 2,
    borderColor: COLORS.white,
    marginTop: 4,
  },
  timelineBody: { flex: 1, minWidth: 0, gap: 2 },
  timelineTitle: { fontSize: 12.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  timelineFrom: { fontSize: 10.5, color: COLORS.textMuted, textAlign: "right" },
  timelineDate: { fontSize: 10.5, color: COLORS.textSecondary, textAlign: "right" },
  timelineNote: { fontSize: 11.5, lineHeight: 19, color: COLORS.textSecondary, textAlign: "right" },
  timelineEmpty: { fontSize: 12, color: COLORS.textSecondary },

  payloadWrap: { gap: SPACING.sm + 2 },
  payloadGrid: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    padding: SPACING.md,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 4,
  },
  payloadRowLabel: { width: "42%", fontSize: 11.5, fontWeight: "700", color: COLORS.textSecondary, paddingVertical: 4 },
  payloadRowValue: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    fontWeight: "800",
    color: COLORS.navy,
    textAlign: "left",
    paddingVertical: 4,
  },
  payloadRowValueHighlight: { color: COLORS.tealDark },
  payloadExtrasBox: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  payloadExtraRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  payloadExtraLabel: { flex: 1, minWidth: 0, fontSize: 12, fontWeight: "700", color: COLORS.textSecondary, textAlign: "right" },
  payloadExtraValue: { fontSize: 12, fontWeight: "800", color: COLORS.tealDark },
  payloadExtraHint: { fontSize: 9.5, fontWeight: "400", color: COLORS.textMuted },
  payloadTotalBox: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.tealLight,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
  },
  payloadTotalLabel: { fontSize: 13, fontWeight: "900", color: COLORS.navy },
  payloadTotalValue: { fontSize: 13.5, fontWeight: "900", color: COLORS.tealDark },
  payloadDescription: { fontSize: 12, lineHeight: 20, color: COLORS.textSecondary, textAlign: "right" },
  photoGrid: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  photoThumb: {
    width: "31%",
    aspectRatio: 1,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.slateLight,
  },
  photoMetaNote: { fontSize: 11, color: COLORS.textMuted, textAlign: "right" },
  payloadInfoBox: {
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  payloadInfoText: { fontSize: 11.5, lineHeight: 20, color: COLORS.textSecondary, textAlign: "right" },
  payloadAmberBox: {
    backgroundColor: COLORS.amberBg,
    borderColor: COLORS.amberBorder,
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  payloadAmberText: { fontSize: 11.5, lineHeight: 20, color: COLORS.amberText, fontWeight: "700", textAlign: "right" },
});
