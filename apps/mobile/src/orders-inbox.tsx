import { Ionicons } from "@expo/vector-icons";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useCallback, useEffect, useState } from "react";

import { NO_SLOT_WARNING_FA, ORDER_016_PROJECTION_FA, ORDER_PRIORITY_FA } from "@shared/order-core";
import { toPersianDigits } from "@shared/installer-catalog";
import { checkContactInfo } from "@shared/contact-guard";

import { AppTextField, ConnectionBanner, HonestNotice, PrimaryButton, SegmentedTabs, SkeletonList } from "./ui";
import { COLORS, RADII, SPACING } from "./theme";
import { apiDelete, apiGet, apiPatch, apiPost, connectionErrorMessage } from "./lib/api-client";
import {
  OrderBnplChip,
  OrderMethodChip,
  OrderNumberText,
  OrderPayloadDetails,
  OrderPriorityChip,
  OrderStatusChip,
  OrderTimelineView,
  ProposalStatusChip,
  SlotStatusChip,
  formatJalaliDateTime,
  formatToman,
  slotLabelFa,
  type AvailabilitySlotData,
  type InstallerAwaitingOrderData,
  type InstallerAvailabilityData,
  type InstallerOrderDetailData,
  type OrderCardData,
} from "./orders-shared";

/**
 * کارتابل سفارش‌های نصاب موبایل — بیلد ۰۱۶ (دستور مالک، گام ۶).
 *
 *  ۱) کارتابل با تب «در انتظار پذیرش / در جریان / تاریخی» + فیلترهای
 *     «همه / مخصوص فروشگاه من / با نمونه‌کار فوری» + Badge قانون ۲ ساعته؛
 *  ۲) سفارش بازدید تصویری → «📝 ارسال پیشنهاد قیمت» (مبلغ + مدت + شیفت الزامی +
 *     پیام معرفی با فیلتر شماره/آیدی) و «پس گرفتن پیشنهاد» تا انتخاب مشتری؛
 *  ۳) سفارش ماشین‌حساب/حضوری → قبول مستقیم با انتخاب شیفت آزاد الزامی؛
 *  ۴) جزئیات سفارش — قفل آدرس/شماره تا پرداخت امانی (بیلد 017) روی سرور.
 */

type InboxTab = "awaiting" | "ongoing" | "history";
type CartableFilter = "all" | "shop" | "photo";

interface InboxData {
  awaiting: InstallerAwaitingOrderData[];
  ongoing: OrderCardData[];
  history: OrderCardData[];
  myTrades: string[];
  myShop: { shopName: string; shopUserId: string } | null;
  filter: CartableFilter;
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

/* ─────────── ۱) کارتابل — سه تب + فیلترها ─────────── */

function InstallerOrdersList({
  refreshKey,
  onOpenDetail,
}: {
  refreshKey: number;
  onOpenDetail: (id: string) => void;
}) {
  const [tab, setTab] = useState<InboxTab>("awaiting");
  const [filter, setFilter] = useState<CartableFilter>("all");
  const [data, setData] = useState<InboxData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const query = filter !== "all" ? `?filter=${filter}` : "";
      const result = await apiGet<InboxData & { ok: boolean }>(`/api/installer/orders${query}`);
      setData(result);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const rows: InstallerAwaitingOrderData[] = data
    ? ((tab === "awaiting" ? data.awaiting : tab === "ongoing" ? data.ongoing : data.history) as InstallerAwaitingOrderData[])
    : [];

  const FILTERS: readonly { key: CartableFilter; label: string }[] = [
    { key: "all", label: "همه سفارش‌ها" },
    { key: "shop", label: "مخصوص فروشگاه من" },
    { key: "photo", label: "با نمونه‌کار فوری" },
  ];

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

      {/* یادداشت صادقانه — پرداخت امانی بیلد 017 */}
      <View style={styles.projectionBox}>
        <Ionicons name="construct-outline" size={14} color={COLORS.amberText} />
        <Text style={styles.projectionText}>
          قانون ۲ ساعته، پیشنهاد قیمت و تقویم ظرفیت فعال شد — {ORDER_016_PROJECTION_FA}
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

      {tab === "awaiting" ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {FILTERS.map((item) => {
            const active = filter === item.key;
            return (
              <Pressable
                key={item.key}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setFilter(item.key)}
                style={[styles.filterPill, active && styles.filterPillActive]}
              >
                <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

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
              درخواست‌های اختصاصی شما و سفارش‌های عمومی شغل شما با «قانون ۲ ساعته اولویت فروشگاه» اینجا ظاهر می‌شود.
            </Text>
          ) : null}
        </View>
      ) : (
        <View style={styles.cardList}>
          {rows.map((order) => (
            <InstallerOrderCard
              key={order.id}
              order={order}
              showAwaitingExtras={tab === "awaiting"}
              onOpen={() => onOpenDetail(order.id)}
            />
          ))}
        </View>
      )}
    </View>
  );

  async function handleWithdraw(order: InstallerAwaitingOrderData) {
    if (!order.myProposal) return;
    Alert.alert("پس گرفتن پیشنهاد", "پیشنهاد قیمت شما پس گرفته شود؟ شیفت رزروشده آزاد می‌شود.", [
      { text: "انصراف", style: "cancel" },
      {
        text: "پس گرفتن",
        style: "destructive",
        onPress: () => {
          void (async () => {
            try {
              await apiPost(`/api/proposals/${order.myProposal!.id}/withdraw`);
              Alert.alert("پیشنهاد پس گرفته شد", "می‌توانید پیشنهاد جدیدی با شیفت آزاد ثبت کنید.");
              await load();
            } catch (err) {
              Alert.alert("خطا", connectionErrorMessage(err));
            }
          })();
        },
      },
    ]);
  }
}

/* ─────────── کارت سفارش کارتابل ─────────── */

function InstallerOrderCard({
  order,
  showAwaitingExtras,
  onOpen,
}: {
  order: InstallerAwaitingOrderData;
  showAwaitingExtras: boolean;
  onOpen: () => void;
}) {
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
        {showAwaitingExtras ? (
          <OrderPriorityChip status={order.priorityStatus} timeLeft={order.priorityTimeLeft} />
        ) : null}
      </View>
      <Text style={styles.orderCardTrade}>{order.tradeLabel}</Text>
      <Text style={styles.orderCardCustomer}>
        {order.customerName ? `👤 مشتری: ${order.customerName}` : "👤 مشتری ثبت نشده"}
        {order.referredShopName ? ` — 🏪 ${order.referredShopName}` : ""}
      </Text>
      <Text style={styles.orderCardAmount}>{amountText}</Text>
      {order.scheduledSlotLabel ? <Text style={styles.slotLine}>📅 شیفت رزروشده: {order.scheduledSlotLabel}</Text> : null}
      {showAwaitingExtras && order.pendingProposalCount > 0 ? (
        <Text style={styles.slotLine}>📬 {toPersianDigits(order.pendingProposalCount)} پیشنهاد فعال</Text>
      ) : null}
      {showAwaitingExtras && order.myProposal ? (
        <View style={styles.myProposalBox}>
          <Text style={styles.myProposalText}>پیشنهاد شما: {formatToman(order.myProposal.amount)}</Text>
        </View>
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

/* ─────────── جزئیات سفارش نصاب + پذیرش/رد/پیشنهاد ─────────── */

function InstallerOrderDetail({
  orderId,
  onBack,
  onChanged,
}: {
  orderId: string;
  onBack: () => void;
  onChanged: () => void;
}) {
  const [order, setOrder] = useState<InstallerOrderDetailData | null>(null);
  const [canAccept, setCanAccept] = useState(false);
  const [canReject, setCanReject] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  /* پذیرش با شیفت */
  const [accepting, setAccepting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [slotPickerOpen, setSlotPickerOpen] = useState(false);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);

  /* رد با دلیل اختیاری */
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [rejecting, setRejecting] = useState(false);

  /* پیشنهاد قیمت */
  const [proposalOpen, setProposalOpen] = useState(false);
  const [proposalAmount, setProposalAmount] = useState("");
  const [proposalHours, setProposalHours] = useState("");
  const [proposalSlotId, setProposalSlotId] = useState<string | null>(null);
  const [proposalMessage, setProposalMessage] = useState("");
  const [proposalBusy, setProposalBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGet<InstallerOrderDetailData & { ok: boolean; canAccept: boolean; canReject: boolean }>(
        `/api/installer/orders/${orderId}`,
      );
      setOrder(result);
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

  /* ── پذیرش با شیفت ── */
  function confirmAccept() {
    if (!order) return;
    const freeSlots = order.freeSlots.filter((slot) => slot.status === "AVAILABLE");
    if (freeSlots.length === 0) {
      Alert.alert("شیفت آزاد ندارید", NO_SLOT_WARNING_FA);
      return;
    }
    setSelectedSlotId(null);
    setSlotPickerOpen(true);
  }

  async function doAccept(slotId: string) {
    if (!order) return;
    setAccepting(true);
    setActionError(null);
    try {
      await apiPost(`/api/installer/orders/${orderId}/accept`, { slotId });
      Alert.alert("سفارش پذیرفته شد", "سفارش به بخش «در جریان» منتقل شد و شیفت انتخابی رزرو شد. پرداخت امانی در بیلد 017 فعال می‌شود.");
      setSlotPickerOpen(false);
      await load();
      onChanged();
    } catch (err) {
      setActionError(connectionErrorMessage(err));
    } finally {
      setAccepting(false);
    }
  }

  /* ── پیشنهاد قیمت ── */
  function openProposalForm() {
    setProposalAmount("");
    setProposalHours("");
    setProposalSlotId(null);
    setProposalMessage("");
    setProposalOpen(true);
  }

  async function submitProposal() {
    if (!order) return;
    const amount = Number(proposalAmount.replace(/[^\d]/g, ""));
    if (!Number.isFinite(amount) || amount <= 0) {
      Alert.alert("خطا", "مبلغ پیشنهاد را به تومان وارد کنید.");
      return;
    }
    if (!proposalSlotId) {
      Alert.alert("خطا", "انتخاب شیفت آزاد برای ارسال پیشنهاد الزامی است.");
      return;
    }
    const guard = checkContactInfo(proposalMessage);
    if (!guard.ok) {
      Alert.alert("پیام معرفی نامعتبر", guard.message);
      return;
    }
    setProposalBusy(true);
    try {
      const hours = Number(proposalHours.replace(/[^\d]/g, ""));
      await apiPost(`/api/installer/orders/${orderId}/proposal`, {
        amount,
        estimatedDurationMinutes: Number.isFinite(hours) && hours > 0 ? Math.round(hours * 60) : undefined,
        slotId: proposalSlotId,
        introMessage: proposalMessage.trim() || undefined,
      });
      Alert.alert("پیشنهاد ثبت شد", "تا انتخاب مشتری می‌توانید پیشنهاد را پس بگیرید.");
      setProposalOpen(false);
      await load();
      onChanged();
    } catch (err) {
      Alert.alert("خطا", connectionErrorMessage(err));
    } finally {
      setProposalBusy(false);
    }
  }

  async function withdrawProposal() {
    if (!order?.myProposal) return;
    Alert.alert("پس گرفتن پیشنهاد", "پیشنهاد شما پس گرفته شود؟ شیفت رزروشده آزاد می‌شود.", [
      { text: "انصراف", style: "cancel" },
      {
        text: "پس گرفتن",
        style: "destructive",
        onPress: () => {
          void (async () => {
            try {
              await apiPost(`/api/proposals/${order.myProposal!.id}/withdraw`);
              await load();
              onChanged();
            } catch (err) {
              Alert.alert("خطا", connectionErrorMessage(err));
            }
          })();
        },
      },
    ]);
  }

  /* ── رد ── */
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

  const freeSlots = order?.freeSlots.filter((slot) => slot.status === "AVAILABLE") ?? [];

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
            <OrderPriorityChip status={order.priorityStatus} timeLeft={order.priorityTimeLeft} />
          </View>

          <View style={styles.infoGrid}>
            <InfoRow label="شغل" value={order.tradeLabel} />
            <InfoRow label="مشتری" value={order.customerName ?? "ثبت نشده"} />
            {order.referredShopName ? <InfoRow label="🏪 فروشگاه معرف" value={order.referredShopName} /> : null}
            {/* 🔒 قفل صادقانه سرور — رشته قفل به‌صورت همان متن نمایش داده می‌شود */}
            <InfoRow label="🔒 آدرس" value={order.customerAddress ?? "—"} locked />
            <InfoRow label="🔒 شماره تماس" value={order.customerPhone ?? "—"} locked />
            <InfoRow label="تاریخ ثبت" value={formatJalaliDateTime(order.createdAt)} />
            {order.acceptedAt ? <InfoRow label="تاریخ پذیرش" value={formatJalaliDateTime(order.acceptedAt)} /> : null}
            {order.estimatedAmount != null ? <InfoRow label="مبلغ تخمینی" value={formatToman(order.estimatedAmount)} highlight /> : null}
            {order.depositAmount != null ? <InfoRow label="بیعانه بازدید" value={formatToman(order.depositAmount)} highlight /> : null}
            {order.scheduledSlotLabel ? <InfoRow label="📅 شیفت رزروشده" value={order.scheduledSlotLabel} /> : null}
            <InfoRow
              label="📬 پیشنهادهای فعال"
              value={`${toPersianDigits(order.pendingProposalCount)} از ${toPersianDigits(order.proposalMaxActivePerOrder)}`}
            />
          </View>

          {/* پیشنهاد ارسالی خود نصاب */}
          {order.myProposal ? (
            <View style={styles.myProposalDetailBox}>
              <View style={styles.orderCardChipRow}>
                <Text style={styles.blockTitle}>پیشنهاد ارسالی شما</Text>
                <ProposalStatusChip status={order.myProposal.status} />
              </View>
              <Text style={styles.myProposalText}>مبلغ: {formatToman(order.myProposal.amount)}</Text>
              {order.myProposal.estimatedDurationMinutes ? (
                <Text style={styles.myProposalText}>مدت تخمینی: {toPersianDigits(Math.round(order.myProposal.estimatedDurationMinutes / 60))} ساعت</Text>
              ) : null}
              <Text style={styles.myProposalText}>اعتبار تا {formatJalaliDateTime(order.myProposal.expiresAt)}</Text>
              {order.myProposal.introMessage ? (
                <Text style={styles.myProposalMessage}>{order.myProposal.introMessage}</Text>
              ) : null}
              <PrimaryButton
                label="پس گرفتن پیشنهاد"
                color={COLORS.amberText}
                onPress={withdrawProposal}
              />
            </View>
          ) : null}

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

          {/* پیشنهاد قیمت — فقط بازدید تصویری */}
          {order.canPropose ? (
            <View style={styles.actionBox}>
              <PrimaryButton label="📝 ارسال پیشنهاد قیمت" color={COLORS.teal} onPress={openProposalForm} />
              <Text style={styles.actionHint}>
                برای این سفارش بازدید تصویری، مشتری از میان پیشنهادها انتخاب می‌کند — انتخاب شیفت آزاد الزامی است.
              </Text>
            </View>
          ) : null}

          {/* پذیرش/رد — ماشین‌حساب و حضوری مستقیم؛ بازدید تصویری با پیشنهاد */}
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
                      onPress={() => {
                        Alert.alert("رد سفارش", "این سفارش رد شود؟ سفارش با وضعیت «لغو شده» برای مشتری ثبت می‌شود.", [
                          { text: "انصراف", style: "cancel" },
                          { text: "رد سفارش", style: "destructive", onPress: () => void doReject() },
                        ]);
                      }}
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
                    label={accepting ? "در حال پذیرش..." : "قبول سفارش (با شیفت)"}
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
                پس از پذیرش، پرداخت امانی و باز شدن آدرس و شماره تماس مشتری در بیلد 017 انجام می‌شود.
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* ── انتخابگر شیفت برای پذیرش ── */}
      {slotPickerOpen ? (
        <View style={styles.sheetOverlay}>
          <View style={styles.sheetCard}>
            <Text style={styles.sheetTitle}>انتخاب شیفت آزاد</Text>
            <Text style={styles.sheetHint}>برای پذیرش سفارش، یکی از شیفت‌های آزاد تقویم ظرفیت را انتخاب کنید.</Text>
            <ScrollView style={styles.slotList} showsVerticalScrollIndicator={false}>
              {freeSlots.length === 0 ? (
                <Text style={styles.slotEmpty}>{NO_SLOT_WARNING_FA}</Text>
              ) : (
                freeSlots.map((slot) => (
                  <Pressable
                    key={slot.id}
                    accessibilityRole="button"
                    onPress={() => setSelectedSlotId(slot.id)}
                    style={[styles.slotOption, selectedSlotId === slot.id && styles.slotOptionActive]}
                  >
                    <SlotStatusChip status={slot.status} />
                    <Text style={styles.slotOptionText}>📅 {slotLabelFa(slot.date, slot.startTime, slot.endTime)}</Text>
                  </Pressable>
                ))
              )}
            </ScrollView>
            <View style={styles.actionButtonsRow}>
              <PrimaryButton
                label={accepting ? "در حال پذیرش..." : "تأیید پذیرش"}
                color={COLORS.teal}
                onPress={() => selectedSlotId && void doAccept(selectedSlotId)}
                disabled={accepting || !selectedSlotId}
                style={styles.flexButton}
              />
              <PrimaryButton
                label="انصراف"
                color={COLORS.textMuted}
                onPress={() => setSlotPickerOpen(false)}
                disabled={accepting}
                style={styles.flexButton}
              />
            </View>
          </View>
        </View>
      ) : null}

      {/* ── فرم پیشنهاد قیمت ── */}
      {proposalOpen ? (
        <View style={styles.sheetOverlay}>
          <ScrollView style={styles.sheetCardScroll} contentContainerStyle={styles.sheetCard}>
            <Text style={styles.sheetTitle}>📝 ارسال پیشنهاد قیمت</Text>
            <Text style={styles.sheetHint}>مشتری از میان پیشنهادها انتخاب می‌کند؛ انتخاب شیفت آزاد الزامی است.</Text>

            <AppTextField
              label="مبلغ پیشنهادی (تومان)"
              placeholder="مثلاً 2500000"
              value={proposalAmount}
              onChangeText={(text) => setProposalAmount(text.replace(/[^\d]/g, ""))}
              keyboardType="number-pad"
            />
            <AppTextField
              label="مدت تخمینی انجام کار (ساعت — اختیاری)"
              placeholder="مثلاً 6"
              value={proposalHours}
              onChangeText={(text) => setProposalHours(text.replace(/[^\d]/g, ""))}
              keyboardType="number-pad"
            />

            <Text style={styles.fieldLabel}>شیفت پیشنهادی (الزامی)</Text>
            <ScrollView style={styles.slotList} showsVerticalScrollIndicator={false}>
              {freeSlots.length === 0 ? (
                <Text style={styles.slotEmpty}>{NO_SLOT_WARNING_FA}</Text>
              ) : (
                freeSlots.map((slot) => (
                  <Pressable
                    key={slot.id}
                    accessibilityRole="button"
                    onPress={() => setProposalSlotId(slot.id)}
                    style={[styles.slotOption, proposalSlotId === slot.id && styles.slotOptionActive]}
                  >
                    <Text style={styles.slotOptionText}>📅 {slotLabelFa(slot.date, slot.startTime, slot.endTime)}</Text>
                  </Pressable>
                ))
              )}
            </ScrollView>

            <AppTextField
              label="پیام معرفی (اختیاری — حداکثر ۳۰۰ کاراکتر)"
              placeholder="چرا این قیمت و این شیفت؟"
              value={proposalMessage}
              onChangeText={(text) => setProposalMessage(text.slice(0, 300))}
              multiline
              style={styles.multiline}
            />
            <Text style={styles.fieldHint}>
              شماره تلفن و آیدی شبکه‌های اجتماعی در پیام معرفی ممنوع است (پلیس ضد تبانی).
            </Text>

            <View style={styles.actionButtonsRow}>
              <PrimaryButton
                label={proposalBusy ? "در حال ثبت..." : "ثبت پیشنهاد"}
                color={COLORS.teal}
                onPress={() => void submitProposal()}
                disabled={proposalBusy || !proposalSlotId || freeSlots.length === 0}
                style={styles.flexButton}
              />
              <PrimaryButton
                label="انصراف"
                color={COLORS.textMuted}
                onPress={() => setProposalOpen(false)}
                disabled={proposalBusy}
                style={styles.flexButton}
              />
            </View>
          </ScrollView>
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

  filterRow: { gap: SPACING.sm, paddingVertical: 2 },
  filterPill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  filterPillActive: { backgroundColor: COLORS.tealLight, borderColor: COLORS.teal },
  filterPillText: { fontSize: 11.5, fontWeight: "800", color: COLORS.textSecondary },
  filterPillTextActive: { color: COLORS.tealDark },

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
  orderCardChipRow: { flexDirection: "row-reverse", alignItems: "center", gap: 6, flexWrap: "wrap" },
  orderCardTrade: { fontSize: 13, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  orderCardCustomer: { fontSize: 11.5, color: COLORS.textSecondary, textAlign: "right" },
  orderCardAmount: { fontSize: 12.5, fontWeight: "800", color: COLORS.tealDark, textAlign: "right" },
  slotLine: { fontSize: 11, fontWeight: "800", color: COLORS.tealDark, textAlign: "right" },
  myProposalBox: {
    backgroundColor: COLORS.amberBg,
    borderColor: COLORS.amberBorder,
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.sm,
  },
  myProposalDetailBox: {
    borderWidth: 1,
    borderColor: COLORS.amberBorder,
    backgroundColor: COLORS.amberBg,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 6,
  },
  myProposalText: { fontSize: 12, fontWeight: "800", color: COLORS.amberText, textAlign: "right" },
  myProposalMessage: { fontSize: 11.5, lineHeight: 19, color: COLORS.textSecondary, textAlign: "right" },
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

  /* شیت‌های پایین صفحه (پذیرش با شیفت / فرم پیشنهاد) */
  sheetOverlay: {
    position: "absolute",
    inset: 0,
    backgroundColor: "rgba(15,23,42,0.45)",
    borderRadius: RADII.xl,
    justifyContent: "flex-end",
    padding: SPACING.md,
  },
  sheetCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm,
    maxHeight: 520,
  },
  sheetCardScroll: { flexGrow: 0, maxHeight: 520 },
  sheetTitle: { fontSize: 14, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  sheetHint: { fontSize: 11, lineHeight: 18, color: COLORS.textSecondary, textAlign: "right" },
  slotList: { maxHeight: 180 },
  slotEmpty: { fontSize: 11.5, lineHeight: 19, fontWeight: "700", color: COLORS.amberText, textAlign: "right" },
  slotOption: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    marginBottom: SPACING.xs,
    gap: 4,
  },
  slotOptionActive: { backgroundColor: COLORS.tealLight, borderColor: COLORS.teal },
  slotOptionText: { fontSize: 12, fontWeight: "800", color: COLORS.navy, textAlign: "right" },
  fieldLabel: { fontSize: 11.5, fontWeight: "800", color: COLORS.textSecondary, textAlign: "right" },
  fieldHint: { fontSize: 10.5, lineHeight: 17, color: COLORS.textMuted, textAlign: "right" },
});
