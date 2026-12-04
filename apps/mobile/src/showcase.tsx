import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { COLORS, RADII, SPACING } from "./theme";
import {
  AFFILIATED_BADGE_PREFIX,
  CITY_FALLBACK_LABEL,
  COLLATERAL_BADGE_LABEL,
  SEED_SHOWCASE_INSTALLERS,
  buildCustomerPromoBanner,
  sortShowcaseInstallers,
  toPersianDigits,
  type CustomerPromoBanner,
  type ShowcaseInstaller,
} from "@shared/installer-catalog";
import { getSpecialtyLabel } from "@shared/specialties";
import { getTradeLabel } from "@shared/trades";
import { formatMembershipDuration } from "@shared/membership";
import { DEFAULT_PLATFORM_SETTINGS } from "@shared/platform-settings";

/**
 * ویترین نصاب‌ها برای اپ موبایل — بیلد 011 (گام ۴ بخش اول).
 *
 * اپ موبایل در این فاز سرور مستقل ندارد؛ داده ویترین مستقیماً از Seed مشترک
 * (packages/shared/installer-catalog.ts) خوانده می‌شود — بدون هیچ فراخوانی
 * شبکه‌ای جعلی. منتخب‌های مشتری فقط در State نشست جاری نگه‌داری می‌شوند
 * (نمایشیِ درون‌نشست؛ بدون AsyncStorage) و با برچسب صادقانه «نمایشی» در
 * صفحات همراهی می‌شوند.
 *
 * ⚠️ قانون ضد تبانی: داده Seed هیچ شماره تماس و آدرسی ندارد؛ این ماژول نیز
 *    چیزی به داده اضافه نمی‌کند.
 */

/* ─────────── بنر شرایط ویژه مشتری — یک‌بار از تنظیمات پویا ساخته می‌شود ─────────── */

/** بنر خانه موبایل — کاملاً پویا از DEFAULT_PLATFORM_SETTINGS (صفر هاردکد) */
export const MOBILE_PROMO_BANNER: CustomerPromoBanner = buildCustomerPromoBanner(DEFAULT_PLATFORM_SETTINGS);

/* ─────────── کمک‌تابع‌های خواندن Seed ─────────── */

/** یافتن نصاب ویترین با شناسه پایدار showcaseId */
export function getInstallerByShowcaseId(id: string): ShowcaseInstaller | undefined {
  return SEED_SHOWCASE_INSTALLERS.find((installer) => installer.showcaseId === id);
}

/**
 * فیلتر نصاب‌ها بر اساس نوار فیلتر ویترین — بیلد 013:
 * منبع فیلتر، رجیستری مشاغل ساختمانی (SHOWCASE_FILTER_CATEGORIES) است:
 * - «all»: همه نصاب‌ها با ترتیب جدول رقابت ستاره‌ای
 * - بقیه: شغل اصلی یا شغل فرعی نصاب با کلید شغل فعال برابر است
 * اگر ادمین فردا شغل جدیدی فعال کند، بدون تغییر کد کار می‌کند.
 */
export function filterInstallersByTradeKey(tradeKey: string): ShowcaseInstaller[] {
  if (tradeKey === "all") {
    return sortShowcaseInstallers(SEED_SHOWCASE_INSTALLERS);
  }
  const matched = SEED_SHOWCASE_INSTALLERS.filter(
    (installer) => installer.mainTrade === tradeKey || installer.secondaryTrades.includes(tradeKey),
  );
  return sortShowcaseInstallers(matched);
}

/* ─────────── متن منتخب‌ها (بدون هیچ موفقیت جعلی) ─────────── */

interface ShowcaseContextValue {
  /** نقشه منتخب‌های مشتری — کلید showcaseId؛ فقط در نشست جاری (نمایشی) */
  favorites: Record<string, true>;
  /** تغییر وضعیت منتخب — وضعیت جدید (true = افزوده شد) را برمی‌گرداند */
  toggleFavorite: (id: string) => boolean;
  /** آیا این نصاب در منتخب‌هاست؟ */
  isFavorite: (id: string) => boolean;
  /** فهرست منتخب‌ها با ترتیب جدول رقابت ستاره‌ای */
  favoriteList: ShowcaseInstaller[];
}

const ShowcaseContext = createContext<ShowcaseContextValue | null>(null);

/** تأمین‌کننده منتخب‌های ویترین — در ریشه اپ (app/_layout.tsx) نصب می‌شود */
export function ShowcaseProvider({ children }: { children: ReactNode }) {
  const [favorites, setFavorites] = useState<Record<string, true>>({});

  const toggleFavorite = useCallback(
    (id: string): boolean => {
      const nextIsFavorite = !(id in favorites);
      setFavorites((prev) => {
        const next = { ...prev };
        if (nextIsFavorite) {
          next[id] = true;
        } else {
          delete next[id];
        }
        return next;
      });
      return nextIsFavorite;
    },
    [favorites],
  );

  const isFavorite = useMemo(() => (id: string) => id in favorites, [favorites]);

  const favoriteList = useMemo(
    () =>
      sortShowcaseInstallers(
        SEED_SHOWCASE_INSTALLERS.filter((installer) => installer.showcaseId in favorites),
      ),
    [favorites],
  );

  const value = useMemo<ShowcaseContextValue>(
    () => ({ favorites, toggleFavorite, isFavorite, favoriteList }),
    [favorites, toggleFavorite, isFavorite, favoriteList],
  );

  return <ShowcaseContext.Provider value={value}>{children}</ShowcaseContext.Provider>;
}

/** هوک منتخب‌ها — فقط داخل ShowcaseProvider */
export function useShowcase(): ShowcaseContextValue {
  const context = useContext(ShowcaseContext);
  if (!context) {
    throw new Error("useShowcase باید داخل ShowcaseProvider استفاده شود");
  }
  return context;
}

/* ─────────── اجزای نمایش مشترک خانه و پروفایل ─────────── */

/** رنگ نشان رتبه برای سه نفر اول جدول رقابت ستاره‌ای (هم‌خانواده TONE_COLORS پنل) */
const RANK_TOP_COLORS: Record<number, { bg: string; text: string }> = {
  1: { bg: "#f59e0b", text: "#ffffff" },
  2: { bg: "#64748b", text: "#ffffff" },
  3: { bg: "#b45309", text: "#ffffff" },
};

/** ردیف ستاره‌ها — تعداد پرشده = گرد شدن امتیاز؛ متن «۴٫۹ (۱۳۲ نظر)» با ارقام فارسی */
export function InstallerStarRow({ rating, ratingCount, small = false }: { rating: number; ratingCount?: number; small?: boolean }) {
  const filledCount = Math.round(rating);
  const starSize = small ? 12 : 15;
  const ratingText =
    ratingCount && ratingCount > 0
      ? `${toPersianDigits(rating.toFixed(1).replace(".", "٫"))} (${toPersianDigits(ratingCount)} نظر)`
      : null;
  return (
    <View style={styles.starRow}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Ionicons
          key={star}
          name={star <= filledCount ? "star" : "star-outline"}
          size={starSize}
          color={star <= filledCount ? "#f59e0b" : COLORS.textMuted}
        />
      ))}
      {ratingText ? <Text style={[styles.starText, small && styles.starTextSmall]}>{ratingText}</Text> : null}
    </View>
  );
}

/** ردیف نشان‌ها: ضمانت سفته (طلایی) و نصاب منتخب فروشگاه (فیروزه‌ای) — بدون آدرس و شماره */
export function InstallerBadges({ installer }: { installer: ShowcaseInstaller }) {
  if (!installer.collateralVerified && !installer.affiliatedShopName) return null;
  return (
    <View style={styles.badgeRow}>
      {installer.collateralVerified ? (
        <View style={styles.collateralBadge}>
          <Text style={styles.collateralBadgeText}>🛡️ {COLLATERAL_BADGE_LABEL}</Text>
        </View>
      ) : null}
      {installer.affiliatedShopName ? (
        <View style={styles.affiliatedBadge}>
          <Text style={styles.affiliatedBadgeText}>
            🏪 {AFFILIATED_BADGE_PREFIX} {installer.affiliatedShopName}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** خط کوتاه تخصص‌ها — «کابینت، کمد دیواری» */
export function installerSpecialtiesLine(installer: ShowcaseInstaller): string {
  return installer.specialties.map((key) => getSpecialtyLabel(key)).join("، ");
}

/** خط شغل‌ها از رجیستری مشاغل — «🔧 کناف‌کار، نصاب پرده» (بیلد 013) */
export function installerTradesLine(installer: ShowcaseInstaller): string {
  const parts = [getTradeLabel(installer.mainTrade)];
  for (const key of installer.secondaryTrades) parts.push(getTradeLabel(key));
  return `🔧 ${parts.join("، ")}`;
}

/** روزشمار عضویت نصاب — «⏳ عضو نیروکار از ... پیش» (بیلد 013) */
export function installerMembershipLine(installer: ShowcaseInstaller): string {
  return formatMembershipDuration(installer.joinedAt).durationText;
}

interface InstallerCardProps {
  installer: ShowcaseInstaller;
  /** رتبه در جدول رقابت ستاره‌ای — از ۱ */
  rank: number;
}

/** کارت نصاب در جدول رقابت ستاره‌ای صفحه خانه — کل کارت به پروفایل عمومی می‌رود */
export function InstallerCard({ installer, rank }: InstallerCardProps) {
  const router = useRouter();
  const rankTop = rank <= 3 ? RANK_TOP_COLORS[rank] : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`پروفایل نصاب ${installer.fullName}`}
      onPress={() => router.push({ pathname: "/installer", params: { id: installer.showcaseId } })}
      android_ripple={{ color: "rgba(0,0,0,0.06)" }}
      style={({ pressed }) => [styles.installerCard, pressed && { opacity: 0.93 }]}
    >
      <View style={styles.installerHeadRow}>
        <View style={[styles.rankBadge, rankTop ? { backgroundColor: rankTop.bg } : styles.rankBadgePlain]}>
          <Text style={[styles.rankBadgeText, rankTop ? { color: rankTop.text } : styles.rankBadgeTextPlain]}>
            #{toPersianDigits(rank)}
          </Text>
        </View>
        <View style={styles.installerHeadText}>
          <Text style={styles.installerName}>{installer.fullName}</Text>
          {/* بیلد 013 — شغل از رجیستری مشاغل + روزشمار عضویت */}
          <Text style={styles.installerTrades} numberOfLines={2}>{installerTradesLine(installer)}</Text>
          <Text style={styles.installerMembership}>{installerMembershipLine(installer)}</Text>
          <Text style={styles.installerSpecialties} numberOfLines={2}>
            {installerSpecialtiesLine(installer)}
          </Text>
        </View>
      </View>

      <InstallerStarRow rating={installer.rating} ratingCount={installer.ratingCount} />

      <View style={styles.statsRow}>
        <Text style={styles.statItem}>📦 {toPersianDigits(installer.completedJobs)} نصب موفق</Text>
        <Text style={styles.statItem}>🕐 سابقه {toPersianDigits(installer.experienceYears)} سال</Text>
      </View>

      <InstallerBadges installer={installer} />

      <Text style={styles.cityHint}>فعال در {CITY_FALLBACK_LABEL}</Text>
    </Pressable>
  );
}

/* ─────────── استایل‌ها ─────────── */

const styles = StyleSheet.create({
  /* کارت نصاب */
  installerCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm + 2,
    shadowColor: "#0f172a",
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  installerHeadRow: { flexDirection: "row-reverse", alignItems: "flex-start", gap: SPACING.md },
  installerHeadText: { flex: 1, minWidth: 0, gap: 3 },
  installerName: { fontSize: 16, fontWeight: "900", color: COLORS.navy },
  installerTrades: { fontSize: 12, fontWeight: "800", color: COLORS.tealDark },
  installerMembership: { fontSize: 10.5, color: COLORS.textMuted },
  installerSpecialties: { fontSize: 12, lineHeight: 19, color: COLORS.textSecondary },
  rankBadge: {
    minWidth: 40,
    height: 28,
    borderRadius: RADII.md,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  rankBadgePlain: { backgroundColor: COLORS.slateLight },
  rankBadgeText: { fontSize: 13, fontWeight: "900" },
  rankBadgeTextPlain: { color: COLORS.textSecondary },

  /* ستاره‌ها */
  starRow: { flexDirection: "row-reverse", alignItems: "center", gap: 3, flexWrap: "wrap" },
  starText: { fontSize: 12, fontWeight: "800", color: COLORS.textSecondary, marginLeft: 4 },
  starTextSmall: { fontSize: 11, fontWeight: "700" },

  /* آمار */
  statsRow: { flexDirection: "row-reverse", flexWrap: "wrap", gap: SPACING.md },
  statItem: { fontSize: 12, fontWeight: "700", color: COLORS.navy },
  cityHint: { fontSize: 10, color: COLORS.textMuted },

  /* نشان‌ها */
  badgeRow: { flexDirection: "row-reverse", flexWrap: "wrap", gap: SPACING.sm },
  collateralBadge: {
    backgroundColor: COLORS.amberBg,
    borderColor: COLORS.amberBorder,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  collateralBadgeText: { fontSize: 11, fontWeight: "800", color: COLORS.amberText },
  affiliatedBadge: {
    backgroundColor: COLORS.tealLight,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  affiliatedBadgeText: { fontSize: 11, fontWeight: "800", color: COLORS.tealDark },
});
