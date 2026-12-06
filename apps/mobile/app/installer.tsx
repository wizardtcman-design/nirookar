import { Ionicons } from "@expo/vector-icons";
import { useScreenTelemetry } from "../src/hooks/use-screen-telemetry";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useCallback, useEffect, useState } from "react";

import { AppShell, ConnectionBanner, HonestNotice, PrimaryButton, SkeletonList } from "../src/ui";
import { StartChatButton } from "../src/chat";
import { COLORS, RADII, SPACING } from "../src/theme";
import { useSession } from "../src/session";
import { RatingsPanelMobile } from "../src/ratings-complaints";
import { apiGet, connectionErrorMessage } from "../src/lib/api-client";
import {
  InstallerBadges,
  InstallerStarRow,
  installerMembershipLine,
  installerSpecialtiesLine,
  installerTradesLine,
  useShowcase,
  type ApiShowcaseInstaller,
} from "../src/showcase";
import { COLLUSION_LOCK_MESSAGE, toPersianDigits } from "@shared/installer-catalog";
import { getTradeEmoji, getTradeLabel } from "@shared/trades";
import { TRUST_SCORE_FA, type TrustScoreKey } from "@shared/rating";

/**
 * پروفایل عمومی نصاب — بیلد 014: داده واقعی از سرور (GET /api/showcase/installers/[id]).
 *
 * ویترین عمومی مشتری: نمونه‌کار، نظرات و نشان‌ها بدون هیچ داده تماسی.
 *
 * ⚠️ قفل ضد تبانی (دستور مالک): شماره تماس و آدرس نصاب هرگز در این صفحه
 *    نمایش داده نمی‌شود؛ متن قفل COLLUSION_LOCK_MESSAGE فقط پس از ثبت سفارش
 *    و پرداخت امانی باز می‌شود.
 */

/** پروفایل عمومی کامل از سرور — هم‌ساخت ShowcaseInstallerProfile وب */
interface InstallerProfileData extends ApiShowcaseInstaller {
  /** بیلد ۰۱۸ — userId برای شروع گفتگوی چت امن */
  userId: string;
  workHistory: string;
  portfolio: { id: string; title: string; description: string; tradeId: string | null; imageUrl: string | null; imageKb: number | null }[];
  reviews: { id: string; authorName: string; rating: number; text: string }[];
  warrantyEnabled: boolean;
  warrantyMonths: number | null;
  cityLabel: string;
}

export default function InstallerScreen() {
  /* بیلد 021 — Telemetry خودکار صفحه */
  useScreenTelemetry("/installer");

  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useSession();
  const { isFavorite, toggleFavorite } = useShowcase();

  const [orderNotice, setOrderNotice] = useState(false);
  const [loginHint, setLoginHint] = useState(false);
  const [profile, setProfile] = useState<InstallerProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiGet<{ ok: boolean } & InstallerProfileData>(
        `/api/showcase/installers/${encodeURIComponent(String(id ?? ""))}`,
      );
      setProfile(data);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <AppShell active="home" title="پروفایل نصاب">
        <SkeletonList rows={3} />
      </AppShell>
    );
  }

  if (error || !profile) {
    return (
      <AppShell active="home" title="پروفایل نصاب">
        {error ? (
          <ConnectionBanner message={error} onRetry={() => void load()} busy={loading} />
        ) : (
          <View style={styles.notFoundCard}>
            <Ionicons name="search-outline" size={28} color={COLORS.textMuted} />
            <Text style={styles.notFoundText}>نصاب یافت نشد</Text>
            <Text style={styles.notFoundHint}>این نصاب ممکن است از ویترین حذف شده باشد.</Text>
            <PrimaryButton label="بازگشت به خانه" onPress={() => router.replace("/")} />
          </View>
        )}
      </AppShell>
    );
  }

  const isCustomer = user?.role === "customer";
  const favorite = isFavorite(profile.id);

  // شاخص‌های اعتبار واقعی از موتور رتبه‌بندی سرور
  const trustItems = [
    { key: TRUST_SCORE_FA.punctuality, value: profile.punctualityScore ?? 0 },
    { key: TRUST_SCORE_FA.satisfaction, value: profile.satisfactionScore ?? 0 },
    { key: TRUST_SCORE_FA.quality, value: profile.qualityScore ?? 0 },
  ] as const;

  // گارانتی نصب — پویا از تنظیمات سرور (بیلد 014)
  const warrantyText =
    profile.warrantyEnabled && profile.warrantyMonths && profile.warrantyMonths > 0
      ? `گارانتی نصب تا ${toPersianDigits(profile.warrantyMonths)} ماه`
      : profile.warrantyEnabled
        ? "گارانتی نصب طبق تنظیمات پلتفرم"
        : null;

  const handleOrderPress = () => {
    // هیچ سفارش جعلی ثبت نمی‌شود — فقط اعلان صادقانه نقشه راه نمایش داده می‌شود
    setOrderNotice(true);
  };

  const handleFavoritePress = () => {
    if (!isCustomer) {
      setLoginHint(true);
      return;
    }
    void toggleFavorite(profile.id);
  };

  return (
    <AppShell active="home" title={profile.fullName}>
      {/* ۱) کارت معرفی — داده واقعی سرور */}
      <View style={styles.headerCard}>
        <View style={styles.avatarWrap}>
          <Ionicons name="person" size={30} color={COLORS.navy} />
        </View>
        <Text style={styles.fullName}>{profile.fullName}</Text>
        <Text style={styles.tradesLine}>{installerTradesLine(profile)}</Text>
        <Text style={styles.membershipLine}>{installerMembershipLine(profile)}</Text>
        <Text style={styles.specialtiesLine}>{installerSpecialtiesLine(profile)}</Text>
        <InstallerStarRow rating={profile.rating} ratingCount={profile.ratingCount} />
        <View style={styles.headerStatsRow}>
          <Text style={styles.headerStat}>📦 {toPersianDigits(profile.completedJobs)} نصب موفق</Text>
          {profile.experienceYears ? (
            <Text style={styles.headerStat}>🕐 سابقه {toPersianDigits(profile.experienceYears)} سال</Text>
          ) : null}
          <Text style={styles.headerStat}>📍 {profile.cityLabel}</Text>
        </View>
      </View>

      {/* ۲) نشان ضمانت سفته + نصاب منتخب فروشگاه */}
      <View style={styles.badgesWrap}>
        <InstallerBadges installer={profile} />
      </View>

      {/* ۳) درباره نصاب — بدون هیچ شماره و آدرس */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="document-text-outline" size={16} color={COLORS.navy} />
          <Text style={styles.sectionTitle}>درباره نصاب</Text>
        </View>
        <Text style={styles.bioText}>{profile.bio ?? profile.workHistory ?? "بیوگرافی ثبت نشده است."}</Text>
        {profile.experienceYears ? (
          <Text style={styles.bioWorkNote}>
            سابقه کار: {toPersianDigits(profile.experienceYears)} سال فعالیت حرفه‌ای در نصب و دکوراسیون داخلی.
          </Text>
        ) : null}
      </View>

      {/* ۳-ب) شاخص‌های اعتبار — داده واقعی موتور رتبه‌بندی سرور */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="star" size={16} color="#f59e0b" />
          <Text style={styles.sectionTitle}>شاخص‌های اعتبار</Text>
          <Text style={styles.trustScoreBadge}>
            {profile.trustLabel} — {toPersianDigits(profile.trustScore)} از ۱۰۰
          </Text>
        </View>
        <View style={styles.trustBars}>
          {trustItems.map((item) => (
            <View key={item.key} style={styles.trustRow}>
              <Text style={styles.trustLabel}>{item.key}</Text>
              <View style={styles.trustTrack}>
                <View style={[styles.trustFill, { width: `${Math.min(100, Math.max(0, item.value))}%` }]} />
              </View>
              <Text style={styles.trustValue}>{toPersianDigits(item.value)}٪</Text>
            </View>
          ))}
        </View>
        <Text style={styles.trustNote}>
          ستاره با میانگین وزن‌دار سه شاخص بالا محاسبه می‌شود؛ وزن‌ها از تنظیمات پنل مدیریت خوانده می‌شود.
        </Text>
      </View>

      {/* ۴) کارت قفل ضد تبانی — اجباری و برجسته */}
      <View style={styles.collusionLockCard}>
        <View style={styles.collusionLockHeader}>
          <Ionicons name="lock-closed" size={20} color={COLORS.amberText} />
          <Text style={styles.collusionLockTitle}>حریم تماس و سفارش امن</Text>
        </View>
        <Text style={styles.collusionLockText}>{COLLUSION_LOCK_MESSAGE}</Text>
        <Text style={styles.collusionLockSecretLine}>🔒 آدرس و شماره تماس نصاب محرمانه است</Text>
      </View>

      {/* ۵) خط گارانتی — پویا از تنظیمات سرور */}
      {warrantyText ? (
        <View style={styles.warrantyRow}>
          <Ionicons name="checkmark-circle" size={16} color={COLORS.tealDark} />
          <Text style={styles.warrantyText}>✔ {warrantyText}</Text>
        </View>
      ) : null}

      {/* ۶) نمونه‌کارها — گالری واقعی از سرور (بیلد 014) */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="images-outline" size={16} color={COLORS.navy} />
          <Text style={styles.sectionTitle}>نمونه‌کارها</Text>
        </View>
        {profile.portfolio.length === 0 ? (
          <Text style={styles.reviewText}>هنوز نمونه‌کاری ثبت نشده است.</Text>
        ) : (
          <View style={styles.portfolioList}>
            {profile.portfolio.map((item) => (
              <View key={item.id} style={styles.portfolioItem}>
                {item.imageUrl ? (
                  <Image source={{ uri: item.imageUrl }} style={styles.portfolioImage} resizeMode="cover" />
                ) : (
                  <View style={styles.portfolioPlaceholder}>
                    <Text style={styles.portfolioPlaceholderEmoji}>{getTradeEmoji(item.tradeId ?? "") || "📸"}</Text>
                  </View>
                )}
                <View style={styles.portfolioBody}>
                  <View style={styles.portfolioHeadRow}>
                    <Text style={styles.portfolioTitle}>{item.title}</Text>
                    {item.tradeId ? (
                      <Text style={styles.portfolioTrade}>
                        {getTradeEmoji(item.tradeId)} {getTradeLabel(item.tradeId)}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={styles.portfolioDescription}>{item.description}</Text>
                </View>
              </View>
            ))}
          </View>
        )}
      </View>

      {/* ۷) نظرات مشتریان قبلی — از سرور */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="chatbubble-ellipses-outline" size={16} color={COLORS.navy} />
          <Text style={styles.sectionTitle}>نظرات مشتریان قبلی</Text>
        </View>
        {profile.reviews.length === 0 ? (
          <Text style={styles.reviewText}>هنوز نظری ثبت نشده است.</Text>
        ) : (
          <View style={styles.reviewList}>
            {profile.reviews.map((review) => (
              <View key={review.id} style={styles.reviewItem}>
                <View style={styles.reviewHeadRow}>
                  <Text style={styles.reviewAuthor}>{review.authorName}</Text>
                  <InstallerStarRow rating={review.rating} small />
                </View>
                <Text style={styles.reviewText}>{review.text}</Text>
              </View>
            ))}
          </View>
        )}
      </View>

      {/* اعلان صادقانه ثبت درخواست — بدون هیچ موفقیت جعلی */}
      {orderNotice ? (
        <View style={styles.actionNotice}>
          <HonestNotice
            title="نقشه راه"
            body="ثبت درخواست نصب در بیلد 015 فعال می‌شود — طبق نقشه راه تأییدشده"
          />
        </View>
      ) : null}

      {/* راهنمای ورود مشتری برای ذخیره منتخب‌ها — صادقانه */}
      {loginHint && !isCustomer ? (
        <View style={styles.loginHintCard}>
          <Text style={styles.loginHintText}>برای ذخیره منتخب‌ها ابتدا با نقش مشتری وارد شوید</Text>
          <PrimaryButton
            label="ورود / ثبت‌نام مشتری"
            color={COLORS.teal}
            onPress={() => router.push({ pathname: "/login", params: { role: "customer" } })}
            style={styles.loginHintButton}
          />
        </View>
      ) : null}

      {/* ۸) دکمه‌های عمل */}
      <PrimaryButton
        label="🎯 انتخاب این نصاب / درخواست نصب"
        color={COLORS.teal}
        onPress={handleOrderPress}
        style={styles.orderButton}
      />
      {/* بیلد ۰۱۸ — شروع گفتگو: همیشه موجود (نه فقط قبل از سفارش) */}
      {profile ? <StartChatButton peerRole="INSTALLER" peerId={profile.userId ?? profile.id} peerName={profile.fullName} /> : null}
      {/* ── بیلد 025 — امتیاز چندمعیاره نصاب ── */}
      {profile ? <RatingsPanelMobile targetType="INSTALLER" targetId={profile.userId ?? profile.id} /> : null}
      <PrimaryButton
        label={favorite ? "✓ در منتخب‌های من" : "⭐ افزودن به نصاب‌های منتخب من"}
        color={favorite ? COLORS.tealDark : COLORS.textSecondary}
        onPress={handleFavoritePress}
        style={styles.favoriteButton}
      />
    </AppShell>
  );
}

const styles = StyleSheet.create({
  /* کارت معرفی */
  headerCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    alignItems: "center",
    gap: SPACING.sm,
    shadowColor: "#0f172a",
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  avatarWrap: {
    width: 72,
    height: 72,
    borderRadius: 999,
    backgroundColor: COLORS.slateLight,
    alignItems: "center",
    justifyContent: "center",
  },
  fullName: { fontSize: 18, fontWeight: "900", color: COLORS.navy, textAlign: "center" },
  tradesLine: { fontSize: 12.5, fontWeight: "800", color: COLORS.tealDark, textAlign: "center" },
  membershipLine: { fontSize: 11, color: COLORS.textMuted, textAlign: "center" },
  specialtiesLine: { fontSize: 12, lineHeight: 19, color: COLORS.textSecondary, textAlign: "center" },

  /* شاخص‌های اعتبار */
  trustScoreBadge: { fontSize: 11, fontWeight: "900", color: COLORS.tealDark },
  trustBars: { gap: 8 },
  trustRow: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  trustLabel: { width: 84, fontSize: 11.5, fontWeight: "700", color: COLORS.textSecondary, textAlign: "right" },
  trustTrack: { flex: 1, height: 9, borderRadius: 999, backgroundColor: COLORS.slateLight, overflow: "hidden" },
  trustFill: { height: "100%", borderRadius: 999, backgroundColor: COLORS.teal },
  trustValue: { width: 44, fontSize: 11.5, fontWeight: "900", color: COLORS.navy, textAlign: "left" },
  trustNote: { fontSize: 10.5, lineHeight: 17, color: COLORS.textMuted, textAlign: "right" },
  headerStatsRow: { flexDirection: "row-reverse", flexWrap: "wrap", justifyContent: "center", gap: SPACING.md },
  headerStat: { fontSize: 12, fontWeight: "700", color: COLORS.navy },

  /* نشان‌ها */
  badgesWrap: { marginTop: SPACING.md },

  /* بخش‌های عمومی */
  sectionCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    marginTop: SPACING.md,
    gap: SPACING.md,
  },
  sectionHeaderRow: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: "900", color: COLORS.navy, flex: 1, textAlign: "right" },

  /* درباره نصاب */
  bioText: { fontSize: 12, lineHeight: 22, color: COLORS.text, textAlign: "right" },
  bioWorkNote: { fontSize: 11, lineHeight: 19, color: COLORS.textMuted, textAlign: "right" },

  /* قفل ضد تبانی */
  collusionLockCard: {
    backgroundColor: COLORS.amberBg,
    borderColor: COLORS.amberBorder,
    borderWidth: 1,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    marginTop: SPACING.md,
    gap: SPACING.sm,
  },
  collusionLockHeader: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  collusionLockTitle: { fontSize: 14, fontWeight: "900", color: COLORS.amberText, flex: 1 },
  collusionLockText: { fontSize: 13, fontWeight: "700", lineHeight: 22, color: COLORS.amberText, textAlign: "right" },
  collusionLockSecretLine: { fontSize: 12, fontWeight: "800", color: COLORS.amberText, textAlign: "right" },

  /* گارانتی */
  warrantyRow: {
    marginTop: SPACING.md,
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
    backgroundColor: COLORS.tealLight,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
  },
  warrantyText: { flex: 1, fontSize: 12, fontWeight: "800", color: COLORS.tealDark, textAlign: "right" },

  /* نمونه‌کارها */
  portfolioList: { gap: SPACING.sm + 2 },
  portfolioItem: {
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    overflow: "hidden",
  },
  portfolioImage: { width: "100%", height: 160 },
  portfolioPlaceholder: {
    width: "100%",
    height: 92,
    backgroundColor: COLORS.tealLight,
    alignItems: "center",
    justifyContent: "center",
  },
  portfolioPlaceholderEmoji: { fontSize: 26 },
  portfolioBody: { padding: SPACING.md, gap: 4 },
  portfolioHeadRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  portfolioTrade: { fontSize: 10.5, fontWeight: "800", color: COLORS.tealDark },
  portfolioTitle: { fontSize: 13, fontWeight: "800", color: COLORS.navy, flex: 1, minWidth: 0, textAlign: "right" },
  portfolioDescription: { fontSize: 11, lineHeight: 18, color: COLORS.textSecondary, textAlign: "right" },

  /* نظرات */
  reviewList: { gap: SPACING.sm + 2 },
  reviewItem: {
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 6,
  },
  reviewHeadRow: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 8 },
  reviewAuthor: { fontSize: 12, fontWeight: "800", color: COLORS.navy },
  reviewText: { fontSize: 12, lineHeight: 20, color: COLORS.text, textAlign: "right" },

  /* نصاب یافت نشد */
  notFoundCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xl,
    marginTop: SPACING.lg,
    alignItems: "center",
    gap: SPACING.md,
  },
  notFoundText: { fontSize: 16, fontWeight: "900", color: COLORS.navy, textAlign: "center" },
  notFoundHint: { fontSize: 12, color: COLORS.textSecondary, textAlign: "center" },

  /* راهنمای ورود مشتری */
  loginHintCard: {
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    marginTop: SPACING.md,
    gap: SPACING.md,
  },
  loginHintText: { fontSize: 12, fontWeight: "700", lineHeight: 20, color: COLORS.textSecondary, textAlign: "right" },
  loginHintButton: { height: 44 },

  /* دکمه‌ها */
  actionNotice: { marginTop: SPACING.lg },
  orderButton: { marginTop: SPACING.lg },
  favoriteButton: { marginTop: SPACING.md },
});
