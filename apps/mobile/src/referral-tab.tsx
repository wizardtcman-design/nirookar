import { Ionicons } from "@expo/vector-icons";
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useCallback, useEffect, useState, type ReactElement } from "react";

import { ConnectionBanner, SkeletonList } from "./ui";
import { COLORS, RADII, SPACING } from "./theme";
import { apiGet, connectionErrorMessage, getApiBaseUrl, getSessionToken } from "./lib/api-client";
import { formatJalaliDateTime, formatToman } from "./orders-shared";
import { toPersianDigits } from "@shared/installer-catalog";

/**
 * تب «🔗 لینک معرف» فروشگاه — بیلد 023 (هم‌ترازی کامل با وب).
 *
 *  - GET /api/shop/referral-link  → کد + URL + پنجره اعتبار + سهم فروشگاه
 *  - GET /api/shop/referral-earnings → آمار کلیک‌ها + ثبت‌نام‌ها + درآمد + ردیف‌ها
 *  - GET /api/shop/referral-qr → تصویر PNG محافظت‌شده با توکن نشست
 *    (نمایش با Image + هدر Authorization — بدون هیچ کتابخانه QR/اشتراک جدید؛
 *    اشتراک‌گذاری با Share هسته React Native انجام می‌شود.)
 *
 * دو درخواست با Promise.allSettled — خرابی یکی، دیگری را نمی‌کُشد.
 */

interface ReferralLinkData {
  ok: boolean;
  code: string;
  url: string;
  windowDays: number;
  sharePercent: number;
}

interface ReferralEarningRow {
  id: string;
  orderId: string;
  commissionBaseAmount: number;
  shopSharePercent: number;
  shopShareAmount: number;
  createdAt: string;
}

interface ReferralEarningsData {
  ok: boolean;
  stats: {
    clicks24h: number;
    clicks7d: number;
    clicksTotal: number;
    registrations: number;
    totalEarned: number;
    earnings: ReferralEarningRow[];
  };
}

export function ReferralTab(): ReactElement {
  const [link, setLink] = useState<ReferralLinkData | null>(null);
  const [stats, setStats] = useState<ReferralEarningsData["stats"] | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  /* تصویر QR — محافظت‌شده با توکن نشست (بدون کتابخانه جدید) */
  const [qrBase, setQrBase] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [qrLoading, setQrLoading] = useState(true);
  const [qrFailed, setQrFailed] = useState(false);

  const load = useCallback(async () => {
    setLinkError(null);
    setStatsError(null);
    const [linkResult, earningsResult] = await Promise.allSettled([
      apiGet<ReferralLinkData>("/api/shop/referral-link"),
      apiGet<ReferralEarningsData>("/api/shop/referral-earnings"),
    ]);
    if (linkResult.status === "fulfilled") {
      setLink(linkResult.value);
      setLinkError(null);
    } else {
      setLink(null);
      setLinkError(connectionErrorMessage(linkResult.reason));
    }
    if (earningsResult.status === "fulfilled") {
      setStats(earningsResult.value.stats);
      setStatsError(null);
    } else {
      setStats(null);
      setStatsError(connectionErrorMessage(earningsResult.reason));
    }
    setLoading(false);
    setRefreshing(false);
  }, []);

  /* آدرس پایه + توکن برای تصویر QR */
  useEffect(() => {
    let alive = true;
    void (async () => {
      const [base, sessionToken] = await Promise.all([getApiBaseUrl(), getSessionToken()]);
      if (!alive) return;
      setQrBase(base);
      setToken(sessionToken);
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void load();
  }, [load]);

  /** اشتراک‌گذاری/کپی با Share هسته React Native — بدون پکیج جدید */
  async function shareLink() {
    if (!link?.url) return;
    try {
      const result = await Share.share({
        message: `لینک معرف فروشگاه من در نیروکار: ${link.url}`,
      });
      if (result.action === Share.dismissedAction) {
        /* کاربر شیت اشتراک را بست — اقدامی لازم نیست */
      }
    } catch {
      /* خطای شیت اشتراک — صادقانه نادیده گرفته می‌شود */
    }
  }

  const qrUrl = qrBase ? `${qrBase}/api/shop/referral-qr` : null;
  const qrSource =
    qrUrl && token
      ? { uri: qrUrl, headers: { Authorization: `Bearer ${token}` } }
      : qrUrl
        ? { uri: qrUrl }
        : null;

  return (
    <ScrollView
      nestedScrollEnabled
      showsVerticalScrollIndicator={false}
      contentContainerStyle={referralStyles.scrollContent}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.teal} colors={[COLORS.teal]} />
      }
    >
      <View style={referralStyles.sectionCard}>
        <View style={referralStyles.sectionHeaderRow}>
          <Ionicons name="link-outline" size={16} color={COLORS.navy} />
          <Text style={referralStyles.sectionCardTitle}>🔗 لینک معرف من</Text>
          {link?.code ? (
            <View style={referralStyles.codeChip}>
              <Text style={referralStyles.codeChipText}>{link.code}</Text>
            </View>
          ) : null}
        </View>

        {loading ? (
          <SkeletonList rows={2} />
        ) : (
          <>
            {/* ── لینک معرف ── */}
            {linkError ? (
              <ConnectionBanner
                message={linkError}
                onRetry={() => {
                  setLoading(true);
                  void load();
                }}
                busy={loading}
              />
            ) : link ? (
              <>
                <TextInput
                  value={link.url}
                  editable={false}
                  selectTextOnFocus
                  multiline={false}
                  numberOfLines={1}
                  style={referralStyles.urlBox}
                />
                <Text style={referralStyles.hintText}>
                  لینک را نگه دارید و کپی کنید — یا با دکمه زیر، شیت اشتراک‌گذاری سیستم امکان کپی هم می‌دهد.
                </Text>
                <PressableShareButton onPress={() => void shareLink()} />
                <View style={referralStyles.infoChipsRow}>
                  <View style={referralStyles.infoChip}>
                    <Text style={referralStyles.infoChipText}>
                      پنجره اعتبار {toPersianDigits(link.windowDays)} روز
                    </Text>
                  </View>
                  <View style={referralStyles.infoChip}>
                    <Text style={referralStyles.infoChipText}>
                      سهم شما {toPersianDigits(link.sharePercent)}٪ از کمیسیون پلتفرم
                    </Text>
                  </View>
                </View>
              </>
            ) : null}

            {/* ── تصویر QR از سرور (توکن-محافظت‌شده) ── */}
            <View style={referralStyles.qrCard}>
              {qrSource && !qrFailed ? (
                <View style={referralStyles.qrImageWrap}>
                  <Image
                    source={qrSource}
                    style={referralStyles.qrImage}
                    resizeMode="contain"
                    onError={() => {
                      setQrFailed(true);
                      setQrLoading(false);
                    }}
                    onLoadEnd={() => setQrLoading(false)}
                  />
                  {qrLoading ? (
                    <View style={referralStyles.qrLoadingOverlay} pointerEvents="none">
                      <ActivityIndicator size="small" color={COLORS.teal} />
                    </View>
                  ) : null}
                </View>
              ) : token ? (
                <Text style={referralStyles.qrFallback}>کد QR موقتاً در دسترس نیست</Text>
              ) : (
                <Text style={referralStyles.qrFallback}>
                  برای نمایش کد QR باید وارد حساب فروشگاه شوید.
                </Text>
              )}
              <Text style={referralStyles.qrHint}>
                مشتری این کد را اسکن می‌کند و مستقیم وارد لینک معرف شما می‌شود.
              </Text>
            </View>

            {/* ── آمار کلیک و ثبت‌نام ── */}
            {statsError ? (
              <ConnectionBanner
                message={statsError}
                onRetry={() => {
                  setLoading(true);
                  void load();
                }}
                busy={loading}
              />
            ) : stats ? (
              <>
                <View style={referralStyles.statRow}>
                  <View style={referralStyles.statCard}>
                    <Text style={referralStyles.statLabel}>کلیک ۲۴ ساعت</Text>
                    <Text style={referralStyles.statValue}>{toPersianDigits(stats.clicks24h)}</Text>
                  </View>
                  <View style={referralStyles.statCard}>
                    <Text style={referralStyles.statLabel}>کلیک ۷ روز</Text>
                    <Text style={referralStyles.statValue}>{toPersianDigits(stats.clicks7d)}</Text>
                  </View>
                </View>
                <View style={referralStyles.statRow}>
                  <View style={referralStyles.statCard}>
                    <Text style={referralStyles.statLabel}>کلیک کل</Text>
                    <Text style={referralStyles.statValue}>{toPersianDigits(stats.clicksTotal)}</Text>
                  </View>
                  <View style={referralStyles.statCard}>
                    <Text style={referralStyles.statLabel}>ثبت‌نام‌ها</Text>
                    <Text style={referralStyles.statValue}>{toPersianDigits(stats.registrations)}</Text>
                  </View>
                </View>
                <View style={referralStyles.earnWideCard}>
                  <Ionicons name="trending-up-outline" size={15} color="#047857" />
                  <Text style={referralStyles.earnWideLabel}>درآمد از معرف</Text>
                  <Text style={referralStyles.earnWideValue}>{formatToman(stats.totalEarned)}</Text>
                </View>

                {/* ── ردیف‌های درآمد ── */}
                <View style={referralStyles.ledgerHeader}>
                  <Text style={referralStyles.ledgerTitle}>💰 ردیف‌های درآمد معرفی</Text>
                  <Text style={referralStyles.ledgerCount}>
                    {toPersianDigits(stats.earnings.length)} ردیف
                  </Text>
                </View>
                {stats.earnings.length === 0 ? (
                  <Text style={referralStyles.emptyNote}>
                    هنوز درآمد معرفی ثبت نشده است — لینک را با مشتریان تازه به اشتراک بگذارید.
                  </Text>
                ) : (
                  <ScrollView
                    style={referralStyles.ledgerScroll}
                    nestedScrollEnabled
                    showsVerticalScrollIndicator={false}
                  >
                    {stats.earnings.map((row) => (
                      <View key={row.id} style={referralStyles.ledgerRow}>
                        <View style={referralStyles.ledgerTopRow}>
                          <Text style={referralStyles.ledgerKind}>
                            سفارش {row.orderId.slice(0, 8).toUpperCase()}
                          </Text>
                          <Text style={referralStyles.ledgerShare}>
                            سهم شما: {formatToman(row.shopShareAmount)}
                          </Text>
                        </View>
                        <Text style={referralStyles.ledgerMeta}>
                          کمیسیون پایه: {formatToman(row.commissionBaseAmount)} — سهم:{" "}
                          {toPersianDigits(row.shopSharePercent)}٪
                        </Text>
                        <Text style={referralStyles.ledgerMeta}>{formatJalaliDateTime(row.createdAt)}</Text>
                      </View>
                    ))}
                  </ScrollView>
                )}
              </>
            ) : null}
          </>
        )}
      </View>
    </ScrollView>
  );
}

/** دکمه اشتراک‌گذاری — حداقل هدف لمسی ۴۴px (قانون مالک) */
function PressableShareButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="اشتراک‌گذاری یا کپی لینک معرف"
      onPress={onPress}
      style={({ pressed }) => [referralStyles.shareButton, pressed && { opacity: 0.9 }]}
    >
      <Text style={referralStyles.shareButtonText}>📤 اشتراک‌گذاری / کپی</Text>
    </Pressable>
  );
}

/* ─────────── استایل‌های مستقل ماژول ─────────── */

const referralStyles = StyleSheet.create({
  scrollContent: { paddingBottom: SPACING.md },
  sectionCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    marginTop: SPACING.md,
    gap: SPACING.sm + 2,
  },
  sectionHeaderRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
    marginBottom: 4,
  },
  sectionCardTitle: { fontSize: 14, fontWeight: "900", color: COLORS.navy, flex: 1, textAlign: "right" },
  codeChip: {
    backgroundColor: COLORS.tealLight,
    borderWidth: 1,
    borderColor: "#99f6e4",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  codeChipText: { fontSize: 10.5, fontWeight: "900", color: COLORS.tealDark, fontVariant: ["tabular-nums"] },

  /* لینک */
  urlBox: {
    minHeight: 48,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.slateLight,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    fontSize: 12,
    fontWeight: "800",
    color: COLORS.navy,
    textAlign: "left",
    fontVariant: ["tabular-nums"],
  },
  hintText: { fontSize: 10.5, lineHeight: 17, color: COLORS.textMuted, textAlign: "right" },
  shareButton: {
    minHeight: 48,
    borderRadius: RADII.md,
    backgroundColor: COLORS.teal,
    alignItems: "center",
    justifyContent: "center",
  },
  shareButtonText: { color: COLORS.white, fontSize: 15, fontWeight: "800" },
  infoChipsRow: { flexDirection: "row-reverse", flexWrap: "wrap", gap: SPACING.sm },
  infoChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.slateLight,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
  },
  infoChipText: { fontSize: 11, fontWeight: "800", color: COLORS.textSecondary, textAlign: "center" },

  /* QR */
  qrCard: {
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    padding: SPACING.md,
    alignItems: "center",
    gap: SPACING.sm,
  },
  qrImageWrap: { width: 200, height: 200, borderRadius: 12, overflow: "hidden" },
  qrImage: { width: 200, height: 200, borderRadius: 12 },
  qrLoadingOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.6)",
  },
  qrFallback: { fontSize: 12, lineHeight: 19, fontWeight: "700", color: COLORS.textSecondary, textAlign: "center", paddingVertical: SPACING.lg },
  qrHint: { fontSize: 10, lineHeight: 16, color: COLORS.textMuted, textAlign: "center" },

  /* آمار */
  statRow: { flexDirection: "row-reverse", gap: SPACING.sm },
  statCard: {
    flex: 1,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.slateLight,
    padding: SPACING.md,
    gap: 4,
  },
  statLabel: { fontSize: 11, fontWeight: "700", color: COLORS.textSecondary, textAlign: "right" },
  statValue: { fontSize: 14, fontWeight: "900", color: COLORS.navy, textAlign: "right", fontVariant: ["tabular-nums"] },
  earnWideCard: {
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: "#a7f3d0",
    backgroundColor: "#ecfdf5",
    padding: SPACING.md,
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
  },
  earnWideLabel: { flex: 1, fontSize: 12, fontWeight: "900", color: "#047857", textAlign: "right" },
  earnWideValue: { fontSize: 14, fontWeight: "900", color: "#047857", fontVariant: ["tabular-nums"] },

  /* فهرست درآمد */
  ledgerHeader: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
  },
  ledgerTitle: { fontSize: 12.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  ledgerCount: { fontSize: 10.5, color: COLORS.textMuted },
  ledgerScroll: { maxHeight: 320 },
  ledgerRow: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingVertical: 10,
    gap: 4,
  },
  ledgerTopRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  ledgerKind: { fontSize: 12, fontWeight: "900", color: COLORS.navy, textAlign: "right", fontVariant: ["tabular-nums"] },
  ledgerShare: { fontSize: 12, fontWeight: "900", color: "#047857", fontVariant: ["tabular-nums"] },
  ledgerMeta: { fontSize: 10, color: COLORS.textMuted, textAlign: "right" },
  emptyNote: {
    fontSize: 11,
    lineHeight: 19,
    color: COLORS.textMuted,
    textAlign: "right",
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
});
