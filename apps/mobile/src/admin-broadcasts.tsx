import { Ionicons } from "@expo/vector-icons";
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useCallback, useEffect, useState } from "react";

import { toPersianDigits } from "@shared/installer-catalog";
import {
  BROADCAST_BODY_MAX,
  BROADCAST_TITLE_MAX,
  BROADCAST_STATUS_FA,
  type BroadcastStatus,
} from "@shared/broadcast-core";
import { SHOP_CATEGORIES_REGISTRY } from "@shared/shop-categories";
import { AVAILABLE_TRADES } from "@shared/trades";

import { apiGet, apiPost, connectionErrorMessage } from "./lib/api-client";
import { useSession } from "./session";
import { COLORS, RADII, SPACING } from "./theme";
import { ConnectionBanner, PrimaryButton, SkeletonList } from "./ui";

/**
 * ارسال اعلان گروهی موبایل — بیلد 021 (بخش ۴.۴ — همگام با وب).
 * فرم ساده‌شده چندمرحله‌ای: محتوا → مخاطب → ارسال فوری یا پیش‌نویس.
 * پیش‌نمایش زنده تعداد مخاطب + لیست اعلان‌های ارسال‌شده با نرخ باز شدن.
 */

interface BroadcastRow {
  id: string;
  title: string;
  body: string;
  status: string;
  audienceSummary: string;
  recipientCount: number;
  openedCount: number;
  scheduledAt: string | null;
  sentAt: string | null;
  createdAt: string;
  /** بیلد 028 — گیت تأیید دوم SUPER_ADMIN (S12/AC18) */
  creatorId?: string;
  needsSuperApproval?: boolean;
  superApprovedByName?: string | null;
}

const STATUS_TONE: Record<string, { bg: string; text: string }> = {
  DRAFT: { bg: COLORS.slateLight, text: COLORS.textSecondary },
  SCHEDULED: { bg: COLORS.amberBg, text: COLORS.amberText },
  SENDING: { bg: COLORS.tealLight, text: COLORS.tealDark },
  SENT: { bg: "#ecfdf5", text: "#047857" },
  FAILED: { bg: "#fef2f2", text: "#b91c1c" },
  CANCELLED: { bg: COLORS.slateLight, text: COLORS.textMuted },
};

const AUDIENCE_OPTIONS = [
  { id: "ALL", label: "همه کاربران" },
  { id: "ROLE", label: "نقش خاص" },
  { id: "CITY", label: "شهر خاص" },
  { id: "TRADE", label: "شغل خاص" },
];

const ROLE_OPTIONS = [
  { id: "customer", label: "مشتری" },
  { id: "installer", label: "نصاب" },
  { id: "shop", label: "فروشگاه" },
];

export function AdminBroadcasts() {
  const { user } = useSession();
  const adminRole = user?.role ?? "";
  const [cities, setCities] = useState<string[]>([]);
  const [rows, setRows] = useState<BroadcastRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // فرم
  const [formOpen, setFormOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audienceType, setAudienceType] = useState("ALL");
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
  const [selectedCities, setSelectedCities] = useState<string[]>([]);
  const [selectedTrades, setSelectedTrades] = useState<string[]>([]);
  const [estimateCount, setEstimateCount] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiGet<{ broadcasts: BroadcastRow[] }>("/api/admin/broadcasts");
      setRows(data.broadcasts);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    apiGet<{ cities: string[] }>("/api/platform/config")
      .then((result) => setCities(result.cities ?? []))
      .catch(() => setCities([]));
  }, [load]);

  // پیش‌نمایش زنده مخاطب
  useEffect(() => {
    if (!formOpen) return;
    const payload: Record<string, string[]> = {};
    if (audienceType === "ROLE") payload.roles = selectedRoles;
    if (audienceType === "CITY") payload.cities = selectedCities;
    if (audienceType === "TRADE") payload.trades = selectedTrades;
    if (audienceType !== "ALL" && Object.keys(payload).length === 0) {
      setEstimateCount(0);
      return;
    }
    const timer = setTimeout(() => {
      apiGet<{ count: number }>(`/api/admin/broadcasts/estimate-audience?audienceType=${audienceType}&payload=${encodeURIComponent(JSON.stringify(payload))}`)
        .then((result) => setEstimateCount(result.count))
        .catch(() => setEstimateCount(null));
    }, 300);
    return () => clearTimeout(timer);
  }, [formOpen, audienceType, selectedRoles, selectedCities, selectedTrades]);

  async function submit(sendNow: boolean): Promise<void> {
    setBusy(true);
    try {
      const payload: Record<string, string[]> = {};
      if (audienceType === "ROLE") payload.roles = selectedRoles;
      if (audienceType === "CITY") payload.cities = selectedCities;
      if (audienceType === "TRADE") payload.trades = selectedTrades;
      const result = await apiPost<{ sentTo?: number }>("/api/admin/broadcasts", {
        title: title.trim(),
        body: body.trim(),
        audienceType,
        audiencePayload: payload,
        sendNow,
      });
      if (sendNow) {
        if ((result.sentTo ?? 0) === 0) Alert.alert("⛔", "این اعلان به هیچ‌کس ارسال نشد — مخاطب با فیلتر انتخابی پیدا نشد.");
        else Alert.alert("ارسال شد", `اعلان به ${toPersianDigits((result.sentTo ?? 0).toLocaleString("fa-IR"))} کاربر رسید.`);
      } else {
        Alert.alert("ذخیره شد", "اعلان به‌عنوان پیش‌نویس ذخیره شد.");
      }
      setFormOpen(false);
      setTitle("");
      setBody("");
      setAudienceType("ALL");
      setSelectedRoles([]);
      setSelectedCities([]);
      setSelectedTrades([]);
      await load();
    } catch (err) {
      Alert.alert("خطا", connectionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function doSend(row: BroadcastRow): Promise<void> {
    setBusy(true);
    try {
      const result = await apiPost<{ sentTo: number; message: string }>(`/api/admin/broadcasts/${row.id}/send`, {});
      if (result.sentTo === 0) Alert.alert("⛔", "این اعلان به هیچ‌کس ارسال نشد.");
      else Alert.alert("ارسال شد", result.message);
      await load();
    } catch (err) {
      Alert.alert("خطا", connectionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  /** بیلد 028 — ثبت تأیید دوم SUPER_ADMIN (S12/AC18) */
  async function doSuperApprove(row: BroadcastRow): Promise<void> {
    setBusy(true);
    try {
      await apiPost(`/api/admin/broadcasts/${row.id}/super-approve`, {});
      Alert.alert("تأیید شد", "تأیید دوم SUPER_ADMIN ثبت شد — اکنون ارسال ممکن است.");
      await load();
    } catch (err) {
      Alert.alert("خطا", connectionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function doCancel(row: BroadcastRow): Promise<void> {
    setBusy(true);
    try {
      await apiPost(`/api/admin/broadcasts/${row.id}/cancel`, {});
      await load();
    } catch (err) {
      Alert.alert("خطا", connectionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function toggleIn(list: string[], setList: (next: string[]) => void, id: string): void {
    if (list.includes(id)) setList(list.filter((item) => item !== id));
    else setList([...list, id]);
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        <Text style={styles.headerText}>اعلان‌های گروهی پلتفرم</Text>
        <PrimaryButton
          label="➕ اعلان جدید"
          onPress={() => setFormOpen(true)}
          color={COLORS.teal}
        />
      </View>

      {loading ? (
        <SkeletonList rows={3} />
      ) : error ? (
        <ConnectionBanner message={error} onRetry={() => void load()} busy={loading} />
      ) : rows && rows.length === 0 ? (
        <View style={styles.emptyBox}>
          <Ionicons name="megaphone-outline" size={28} color={COLORS.textMuted} />
          <Text style={styles.emptyText}>هنوز اعلان گروهی‌ای ساخته نشده است</Text>
        </View>
      ) : rows ? (
        <ScrollView showsVerticalScrollIndicator={false} style={styles.listScroll}>
          {rows.map((row) => {
            const tone = STATUS_TONE[row.status] ?? { bg: COLORS.slateLight, text: COLORS.textSecondary };
            const openRate = row.recipientCount > 0 ? Math.round((row.openedCount / row.recipientCount) * 100) : null;
            const emptySend = row.status === "SENT" && row.recipientCount === 0;
            return (
              <View key={row.id} style={[styles.broadcastCard, emptySend && { borderColor: "#fecaca" }]}>
                <View style={styles.broadcastHeader}>
                  <Text style={styles.broadcastTitle}>{row.title}</Text>
                  <View style={[styles.statusChip, { backgroundColor: tone.bg }]}>
                    <Text style={[styles.statusChipText, { color: tone.text }]}>{BROADCAST_STATUS_FA[row.status as BroadcastStatus] ?? row.status}</Text>
                  </View>
                </View>
                <Text style={styles.broadcastBody} numberOfLines={2}>
                  {row.body}
                </Text>
                <Text style={styles.broadcastMeta}>
                  مخاطب: {row.audienceSummary} — تعداد: {toPersianDigits(row.recipientCount.toLocaleString("fa-IR"))}
                  {openRate !== null ? ` — باز شدن: ${toPersianDigits(openRate)}٪` : ""}
                </Text>
                {emptySend ? <Text style={styles.emptySendText}>⛔ این اعلان به هیچ‌کس ارسال نشد</Text> : null}
                {row.needsSuperApproval && !row.superApprovedByName ? (
                  <Text style={[styles.emptySendText, { color: COLORS.amberText }]}>نیازمند تأیید دوم SUPER_ADMIN</Text>
                ) : null}
                {row.superApprovedByName ? (
                  <Text style={[styles.emptySendText, { color: "#047857" }]}>تأیید دوم: {row.superApprovedByName}</Text>
                ) : null}
                {row.status === "DRAFT" || row.status === "SCHEDULED" ? (
                  <View style={styles.broadcastActions}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => void doSend(row)}
                      disabled={busy || (Boolean(row.needsSuperApproval) && !row.superApprovedByName)}
                      style={[styles.sendButton, Boolean(row.needsSuperApproval) && !row.superApprovedByName ? { opacity: 0.5 } : null]}
                    >
                      <Ionicons name="send" size={13} color={COLORS.white} />
                      <Text style={styles.sendButtonText}>ارسال فوری</Text>
                    </Pressable>
                    {row.needsSuperApproval && !row.superApprovedByName && adminRole === "super_admin" ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => void doSuperApprove(row)}
                        disabled={busy}
                        style={[styles.cancelButton, { borderColor: "#047857" }]}
                      >
                        <Ionicons name="shield-checkmark" size={13} color="#047857" />
                        <Text style={[styles.sendButtonText, { color: "#047857" }]}>تأیید دوم</Text>
                      </Pressable>
                    ) : null}
                    {row.status === "SCHEDULED" ? (
                      <Pressable accessibilityRole="button" onPress={() => void doCancel(row)} disabled={busy} style={styles.cancelButton}>
                        <Ionicons name="close" size={13} color={COLORS.amberText} />
                        <Text style={[styles.sendButtonText, { color: COLORS.amberText }]}>لغو</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
              </View>
            );
          })}
        </ScrollView>
      ) : null}

      {/* ═══════ مودال فرم اعلان جدید ═══════ */}
      <Modal visible={formOpen} transparent animationType="slide" onRequestClose={() => setFormOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { maxHeight: "88%" }]}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.modalTitle}>اعلان گروهی جدید</Text>

              <Text style={styles.fieldLabel}>عنوان (حداکثر {toPersianDigits(BROADCAST_TITLE_MAX)})</Text>
              <TextInput
                value={title}
                onChangeText={(text) => setTitle(text.slice(0, BROADCAST_TITLE_MAX))}
                style={styles.textInput}
                placeholder="عنوان اعلان..."
                placeholderTextColor={COLORS.textMuted}
              />

              <Text style={styles.fieldLabel}>متن اعلان (حداکثر {toPersianDigits(BROADCAST_BODY_MAX)})</Text>
              <TextInput
                value={body}
                onChangeText={(text) => setBody(text.slice(0, BROADCAST_BODY_MAX))}
                style={[styles.textInput, styles.textArea]}
                multiline
                placeholder="متن کامل اعلان..."
                placeholderTextColor={COLORS.textMuted}
              />
              <Text style={styles.counterText}>
                {toPersianDigits(body.length)} / {toPersianDigits(BROADCAST_BODY_MAX)}
              </Text>

              <Text style={styles.fieldLabel}>مخاطب</Text>
              <View style={styles.chipRow}>
                {AUDIENCE_OPTIONS.map((option) => (
                  <Pressable key={option.id} onPress={() => setAudienceType(option.id)} style={[styles.chip, audienceType === option.id && styles.chipActive]}>
                    <Text style={[styles.chipText, audienceType === option.id && styles.chipTextActive]}>{option.label}</Text>
                  </Pressable>
                ))}
              </View>

              {audienceType === "ROLE" ? (
                <View style={styles.chipRow}>
                  {ROLE_OPTIONS.map((option) => (
                    <Pressable key={option.id} onPress={() => toggleIn(selectedRoles, setSelectedRoles, option.id)} style={[styles.chip, selectedRoles.includes(option.id) && styles.chipActive]}>
                      <Text style={[styles.chipText, selectedRoles.includes(option.id) && styles.chipTextActive]}>{option.label}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              {audienceType === "CITY" ? (
                <View style={styles.chipRow}>
                  {(cities ?? []).map((city: string) => (
                    <Pressable key={city} onPress={() => toggleIn(selectedCities, setSelectedCities, city)} style={[styles.chip, selectedCities.includes(city) && styles.chipActive]}>
                      <Text style={[styles.chipText, selectedCities.includes(city) && styles.chipTextActive]}>{city}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              {audienceType === "TRADE" ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
                  <View style={styles.chipRow}>
                    {AVAILABLE_TRADES.map((trade) => (
                      <Pressable key={trade.key} onPress={() => toggleIn(selectedTrades, setSelectedTrades, trade.key)} style={[styles.chip, selectedTrades.includes(trade.key) && styles.chipActive]}>
                        <Text style={[styles.chipText, selectedTrades.includes(trade.key) && styles.chipTextActive]}>
                          {trade.emoji} {trade.label}
                        </Text>
                      </Pressable>
                    ))}
                    {SHOP_CATEGORIES_REGISTRY.map((category) => (
                      <Pressable key={category.code} onPress={() => toggleIn(selectedTrades, setSelectedTrades, category.code)} style={[styles.chip, selectedTrades.includes(category.code) && styles.chipActive]}>
                        <Text style={[styles.chipText, selectedTrades.includes(category.code) && styles.chipTextActive]}>
                          {category.icon} {category.title}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </ScrollView>
              ) : null}

              {/* پیش‌نمایش زنده */}
              <View style={styles.estimateBox}>
                <Text style={styles.estimateText}>
                  {estimateCount === null ? "در حال محاسبه مخاطبین..." : `این اعلان برای ${toPersianDigits((estimateCount ?? 0).toLocaleString("fa-IR"))} کاربر ارسال می‌شود`}
                </Text>
              </View>
              {estimateCount === 0 ? <Text style={styles.emptySendText}>⛔ مخاطبی با این فیلتر پیدا نشد</Text> : null}

              <View style={styles.submitRow}>
                <Pressable accessibilityRole="button" onPress={() => setFormOpen(false)} style={styles.cancelWideButton}>
                  <Text style={styles.cancelWideText}>انصراف</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void submit(false)}
                  disabled={busy || !title.trim() || !body.trim()}
                  style={[styles.draftButton, (busy || !title.trim() || !body.trim()) && { opacity: 0.5 }]}
                >
                  <Text style={styles.draftButtonText}>پیش‌نویس</Text>
                </Pressable>
                <PrimaryButton
                  label="ارسال فوری"
                  onPress={() => void submit(true)}
                  color={COLORS.teal}
                />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: SPACING.sm },
  headerRow: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: SPACING.sm },
  headerText: { flex: 1, fontSize: 13, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  listScroll: { maxHeight: 520 },
  emptyBox: { alignItems: "center", gap: 8, paddingVertical: 24 },
  emptyText: { fontSize: 12, fontWeight: "800", color: COLORS.textMuted },
  broadcastCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: 6,
    marginBottom: 8,
  },
  broadcastHeader: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 8 },
  broadcastTitle: { flex: 1, fontSize: 12.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  statusChip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  statusChipText: { fontSize: 10, fontWeight: "900" },
  broadcastBody: { fontSize: 11, lineHeight: 18, color: COLORS.textSecondary, textAlign: "right" },
  broadcastMeta: { fontSize: 10, color: COLORS.textMuted, textAlign: "right" },
  emptySendText: { fontSize: 10.5, fontWeight: "900", color: "#b91c1c", textAlign: "right" },
  broadcastActions: { flexDirection: "row-reverse", gap: 8, marginTop: 2 },
  sendButton: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 4,
    backgroundColor: COLORS.teal,
    borderRadius: RADII.md,
    paddingVertical: 7,
    paddingHorizontal: 12,
  },
  cancelButton: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 4,
    backgroundColor: COLORS.amberBg,
    borderRadius: RADII.md,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: COLORS.amberBorder,
  },
  sendButtonText: { fontSize: 10.5, fontWeight: "900", color: COLORS.white },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.5)", justifyContent: "flex-end" },
  modalCard: {
    backgroundColor: COLORS.white,
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  modalTitle: { fontSize: 15, fontWeight: "900", color: COLORS.navy, textAlign: "right", marginBottom: 4 },
  fieldLabel: { fontSize: 11, fontWeight: "800", color: COLORS.textSecondary, textAlign: "right", marginTop: 4 },
  textInput: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: 10,
    fontSize: 12,
    textAlign: "right",
    color: COLORS.text,
  },
  textArea: { minHeight: 80 },
  counterText: { fontSize: 10, color: COLORS.textMuted, textAlign: "left" },
  chipRow: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 6, marginTop: 4 },
  chip: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999, backgroundColor: COLORS.slateLight, borderWidth: 1, borderColor: COLORS.border },
  chipActive: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  chipText: { fontSize: 10.5, fontWeight: "800", color: COLORS.textSecondary },
  chipTextActive: { color: COLORS.white },
  estimateBox: { backgroundColor: COLORS.tealLight, borderRadius: RADII.md, padding: SPACING.md, marginTop: 8 },
  estimateText: { fontSize: 11.5, fontWeight: "900", color: COLORS.tealDark, textAlign: "right" },
  submitRow: { flexDirection: "row-reverse", alignItems: "center", gap: 8, marginTop: SPACING.sm },
  cancelWideButton: { borderWidth: 1, borderColor: COLORS.border, borderRadius: RADII.md, paddingVertical: 12, paddingHorizontal: 14 },
  cancelWideText: { fontSize: 12, fontWeight: "800", color: COLORS.textSecondary },
  draftButton: { backgroundColor: COLORS.navy, borderRadius: RADII.md, paddingVertical: 12, paddingHorizontal: 14 },
  draftButtonText: { fontSize: 12, fontWeight: "900", color: COLORS.white },
});
