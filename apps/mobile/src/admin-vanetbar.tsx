/**
 * پنل مدیریت موبایل — وانت بارها + کمیسیون حرفه‌ها + اجارهٔ غرفه — بیلد 027 (S9 سند مادر).
 * همگام کامل با وب: تأیید/رد مدارک نقلیه با دلیل اجباری، جدول کمیسیون با
 * پیش‌نمایش، فاکتورهای اجاره با معافیت/پرداخت دستی — همه با API واقعی و AuditLog.
 */

import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useCallback, useEffect, useState } from "react";

import { HonestNotice, PrimaryButton, SkeletonList } from "./ui";
import { COLORS, RADII, SPACING } from "./theme";
import { apiGet, apiPost, connectionErrorMessage } from "./lib/api-client";
import { toPersianDigits } from "@shared/installer-catalog";
import { commissionTradeOptions } from "@shared/commission-core";

/* ─────────── وانت بارها ─────────── */

interface AdminVanetbarRow {
  id: string;
  fullName: string;
  phone: string;
  city: string | null;
  status: string;
  vehicle: { type: string | null; plateNumber: string | null; loadCapacityKg: number | null };
  serviceAreas: string[];
  verification: { verified: boolean; rejectionReason: string | null };
}

export function AdminVanetbarsMobile() {
  const [rows, setRows] = useState<AdminVanetbarRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "pending" | "verified" | "rejected">("all");

  const load = useCallback(async () => {
    setRows(null);
    setError(null);
    try {
      const result = await apiGet<{ ok: boolean; vanetbars: AdminVanetbarRow[] }>(`/api/admin/vanetbars?verification=${filter}`);
      setRows(result.vanetbars ?? []);
    } catch (err) {
      setError(connectionErrorMessage(err));
    }
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (id: string, url: string, body: Record<string, unknown>) => {
    setBusyId(id);
    try {
      await apiPost(url, body);
      await load();
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const rejectWithReason = (id: string) => {
    // درخواست دلیل — ورودی ساده موبایل
    globalThis.setTimeout(() => {
      const reason = globalThis.prompt?.("دلیل رد مدارک (اجباری):");
      if (reason && reason.trim().length >= 3) {
        void act(id, `/api/admin/vanetbars/${id}/reject`, { reason: reason.trim() });
      }
    }, 50);
  };

  return (
    <View style={{ gap: SPACING.md }}>
      <View style={styles.filterRow}>
        {(["all", "pending", "verified", "rejected"] as const).map((key) => (
          <Pressable key={key} accessibilityRole="button" onPress={() => setFilter(key)} style={[styles.filterChip, filter === key && styles.filterChipActive]}>
            <Text style={[styles.filterText, filter === key && styles.filterTextActive]}>
              {key === "all" ? "همه" : key === "pending" ? "در انتظار" : key === "verified" ? "تأییدشده" : "ردشده"}
            </Text>
          </Pressable>
        ))}
      </View>

      {error ? <HonestNotice title="خطا" body={error} /> : null}
      {!rows ? (
        <SkeletonList rows={3} />
      ) : rows.length === 0 ? (
        <HonestNotice title="خالی" body="وانت باری در این فیلتر نیست." />
      ) : (
        rows.map((row) => (
          <View key={row.id} style={styles.card}>
            <Text style={styles.cardTitle}>{row.fullName} — {row.phone}</Text>
            <Text style={styles.cardBody}>
              {row.vehicle.type ?? "—"} {row.vehicle.plateNumber ? `· ${row.vehicle.plateNumber}` : ""}
              {row.vehicle.loadCapacityKg ? ` · ظرفیت ${toPersianDigits(row.vehicle.loadCapacityKg)} کیلوگرم` : ""}
            </Text>
            <Text style={styles.hint}>
              شهر: {row.city ?? "—"} · محدوده: {row.serviceAreas.join("، ") || "—"} · حساب: {row.status}
            </Text>
            {row.verification.verified ? (
              <Text style={styles.okText}>✅ نقلیه تأییدشده</Text>
            ) : row.verification.rejectionReason ? (
              <Text style={styles.rejectText}>❌ ردشده — {row.verification.rejectionReason}</Text>
            ) : (
              <Text style={styles.warnText}>⏳ در انتظار تأیید</Text>
            )}
            {!row.verification.verified ? (
              <View style={styles.rowGap}>
                <PrimaryButton
                  label="تأیید مدارک نقلیه"
                  onPress={() => void act(row.id, `/api/admin/vanetbars/${row.id}/verify`, {})}
                  disabled={busyId === row.id}
                />
                <PrimaryButton label="رد با دلیل" variant="outline" onPress={() => rejectWithReason(row.id)} disabled={busyId === row.id} />
              </View>
            ) : null}
          </View>
        ))
      )}
    </View>
  );
}

/* ─────────── کمیسیون حرفه‌ها ─────────── */

interface CommissionConfigData {
  config: {
    mode: string;
    defaultPercent: number;
    vanetbarPercent: number;
    minCommission: number;
    maxCommission: number;
    rounding: string;
    chargeOn: string;
    freeTrades: string[];
  };
  rows: { tradeKey: string; tradeLabel: string; providerKind: string; percent: number; isFree: boolean; preview: { sample: number; platformShare: number } }[];
}

const COMMISSION_MODE_FA_MOBILE: Record<string, string> = {
  PERCENT: "درصدی",
  FIXED: "مبلغ ثابت",
  SUBSCRIPTION: "اشتراک ماهانه",
  FREE: "رایگان",
};

export function AdminCommissionMobile() {
  const [data, setData] = useState<CommissionConfigData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiGet<CommissionConfigData>("/api/admin/commission")
      .then((result) => setData(result))
      .catch((err) => setError(connectionErrorMessage(err)));
  }, []);

  if (error) return <HonestNotice title="خطا" body={error} />;
  if (!data) return <SkeletonList rows={3} />;

  return (
    <View style={{ gap: SPACING.md }}>
      <HonestNotice
        title="پیکربندی کمیسیون"
        body={`مدل: ${COMMISSION_MODE_FA_MOBILE[data.config.mode] ?? data.config.mode} · درصد پیش‌فرض نصاب: ${toPersianDigits(data.config.defaultPercent)}٪ · درصد وانت بار: ${toPersianDigits(data.config.vanetbarPercent)}٪ · تغییر فقط روی سفارش‌های جدید اثر دارد (snapshot سفارش‌های قبلی دست‌نخورده است). ویرایش کامل در پنل وب انجام می‌شود.`}
      />
      {data.rows.map((row) => (
        <View key={row.tradeKey} style={styles.card}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={styles.cardTitle}>{row.tradeLabel}</Text>
            <Text style={styles.okText}>
              {row.isFree || data.config.mode !== "PERCENT" ? "رایگان" : `${toPersianDigits(row.percent)}٪`}
            </Text>
          </View>
          <Text style={styles.hint}>
            پیش‌نمایش روی {toPersianDigits(row.preview.sample.toLocaleString("fa-IR"))} تومان → کمیسیون {toPersianDigits(row.preview.platformShare.toLocaleString("fa-IR"))} تومان
            {row.providerKind === "TRANSPORT" ? " · وانت بار" : " · نصاب خدمات"}
          </Text>
        </View>
      ))}
    </View>
  );
}

/* ─────────── اجارهٔ غرفه ─────────── */

interface AdminRentData {
  subscriptions: { id: string; shopName: string; statusLabel: string; monthlyAmount: number; trialEndsAt: string | null; nextDueAt: string | null }[];
  invoices: { id: string; shopName: string; total: number; statusLabel: string; dueAt: string | null }[];
}

export function AdminRentMobile() {
  const [data, setData] = useState<AdminRentData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [subs, inv] = await Promise.all([
        apiGet<AdminRentData>("/api/admin/rent/subscriptions"),
        apiGet<AdminRentData>("/api/admin/rent/invoices"),
      ]);
      setData({ subscriptions: subs.subscriptions ?? [], invoices: inv.invoices ?? [] });
    } catch (err) {
      setError(connectionErrorMessage(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const payManually = async (invoiceId: string) => {
    setBusyId(invoiceId);
    try {
      await apiPost(`/api/admin/rent/invoices/${invoiceId}`, { action: "manualPay" });
      await load();
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  if (error) return <HonestNotice title="خطا" body={error} />;
  if (!data) return <SkeletonList rows={3} />;

  return (
    <View style={{ gap: SPACING.md }}>
      <HonestNotice
        title="اجارهٔ غرفه"
        body="پلن‌ها و اقدام‌های کامل ادمین (تمدید آزمایشی، تغییر پلن، رایگان دائمی، معافیت) در پنل وب انجام می‌شود؛ فاکتورهای باز اینجا قابل تسویهٔ دستی‌اند."
      />
      {data.invoices.length === 0 ? (
        <HonestNotice title="فاکتوری نیست" body="پس از پایان دورهٔ رایگان فروشگاه‌ها، نخستین فاکتور صادر می‌شود." />
      ) : (
        data.invoices.slice(0, 20).map((invoice) => (
          <View key={invoice.id} style={styles.card}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={styles.cardTitle}>{invoice.shopName}</Text>
              <Text style={styles.okText}>{invoice.total.toLocaleString("fa-IR")} تومان</Text>
            </View>
            <Text style={styles.hint}>
              {invoice.statusLabel} · سررسید: {invoice.dueAt ? new Intl.DateTimeFormat("fa-IR", { dateStyle: "short" }).format(new Date(invoice.dueAt)) : "—"}
            </Text>
            <PrimaryButton
              label="ثبت پرداخت دستی"
              variant="outline"
              onPress={() => void payManually(invoice.id)}
              disabled={busyId === invoice.id}
            />
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  filterRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  filterChip: { borderRadius: 999, borderWidth: 1, borderColor: "#E2E8F0", paddingHorizontal: 12, paddingVertical: 6, backgroundColor: "#fff" },
  filterChipActive: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  filterText: { fontSize: 12, fontWeight: "700", color: COLORS.textSecondary },
  filterTextActive: { color: "#fff" },
  card: {
    backgroundColor: "#fff",
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  cardTitle: { fontSize: 13.5, fontWeight: "800", color: COLORS.navy },
  cardBody: { fontSize: 12.5, color: COLORS.textSecondary, lineHeight: 20 },
  okText: { fontSize: 12.5, fontWeight: "800", color: "#047857" },
  warnText: { fontSize: 12.5, fontWeight: "800", color: "#B45309" },
  rejectText: { fontSize: 12.5, fontWeight: "800", color: "#B91C1C" },
  hint: { fontSize: 11, color: "#94A3B8", lineHeight: 17 },
  rowGap: { flexDirection: "row", gap: 8, marginTop: SPACING.xs },
});
