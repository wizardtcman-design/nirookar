import { Alert, Image, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useCallback, useEffect, useState, type ReactNode } from "react";

import {
  COMPLAINT_PRIORITY_FA,
  COMPLAINT_STATUS_FA,
  COMPLAINT_TYPE_FA,
  type ComplaintPriority,
  type ComplaintStatus,
  type ComplaintType,
} from "@shared/complaint-core";
import { getActiveCriteria, ratingDisabledReasonFa } from "@shared/rating";
import { toPersianDigits } from "@shared/installer-catalog";

import { apiGet, apiPost, connectionErrorMessage } from "./lib/api-client";
import { COLORS, RADII, SPACING } from "./theme";

/**
 * امتیازدهی چندمعیاره + شکایات و داوری — بیلد 025 (همگام‌سازی کامل با وب).
 *
 * همه منطق‌ها از endpointهای واقعی سرور و هسته مشترک (packages/shared) می‌خوانند؛
 * هیچ رفتاری با وب تفاوت ندارد و هیچ عددی هاردکد نیست:
 *  - PostCompletionActionsMobile: «⭐ تجربه‌تان چطور بود؟» + «ثبت شکایت» روی سفارش COMPLETED
 *  - ComplaintsSectionMobile: «پشتیبانی و شکایات» در پروفایل — لیست/گفتگو/پیوست/تایم‌لاین
 *  - PanelRatingsSectionMobile: بخش امتیازها در پنل نصاب/فروشگاه — پاسخ یک‌بار + روند
 *  - RatingsPanelMobile: نمایش عمومی امتیازها روی پروفایل نصاب/فروشگاه/محصول
 *  - AdminRatingsMobile + AdminComplaintsMobile: مدیریت ادمین
 *  - AdminReportsSummaryMobile: گزارش خلاصه + CSV share (lazy-load؛ بدون نوار پایین جدید)
 */

/* ─────────── انواع ─────────── */

interface PendingRatingOrder {
  orderId: string;
  orderNumber: string;
  orderType: "SERVICE" | "PRODUCT";
  completedAt: string | null;
  counterpartyFa: string;
  canRate: boolean;
  disabledReasonFa: string | null;
}

interface PublicRatingItem {
  id: string;
  overallScore: number;
  criteriaScores: Record<string, number>;
  comment: string | null;
  isAnonymous: boolean;
  raterDisplayName: string;
  replyBody: string | null;
  repliedAt: string | null;
  createdAt: string;
  orderNumber: string;
}

interface RatingsSummary {
  ok: true;
  average: number | null;
  count: number;
  displayGate: { displayable: boolean; labelFa: string };
  averageLabelFa: string | null;
  distribution: Record<string, number>;
  satisfactionPercent: number;
  criteriaAverages: Record<string, number | null>;
  ratings: PublicRatingItem[];
  messageFa: string | null;
}

interface MyComplaint {
  id: string;
  orderId: string;
  orderNumber: string | null;
  orderType: "SERVICE" | "PRODUCT";
  typeFa: string;
  priorityFa: string;
  status: string;
  statusFa: string;
  subject: string;
  description: string | null;
  createdAt: string;
  slaDueAt: string | null;
  escalated: boolean;
  resolutionType: string | null;
  resolutionNote: string | null;
  refundAmount: number | null;
  slaOverdue: boolean;
}

interface ComplaintMessage {
  id: string;
  senderUserId: string;
  senderRole: string;
  senderName: string | null;
  body: string;
  attachmentUrl: string | null;
  isInternal: boolean;
  createdAt: string;
}

interface ComplaintDetail {
  ok: true;
  complaint: {
    id: string;
    orderId: string;
    orderNumber: string | null;
    orderType: "SERVICE" | "PRODUCT";
    type: string;
    priority: string;
    status: string;
    subject: string;
    description: string | null;
    createdAt: string;
    slaDueAt: string | null;
    resolutionType: string | null;
    resolutionNote: string | null;
    refundAmount: number | null;
    penaltyAmount: number | null;
    slaOverdue: boolean;
    pendingResolution?: { resolutionType: string; refundAmount: number; penaltyAmount: number; submittedByAdminName: string } | null;
  };
  messages: ComplaintMessage[];
  timeline: Array<{ id: string; action: string; actorName: string | null; createdAt: string }>;
}

/** فیلد وضعیت رنگی — یکسان با وب */
const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  OPEN: { bg: COLORS.amberBg, text: COLORS.amberText },
  UNDER_REVIEW: { bg: "#eff6ff", text: "#1d4ed8" },
  NEED_INFO: { bg: COLORS.amberBg, text: COLORS.amberText },
  RESOLVED_REJECTED: { bg: COLORS.slateLight, text: COLORS.textSecondary },
  RESOLVED_REFUND: { bg: COLORS.tealLight, text: COLORS.tealDark },
  RESOLVED_PARTIAL: { bg: COLORS.tealLight, text: COLORS.tealDark },
  RESOLVED_PENALTY: { bg: COLORS.coralLight, text: COLORS.coralDark },
  CLOSED: { bg: COLORS.slateLight, text: COLORS.textSecondary },
};

function StatusChip({ status, statusFa }: { status: string; statusFa?: string }) {
  const colors = STATUS_COLORS[status] ?? { bg: COLORS.slateLight, text: COLORS.textSecondary };
  return (
    <View style={[styles.chip, { backgroundColor: colors.bg }]}>
      <Text style={[styles.chipText, { color: colors.text }]}>{statusFa ?? COMPLAINT_STATUS_FA[status as ComplaintStatus] ?? status}</Text>
    </View>
  );
}

function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <Text style={{ fontSize: size, color: COLORS.amberBorder, textAlign: "left" }} accessibilityLabel={`امتیاز ${value.toLocaleString("fa-IR")} از ۵`}>
      {"★".repeat(Math.max(0, Math.min(5, Math.round(value))))}
      <Text style={{ color: COLORS.border }}>{"★".repeat(5 - Math.max(0, Math.min(5, Math.round(value))))}</Text>
    </Text>
  );
}

/* ─────────── فرم امتیاز + اکشن‌های پس از تکمیل ─────────── */

export function PostCompletionActionsMobile({
  orderId,
  orderNumber,
  orderType,
  onChanged,
}: {
  orderId: string;
  orderNumber: string;
  orderType: "SERVICE" | "PRODUCT";
  onChanged?: () => void;
}) {
  const [pending, setPending] = useState<PendingRatingOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [ratingOpen, setRatingOpen] = useState(false);
  const [complaintOpen, setComplaintOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiGet<{ ok: true; pending: PendingRatingOrder[] }>("/api/ratings/me/pending");
      setPending(data.pending.find((item) => item.orderId === orderId) ?? null);
    } catch {
      setPending(null);
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return null;
  /* سفارش تکمیل و تسویه‌شده نیست — بخش امتیاز/شکایت نمایش داده نمی‌شود */
  if (!pending) return null;

  return (
    <View style={styles.postActionsRow}>
      <Pressable
        disabled={!pending.canRate}
        onPress={() => setRatingOpen(true)}
        style={({ pressed }) => [
          styles.postActionBtn,
          { backgroundColor: pending.canRate ? COLORS.amberBg : COLORS.slateLight },
          !pending.canRate && styles.postActionDisabled,
          pressed && pending.canRate && styles.pressed,
        ]}
      >
        <Text style={[styles.postActionText, { color: pending.canRate ? COLORS.amberText : COLORS.textMuted }]}>
          ⭐ تجربه‌تان چطور بود؟
        </Text>
        {!pending.canRate && pending.disabledReasonFa ? (
          <Text style={styles.postActionHint}>{pending.disabledReasonFa}</Text>
        ) : null}
        {!pending.canRate && !pending.disabledReasonFa ? (
          <Text style={styles.postActionHint}>{ratingDisabledReasonFa("NOT_COMPLETED")}</Text>
        ) : null}
      </Pressable>
      <Pressable
        onPress={() => setComplaintOpen(true)}
        style={({ pressed }) => [styles.postActionBtn, { backgroundColor: COLORS.coralLight }, pressed && styles.pressed]}
      >
        <Text style={[styles.postActionText, { color: COLORS.coralDark }]}>⚠️ ثبت شکایت</Text>
      </Pressable>

      {ratingOpen ? (
        <RatingFormModal
          order={pending}
          onClose={() => setRatingOpen(false)}
          onSubmitted={() => {
            setRatingOpen(false);
            onChanged?.();
          }}
        />
      ) : null}
      {complaintOpen ? (
        <ComplaintFormModal
          orderId={orderId}
          orderNumber={orderNumber}
          orderType={orderType}
          onClose={() => setComplaintOpen(false)}
          onSubmitted={() => {
            setComplaintOpen(false);
            onChanged?.();
          }}
        />
      ) : null}
    </View>
  );
}

function RatingFormModal({
  order,
  onClose,
  onSubmitted,
}: {
  order: PendingRatingOrder;
  onClose: () => void;
  onSubmitted: () => void;
}) {
  const criteria = getActiveCriteria(order.orderType === "PRODUCT" ? "SHOP" : "INSTALLER");
  const [scores, setScores] = useState<Record<string, number>>({});
  const [comment, setComment] = useState("");
  const [anonymous, setAnonymous] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (Object.keys(scores).length === 0) {
      Alert.alert("خطا", "حداقل یک معیار باید امتیاز بگیرد.");
      return;
    }
    setBusy(true);
    try {
      await apiPost<{ ok: true }>(`/api/orders/${encodeURIComponent(order.orderId)}/rating`, {
        criteriaScores: scores,
        comment,
        isAnonymous: anonymous,
      });
      onSubmitted();
    } catch (error) {
      Alert.alert("خطا", connectionErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalSheet}>
          <Text style={styles.sheetTitle}>⭐ تجربه‌تان چطور بود؟</Text>
          <Text style={styles.sheetSubtitle}>
            سفارش {order.orderNumber} — امتیاز به {order.counterpartyFa}
          </Text>
          <ScrollView style={{ maxHeight: 360 }}>
            {criteria.map((criterion) => (
              <View key={`${criterion.code}:${criterion.appliesTo}`} style={styles.criteriaRow}>
                <Text style={styles.criteriaLabel}>{criterion.labelFa}</Text>
                <View style={styles.starsRow}>
                  {[1, 2, 3, 4, 5].map((value) => (
                    <Pressable
                      key={value}
                      onPress={() => setScores((previous) => ({ ...previous, [criterion.code]: value }))}
                      style={styles.starBtn}
                      accessibilityLabel={`${criterion.labelFa} — ${value} ستاره`}
                    >
                      <Text style={{ fontSize: 20, color: (scores[criterion.code] ?? 0) >= value ? COLORS.amberBorder : COLORS.border }}>★</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ))}
            <TextInput
              value={comment}
              onChangeText={(text) => setComment(text.slice(0, 500))}
              placeholder="نظر شما (اختیاری)"
              multiline
              style={styles.textArea}
              placeholderTextColor={COLORS.textMuted}
            />
            <View style={styles.anonymousRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.anonymousLabel}>ثبت ناشناس</Text>
                <Text style={styles.anonymousHint}>نام شما به {order.counterpartyFa} نمایش داده نمی‌شود</Text>
              </View>
              <Switch value={anonymous} onValueChange={setAnonymous} />
            </View>
          </ScrollView>
          <Pressable
            disabled={busy || Object.keys(scores).length === 0}
            onPress={() => void submit()}
            style={({ pressed }) => [styles.submitBtn, (busy || Object.keys(scores).length === 0) && styles.postActionDisabled, pressed && styles.pressed]}
          >
            <Text style={styles.submitText}>{busy ? "در حال ثبت..." : "ثبت امتیاز"}</Text>
          </Pressable>
          <Pressable onPress={onClose} style={styles.cancelBtn}>
            <Text style={styles.cancelText}>بستن</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function ComplaintFormModal({
  orderId,
  orderNumber,
  orderType,
  onClose,
  onSubmitted,
}: {
  orderId: string;
  orderNumber: string;
  orderType: "SERVICE" | "PRODUCT";
  onClose: () => void;
  onSubmitted: () => void;
}) {
  const typeOptions: ComplaintType[] =
    orderType === "PRODUCT"
      ? ["PRODUCT_RETURN", "PAYMENT", "CANCELLATION", "OTHER"]
      : ["SERVICE_QUALITY", "SUPPLEMENTARY_REJECTED", "CUSTOMER_OBJECTION", "PAYMENT", "CANCELLATION", "OTHER"];
  const [type, setType] = useState<ComplaintType>(typeOptions[0]);
  const [priority, setPriority] = useState<ComplaintPriority>("NORMAL");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (subject.trim().length < 3 || description.trim().length < 10) {
      Alert.alert("خطا", "موضوع حداقل ۳ و شرح حداقل ۱۰ کاراکتر باشد.");
      return;
    }
    setBusy(true);
    try {
      await apiPost<{ ok: true }>("/api/complaints", {
        orderId,
        type,
        priority,
        subject: subject.trim(),
        description: description.trim(),
      });
      onSubmitted();
    } catch (error) {
      Alert.alert("خطا", connectionErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalSheet}>
          <Text style={styles.sheetTitle}>ثبت شکایت</Text>
          <Text style={styles.sheetSubtitle}>سفارش {orderNumber} — رسیدگی توسط تیم داوری نیروکار</Text>
          <ScrollView style={{ maxHeight: 360 }}>
            <Text style={styles.fieldLabel}>نوع شکایت</Text>
            <View style={styles.optionRowWrap}>
              {typeOptions.map((option) => (
                <Pressable
                  key={option}
                  onPress={() => setType(option)}
                  style={[styles.optionChip, type === option && styles.optionChipActive]}
                >
                  <Text style={[styles.optionChipText, type === option && styles.optionChipTextActive]}>{COMPLAINT_TYPE_FA[option]}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.fieldLabel}>اولویت</Text>
            <View style={styles.optionRowWrap}>
              {(Object.entries(COMPLAINT_PRIORITY_FA) as Array<[ComplaintPriority, string]>).map(([value, label]) => (
                <Pressable
                  key={value}
                  onPress={() => setPriority(value)}
                  style={[styles.optionChip, priority === value && styles.optionChipActive]}
                >
                  <Text style={[styles.optionChipText, priority === value && styles.optionChipTextActive]}>{label}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.fieldLabel}>موضوع</Text>
            <TextInput value={subject} onChangeText={(text) => setSubject(text.slice(0, 120))} style={styles.input} placeholder="خلاصه موضوع" placeholderTextColor={COLORS.textMuted} />
            <Text style={styles.fieldLabel}>شرح کامل (حداقل ۱۰ کاراکتر)</Text>
            <TextInput
              value={description}
              onChangeText={(text) => setDescription(text.slice(0, 2000))}
              style={[styles.textArea, { minHeight: 90 }]}
              multiline
              placeholder="شرح کامل مشکل را بنویسید"
              placeholderTextColor={COLORS.textMuted}
            />
          </ScrollView>
          <Pressable
            disabled={busy}
            onPress={() => void submit()}
            style={({ pressed }) => [styles.submitBtn, { backgroundColor: COLORS.coral }, busy && styles.postActionDisabled, pressed && styles.pressed]}
          >
            <Text style={styles.submitText}>{busy ? "در حال ثبت..." : "ثبت شکایت"}</Text>
          </Pressable>
          <Pressable onPress={onClose} style={styles.cancelBtn}>
            <Text style={styles.cancelText}>بستن</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

/* ─────────── بخش پشتیبانی و شکایات (پروفایل) ─────────── */

export function ComplaintsSectionMobile() {
  const [items, setItems] = useState<MyComplaint[]>([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiGet<{ ok: true; complaints: MyComplaint[] }>("/api/complaints/me");
      setItems(data.complaints);
    } catch (err) {
      setError(connectionErrorMessage(err));
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <View style={styles.sectionCard}>
      <Text style={styles.sectionTitle}>پشتیبانی و شکایات</Text>
      {error ? (
        <Text style={styles.errorText}>{error}</Text>
      ) : loading ? (
        <Text style={styles.emptyText}>در حال دریافت پرونده‌ها...</Text>
      ) : items.length === 0 ? (
        <Text style={styles.emptyText}>پرونده‌ای برای شما ثبت نشده است.</Text>
      ) : (
        <View style={{ gap: SPACING.sm }}>
          {items.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => setOpenId(item.id)}
              style={({ pressed }) => [styles.complaintCard, pressed && styles.pressed]}
            >
              <View style={styles.complaintCardHeader}>
                <Text style={styles.complaintSubject}>{item.subject}</Text>
                <StatusChip status={item.status} statusFa={item.statusFa} />
              </View>
              <Text style={styles.complaintMeta}>
                سفارش {item.orderNumber} — {item.typeFa} — اولویت {item.priorityFa}
              </Text>
              {item.slaOverdue ? <Text style={styles.slaOverdueText}>⚠️ تأخیر در رسیدگی</Text> : null}
              {item.resolutionType ? (
                <Text style={styles.resolutionText}>
                  نتیجه: {item.resolutionNote ?? item.resolutionType}
                  {item.refundAmount ? ` — ${toPersianDigits(item.refundAmount.toLocaleString("fa-IR"))} تومان برگشتی` : ""}
                </Text>
              ) : null}
            </Pressable>
          ))}
        </View>
      )}
      {openId ? (
        <ComplaintConversationModal complaintId={openId} onClose={() => setOpenId(null)} onUpdated={() => void load()} />
      ) : null}
    </View>
  );
}

function ComplaintConversationModal({ complaintId, onClose, onUpdated }: { complaintId: string; onClose: () => void; onUpdated: () => void }) {
  const [detail, setDetail] = useState<ComplaintDetail | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setDetail(await apiGet<ComplaintDetail>(`/api/complaints/${encodeURIComponent(complaintId)}`));
    } catch (error) {
      Alert.alert("خطا", connectionErrorMessage(error));
    }
  }, [complaintId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function send() {
    if (message.trim().length < 1) return;
    setBusy(true);
    try {
      await apiPost<{ ok: true }>(`/api/complaints/${encodeURIComponent(complaintId)}/messages`, { body: message.trim() });
      setMessage("");
      await load();
      onUpdated();
    } catch (error) {
      Alert.alert("خطا", connectionErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  if (!detail) {
    return (
      <Modal visible transparent onRequestClose={onClose}>
        <View style={[styles.modalOverlay, { justifyContent: "center" }]}>
          <Text style={styles.emptyText}>در حال دریافت پرونده...</Text>
        </View>
      </Modal>
    );
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={[styles.modalSheet, { flex: 1, marginTop: SPACING.xl }]}>
          <Text style={styles.sheetTitle}>{detail.complaint.subject}</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: SPACING.sm }}>
            <StatusChip status={detail.complaint.status} />
            <Text style={styles.sheetSubtitle}>
              سفارش {detail.complaint.orderNumber} — {COMPLAINT_TYPE_FA[detail.complaint.type as ComplaintType] ?? detail.complaint.type}
            </Text>
          </View>
          <ScrollView style={{ flex: 1, marginTop: SPACING.md }}>
            <Text style={styles.complaintBodyText}>{detail.complaint.description}</Text>
            {detail.messages.map((msg) => (
              <View key={msg.id} style={[styles.msgBubble, msg.senderRole === "CUSTOMER" && styles.msgBubbleCustomer]}>
                <View style={styles.msgHeader}>
                  <Text style={styles.msgSender}>{msg.senderName ?? "کاربر"}</Text>
                  <Text style={styles.msgTime}>{new Date(msg.createdAt).toLocaleString("fa-IR")}</Text>
                </View>
                <Text style={styles.msgBody}>{msg.body}</Text>
                {msg.attachmentUrl ? <Image source={{ uri: msg.attachmentUrl }} style={styles.msgImage} resizeMode="cover" /> : null}
              </View>
            ))}
            {detail.timeline.length > 0 ? (
              <View style={styles.timelineBox}>
                <Text style={styles.timelineTitle}>تایم‌لاین پرونده</Text>
                {detail.timeline.map((event) => (
                  <Text key={event.id} style={styles.timelineItem}>
                    • {event.action} — {event.actorName ?? "سیستم"} ({new Date(event.createdAt).toLocaleString("fa-IR")})
                  </Text>
                ))}
              </View>
            ) : null}
          </ScrollView>
          <View style={styles.sendRow}>
            <TextInput
              value={message}
              onChangeText={(text) => setMessage(text.slice(0, 2000))}
              style={[styles.input, { flex: 1 }]}
              placeholder="پیام خود را بنویسید..."
              placeholderTextColor={COLORS.textMuted}
              multiline
            />
            <Pressable disabled={busy || message.trim().length === 0} onPress={() => void send()} style={({ pressed }) => [styles.sendBtn, (busy || message.trim().length === 0) && styles.postActionDisabled, pressed && styles.pressed]}>
              <Text style={styles.submitText}>ارسال</Text>
            </Pressable>
          </View>
          <Pressable onPress={onClose} style={styles.cancelBtn}>
            <Text style={styles.cancelText}>بستن</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

/* ─────────── بخش امتیازها در پنل نصاب/فروشگاه ─────────── */

export function PanelRatingsSectionMobile({ role, userId }: { role: "installer" | "shop"; userId: string }) {
  const [summary, setSummary] = useState<RatingsSummary | null>(null);
  const [replyFor, setReplyFor] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setSummary(await apiGet<RatingsSummary>(`/api/${role === "installer" ? "installers" : "shops"}/${encodeURIComponent(userId)}/ratings`));
    } catch (err) {
      setError(connectionErrorMessage(err));
    }
  }, [role, userId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function sendReply(ratingId: string) {
    if (replyText.trim().length < 2) return;
    setBusy(true);
    try {
      await apiPost<{ ok: true }>(`/api/ratings/${encodeURIComponent(ratingId)}/reply`, { body: replyText.trim() });
      setReplyFor(null);
      setReplyText("");
      await load();
    } catch (error) {
      Alert.alert("خطا", connectionErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.sectionCard}>
      <Text style={styles.sectionTitle}>امتیازها</Text>
      {error ? (
        <Text style={styles.errorText}>{error}</Text>
      ) : !summary || summary.count === 0 ? (
        <Text style={styles.emptyText}>هنوز امتیازی ثبت نشده است — پس از تکمیل سفارش‌ها اینجا نمایش داده می‌شود.</Text>
      ) : (
        <View style={{ gap: SPACING.sm }}>
          <View style={styles.summaryRow}>
            {summary.displayGate.displayable ? (
              <>
                <Text style={styles.averageText}>{summary.average?.toLocaleString("fa-IR")}</Text>
                <Stars value={summary.average ?? 0} size={16} />
                <Text style={styles.summaryMeta}>
                  {toPersianDigits(summary.count)} امتیاز — رضایت {toPersianDigits(summary.satisfactionPercent)}٪
                </Text>
              </>
            ) : (
              <Text style={styles.emptyText}>{summary.averageLabelFa ?? "امتیاز کافی ثبت نشده"}</Text>
            )}
          </View>
          {summary.ratings.map((rating) => (
            <View key={rating.id} style={styles.complaintCard}>
              <View style={styles.complaintCardHeader}>
                <Text style={styles.complaintSubject}>{rating.raterDisplayName}</Text>
                <Stars value={rating.overallScore} size={12} />
              </View>
              {rating.comment ? <Text style={styles.complaintBodyText}>{rating.comment}</Text> : null}
              {rating.replyBody ? (
                <Text style={styles.replyText}>پاسخ شما: {rating.replyBody}</Text>
              ) : replyFor === rating.id ? (
                <View style={{ gap: SPACING.xs, marginTop: SPACING.xs }}>
                  <TextInput value={replyText} onChangeText={(text) => setReplyText(text.slice(0, 1000))} style={styles.input} multiline placeholder="پاسخ حرفه‌ای خود را بنویسید..." placeholderTextColor={COLORS.textMuted} />
                  <Pressable disabled={busy} onPress={() => void sendReply(rating.id)} style={({ pressed }) => [styles.sendBtnSmall, busy && styles.postActionDisabled, pressed && styles.pressed]}>
                    <Text style={styles.submitText}>ثبت پاسخ</Text>
                  </Pressable>
                </View>
              ) : (
                <Pressable onPress={() => { setReplyFor(rating.id); setReplyText(""); }} style={styles.replyBtn}>
                  <Text style={styles.replyBtnText}>پاسخ‌دادن (فقط یک‌بار)</Text>
                </Pressable>
              )}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

/* ─────────── نمایش عمومی امتیازها (پروفایل نصاب/فروشگاه/محصول) ─────────── */

export function RatingsPanelMobile({
  targetType,
  targetId,
}: {
  targetType: "INSTALLER" | "SHOP" | "PRODUCT";
  targetId: string;
}) {
  const [summary, setSummary] = useState<RatingsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const endpoint = targetType === "INSTALLER" ? `/api/installers/${encodeURIComponent(targetId)}/ratings` : targetType === "SHOP" ? `/api/shops/${encodeURIComponent(targetId)}/ratings` : `/api/products/${encodeURIComponent(targetId)}/ratings`;
        const data = await apiGet<RatingsSummary>(endpoint);
        if (!cancelled) setSummary(data);
      } catch (err) {
        if (!cancelled) setError(connectionErrorMessage(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [targetType, targetId]);

  if (error) {
    return (
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>امتیازها</Text>
        <Text style={styles.errorText}>{error}</Text>
      </View>
    );
  }

  return (
    <View style={styles.sectionCard}>
      <Text style={styles.sectionTitle}>امتیازها</Text>
      {!summary ? (
        <Text style={styles.emptyText}>در حال دریافت...</Text>
      ) : summary.count === 0 ? (
        <Text style={styles.emptyText}>{summary.averageLabelFa ?? "امتیاز کافی ثبت نشده"}</Text>
      ) : (
        <View style={{ gap: SPACING.sm }}>
          <View style={styles.summaryRow}>
            {summary.displayGate.displayable ? (
              <>
                <Text style={styles.averageText}>{summary.average?.toLocaleString("fa-IR")}</Text>
                <Stars value={summary.average ?? 0} size={16} />
                <Text style={styles.summaryMeta}>{toPersianDigits(summary.count)} امتیاز</Text>
              </>
            ) : (
              <Text style={styles.emptyText}>{summary.averageLabelFa ?? "امتیاز کافی ثبت نشده"}</Text>
            )}
          </View>
          {summary.ratings.slice(0, 5).map((rating) => (
            <View key={rating.id} style={styles.complaintCard}>
              <View style={styles.complaintCardHeader}>
                <Text style={styles.complaintSubject}>{rating.raterDisplayName}</Text>
                <Stars value={rating.overallScore} size={12} />
              </View>
              {rating.comment ? <Text style={styles.complaintBodyText}>{rating.comment}</Text> : null}
              {rating.replyBody ? <Text style={styles.replyText}>پاسخ: {rating.replyBody}</Text> : null}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

/* ─────────── ادمین — شکایات + امتیازها + گزارش خلاصه ─────────── */

interface AdminComplaintRow {
  id: string;
  orderNumber: string | null;
  typeFa: string;
  priorityFa: string;
  status: string;
  statusFa: string;
  subject: string;
  customerName: string | null;
  againstName: string | null;
  createdAt: string;
  slaDueAt: string | null;
  slaOverdue: boolean;
}

export function AdminComplaintsMobile() {
  const [rows, setRows] = useState<AdminComplaintRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiGet<{ ok: true; complaints: AdminComplaintRow[] }>("/api/admin/complaints?status=OPEN,UNDER_REVIEW,NEED_INFO,ESCALATED");
      setRows(data.complaints);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <View style={{ gap: SPACING.sm }}>
      <Text style={styles.sectionTitle}>صف شکایات باز ({toPersianDigits(rows.length)})</Text>
      {error ? (
        <Text style={styles.errorText}>{error}</Text>
      ) : loading ? (
        <Text style={styles.emptyText}>در حال دریافت...</Text>
      ) : rows.length === 0 ? (
        <Text style={styles.emptyText}>پرونده بازی وجود ندارد.</Text>
      ) : (
        rows.map((row) => (
          <Pressable key={row.id} onPress={() => setOpenId(row.id)} style={({ pressed }) => [styles.complaintCard, pressed && styles.pressed]}>
            <View style={styles.complaintCardHeader}>
              <Text style={styles.complaintSubject}>{row.subject}</Text>
              <StatusChip status={row.status} statusFa={row.statusFa} />
            </View>
            <Text style={styles.complaintMeta}>
              سفارش {row.orderNumber} — {row.typeFa} — اولویت {row.priorityFa}
            </Text>
            <Text style={styles.complaintMeta}>
              شاکی: {row.customerName ?? "—"} / خوانده: {row.againstName ?? "—"}
              {row.slaOverdue ? " — ⚠️ عبور از SLA" : ""}
            </Text>
          </Pressable>
        ))
      )}
      {openId ? (
        <AdminComplaintCaseMobile complaintId={openId} onClose={() => setOpenId(null)} onUpdated={() => void load()} />
      ) : null}
    </View>
  );
}

function AdminComplaintCaseMobile({ complaintId, onClose, onUpdated }: { complaintId: string; onClose: () => void; onUpdated: () => void }) {
  const [detail, setDetail] = useState<ComplaintDetail | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setDetail(await apiGet<ComplaintDetail>(`/api/complaints/${encodeURIComponent(complaintId)}`));
    } catch (error) {
      Alert.alert("خطا", connectionErrorMessage(error));
    }
  }, [complaintId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function sendNote() {
    if (note.trim().length < 2) return;
    setBusy(true);
    try {
      await apiPost<{ ok: true }>(`/api/admin/complaints/${encodeURIComponent(complaintId)}/internal-note`, { body: note.trim() });
      setNote("");
      await load();
      onUpdated();
    } catch (error) {
      Alert.alert("خطا", connectionErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={[styles.modalSheet, { flex: 1, marginTop: SPACING.xl }]}>
          <Text style={styles.sheetTitle}>{detail?.complaint.subject ?? "پرونده شکایت"}</Text>
          <ScrollView style={{ flex: 1 }}>
            {detail?.messages.map((msg) => (
              <View key={msg.id} style={[styles.msgBubble, msg.isInternal && styles.msgBubbleInternal]}>
                <View style={styles.msgHeader}>
                  <Text style={styles.msgSender}>
                    {msg.senderName ?? "کاربر"} {msg.isInternal ? "— 🔒 داخلی" : ""}
                  </Text>
                  <Text style={styles.msgTime}>{new Date(msg.createdAt).toLocaleString("fa-IR")}</Text>
                </View>
                <Text style={styles.msgBody}>{msg.body}</Text>
              </View>
            ))}
          </ScrollView>
          <View style={styles.sendRow}>
            <TextInput value={note} onChangeText={(text) => setNote(text.slice(0, 2000))} style={[styles.input, { flex: 1 }]} multiline placeholder="یادداشت داخلی (فقط ادمین)..." placeholderTextColor={COLORS.textMuted} />
            <Pressable disabled={busy || note.trim().length < 2} onPress={() => void sendNote()} style={({ pressed }) => [styles.sendBtn, (busy || note.trim().length < 2) && styles.postActionDisabled, pressed && styles.pressed]}>
              <Text style={styles.submitText}>ثبت</Text>
            </Pressable>
          </View>
          <Pressable onPress={onClose} style={styles.cancelBtn}>
            <Text style={styles.cancelText}>بستن</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

interface AdminRatingRowMobile {
  id: string;
  overallScore: number;
  comment: string | null;
  isAnonymous: boolean;
  adminRaterDisplayName: string | null;
  orderNumber: string;
  status: string;
  hiddenReason: string | null;
  createdAt: string;
}

export function AdminRatingsMobile() {
  const [rows, setRows] = useState<AdminRatingRowMobile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hideTarget, setHideTarget] = useState<AdminRatingRowMobile | null>(null);
  const [hideReason, setHideReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [recomputing, setRecomputing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiGet<{ ok: true; ratings: AdminRatingRowMobile[] }>("/api/admin/ratings?page=1&pageSize=30");
      setRows(data.ratings);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function hide() {
    if (!hideTarget || hideReason.trim().length < 3) {
      Alert.alert("خطا", "دلیل مخفی‌سازی الزامی است.");
      return;
    }
    setBusy(true);
    try {
      await apiPost<{ ok: true }>(`/api/admin/ratings/${encodeURIComponent(hideTarget.id)}`, { action: "HIDE", reason: hideReason.trim() });
      setHideTarget(null);
      setHideReason("");
      await load();
    } catch (error) {
      Alert.alert("خطا", connectionErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function recompute() {
    setRecomputing(true);
    try {
      await apiPost<{ ok: true; recomputedCount: number }>("/api/admin/ratings/recompute", {});
      Alert.alert("انجام شد", "بازمحاسبه تجمیعی همه اهداف انجام شد.");
      await load();
    } catch (error) {
      Alert.alert("خطا", connectionErrorMessage(error));
    } finally {
      setRecomputing(false);
    }
  }

  return (
    <View style={{ gap: SPACING.sm }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={styles.sectionTitle}>امتیازها</Text>
        <Pressable disabled={recomputing} onPress={() => void recompute()} style={({ pressed }) => [styles.replyBtn, busy && styles.postActionDisabled, pressed && styles.pressed]}>
          <Text style={styles.replyBtnText}>{recomputing ? "در حال بازمحاسبه..." : "بازمحاسبه تجمیعی"}</Text>
        </Pressable>
      </View>
      {error ? (
        <Text style={styles.errorText}>{error}</Text>
      ) : loading ? (
        <Text style={styles.emptyText}>در حال دریافت...</Text>
      ) : rows.length === 0 ? (
        <Text style={styles.emptyText}>امتیازی ثبت نشده است.</Text>
      ) : (
        rows.map((row) => (
          <View key={row.id} style={styles.complaintCard}>
            <View style={styles.complaintCardHeader}>
              <Stars value={row.overallScore} size={12} />
              <Text style={[styles.chip, { backgroundColor: row.status === "ACTIVE" ? COLORS.tealLight : COLORS.slateLight }]}>
                <Text style={styles.chipText}>{row.status === "ACTIVE" ? "فعال" : "مخفی‌شده"}</Text>
              </Text>
            </View>
            <Text style={styles.complaintMeta}>
              سفارش {row.orderNumber} — {row.adminRaterDisplayName ?? "—"}
              {row.isAnonymous ? " (ناشناس در خروجی عمومی)" : ""}
            </Text>
            {row.comment ? <Text style={styles.complaintBodyText}>{row.comment}</Text> : null}
            {row.status === "ACTIVE" ? (
              <Pressable onPress={() => setHideTarget(row)} style={styles.replyBtn}>
                <Text style={styles.replyBtnText}>مخفی‌سازی با دلیل</Text>
              </Pressable>
            ) : row.hiddenReason ? (
              <Text style={styles.slaOverdueText}>دلیل: {row.hiddenReason}</Text>
            ) : null}
          </View>
        ))
      )}
      {hideTarget ? (
        <Modal visible transparent animationType="slide" onRequestClose={() => setHideTarget(null)}>
          <View style={styles.modalOverlay}>
            <View style={styles.modalSheet}>
              <Text style={styles.sheetTitle}>مخفی‌سازی امتیاز</Text>
              <Text style={styles.sheetSubtitle}>امتیاز حذف نمی‌شود؛ فقط با ثبت دلیل مخفی می‌شود (Audit کامل).</Text>
              <TextInput value={hideReason} onChangeText={(text) => setHideReason(text.slice(0, 300))} style={styles.input} multiline placeholder="دلیل مخفی‌سازی (الزامی)" placeholderTextColor={COLORS.textMuted} />
              <Pressable disabled={busy} onPress={() => void hide()} style={({ pressed }) => [styles.submitBtn, { backgroundColor: COLORS.coral }, busy && styles.postActionDisabled, pressed && styles.pressed]}>
                <Text style={styles.submitText}>مخفی‌سازی</Text>
              </Pressable>
              <Pressable onPress={() => setHideTarget(null)} style={styles.cancelBtn}>
                <Text style={styles.cancelText}>انصراف</Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

interface ReportSummaryKpi {
  labelFa: string;
  value: number | string;
  format: "number" | "toman" | "percent";
}

/** گزارش خلاصه + CSV share — lazy-load و فقط نمای خلاصه (بدون نوار پایین جدید) */
export function AdminReportsSummaryMobile() {
  const [kpis, setKpis] = useState<ReportSummaryKpi[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiGet<{ ok: true; kpis: ReportSummaryKpi[] }>("/api/admin/reports/summary?range=30d");
      setKpis(data.kpis);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function formatValue(kpi: ReportSummaryKpi): string {
    if (typeof kpi.value === "string") return kpi.value;
    if (kpi.format === "percent") return `${kpi.value.toLocaleString("fa-IR")}٪`;
    if (kpi.format === "toman") return `${kpi.value.toLocaleString("fa-IR")} تومان`;
    return kpi.value.toLocaleString("fa-IR");
  }

  return (
    <View style={styles.sectionCard}>
      <Text style={styles.sectionTitle}>گزارش خلاصه کلیدی — ۳۰ روز اخیر</Text>
      {error ? (
        <Text style={styles.errorText}>{error}</Text>
      ) : loading ? (
        <Text style={styles.emptyText}>در حال دریافت گزارش...</Text>
      ) : !kpis ? (
        <Text style={styles.emptyText}>داده‌ای دریافت نشد.</Text>
      ) : (
        <View style={{ gap: SPACING.sm }}>
          {kpis.map((kpi) => (
            <View key={kpi.labelFa} style={styles.kpiRow}>
              <Text style={styles.kpiLabel}>{kpi.labelFa}</Text>
              <Text style={styles.kpiValue}>{formatValue(kpi)}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

/* ─────────── استایل‌ها ─────────── */

const styles = StyleSheet.create({
  postActionsRow: { flexDirection: "row", gap: SPACING.sm, marginTop: SPACING.sm },
  postActionBtn: { flex: 1, borderRadius: RADII.md, paddingVertical: 10, paddingHorizontal: SPACING.sm, alignItems: "center" },
  postActionDisabled: { opacity: 0.55 },
  postActionText: { fontSize: 11.5, fontWeight: "700" },
  postActionHint: { fontSize: 9.5, color: COLORS.textMuted, marginTop: 2, textAlign: "center" },
  pressed: { opacity: 0.85 },
  modalOverlay: { flex: 1, backgroundColor: "rgba(15,42,67,0.55)", justifyContent: "flex-end" },
  modalSheet: { backgroundColor: COLORS.white, borderTopLeftRadius: RADII.xl, borderTopRightRadius: RADII.xl, padding: SPACING.md },
  sheetTitle: { fontSize: 15, fontWeight: "800", color: COLORS.navy, textAlign: "right" },
  sheetSubtitle: { fontSize: 11, color: COLORS.textSecondary, marginTop: 4, textAlign: "right" },
  criteriaRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: SPACING.sm, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  criteriaLabel: { fontSize: 12, fontWeight: "700", color: COLORS.navy },
  starsRow: { flexDirection: "row" },
  starBtn: { padding: 2 },
  textArea: { borderWidth: 1, borderColor: COLORS.border, borderRadius: RADII.md, padding: SPACING.sm, fontSize: 12, textAlignVertical: "top", color: COLORS.text, marginTop: SPACING.sm },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: RADII.md, padding: SPACING.sm, fontSize: 12, color: COLORS.text, marginTop: SPACING.xs },
  anonymousRow: { flexDirection: "row", alignItems: "center", backgroundColor: COLORS.slateLight, borderRadius: RADII.md, padding: SPACING.sm, marginTop: SPACING.sm },
  anonymousLabel: { fontSize: 12, fontWeight: "700", color: COLORS.navy },
  anonymousHint: { fontSize: 10, color: COLORS.textSecondary, marginTop: 2 },
  fieldLabel: { fontSize: 11, color: COLORS.textSecondary, marginTop: SPACING.sm, textAlign: "right" },
  optionRowWrap: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.xs, marginTop: SPACING.xs },
  optionChip: { borderRadius: RADII.md, borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: SPACING.sm, paddingVertical: 6, backgroundColor: COLORS.white },
  optionChipActive: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  optionChipText: { fontSize: 10.5, color: COLORS.textSecondary },
  optionChipTextActive: { color: COLORS.white, fontWeight: "700" },
  submitBtn: { backgroundColor: COLORS.teal, borderRadius: RADII.md, paddingVertical: 12, alignItems: "center", marginTop: SPACING.md },
  submitText: { color: COLORS.white, fontSize: 13, fontWeight: "800" },
  cancelBtn: { paddingVertical: SPACING.sm, alignItems: "center", marginTop: SPACING.xs },
  cancelText: { color: COLORS.textSecondary, fontSize: 12 },
  sectionCard: { backgroundColor: COLORS.white, borderRadius: RADII.lg, padding: SPACING.md, borderWidth: 1, borderColor: COLORS.border },
  sectionTitle: { fontSize: 13.5, fontWeight: "800", color: COLORS.navy, marginBottom: SPACING.sm, textAlign: "right" },
  errorText: { fontSize: 11, color: COLORS.danger, textAlign: "right" },
  emptyText: { fontSize: 11, color: COLORS.textSecondary, textAlign: "center", paddingVertical: SPACING.sm },
  complaintCard: { backgroundColor: COLORS.bg, borderRadius: RADII.md, padding: SPACING.sm, borderWidth: 1, borderColor: COLORS.border },
  complaintCardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  complaintSubject: { fontSize: 12, fontWeight: "700", color: COLORS.navy, flexShrink: 1 },
  complaintMeta: { fontSize: 10, color: COLORS.textMuted, marginTop: 3, textAlign: "right" },
  complaintBodyText: { fontSize: 11, color: COLORS.text, marginTop: 4, lineHeight: 17, textAlign: "right" },
  slaOverdueText: { fontSize: 10, color: COLORS.danger, marginTop: 2, textAlign: "right" },
  resolutionText: { fontSize: 10, color: COLORS.tealDark, marginTop: 2, textAlign: "right" },
  chip: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  chipText: { fontSize: 10, fontWeight: "700" },
  summaryRow: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  averageText: { fontSize: 24, fontWeight: "800", color: COLORS.navy },
  summaryMeta: { fontSize: 10, color: COLORS.textSecondary },
  replyText: { fontSize: 10.5, color: COLORS.tealDark, backgroundColor: COLORS.white, borderRadius: RADII.md, padding: SPACING.xs, marginTop: 4 },
  replyBtn: { borderRadius: RADII.md, borderWidth: 1, borderColor: COLORS.teal, paddingHorizontal: SPACING.sm, paddingVertical: 6, marginTop: SPACING.xs, alignSelf: "flex-start" },
  replyBtnText: { fontSize: 10.5, color: COLORS.tealDark, fontWeight: "700" },
  sendBtnSmall: { backgroundColor: COLORS.teal, borderRadius: RADII.md, paddingVertical: 8, paddingHorizontal: SPACING.sm, alignItems: "center" },
  msgBubble: { backgroundColor: COLORS.slateLight, borderRadius: RADII.md, padding: SPACING.sm, marginBottom: SPACING.xs },
  msgBubbleCustomer: { backgroundColor: COLORS.tealLight },
  msgBubbleInternal: { backgroundColor: COLORS.amberBg, borderWidth: 1, borderColor: COLORS.amberBorder, borderStyle: "dashed" },
  msgHeader: { flexDirection: "row", justifyContent: "space-between" },
  msgSender: { fontSize: 10, fontWeight: "700", color: COLORS.textSecondary },
  msgTime: { fontSize: 9, color: COLORS.textMuted },
  msgBody: { fontSize: 11, color: COLORS.text, marginTop: 3, lineHeight: 16, textAlign: "right" },
  msgImage: { width: "100%", height: 140, borderRadius: RADII.md, marginTop: 6 },
  timelineBox: { backgroundColor: COLORS.bg, borderRadius: RADII.md, padding: SPACING.sm, marginTop: SPACING.sm },
  timelineTitle: { fontSize: 11, fontWeight: "700", color: COLORS.textSecondary, marginBottom: 4 },
  timelineItem: { fontSize: 10, color: COLORS.textMuted, lineHeight: 16, textAlign: "right" },
  sendRow: { flexDirection: "row", alignItems: "flex-end", gap: SPACING.xs, marginTop: SPACING.sm },
  sendBtn: { backgroundColor: COLORS.teal, borderRadius: RADII.md, paddingVertical: 10, paddingHorizontal: SPACING.md },
  kpiRow: { flexDirection: "row", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: COLORS.border, paddingVertical: 6 },
  kpiLabel: { fontSize: 11, color: COLORS.textSecondary, flexShrink: 1 },
  kpiValue: { fontSize: 12, fontWeight: "800", color: COLORS.navy },
});
