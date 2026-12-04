import { Ionicons } from "@expo/vector-icons";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useCallback, useEffect, useState } from "react";

import { ORDER_016_PROJECTION_FA } from "@shared/order-core";
import { toPersianDigits } from "@shared/installer-catalog";

import { AppTextField, ConnectionBanner, HonestNotice, PrimaryButton, SegmentedTabs, SkeletonList } from "./ui";
import { COLORS, RADII, SPACING } from "./theme";
import { apiGet, apiPost, connectionErrorMessage } from "./lib/api-client";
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
} from "./orders-shared";

/**
 * کارتابل سفارش‌های نصاب موبایل — بیلد ۰۱۵ (دستور مالک، گام ۵).
 *
 * سه نما در همین سکشن جابه‌جا می‌شوند:
 *  ۱) کارتابل با تب «در انتظار پذیرش / در جریان / تاریخی» — GET /api/installer/orders
 *  ۲) جزئیات سفارش — GET /api/installer/orders/[id]؛ آدرس و شماره تماس مشتری
 *     عمداً تا پرداخت امانی (بیلد 016) روی سرور قفل است و رشته قفل صادقانه
 *     می‌آید — اینجا بدون هیچ تغییری نمایش داده می‌شود.
 *  ۳) پذیرش/رد واقعی — POST accept/reject (پذیرش فقط با تأیید Alert).
 *
 * صادقانه رزرو شده (بیلد 016): قانون ۲ ساعته، پیشنهاد قیمت جایگزین و تقویم کاری —
 * بنر پروجکشن بالای کارتابل همین را شفاف اعلام می‌کند.
 */

type InboxTab = "awaiting" | "ongoing" | "history";

interface InboxData {
  awaiting: OrderCardData[];
  ongoing: OrderCardData[];
  history: OrderCardData[];
  myTrades: string[];
}

export function InstallerOrdersInbox() {
  const [detailId, setDetailId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  if (detailId) {
    return (
      <InstallerOrderDetail
        orderId={detailId}
        onBack={() => setDetailId(null)}
        onChanged={() => setRefreshKey((k) => k + 1)}
      />
    );
  }

  return <InstallerOrdersList refreshKey={refreshKey} onOpenDetail={setDetailId} />;
}

/* ─────────── ۱) کارتابل — سه تب ─────────── */

function InstallerOrdersList({
  refreshKey,
  onOpenDetail,
}: {
  refreshKey: number;
  onOpenDetail: (id: string) => void;
}) {
  const [tab, setTab] = useState<InboxTab>("awaiting");
  const [data, setData] = useState<InboxData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGet<{ ok: boolean; awaiting: OrderCardData[]; ongoing: OrderCardData[]; history: OrderCardData[]; myTrades: string[] }>(
        "/api/installer/orders",
      );
      setData({ awaiting: result.awaiting, ongoing: result.ongoing, history: result.history, myTrades: result.myTrades });
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const rows = data ? (tab === "awaiting" ? data.awaiting : tab === "ongoing" ? data.ongoing : data.history) : [];

  return (
    <View style={styles.sectionCard}>
      <View style={styles.headerRow}>
        <View style={styles.headerTitleRow}>
          <Ionicons name="clipboard-outline" size={16} color={COLORS.navy} />
          <Text style={styles.sectionTitle}>کارتابل درخواست‌های مشتری</Text>
        </View>
        {data && data.awaiting.length > 0 ? (
          <View style={styles.countBadge}>
            <Text style={styles.countBadgeText}>{toPersianDigits(data.awaiting.length)} در انتظار</Text>
          </View>
        ) : null}
      </View>

      {/* بنر پروجکشن صادقانه — رزرو بیلد 016 */}
      <View style={styles.projectionBox}>
        <Ionicons name="construct-outline" size={14} color={COLORS.amberText} />
        <Text style={styles.projectionText}>
          این کارتابل پایه است — {ORDER_016_PROJECTION_FA}
        </Text>
      </View>

      <SegmentedTabs
        options={[
          { id: "awaiting" as InboxTab, label: "در انتظار پذیرش" },
          { id: "ongoing" as InboxTab, label: "در جریان" },
          { id: "history" as InboxTab, label: "تاریخی" },
        ]}
        value={tab}
        onChange={setTab}
        accentColor={COLORS.tealDark}
      />

      {loading ? (
        <SkeletonList rows={3} />
      ) : error ? (
        <ConnectionBanner message={error} onRetry={() => void load()} busy={loading} />
      ) : rows.length === 0 ? (
        <View style={styles.emptyBox}>
          <Ionicons name={tab === "awaiting" ? "mail-open-outline" : tab === "ongoing" ? "sync-outline" : "archive-outline"} size={22} color={COLORS.textMuted} />
          <Text style={styles.emptyText}>
            {tab === "awaiting"
              ? "درخواستی در انتظار پذیرش شما نیست"
              : tab === "ongoing"
                ? "سفارش در جریانی ندارید"
                : "سفارش تاریخی وجود ندارد"}
          </Text>
          {tab === "awaiting" ? (
            <Text style={styles.emptyHint}>
              درخواست‌های عمومی شغل شما (شغل اصلی و فرعی) خودکار در همین کارتابل ظاهر می‌شود.
            </Text>
          ) : null}
        </View>
      ) : (
        <View style={styles.cardList}>
          {rows.map((order) => (
            <InstallerOrderCard key={order.id} order={order} onOpen={() => onOpenDetail(order.id)} />
          ))}
        </View>
      )}
    </View>
  );
}

function InstallerOrderCard({ order, onOpen }: { order: OrderCardData; onOpen: () => void }) {
  const amountText = order.estimatedAmount != null
    ? formatToman(order.estimatedAmount)
    : order.depositAmount != null
      ? `بیعانه بازدید: ${formatToman(order.depositAmount)}`
      : "مبلغ پس از قیمت‌دهی مشخص می‌شود";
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
      </View>
      <Text style={styles.orderCardTrade}>{order.tradeLabel}</Text>
      <Text style={styles.orderCardCustomer}>
        {order.customerName ? `👤 مشتری: ${order.customerName}` : "👤 مشتری ثبت نشده"}
      </Text>
      <Text style={styles.orderCardAmount}>{amountText}</Text>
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

/* ─────────── ۲) جزئیات سفارش نصاب + پذیرش/رد ─────────── */

function InstallerOrderDetail({
  orderId,
  onBack,
  onChanged,
}: {
  orderId: string;
  onBack: () => void;
  onChanged: () => void;
}) {
  const [order, setOrder] = useState<OrderDetailData | null>(null);
  const [canAccept, setCanAccept] = useState(false);
  const [canReject, setCanReject] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // پذیرش
  const [accepting, setAccepting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // رد با دلیل اختیاری
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [rejecting, setRejecting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGet<{ ok: boolean; order: OrderDetailData; canAccept: boolean; canReject: boolean }>(
        `/api/installer/orders/${orderId}`,
      );
      setOrder(result.order);
      setCanAccept(result.canAccept);
      setCanReject(result.canReject);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    void load();
  }, [load]);

  function confirmAccept() {
    Alert.alert("پذیرش سفارش", "این سفارش پذیرفته شود؟ پس از پذیرش، هماهنگی و پرداخت امانی در ادامه انجام می‌شود.", [
      { text: "انصراف", style: "cancel" },
      { text: "قبول سفارش", style: "default", onPress: () => void doAccept() },
    ]);
  }

  async function doAccept() {
    setAccepting(true);
    setActionError(null);
    try {
      await apiPost(`/api/installer/orders/${orderId}/accept`);
      Alert.alert("سفارش پذیرفته شد", "سفارش به بخش «در جریان» منتقل شد. پرداخت امانی و باز شدن آدرس مشتری در بیلد 016 فعال می‌شود.");
      await load();
      onChanged();
    } catch (err) {
      setActionError(connectionErrorMessage(err));
    } finally {
      setAccepting(false);
    }
  }

  function confirmReject() {
    Alert.alert("رد سفارش", "این سفارش رد شود؟ سفارش با وضعیت «لغو شده» برای مشتری ثبت می‌شود.", [
      { text: "انصراف", style: "cancel" },
      { text: "رد سفارش", style: "destructive", onPress: () => void doReject() },
    ]);
  }

  async function doReject() {
    setRejecting(true);
    setActionError(null);
    try {
      await apiPost(`/api/installer/orders/${orderId}/reject`, {
        reason: rejectReason.trim() || "رد توسط نصاب",
      });
      Alert.alert("سفارش رد شد", "این سفارش از کارتابل شما خارج شد.");
      setRejectOpen(false);
      await load();
      onChanged();
    } catch (err) {
      setActionError(connectionErrorMessage(err));
    } finally {
      setRejecting(false);
    }
  }

  return (
    <View style={styles.sectionCard}>
      <View style={styles.headerRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="بازگشت به کارتابل"
          onPress={onBack}
          hitSlop={8}
          style={({ pressed }) => [styles.backPill, pressed && { opacity: 0.85 }]}
        >
          <Ionicons name="arrow-forward" size={16} color={COLORS.navy} />
          <Text style={styles.backPillText}>کارتابل</Text>
        </Pressable>
        <Text style={styles.sectionTitle}>جزئیات سفارش</Text>
        <View style={{ width: 68 }} />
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
          </View>

          <View style={styles.infoGrid}>
            <InfoRow label="شغل" value={order.tradeLabel} />
            <InfoRow label="مشتری" value={order.customerName ?? "ثبت نشده"} />
            {/* 🔒 قفل صادقانه سرور — رشته قفل به‌صورت همان متن نمایش داده می‌شود */}
            <InfoRow label="🔒 آدرس" value={order.customerAddress ?? "—"} locked />
            <InfoRow label="🔒 شماره تماس" value={order.customerPhone ?? "—"} locked />
            <InfoRow label="تاریخ ثبت" value={formatJalaliDateTime(order.createdAt)} />
            {order.acceptedAt ? <InfoRow label="تاریخ پذیرش" value={formatJalaliDateTime(order.acceptedAt)} /> : null}
            {order.estimatedAmount != null ? <InfoRow label="مبلغ تخمینی" value={formatToman(order.estimatedAmount)} highlight /> : null}
            {order.depositAmount != null ? <InfoRow label="بیعانه بازدید" value={formatToman(order.depositAmount)} highlight /> : null}
          </View>

          <HonestNotice title="وضعیت پرداخت" body={order.paymentPendingNotice} />

          {order.payload ? (
            <View style={styles.blockBox}>
              <Text style={styles.blockTitle}>جزئیات درخواست مشتری</Text>
              <OrderPayloadDetails payload={order.payload} />
            </View>
          ) : null}

          <View style={styles.blockBox}>
            <Text style={styles.blockTitle}>تایم‌لاین وضعیت</Text>
            <OrderTimelineView events={order.timeline} />
          </View>

          {/* پذیرش/رد — فقط در وضعیت در انتظار پذیرش (کنترل سرور: canAccept/canReject) */}
          {canAccept || canReject ? (
            <View style={styles.actionBox}>
              {rejectOpen ? (
                <>
                  <AppTextField
                    label="دلیل رد (اختیاری)"
                    placeholder="مثلاً: در این بازه امکان مراجعه ندارم"
                    value={rejectReason}
                    onChangeText={setRejectReason}
                    multiline
                    style={styles.multiline}
                  />
                  <View style={styles.actionButtonsRow}>
                    <PrimaryButton
                      label={rejecting ? "در حال ارسال..." : "تأیید رد سفارش"}
                      color={COLORS.coral}
                      onPress={confirmReject}
                      disabled={rejecting}
                      style={styles.flexButton}
                    />
                    <PrimaryButton
                      label="انصراف"
                      color={COLORS.textMuted}
                      onPress={() => setRejectOpen(false)}
                      disabled={rejecting}
                      style={styles.flexButton}
                    />
                  </View>
                </>
              ) : (
                <View style={styles.actionButtonsRow}>
                  <PrimaryButton
                    label={accepting ? "در حال پذیرش..." : "قبول سفارش"}
                    color={COLORS.teal}
                    onPress={confirmAccept}
                    disabled={accepting || rejecting || !canAccept}
                    style={styles.flexButton}
                  />
                  <PrimaryButton
                    label="رد"
                    color={COLORS.coral}
                    onPress={() => setRejectOpen(true)}
                    disabled={accepting || rejecting || !canReject}
                    style={styles.flexButton}
                  />
                </View>
              )}
              {actionError ? <Text style={styles.errorText}>{actionError}</Text> : null}
              <Text style={styles.actionHint}>
                پس از پذیرش، پرداخت امانی و باز شدن آدرس و شماره تماس مشتری در بیلد 016 انجام می‌شود.
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function InfoRow({
  label,
  value,
  highlight = false,
  locked = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
  locked?: boolean;
}) {
  return (
    <View style={[styles.infoRow, locked && styles.infoRowLocked]}>
      <Text style={[styles.infoLabel, locked && styles.infoLabelLocked]}>{label}</Text>
      <Text style={[styles.infoValue, highlight && styles.infoValueHighlight, locked && styles.infoValueLocked]} numberOfLines={2}>
        {value}
      </Text>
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
  countBadge: {
    backgroundColor: COLORS.amberBg,
    borderColor: COLORS.amberBorder,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  countBadgeText: { fontSize: 10.5, fontWeight: "800", color: COLORS.amberText },
  projectionBox: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.sm,
    backgroundColor: COLORS.amberBg,
    borderColor: COLORS.amberBorder,
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  projectionText: { flex: 1, fontSize: 11, lineHeight: 18, fontWeight: "700", color: COLORS.amberText, textAlign: "right" },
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
  orderCardCustomer: { fontSize: 11.5, color: COLORS.textSecondary, textAlign: "right" },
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
  infoRowLocked: { backgroundColor: COLORS.amberBg },
  infoLabel: { fontSize: 11, fontWeight: "700", color: COLORS.textMuted },
  infoLabelLocked: { color: COLORS.amberText, fontWeight: "800" },
  infoValue: { flex: 1, fontSize: 12.5, fontWeight: "900", color: COLORS.navy, textAlign: "left" },
  infoValueHighlight: { color: COLORS.tealDark },
  infoValueLocked: { color: COLORS.amberText, fontSize: 11, textAlign: "right" },
  blockBox: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  blockTitle: { fontSize: 12.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },

  actionBox: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.md,
    gap: SPACING.sm,
  },
  actionButtonsRow: { flexDirection: "row-reverse", gap: SPACING.sm },
  flexButton: { flex: 1 },
  actionHint: { fontSize: 10.5, lineHeight: 17, color: COLORS.textMuted, textAlign: "right" },
  errorText: { fontSize: 11.5, fontWeight: "800", color: COLORS.danger, textAlign: "right" },
  multiline: { minHeight: 80 },
});
