import { Ionicons } from "@expo/vector-icons";
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useCallback, useEffect, useState } from "react";

import { toPersianDigits } from "@shared/installer-catalog";

import { apiDelete, apiGet, apiPatch, apiPost, connectionErrorMessage } from "./lib/api-client";
import { COLORS, RADII, SPACING } from "./theme";
import { ConnectionBanner, PrimaryButton, SkeletonList } from "./ui";

/**
 * مدیریت متمرکز کاربران موبایل — بیلد 021 (بخش ۳.۲ — همگام با وب).
 *
 * layout تک‌ستونه با کارت‌های لیستی به‌جای جدول؛ فیلترها collapsible.
 * عملیات: مشاهده پروفایل، رمز جدید، مسدود/آزاد با دلیل اجباری.
 */

interface AdminUserRow {
  id: string;
  displayName: string;
  phoneMasked: string;
  role: string;
  city: string | null;
  status: string;
  createdAt: string;
  membershipDays: number;
  lastActiveAt: string | null;
  isTest: boolean;
  extra: string | null;
}

interface UsersPage {
  ok: boolean;
  total: number;
  page: number;
  totalPages: number;
  users: AdminUserRow[];
}

const ROLE_FA: Record<string, string> = { customer: "مشتری", installer: "نصاب", shop: "فروشگاه" };
const STATUS_FA: Record<string, { label: string; color: string }> = {
  ACTIVE: { label: "فعال", color: "#047857" },
  PENDING_VERIFICATION: { label: "در انتظار تأیید", color: "#b45309" },
  INCOMPLETE: { label: "ناقص", color: COLORS.textSecondary },
  BLOCKED: { label: "مسدود", color: "#b91c1c" },
};

const ROLE_TONE: Record<string, { bg: string; text: string }> = {
  customer: { bg: COLORS.tealLight, text: COLORS.tealDark },
  installer: { bg: COLORS.amberBg, text: COLORS.amberText },
  shop: { bg: "#ecfdf5", text: "#047857" },
};

export function AdminUsers() {
  const [rows, setRows] = useState<AdminUserRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // فیلترها
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [filtersOpen, setFiltersOpen] = useState(false);

  // پروفایل
  const [detail, setDetail] = useState<{
    user: { displayName: string; phone: string; nationalId: string | null; role: string; status: string; createdAt: string; lastActiveAt: string | null };
    activity: { orders: unknown[]; posts: unknown[]; chats: unknown[]; sessions: number; wallet: { balance: number } | null };
  } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // عملیات
  const [blockTarget, setBlockTarget] = useState<AdminUserRow | null>(null);
  const [blockReason, setBlockReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: "20" });
      if (query.trim()) params.set("q", query.trim());
      if (roleFilter !== "all") params.set("role", roleFilter);
      if (statusFilter !== "all") params.set("status", statusFilter);
      const data = await apiGet<UsersPage>(`/api/admin/users?${params.toString()}`);
      setRows(data.users);
      setTotal(data.total);
      setTotalPages(data.totalPages);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, query, roleFilter, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function openDetail(id: string): Promise<void> {
    setDetailLoading(true);
    try {
      const data = await apiGet<{ ok: boolean; user: AdminUserRow & { phone: string; nationalId: string | null; lastActiveAt: string | null }; activity: { orders: unknown[]; posts: unknown[]; chats: unknown[]; sessions: number; wallet: { balance: number } | null } }>(
        `/api/admin/users/${id}`,
      );
      setDetail({ user: data.user, activity: data.activity });
    } catch (err) {
      Alert.alert("خطا", connectionErrorMessage(err));
    } finally {
      setDetailLoading(false);
    }
  }

  async function doResetPassword(row: AdminUserRow): Promise<void> {
    setBusy(true);
    try {
      const result = await apiPost<{ message: string }>(`/api/admin/users/${row.id}/reset-password`, {});
      Alert.alert("رمز جدید", result.message);
    } catch (err) {
      Alert.alert("خطا", connectionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function confirmBlock(): Promise<void> {
    if (!blockTarget || !blockReason.trim()) return;
    setBusy(true);
    try {
      const result = await apiPost<{ message: string }>(`/api/admin/users/${blockTarget.id}/block`, { reason: blockReason.trim() });
      Alert.alert("انجام شد", result.message);
      setBlockTarget(null);
      setBlockReason("");
      await load();
    } catch (err) {
      Alert.alert("خطا", connectionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function doUnblock(row: AdminUserRow): Promise<void> {
    setBusy(true);
    try {
      const result = await apiPost<{ message: string }>(`/api/admin/users/${row.id}/unblock`, {});
      Alert.alert("انجام شد", result.message);
      await load();
    } catch (err) {
      Alert.alert("خطا", connectionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const hasFilters = Boolean(query.trim() || roleFilter !== "all" || statusFilter !== "all");

  return (
    <View style={styles.wrap}>
      {/* نوار فیلتر */}
      <Pressable
        accessibilityRole="button"
        onPress={() => setFiltersOpen((prev) => !prev)}
        style={styles.filtersToggle}
      >
        <Ionicons name="options-outline" size={14} color={COLORS.navy} />
        <Text style={styles.filtersToggleText}>فیلترها {hasFilters ? "(فعال)" : ""}</Text>
        <Text style={styles.filtersCount}>{toPersianDigits(total)} کاربر</Text>
      </Pressable>

      {filtersOpen ? (
        <View style={styles.filtersBox}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="جستجوی نام / موبایل / کدملی..."
            style={styles.searchInput}
            placeholderTextColor={COLORS.textMuted}
          />
          <View style={styles.filterRow}>
            {[
              { id: "all", label: "همه" },
              { id: "customer", label: "مشتری" },
              { id: "installer", label: "نصاب" },
              { id: "shop", label: "فروشگاه" },
            ].map((item) => (
              <Pressable key={item.id} onPress={() => { setRoleFilter(item.id); setPage(1); }} style={[styles.filterChip, roleFilter === item.id && styles.filterChipActive]}>
                <Text style={[styles.filterChipText, roleFilter === item.id && styles.filterChipTextActive]}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.filterRow}>
            {[
              { id: "all", label: "همه وضعیت‌ها" },
              { id: "ACTIVE", label: "فعال" },
              { id: "PENDING_VERIFICATION", label: "در انتظار" },
              { id: "BLOCKED", label: "مسدود" },
            ].map((item) => (
              <Pressable key={item.id} onPress={() => { setStatusFilter(item.id); setPage(1); }} style={[styles.filterChip, statusFilter === item.id && styles.filterChipActive]}>
                <Text style={[styles.filterChipText, statusFilter === item.id && styles.filterChipTextActive]}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
          {hasFilters ? (
            <Pressable
              onPress={() => {
                setQuery("");
                setRoleFilter("all");
                setStatusFilter("all");
                setPage(1);
              }}
              style={styles.clearButton}
            >
              <Text style={styles.clearButtonText}>پاک کردن فیلترها</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {loading ? (
        <SkeletonList rows={4} />
      ) : error ? (
        <ConnectionBanner message={error} onRetry={() => void load()} busy={loading} />
      ) : rows && rows.length === 0 ? (
        <View style={styles.emptyBox}>
          <Ionicons name="people-outline" size={28} color={COLORS.textMuted} />
          <Text style={styles.emptyText}>کاربری با این فیلترها پیدا نشد</Text>
        </View>
      ) : rows ? (
        <View style={styles.listWrap}>
          <ScrollView showsVerticalScrollIndicator={false} style={styles.listScroll}>
            {rows.map((row) => {
              const statusInfo = STATUS_FA[row.status] ?? { label: row.status, color: COLORS.textSecondary };
              const roleInfo = ROLE_TONE[row.role] ?? { bg: COLORS.slateLight, text: COLORS.textSecondary };
              return (
                <View key={row.id} style={styles.userCard}>
                  <View style={styles.userHeader}>
                    <View style={[styles.avatarBox, { backgroundColor: roleInfo.bg }]}>
                      <Text style={[styles.avatarText, { color: roleInfo.text }]}>{row.displayName.slice(0, 2)}</Text>
                    </View>
                    <View style={styles.userInfo}>
                      <View style={styles.userNameRow}>
                        <Text style={styles.userName}>{row.displayName}</Text>
                        {row.isTest ? <Text style={styles.testBadge}>تست</Text> : null}
                      </View>
                      <Text style={styles.userMeta}>
                        {ROLE_FA[row.role] ?? row.role} — {row.city ?? "بدون شهر"} — عضو از {toPersianDigits(row.membershipDays)} روز پیش
                      </Text>
                    </View>
                    <Text style={[styles.statusChip, { color: statusInfo.color }]}>{statusInfo.label}</Text>
                  </View>
                  <Text style={styles.phoneText}>
                    {row.phoneMasked}
                  </Text>
                  <View style={styles.actionRow}>
                    <Pressable accessibilityRole="button" onPress={() => void openDetail(row.id)} style={styles.actionButton}>
                      <Ionicons name="eye-outline" size={14} color={COLORS.navy} />
                      <Text style={styles.actionText}>پروفایل</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" onPress={() => void doResetPassword(row)} disabled={busy} style={styles.actionButton}>
                      <Ionicons name="key-outline" size={14} color={COLORS.tealDark} />
                      <Text style={[styles.actionText, { color: COLORS.tealDark }]}>رمز جدید</Text>
                    </Pressable>
                    {row.status === "BLOCKED" ? (
                      <Pressable accessibilityRole="button" onPress={() => void doUnblock(row)} disabled={busy} style={styles.actionButton}>
                        <Ionicons name="checkmark-circle-outline" size={14} color="#047857" />
                        <Text style={[styles.actionText, { color: "#047857" }]}>آزادسازی</Text>
                      </Pressable>
                    ) : (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          setBlockTarget(row);
                          setBlockReason("");
                        }}
                        style={styles.actionButton}
                      >
                        <Ionicons name="ban-outline" size={14} color="#b91c1c" />
                        <Text style={[styles.actionText, { color: "#b91c1c" }]}>مسدود</Text>
                      </Pressable>
                    )}
                  </View>
                </View>
              );
            })}
          </ScrollView>
          {totalPages > 1 ? (
            <View style={styles.paginationRow}>
              <Pressable onPress={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} style={[styles.pageButton, page === 1 && { opacity: 0.4 }]}>
                <Text style={styles.pageButtonText}>قبلی</Text>
              </Pressable>
              <Text style={styles.pageInfo}>
                صفحه {toPersianDigits(page)} از {toPersianDigits(totalPages)}
              </Text>
              <Pressable onPress={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages} style={[styles.pageButton, page === totalPages && { opacity: 0.4 }]}>
                <Text style={styles.pageButtonText}>بعدی</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* مودال مسدود با دلیل اجباری */}
      <Modal visible={Boolean(blockTarget)} transparent animationType="slide" onRequestClose={() => setBlockTarget(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>مسدود کردن «{blockTarget?.displayName}»</Text>
            <Text style={styles.modalNote}>دلیل مسدود کردن الزامی است و در Audit Log ثبت می‌شود.</Text>
            <TextInput
              value={blockReason}
              onChangeText={setBlockReason}
              placeholder="دلیل مسدود کردن..."
              multiline
              style={styles.reasonInput}
              placeholderTextColor={COLORS.textMuted}
            />
            <View style={styles.modalActions}>
              <Pressable onPress={() => setBlockTarget(null)} style={styles.modalCancelButton}>
                <Text style={styles.modalCancelText}>انصراف</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => void confirmBlock()}
                disabled={busy || !blockReason.trim()}
                style={[styles.modalConfirmButton, (!blockReason.trim() || busy) && { opacity: 0.5 }]}
              >
                <Text style={styles.modalConfirmText}>مسدود کن</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* مودال پروفایل */}
      <Modal visible={detailLoading || Boolean(detail)} transparent animationType="slide" onRequestClose={() => setDetail(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { maxHeight: "80%" }]}>
            {detailLoading || !detail ? (
              <SkeletonList rows={2} />
            ) : (
              <ScrollView showsVerticalScrollIndicator={false}>
                <Text style={styles.modalTitle}>{detail.user.displayName}</Text>
                <View style={styles.detailGrid}>
                  <Text style={styles.detailLabel}>موبایل:</Text>
                  <Text style={styles.detailValue}>
                    {detail.user.phone}
                  </Text>
                  <Text style={styles.detailLabel}>کد ملی:</Text>
                  <Text style={styles.detailValue}>
                    {detail.user.nationalId ?? "—"}
                  </Text>
                  <Text style={styles.detailLabel}>نقش:</Text>
                  <Text style={styles.detailValue}>{ROLE_FA[detail.user.role] ?? detail.user.role}</Text>
                  <Text style={styles.detailLabel}>وضعیت:</Text>
                  <Text style={styles.detailValue}>{STATUS_FA[detail.user.status]?.label ?? detail.user.status}</Text>
                  <Text style={styles.detailLabel}>نشست‌های فعال:</Text>
                  <Text style={styles.detailValue}>{toPersianDigits(detail.activity.sessions)}</Text>
                  <Text style={styles.detailLabel}>سفارش‌ها:</Text>
                  <Text style={styles.detailValue}>{toPersianDigits(detail.activity.orders.length)}</Text>
                  <Text style={styles.detailLabel}>آگهی‌ها:</Text>
                  <Text style={styles.detailValue}>{toPersianDigits(detail.activity.posts.length)}</Text>
                  {detail.activity.wallet ? (
                    <>
                      <Text style={styles.detailLabel}>کیف پول:</Text>
                      <Text style={styles.detailValue}>{toPersianDigits(detail.activity.wallet.balance.toLocaleString("fa-IR"))} تومان</Text>
                    </>
                  ) : null}
                </View>
              </ScrollView>
            )}
            <Pressable onPress={() => setDetail(null)} style={styles.modalCancelButton}>
              <Text style={styles.modalCancelText}>بستن</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: SPACING.sm },
  emptyBox: { alignItems: "center", gap: 8, paddingVertical: 24 },
  emptyText: { fontSize: 12, fontWeight: "800", color: COLORS.textMuted },
  filtersToggle: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 6,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  filtersToggleText: { fontSize: 12, fontWeight: "900", color: COLORS.navy },
  filtersCount: { marginStart: "auto", fontSize: 11, fontWeight: "800", color: COLORS.textSecondary },
  filtersBox: { backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADII.md, padding: SPACING.md, gap: SPACING.sm },
  searchInput: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: 10,
    fontSize: 12,
    textAlign: "right",
    color: COLORS.text,
  },
  filterRow: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 6 },
  filterChip: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999, backgroundColor: COLORS.slateLight },
  filterChipActive: { backgroundColor: COLORS.teal },
  filterChipText: { fontSize: 10.5, fontWeight: "800", color: COLORS.textSecondary },
  filterChipTextActive: { color: COLORS.white },
  clearButton: { alignSelf: "flex-end" },
  clearButtonText: { fontSize: 11, fontWeight: "800", color: "#b91c1c" },
  listWrap: { gap: SPACING.sm },
  listScroll: { maxHeight: 520 },
  userCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: 8,
  },
  userHeader: { flexDirection: "row-reverse", alignItems: "center", gap: 10 },
  avatarBox: { width: 38, height: 38, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 13, fontWeight: "900" },
  userInfo: { flex: 1, minWidth: 0 },
  userNameRow: { flexDirection: "row-reverse", alignItems: "center", gap: 6 },
  userName: { fontSize: 13, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  testBadge: { fontSize: 9, fontWeight: "900", color: COLORS.amberText, backgroundColor: COLORS.amberBg, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1, overflow: "hidden" },
  userMeta: { fontSize: 10.5, color: COLORS.textSecondary, textAlign: "right" },
  statusChip: { fontSize: 10.5, fontWeight: "900" },
  phoneText: { fontSize: 11.5, fontWeight: "800", color: COLORS.textSecondary, textAlign: "left" },
  actionRow: { flexDirection: "row-reverse", gap: 8, borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 8 },
  actionButton: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 4,
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  actionText: { fontSize: 10.5, fontWeight: "800", color: COLORS.navy },
  paginationRow: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: SPACING.md, paddingTop: 6 },
  pageButton: { borderWidth: 1, borderColor: COLORS.border, borderRadius: RADII.md, paddingVertical: 8, paddingHorizontal: 16, backgroundColor: COLORS.white },
  pageButtonText: { fontSize: 11.5, fontWeight: "800", color: COLORS.textSecondary },
  pageInfo: { fontSize: 11.5, fontWeight: "800", color: COLORS.text },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.5)", justifyContent: "flex-end" },
  modalCard: {
    backgroundColor: COLORS.white,
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  modalTitle: { fontSize: 14, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  modalNote: { fontSize: 11, lineHeight: 18, color: COLORS.textSecondary, textAlign: "right" },
  reasonInput: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: 10,
    minHeight: 70,
    fontSize: 12,
    textAlign: "right",
    color: COLORS.text,
  },
  modalActions: { flexDirection: "row-reverse", gap: 8 },
  modalCancelButton: { flex: 1, borderWidth: 1, borderColor: COLORS.border, borderRadius: RADII.md, padding: 12, alignItems: "center" },
  modalCancelText: { fontSize: 12, fontWeight: "800", color: COLORS.textSecondary },
  modalConfirmButton: { flex: 1, backgroundColor: "#b91c1c", borderRadius: RADII.md, padding: 12, alignItems: "center" },
  modalConfirmText: { fontSize: 12, fontWeight: "900", color: COLORS.white },
  detailGrid: { gap: 4 },
  detailLabel: { fontSize: 11, fontWeight: "800", color: COLORS.textSecondary, textAlign: "right" },
  detailValue: { fontSize: 11.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
});
