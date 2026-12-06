import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { Linking, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useEffect, useRef, useState } from "react";

import {
  ESCROW_TRANSPARENCY_FA,
  ORDER_ESCROW_STATUS_FA,
  PAYMENT_KIND_FA,
  PAYMENT_STATUS_FA,
  type OrderEscrowStatus,
  type PaymentIntentKind,
  type PaymentIntentStatus,
} from "@shared/order-core";
import { toPersianDigits } from "@shared/installer-catalog";

import { apiPost, connectionErrorMessage } from "./lib/api-client";
import { emitPushReask } from "./push-onboarding";
import { compressImageTo200KB } from "./image-compressor";
import { formatToman } from "./orders-shared";
import { COLORS, RADII, SPACING } from "./theme";
import { PrimaryButton } from "./ui";

/**
 * بلوک‌های مشترک پرداخت امانی موبایل — بیلد 017 (دستور مالک، بخش ۴).
 *
 *  - EscrowStatusChip: بِج وضعیت امانی با رنگ تم (بدون آبی/ایندگو) —
 *    HELD کهربایی، RELEASED سبز، REFUNDED گلبهی، NONE خاکستری.
 *  - SandboxPaymentModal: درگاه پرداخت شبیه‌سازی بومی — وقتی redirectUrl
 *    مطلق (http...) است کاربر به درگاه واقعی فرستاده می‌شود؛ در غیر این صورت
 *    (سندباکس) مودال بومی با دو دکمه «پرداخت موفق/ناموفق» باز می‌شود و هر دو
 *    با POST /api/payments/callback نتیجه را به سرور می‌رسانند (بدون authority —
 *    سرور از مقدار ذخیره‌شده استفاده می‌کند).
 *  - مدل‌های داده پاسخ‌های بیلد 017 (رسیدها، فاکتور متمم، اعتراض، حساب امانی).
 *
 * هیچ داده نمایشی جعلی وجود ندارد؛ خطاهای سرور عیناً (verbatim) نشان داده می‌شوند.
 */

/* ─────────── مدل‌های داده بیلد 017 ─────────── */

/** بخش امانی جزئیات سفارش — escrowExtras در GET .../orders/[id] */
export interface EscrowExtrasData {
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
}

/** رسید پرداخت — payments در GET /api/customer/orders/[id] و GET /api/customer/wallet */
export interface PaymentReceiptData {
  id: string;
  orderNumber?: string;
  amount: number;
  kind: PaymentIntentKind;
  status: PaymentIntentStatus;
  gateway: string;
  refId: string | null;
  cardMask: string | null;
  createdAt: string;
  capturedAt: string | null;
}

/** فاکتور متمم نصاب */
export interface SupplementaryInvoiceData {
  id: string;
  amount: number;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | string;
  createdAt: string;
  decidedAt: string | null;
}

/** اعتراض مشتری */
export interface ObjectionData {
  id: string;
  reason: string;
  status: "OPEN" | "RESOLVED" | string;
  createdAt: string;
}

/** حساب امانی سفارش */
export interface EscrowHoldData {
  id?: string;
  amountCaptured: number;
  status: string;
  platformShareAmount: number;
  shopShareAmount: number;
  installerShareAmount: number;
}

/** پیش‌نمایش شفاف لغو — GET /api/orders/[id]/cancel-preview */
export interface CancelPreviewData {
  canCancel: boolean;
  escrowStatus: OrderEscrowStatus;
  refundToCustomer: number;
  platformShare: number;
  installerShare: number;
  amountCaptured: number;
  settlement: "NONE" | "FULL_REFUND" | "PARTIALLY_FORFEITED";
  message: string;
}

/** نیت پرداخت — پاسخ POST /api/payments/intents و POST .../supplementary-invoices/[id]/decide */
export interface PaymentIntentData {
  id: string;
  amount: number;
  kind?: PaymentIntentKind;
  kindLabel?: string;
  status?: PaymentIntentStatus;
  redirectUrl: string;
}

/** پیش‌نویس عکس فشرده‌شده — الگوی موجود ویزارد سفارش */
export interface PhotoDraft {
  dataUrl: string;
  compressedKb: number;
}

/* ─────────── رنگ‌های وضعیت امانی — بدون آبی/ایندگو ─────────── */

export const ESCROW_STATUS_COLORS: Record<OrderEscrowStatus, { bg: string; color: string; border: string }> = {
  NONE: { bg: "#f8fafc", color: "#64748b", border: "#e2e8f0" },
  HELD: { bg: "#fffbeb", color: "#b45309", border: "#fcd34d" },
  RELEASED: { bg: "#ecfdf5", color: "#047857", border: "#a7f3d0" },
  REFUNDED: { bg: "#fef2f2", color: "#b91c1c", border: "#fecaca" },
};

/** برچسب فارسی وضعیت امانی — با ایموجی مالک‌پسند */
export function escrowStatusLabel(status: OrderEscrowStatus | string | null | undefined): string {
  const key = (status ?? "NONE") as OrderEscrowStatus;
  if (key === "HELD") return "🔒 در حساب امانی";
  if (key === "RELEASED") return "💰 تسویه‌شده";
  if (key === "REFUNDED") return "↩️ بازگشتی";
  return ORDER_ESCROW_STATUS_FA.NONE;
}

/** بِج وضعیت امانی کارت سفارش — برای NONE رندر نمی‌شود */
export function EscrowStatusChip({ status }: { status?: OrderEscrowStatus | string | null }) {
  const key = (status ?? "NONE") as OrderEscrowStatus;
  if (key === "NONE") return null;
  const colors = ESCROW_STATUS_COLORS[key] ?? ESCROW_STATUS_COLORS.NONE;
  return (
    <View style={[escrowStyles.escrowChip, { backgroundColor: colors.bg, borderColor: colors.border }]}>
      <Text style={[escrowStyles.escrowChipText, { color: colors.color }]}>{escrowStatusLabel(key)}</Text>
    </View>
  );
}

/** بِج وضعیت پرداخت — رسیدها */
export function PaymentStatusChip({ status }: { status: PaymentIntentStatus | string }) {
  const key = (status ?? "INITIATED") as PaymentIntentStatus;
  const colors =
    key === "CAPTURED"
      ? { bg: "#ecfdf5", color: "#047857", border: "#a7f3d0" }
      : key === "AUTHORIZED"
        ? { bg: "#f3e8ff", color: "#7c3aed", border: "#e9d5ff" }
        : key === "REFUNDED" || key === "FAILED"
          ? { bg: "#fef2f2", color: "#b91c1c", border: "#fecaca" }
          : { bg: "#f8fafc", color: "#64748b", border: "#e2e8f0" };
  return (
    <View style={[escrowStyles.escrowChip, { backgroundColor: colors.bg, borderColor: colors.border }]}>
      <Text style={[escrowStyles.escrowChipText, { color: colors.color }]}>
        {PAYMENT_STATUS_FA[key] ?? key}
      </Text>
    </View>
  );
}

/** برچسب فارسی نوع پرداخت */
export function paymentKindLabel(kind: PaymentIntentKind | string | null | undefined): string {
  const key = (kind ?? "FINAL_SETTLEMENT") as PaymentIntentKind;
  return PAYMENT_KIND_FA[key] ?? String(kind ?? "—");
}

/** بِج وضعیت فاکتور متمم */
export function SupplementaryInvoiceStatusChip({ status }: { status: string }) {
  const colors =
    status === "PENDING"
      ? { bg: "#fffbeb", color: "#b45309", border: "#fcd34d" }
      : status === "APPROVED"
        ? { bg: "#ecfdf5", color: "#047857", border: "#a7f3d0" }
        : status === "REJECTED"
          ? { bg: "#fef2f2", color: "#b91c1c", border: "#fecaca" }
          : { bg: "#f8fafc", color: "#64748b", border: "#e2e8f0" };
  const label = status === "PENDING" ? "در انتظار پاسخ مشتری" : status === "APPROVED" ? "تأیید و پرداخت شد" : status === "REJECTED" ? "رد شد" : status;
  return (
    <View style={[escrowStyles.escrowChip, { backgroundColor: colors.bg, borderColor: colors.border }]}>
      <Text style={[escrowStyles.escrowChipText, { color: colors.color }]}>{label}</Text>
    </View>
  );
}

/* ─────────── انتخاب و فشرده‌سازی عکس سفارش (الگوی ویزارد) ─────────── */

/**
 * انتخاب عکس از گالری + فشرده‌سازی تضمینی ≤۲۰۰KB — همان الگوی ویزارد سفارش.
 * خروجی dataURL آماده ارسال به POST /api/orders/[id]/photos/*.
 */
export async function pickCompressedPhoto(): Promise<PhotoDraft | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new Error("اجازه دسترسی به گالری داده نشد — از تنظیمات سیستم اجازه دهید.");
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ImagePicker.MediaTypeOptions.Images,
    quality: 0.6,
  });
  if (result.canceled || result.assets.length === 0) return null;
  const compressed = await compressImageTo200KB(result.assets[0].uri);
  return { dataUrl: compressed.dataUrl, compressedKb: compressed.compressedKb };
}

/* ─────────── درگاه پرداخت شبیه‌سازی بومی (سندباکس) ─────────── */

export interface SandboxPaymentModalProps {
  /** نیت پرداخت از POST /api/payments/intents یا decide فاکتور متمم */
  intent: PaymentIntentData;
  /** شماره سفارش برای نمایش در رسید */
  orderNumber?: string | null;
  /** جمله اضافه شفافیت (مثلاً باز شدن آدرس برای بیعانه بازدید حضوری) */
  extraTransparency?: string | null;
  /** بستن بدون پرداخت موفق */
  onClosed: () => void;
  /** پس از پرداخت موفق (رسید دیده شد و بسته شد) — صفحه باید رفرش شود */
  onPaid: (result: { refId: string | null; cardMask: string | null }) => void;
}

type GatewayStage = "gateway" | "receipt";

/**
 * مودال درگاه پرداخت — بیلد 017 بخش ۴.۲ (نسخه بومی موبایل).
 *  - redirectUrl مطلق → انتقال به درگاه واقعی با Linking و بستن مودال.
 *  - سندباکس → دو دکمه موفق/ناموفق؛ هر دو POST /api/payments/callback با
 *    { intentId, success } (بدون authority — سرور مقدار ذخیره‌شده را می‌خواند).
 *  - موفق → رسید درون مودال: refId، cardMask (در صورت وجود)، پیام باز شدن تماس.
 *  - ناموفق → پیام خطای سرور عیناً.
 */
export function SandboxPaymentModal({ intent, orderNumber, extraTransparency, onClosed, onPaid }: SandboxPaymentModalProps) {
  const [stage, setStage] = useState<GatewayStage>("gateway");
  const [busy, setBusy] = useState(false);
  const [failMessage, setFailMessage] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ refId: string | null; cardMask: string | null } | null>(null);
  const openedExternal = useRef(false);

  const isAbsoluteUrl = /^https?:\/\//i.test(intent.redirectUrl ?? "");

  /* درگاه واقعی — انتقال به مرورگر/اپ بانک */
  useEffect(() => {
    if (!isAbsoluteUrl || openedExternal.current) return;
    openedExternal.current = true;
    void Linking.openURL(intent.redirectUrl).catch(() => {
      setFailMessage("باز کردن درگاه پرداخت ناموفق بود — دوباره تلاش کنید.");
    });
    onClosed();
  }, [isAbsoluteUrl, intent.redirectUrl, onClosed]);

  async function sendCallback(success: boolean) {
    setBusy(true);
    setFailMessage(null);
    try {
      const result = await apiPost<{
        ok: boolean;
        status?: string;
        refId?: string | null;
        cardMask?: string | null;
        error?: string;
      }>("/api/payments/callback", { intentId: intent.id, success });
      setReceipt({ refId: result.refId ?? null, cardMask: result.cardMask ?? null });
      setStage("receipt");
      /* بیلد 028 (S9) — پس از اولین پرداخت موفق، یک بار دیگر اجازهٔ اعلان پرسیده می‌شود */
      emitPushReask();
    } catch (err) {
      // پیام خطای سرور عیناً — هیچ بازنویسی‌ای انجام نمی‌شود
      setFailMessage(connectionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  /* درگاه مطلق — خود مودال رندر نمی‌شود (بسته شده است) */
  if (isAbsoluteUrl) return null;

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClosed}>
      <View style={escrowStyles.modalBackdrop}>
        <View style={escrowStyles.modalCard}>
          {stage === "gateway" ? (
            <>
              <View style={escrowStyles.modalHeaderRow}>
                <Ionicons name="lock-closed" size={18} color={COLORS.tealDark} />
                <Text style={escrowStyles.modalTitle}>درگاه پرداخت — نیروکار (محیط آزمایشی)</Text>
              </View>

              <View style={escrowStyles.amountBox}>
                <Text style={escrowStyles.amountLabel}>{intent.kindLabel ?? paymentKindLabel(intent.kind)}</Text>
                <Text style={escrowStyles.amountValue}>{formatToman(intent.amount)}</Text>
                {orderNumber ? <Text style={escrowStyles.amountMeta}>شماره سفارش: {orderNumber}</Text> : null}
              </View>

              <View style={escrowStyles.transparencyBox}>
                <Text style={escrowStyles.transparencyText}>{ESCROW_TRANSPARENCY_FA}</Text>
                {extraTransparency ? <Text style={escrowStyles.transparencyText}>{extraTransparency}</Text> : null}
                <Text style={escrowStyles.sandboxNote}>
                  ⚙️ این درگاه، شبیه‌ساز محیط آزمایشی است — هیچ پول واقعی جابه‌جا نمی‌شود. با اتصال درگاه بانکی واقعی، همین صفحه به درگاه بانک منتقل می‌شود.
                </Text>
              </View>

              {failMessage ? (
                <View style={escrowStyles.failBox}>
                  <Text style={escrowStyles.failText}>❌ {failMessage}</Text>
                </View>
              ) : null}

              <PrimaryButton
                label={busy ? "در حال ثبت پرداخت..." : "✅ پرداخت موفق"}
                color="#047857"
                onPress={() => void sendCallback(true)}
                disabled={busy}
              />
              <PrimaryButton
                label="❌ پرداخت ناموفق"
                color={COLORS.coral}
                onPress={() => void sendCallback(false)}
                disabled={busy}
              />
              <PrimaryButton
                label="انصراف از پرداخت"
                color={COLORS.textMuted}
                onPress={onClosed}
                disabled={busy}
              />
            </>
          ) : (
            <>
              <View style={escrowStyles.receiptHead}>
                <Ionicons name="checkmark-circle" size={44} color="#047857" />
                <Text style={escrowStyles.receiptTitle}>پرداخت موفق</Text>
              </View>

              <View style={escrowStyles.receiptBox}>
                <View style={escrowStyles.receiptRow}>
                  <Text style={escrowStyles.receiptLabel}>مبلغ</Text>
                  <Text style={escrowStyles.receiptValue}>{formatToman(intent.amount)}</Text>
                </View>
                {receipt?.refId ? (
                  <View style={escrowStyles.receiptRow}>
                    <Text style={escrowStyles.receiptLabel}>شماره پیگیری</Text>
                    <Text style={[escrowStyles.receiptValue, escrowStyles.receiptLtr]}>{receipt.refId}</Text>
                  </View>
                ) : null}
                {receipt?.cardMask ? (
                  <View style={escrowStyles.receiptRow}>
                    <Text style={escrowStyles.receiptLabel}>کارت</Text>
                    <Text style={[escrowStyles.receiptValue, escrowStyles.receiptLtr]}>{receipt.cardMask}</Text>
                  </View>
                ) : null}
                {orderNumber ? (
                  <View style={escrowStyles.receiptRow}>
                    <Text style={escrowStyles.receiptLabel}>سفارش</Text>
                    <Text style={escrowStyles.receiptValue}>{orderNumber}</Text>
                  </View>
                ) : null}
              </View>

              <View style={escrowStyles.successBox}>
                <Text style={escrowStyles.successText}>✅ پرداخت امانی انجام شد — آدرس و شماره تماس باز شد</Text>
                <Text style={escrowStyles.sandboxNote}>
                  رسید کامل (با ماسک کارت) در بخش «🧾 رسیدهای پرداخت» جزئیات سفارش ثبت شد.
                </Text>
              </View>

              <PrimaryButton
                label="بستن"
                color={COLORS.teal}
                onPress={() => onPaid({ refId: receipt?.refId ?? null, cardMask: receipt?.cardMask ?? null })}
              />
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

/* ─────────── استایل‌ها ─────────── */

export const escrowStyles = StyleSheet.create({
  escrowChip: {
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  escrowChipText: { fontSize: 10.5, fontWeight: "800" },

  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.55)",
    justifyContent: "flex-end",
  },
  modalCard: {
    backgroundColor: COLORS.white,
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    padding: SPACING.lg,
    gap: SPACING.sm + 2,
  },
  modalHeaderRow: { flexDirection: "row-reverse", alignItems: "center", gap: SPACING.sm },
  modalTitle: { flex: 1, fontSize: 14, fontWeight: "900", color: COLORS.navy, textAlign: "right" },

  amountBox: {
    backgroundColor: COLORS.tealLight,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 4,
    alignItems: "center",
  },
  amountLabel: { fontSize: 11.5, fontWeight: "800", color: COLORS.tealDark, textAlign: "center" },
  amountValue: { fontSize: 17, fontWeight: "900", color: COLORS.navy, textAlign: "center" },
  amountMeta: { fontSize: 11, color: COLORS.textSecondary, textAlign: "center" },

  transparencyBox: {
    backgroundColor: COLORS.amberBg,
    borderColor: COLORS.amberBorder,
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 6,
  },
  transparencyText: { fontSize: 11.5, lineHeight: 20, fontWeight: "700", color: COLORS.amberText, textAlign: "right" },
  sandboxNote: { fontSize: 10.5, lineHeight: 18, color: COLORS.textSecondary, textAlign: "right" },

  failBox: {
    backgroundColor: "#fef2f2",
    borderColor: "#fecaca",
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  failText: { fontSize: 12, lineHeight: 20, fontWeight: "800", color: COLORS.danger, textAlign: "right" },

  receiptHead: { alignItems: "center", gap: 6, paddingVertical: 4 },
  receiptTitle: { fontSize: 15, fontWeight: "900", color: "#047857" },
  receiptBox: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 6,
  },
  receiptRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  receiptLabel: { fontSize: 11.5, fontWeight: "700", color: COLORS.textSecondary },
  receiptValue: { flex: 1, fontSize: 12.5, fontWeight: "900", color: COLORS.navy, textAlign: "left" },
  receiptLtr: { writingDirection: "ltr", fontVariant: ["tabular-nums"] },
  successBox: {
    backgroundColor: "#ecfdf5",
    borderColor: "#a7f3d0",
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  successText: { fontSize: 12, lineHeight: 20, fontWeight: "800", color: "#047857", textAlign: "center" },

  /* گالری عکس قبل/بعد */
  photoRowGrid: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  photoThumbBox: {
    width: "31%",
    aspectRatio: 1,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.slateLight,
  },
  photoThumbFull: { width: "100%", height: "100%", borderRadius: RADII.md },
  photoDraftKb: { fontSize: 9, fontWeight: "700", color: "#047857", textAlign: "center" },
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

  /* کارت تماس */
  contactCard: {
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  contactCardLocked: { backgroundColor: COLORS.amberBg, borderColor: COLORS.amberBorder },
  contactCardUnlocked: { backgroundColor: "#ecfdf5", borderColor: "#a7f3d0" },
  contactTitle: { fontSize: 12.5, fontWeight: "900", textAlign: "right" },
  contactTitleLocked: { color: COLORS.amberText },
  contactTitleUnlocked: { color: "#047857" },
  contactBody: { fontSize: 12, lineHeight: 20, fontWeight: "800", color: COLORS.navy, textAlign: "right" },
  contactValueLtr: { writingDirection: "ltr", fontVariant: ["tabular-nums"], alignSelf: "flex-end" },
  contactActionsRow: { flexDirection: "row-reverse", gap: SPACING.sm },
  contactActionButton: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 4,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  contactActionButtonText: { fontSize: 11.5, fontWeight: "900", color: "#ffffff" },
  contactCopyNote: { fontSize: 10.5, color: "#047857", textAlign: "right" },

  /* شمارش معکوس تأیید */
  approvalBox: {
    borderWidth: 1,
    borderColor: "#fde047",
    backgroundColor: "#fefce8",
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  approvalTitle: { fontSize: 12.5, fontWeight: "900", color: COLORS.amberText, textAlign: "right" },
  approvalCountdown: {
    fontSize: 15,
    fontWeight: "900",
    color: "#b45309",
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  approvalHint: { fontSize: 11, lineHeight: 19, color: COLORS.amberText, textAlign: "right" },

  /* نوار شفافیت حساب امانی */
  holdSummaryBox: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.amberBg,
    borderColor: COLORS.amberBorder,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    gap: SPACING.sm,
  },
  holdSummaryText: { fontSize: 11.5, lineHeight: 19, fontWeight: "800", color: COLORS.amberText, textAlign: "right" },
});

/** دکمه کوچک اکشن تماس/مسیریابی/کپی — مشترک کارت تماس مشتری و نصاب */
export function ContactActionButton({
  icon,
  label,
  color,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  color: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      android_ripple={{ color: "rgba(255,255,255,0.2)" }}
      style={({ pressed }) => [escrowStyles.contactActionButton, { backgroundColor: color }, pressed && { opacity: 0.9 }]}
    >
      <Ionicons name={icon} size={13} color="#ffffff" />
      <Text style={escrowStyles.contactActionButtonText}>{label}</Text>
    </Pressable>
  );
}

/** برچسب شمارش عکس‌ها — «۳ از حداقل ۲» با ارقام فارسی */
export function photoCountText(current: number, min: number): string {
  return `${toPersianDigits(current)} از حداقل ${toPersianDigits(min)} عکس`;
}
