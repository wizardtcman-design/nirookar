import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useState } from "react";

import { AppShell, HonestNotice, PrimaryButton } from "../src/ui";
import { COLORS, RADII, SPACING } from "../src/theme";
import { useSession } from "../src/session";
import {
  InstallerBadges,
  InstallerStarRow,
  getInstallerByShowcaseId,
  installerMembershipLine,
  installerSpecialtiesLine,
  installerTradesLine,
  useShowcase,
} from "../src/showcase";
import { CITY_FALLBACK_LABEL, COLLUSION_LOCK_MESSAGE, toPersianDigits } from "@shared/installer-catalog";
import { getTradeEmoji, getTradeLabel } from "@shared/trades";
import { calculateInstallerRating, TRUST_SCORE_FA } from "@shared/rating";
import { DEFAULT_PLATFORM_SETTINGS } from "@shared/platform-settings";

/**
 * پروفایل عمومی نصاب — بیلد 011 (گام ۴ بخش اول).
 *
 * ویترین عمومی مشتری: نمونه‌کار، نظرات و نشان‌ها بدون هیچ داده تماسی.
 *
 * ⚠️ قفل ضد تبانی (دستور مالک): شماره تماس و آدرس نصاب هرگز در این صفحه
 *    نمایش داده نمی‌شود؛ متن قفل COLLUSION_LOCK_MESSAGE فقط پس از ثبت سفارش
 *    و پرداخت امانی باز می‌شود.
 *
 * ⚠️ شفافیت: دکمه «درخواست نصب» هیچ موفقیتی جعلی نشان نمی‌دهد — ثبت درخواست
 *    در گام ۵ فعال می‌شود (نقشه راه تأییدشده).
 */

export default function InstallerScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useSession();
  const { isFavorite, toggleFavorite } = useShowcase();

  const [orderNotice, setOrderNotice] = useState(false);
  const [loginHint, setLoginHint] = useState(false);

  const installer = getInstallerByShowcaseId(String(id ?? ""));

  if (!installer) {
    return (
      <AppShell active="home" title="پروفایل نصاب">
        <View style={styles.notFoundCard}>
          <Ionicons name="search-outline" size={28} color={COLORS.textMuted} />
          <Text style={styles.notFoundText}>نصاب یافت نشد</Text>
          <Text style={styles.notFoundHint}>این نصاب ممکن است از ویترین حذف شده باشد.</Text>
          <PrimaryButton label="بازگشت به خانه" onPress={() => router.replace("/")} />
        </View>
      </AppShell>
    );
  }

  const isCustomer = user?.role === "customer";
  const favorite = isFavorite(installer.showcaseId);

  // بیلد 013 — ستاره و شاخص‌های اعتبار با موتور مشترک و تنظیمات پلتفرم
  const trustRating = calculateInstallerRating(
    {
      punctualityScore: installer.punctualityScore,
      satisfactionScore: installer.satisfactionScore,
      qualityScore: installer.qualityScore,
    },
    DEFAULT_PLATFORM_SETTINGS,
  );
  const trustItems = [
    { key: TRUST_SCORE_FA.punctuality, value: installer.punctualityScore },
    { key: TRUST_SCORE_FA.satisfaction, value: installer.satisfactionScore },
    { key: TRUST_SCORE_FA.quality, value: installer.qualityScore },
  ] as const;

  // گارانتی نصب — کاملاً پویا از تنظیمات پلتفرم؛ هیچ ماه هاردکد نشده است
  const warrantyMonths = DEFAULT_PLATFORM_SETTINGS.warrantyCategories.length
    ? Math.max(...DEFAULT_PLATFORM_SETTINGS.warrantyCategories.map((category) => category.months))
    : null;
  const warrantyText = !DEFAULT_PLATFORM_SETTINGS.warrantyEnabled
    ? null
    : warrantyMonths && warrantyMonths > 0
      ? `گارانتی نصب تا ${toPersianDigits(warrantyMonths)} ماه`
      : "گارانتی نصب طبق تنظیمات پلتفرم";

  const handleOrderPress = () => {
    // هیچ سفارش جعلی ثبت نمی‌شود — فقط اعلان صادقانه نقشه راه نمایش داده می‌شود
    setOrderNotice(true);
  };

  const handleFavoritePress = () => {
    if (!isCustomer) {
      setLoginHint(true);
      return;
    }
    toggleFavorite(installer.showcaseId);
  };

  return (
    <AppShell active="home" title={installer.fullName}>
      {/* ۱) کارت معرفی */}
      <View style={styles.headerCard}>
        <View style={styles.avatarWrap}>
          <Ionicons name="person" size={30} color={COLORS.navy} />
        </View>
        <Text style={styles.fullName}>{installer.fullName}</Text>
        {/* بیلد 013 — شغل از رجیستری مشاغل */}
        <Text style={styles.tradesLine}>{installerTradesLine(installer)}</Text>
        {/* بیلد 013 — روزشمار عضویت */}
        <Text style={styles.membershipLine}>{installerMembershipLine(installer)}</Text>
        <Text style={styles.specialtiesLine}>{installerSpecialtiesLine(installer)}</Text>
        <InstallerStarRow rating={trustRating.stars} ratingCount={installer.ratingCount} />
        <View style={styles.headerStatsRow}>
          <Text style={styles.headerStat}>📦 {toPersianDigits(installer.completedJobs)} نصب موفق</Text>
          <Text style={styles.headerStat}>🕐 سابقه {toPersianDigits(installer.experienceYears)} سال</Text>
          <Text style={styles.headerStat}>📍 {CITY_FALLBACK_LABEL}</Text>
        </View>
      </View>

      {/* ۲) نشان ضمانت سفته + نصاب منتخب فروشگاه */}
      <View style={styles.badgesWrap}>
        <InstallerBadges installer={installer} />
      </View>

      {/* ۳) درباره نصاب — بدون هیچ شماره و آدرس */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="document-text-outline" size={16} color={COLORS.navy} />
          <Text style={styles.sectionTitle}>درباره نصاب</Text>
        </View>
        <Text style={styles.bioText}>{installer.bio}</Text>
        <Text style={styles.bioWorkNote}>
          سابقه کار: {toPersianDigits(installer.experienceYears)} سال فعالیت حرفه‌ای در نصب و دکوراسیون داخلی.
        </Text>
      </View>

      {/* ۳-ب) شاخص‌های اعتبار — Trust Score Engine (بیلد 013) */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="star" size={16} color="#f59e0b" />
          <Text style={styles.sectionTitle}>شاخص‌های اعتبار</Text>
          <Text style={styles.trustScoreBadge}>
            {trustRating.label} — {toPersianDigits(trustRating.score)} از ۱۰۰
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

      {/* ۵) خط گارانتی — پویا از تنظیمات پلتفرم */}
      {warrantyText ? (
        <View style={styles.warrantyRow}>
          <Ionicons name="checkmark-circle" size={16} color={COLORS.tealDark} />
          <Text style={styles.warrantyText}>✔ {warrantyText}</Text>
        </View>
      ) : null}

      {/* ۶) نمونه‌کارها — گالری واقعی با تصاویر فشرده‌شده ۲۰۰KB (بیلد 013) */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="images-outline" size={16} color={COLORS.navy} />
          <Text style={styles.sectionTitle}>نمونه‌کارها</Text>
        </View>
        <View style={styles.portfolioList}>
          {installer.portfolio.map((item) => (
            <View key={item.title} style={styles.portfolioItem}>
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
      </View>

      {/* ۷) نظرات مشتریان قبلی */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="chatbubble-ellipses-outline" size={16} color={COLORS.navy} />
          <Text style={styles.sectionTitle}>نظرات مشتریان قبلی</Text>
        </View>
        <View style={styles.reviewList}>
          {installer.reviews.map((review) => (
            <View key={review.authorName} style={styles.reviewItem}>
              <View style={styles.reviewHeadRow}>
                <Text style={styles.reviewAuthor}>{review.authorName}</Text>
                <InstallerStarRow rating={review.rating} small />
              </View>
              <Text style={styles.reviewText}>{review.text}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* اعلان صادقانه ثبت درخواست — بدون هیچ موفقیت جعلی */}
      {orderNotice ? (
        <View style={styles.actionNotice}>
          <HonestNotice
            title="نقشه راه"
            body="ثبت درخواست نصب در گام ۵ فعال می‌شود — طبق نقشه راه تأییدشده"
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
