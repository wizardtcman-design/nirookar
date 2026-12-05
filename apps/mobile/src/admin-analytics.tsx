import { Ionicons } from "@expo/vector-icons";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useCallback, useEffect, useState } from "react";

import { toPersianDigits } from "@shared/installer-catalog";

import { apiGet, connectionErrorMessage } from "./lib/api-client";
import { COLORS, RADII, SPACING } from "./theme";
import { ConnectionBanner, SkeletonList } from "./ui";

/**
 * آمار خودکار پلتفرم موبایل — بیلد 021 (دستور مالک بخش ۲.۴).
 *
 * layout تک‌ستونه: KPI Cards ۲×۲ + نمودار ستونی سبک (View خالص — بدون
 * کتابخانه سنگین برای حجم APK) + انتخاب بازه + تازه‌سازی دستی.
 * همان API وب: GET /api/admin/analytics/overview + timeseries.
 */

interface AnalyticsStats {
  installs: { total: number; newInRange: number; growth: number | null; android: number; ios: number; web: number };
  users: {
    total: number;
    byRole: { customer: number; installer: number; shop: number };
    newInRange: number;
    growth: number | null;
    pendingVerification: number;
  };
  active: { dau: number; dauGrowth: number | null; wau: number; mau: number };
  engagement: {
    totalOrders: number;
    ordersInRange: number;
    ordersGrowth: number | null;
    ordersCompleted: number;
    ordersCancelled: number;
    escrowHeldTotal: number;
    revenuePlatform: number;
    revenueGrowth: number | null;
    totalChats: number;
    chatsToday: number;
    totalPosts: number;
    openPosts: number;
    totalPortfolios: number;
  };
  conversion: { registerToOrderRate: number | null; orderCompletionRate: number | null };
}

interface RecentEvent {
  id: string;
  eventType: string;
  eventLabel: string;
  eventEmoji: string;
  userName: string;
  platform: string;
  path: string | null;
  createdAt: string;
}

interface OverviewResponse {
  ok: boolean;
  stats: AnalyticsStats;
  recentEvents: RecentEvent[];
}

interface SeriesResponse {
  series: { date: string; value: number }[];
}

const RANGES = [
  { id: "today", label: "امروز" },
  { id: "7d", label: "۷ روز" },
  { id: "30d", label: "۳۰ روز" },
  { id: "90d", label: "۹۰ روز" },
  { id: "all", label: "کل" },
];

const METRICS = [
  { id: "users", label: "کاربران" },
  { id: "orders", label: "سفارش‌ها" },
  { id: "installs", label: "نصب‌ها" },
  { id: "dau", label: "فعال روزانه" },
];

const METRIC_LABELS: Record<string, string> = {
  users: "کاربران جدید",
  orders: "سفارش‌ها",
  installs: "نصب‌ها",
  dau: "کاربران فعال",
};

function faNumber(value: number): string {
  return toPersianDigits(value.toLocaleString("fa-IR"));
}

function formatShamsiShort(isoDate: string): string {
  try {
    return new Intl.DateTimeFormat("fa-IR", { month: "short", day: "numeric" }).format(new Date(`${isoDate}T00:00:00`));
  } catch {
    return isoDate;
  }
}

function formatTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("fa-IR", { dateStyle: "short", timeStyle: "short" }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/** کارت KPI با growth صادقانه */
function KpiCard({ emoji, label, value, growth }: { emoji: string; label: string; value: string; growth: number | null }) {
  return (
    <View style={styles.kpiCard}>
      <Text style={styles.kpiEmoji} aria-hidden>
        {emoji}
      </Text>
      <Text style={styles.kpiValue}>{value}</Text>
      <Text style={styles.kpiLabel}>{label}</Text>
      {growth !== null ? (
        <Text style={[styles.kpiGrowth, { color: growth >= 0 ? "#047857" : "#b91c1c" }]}>
          {growth >= 0 ? "▲" : "▼"} {toPersianDigits(Math.abs(growth))}٪
        </Text>
      ) : null}
    </View>
  );
}

/** نمودار ستونی سبک با View خالص — بدون react-native-svg (حجم APK) */
function BarChartLite({ series }: { series: { date: string; value: number }[] }) {
  const max = Math.max(1, ...series.map((point) => point.value));
  return (
    <View style={styles.chartWrap}>
      <View style={styles.chartBars}>
        {series.map((point) => (
          <View key={point.date} style={styles.chartBarSlot}>
            <View
              style={[
                styles.chartBar,
                {
                  height: `${Math.max(4, Math.round((point.value / max) * 100))}%` as unknown as number,
                  backgroundColor: point.value === 0 ? COLORS.border : COLORS.teal,
                },
              ]}
            />
          </View>
        ))}
      </View>
      <View style={styles.chartLabels}>
        {series
          .filter((_, index) => index % Math.ceil(series.length / 5) === 0)
          .map((point) => (
            <Text key={point.date} style={styles.chartLabel}>
              {formatShamsiShort(point.date)}
            </Text>
          ))}
      </View>
    </View>
  );
}

export function AdminAnalytics() {
  const [stats, setStats] = useState<AnalyticsStats | null>(null);
  const [events, setEvents] = useState<RecentEvent[]>([]);
  const [series, setSeries] = useState<{ date: string; value: number }[]>([]);
  const [metric, setMetric] = useState("users");
  const [range, setRange] = useState("7d");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const overview = await apiGet<OverviewResponse>(`/api/admin/analytics/overview?range=${range}`);
      setStats(overview.stats);
      setEvents(overview.recentEvents ?? []);
      const seriesData = await apiGet<SeriesResponse>(`/api/admin/analytics/timeseries?metric=${metric}&range=7d`);
      setSeries(seriesData.series ?? []);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [range, metric]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <View style={styles.wrap}>
      <View style={styles.rangeRow}>
        {RANGES.map((item) => (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            onPress={() => setRange(item.id)}
            style={({ pressed }) => [styles.rangeChip, range === item.id && styles.rangeChipActive, pressed && { opacity: 0.85 }]}
          >
            <Text style={[styles.rangeChipText, range === item.id && styles.rangeChipTextActive]}>{item.label}</Text>
          </Pressable>
        ))}
        <Pressable accessibilityRole="button" onPress={() => void load()} style={styles.refreshButton}>
          <Ionicons name="refresh" size={14} color={COLORS.navy} />
        </Pressable>
      </View>

      {loading ? (
        <SkeletonList rows={4} />
      ) : error ? (
        <ConnectionBanner message={error} onRetry={() => void load()} busy={loading} />
      ) : stats ? (
        <ScrollView showsVerticalScrollIndicator={false} style={styles.scroll}>
          {/* KPI Cards — ردیف اول ۲×۲ */}
          <View style={styles.kpiGrid}>
            <KpiCard emoji="🚀" label="نصب کل" value={faNumber(stats.installs.total)} growth={stats.installs.growth} />
            <KpiCard emoji="👥" label="کاربران کل" value={faNumber(stats.users.total)} growth={stats.users.growth} />
            <KpiCard emoji="🔥" label="فعال امروز" value={faNumber(stats.active.dau)} growth={stats.active.dauGrowth} />
            <KpiCard emoji="💰" label="درآمد (سندباکس)" value={faNumber(stats.engagement.revenuePlatform)} growth={stats.engagement.revenueGrowth} />
          </View>
          <Text style={styles.kpiNote}>
            WAU: {faNumber(stats.active.wau)} — MAU: {faNumber(stats.active.mau)} — نصب اندروید: {faNumber(stats.installs.android)} / وب: {faNumber(stats.installs.web)}
          </Text>

          {/* KPI ردیف دوم */}
          <View style={styles.kpiGrid}>
            <KpiCard emoji="📦" label="سفارش‌های فعال" value={faNumber(Math.max(0, stats.engagement.totalOrders - stats.engagement.ordersCompleted - stats.engagement.ordersCancelled))} growth={null} />
            <KpiCard emoji="💬" label="گفتگوهای امروز" value={faNumber(stats.engagement.chatsToday)} growth={null} />
            <KpiCard emoji="📢" label="آگهی‌های باز" value={faNumber(stats.engagement.openPosts)} growth={null} />
            <KpiCard emoji="🔐" label="امانی بلوکه‌شده" value={faNumber(stats.engagement.escrowHeldTotal)} growth={null} />
          </View>

          {/* نمودار روند */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>📈 روند ۷ روز اخیر</Text>
            <View style={styles.metricRow}>
              {METRICS.map((item) => (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  onPress={() => setMetric(item.id)}
                  style={[styles.metricChip, metric === item.id && styles.metricChipActive]}
                >
                  <Text style={[styles.metricChipText, metric === item.id && styles.metricChipTextActive]}>{item.label}</Text>
                </Pressable>
              ))}
            </View>
            <BarChartLite series={series} />
            {series.every((point) => point.value === 0) ? (
              <Text style={styles.emptyChartNote}>داده‌ای برای این بازه ثبت نشده</Text>
            ) : null}
          </View>

          {/* ترکیب نقش‌ها */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>🧩 ترکیب کاربران بر اساس نقش</Text>
            {(() => {
              const total = Math.max(1, stats.users.byRole.customer + stats.users.byRole.installer + stats.users.byRole.shop);
              const rows = [
                { label: "مشتری", value: stats.users.byRole.customer, color: COLORS.teal },
                { label: "نصاب", value: stats.users.byRole.installer, color: "#f59e0b" },
                { label: "فروشگاه", value: stats.users.byRole.shop, color: COLORS.navy },
              ];
              return rows.map((row) => {
                const percent = Math.round((row.value / total) * 100);
                return (
                  <View key={row.label} style={styles.roleRow}>
                    <View style={styles.roleHeaderRow}>
                      <Text style={styles.roleLabel}>{row.label}</Text>
                      <Text style={styles.roleValue}>
                        {faNumber(row.value)} ({toPersianDigits(percent)}٪)
                      </Text>
                    </View>
                    <View style={styles.roleBarBg}>
                      <View style={[styles.roleBar, { width: `${percent}%` as unknown as number, backgroundColor: row.color }]} />
                    </View>
                  </View>
                );
              });
            })()}
          </View>

          {/* آخرین رویدادها */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>🕘 آخرین رویدادهای پلتفرم</Text>
            {events.length === 0 ? (
              <Text style={styles.emptyNote}>هنوز رویدادی ثبت نشده است</Text>
            ) : (
              events.slice(0, 10).map((event) => (
                <View key={event.id} style={styles.eventRow}>
                  <Text style={styles.eventEmoji} aria-hidden>
                    {event.eventEmoji}
                  </Text>
                  <View style={styles.eventBody}>
                    <Text style={styles.eventLabel}>{event.eventLabel}</Text>
                    <Text style={styles.eventMeta}>
                      {event.userName}
                      {event.path ? ` — ${event.path}` : ""}
                    </Text>
                  </View>
                  <Text style={styles.eventTime}>{formatTime(event.createdAt)}</Text>
                </View>
              ))
            )}
          </View>

          {/* نرخ تبدیل */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>🎯 نرخ تبدیل</Text>
            <View style={styles.conversionRow}>
              <View style={styles.conversionBox}>
                <Text style={styles.conversionValue}>
                  {stats.conversion.registerToOrderRate === null ? "—" : `${toPersianDigits(stats.conversion.registerToOrderRate)}٪`}
                </Text>
                <Text style={styles.conversionLabel}>مشتریان سفارش‌دهنده</Text>
              </View>
              <View style={styles.conversionBox}>
                <Text style={styles.conversionValue}>
                  {stats.conversion.orderCompletionRate === null ? "—" : `${toPersianDigits(stats.conversion.orderCompletionRate)}٪`}
                </Text>
                <Text style={styles.conversionLabel}>نرخ تکمیل سفارش</Text>
              </View>
            </View>
          </View>
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: SPACING.sm },
  scroll: { maxHeight: 620 },
  rangeRow: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 6, alignItems: "center" },
  rangeChip: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: COLORS.slateLight,
  },
  rangeChipActive: { backgroundColor: COLORS.teal },
  rangeChipText: { fontSize: 11, fontWeight: "800", color: COLORS.textSecondary },
  rangeChipTextActive: { color: COLORS.white },
  refreshButton: {
    width: 32,
    height: 32,
    borderRadius: 999,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
  },
  kpiGrid: { flexDirection: "row-reverse", flexWrap: "wrap", gap: SPACING.sm },
  kpiCard: {
    flexBasis: "48%",
    flexGrow: 1,
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: 3,
  },
  kpiEmoji: { fontSize: 17 },
  kpiValue: { fontSize: 20, fontWeight: "900", color: COLORS.navy },
  kpiLabel: { fontSize: 10.5, fontWeight: "700", color: COLORS.textSecondary },
  kpiGrowth: { fontSize: 10, fontWeight: "900" },
  kpiNote: { fontSize: 10.5, fontWeight: "700", color: COLORS.textMuted, textAlign: "right", paddingHorizontal: 4 },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  cardTitle: { fontSize: 13, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  metricRow: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 6 },
  metricChip: { paddingVertical: 5, paddingHorizontal: 10, borderRadius: 999, backgroundColor: COLORS.slateLight },
  metricChipActive: { backgroundColor: COLORS.navy },
  metricChipText: { fontSize: 10, fontWeight: "800", color: COLORS.textSecondary },
  metricChipTextActive: { color: COLORS.white },
  chartWrap: { gap: 6 },
  chartBars: {
    height: 110,
    flexDirection: "row-reverse",
    alignItems: "flex-end",
    gap: 3,
  },
  chartBarSlot: { flex: 1, height: "100%", justifyContent: "flex-end", alignItems: "center" },
  chartBar: { width: "70%", borderRadius: 4 },
  chartLabels: { flexDirection: "row-reverse", justifyContent: "space-around" },
  chartLabel: { fontSize: 8.5, color: COLORS.textMuted },
  emptyChartNote: { fontSize: 11, fontWeight: "800", color: COLORS.textMuted, textAlign: "center", paddingVertical: 8 },
  roleRow: { gap: 4 },
  roleHeaderRow: { flexDirection: "row-reverse", justifyContent: "space-between" },
  roleLabel: { fontSize: 11, fontWeight: "800", color: COLORS.text },
  roleValue: { fontSize: 11, fontWeight: "900", color: COLORS.navy },
  roleBarBg: { height: 10, borderRadius: 999, backgroundColor: COLORS.slateLight, overflow: "hidden" },
  roleBar: { height: "100%", borderRadius: 999 },
  eventRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingVertical: 8,
  },
  eventEmoji: { fontSize: 15 },
  eventBody: { flex: 1, minWidth: 0 },
  eventLabel: { fontSize: 11.5, fontWeight: "800", color: COLORS.navy, textAlign: "right" },
  eventMeta: { fontSize: 9.5, color: COLORS.textMuted, textAlign: "right" },
  eventTime: { fontSize: 9.5, color: COLORS.textMuted },
  conversionRow: { flexDirection: "row-reverse", gap: SPACING.sm },
  conversionBox: {
    flex: 1,
    backgroundColor: COLORS.tealLight,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 2,
    alignItems: "center",
  },
  conversionValue: { fontSize: 18, fontWeight: "900", color: COLORS.navy },
  conversionLabel: { fontSize: 10, fontWeight: "700", color: COLORS.tealDark, textAlign: "center" },
  emptyNote: { fontSize: 11.5, fontWeight: "800", color: COLORS.textMuted, textAlign: "center", paddingVertical: 12 },
});
