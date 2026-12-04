import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { apiGet, apiPost, connectionErrorMessage } from "./lib/api-client";
import { COLORS, RADII, SPACING } from "./theme";
import { SkeletonList } from "./ui";
import { useSession } from "./session";
import {
  AFFILIATED_BADGE_PREFIX,
  CITY_FALLBACK_LABEL,
  COLLATERAL_BADGE_LABEL,
  SHOWCASE_FILTER_CATEGORIES,
  toPersianDigits,
} from "@shared/installer-catalog";
import { getSpecialtyLabel } from "@shared/specialties";
import { getTradeLabel } from "@shared/trades";

/**
 * ویترین نصاب‌ها برای اپ موبایل — بیلد 014 (دستور مالک): اتصال واقعی به API.
 *
 * تا بیلد 013 داده ویترین از Seed مشترک خوانده می‌شد؛ از این بیلد داده از
 * سرور واقعی (GET /api/showcase/installers و GET /api/customer/favorites)
 * می‌آید:
 *  - بارگذاری: اسکلت استاندارد (SkeletonList)؛
 *  - خطای شبکه/تنظیم‌نبودن سرور: بنر قرمز صادقانه «اتصال به سرور برقرار
 *    نیست — تلاش مجدد»؛ هیچ داده جعلی نمایش داده نمی‌شود؛
 *  - منتخب‌ها با API واقعی ذخیره می‌شود (POST /api/customer/favorites) و
 *    برای مشتری واردشده واقعی است.
 *
 * ⚠️ قانون ضد تبانی: پاسخ سرور فاقد هر داده تماسی است؛ این ماژول نیز چیزی
 *    به داده اضافه نمی‌کند.
 */

/* ─────────── مدل کارت ویترین از API ─────────── */

export interface ApiShowcaseInstaller {
  id: string;
  fullName: string;
  specialties: string[];
  mainTrade: string | null;
  secondaryTrades: string[];
  rating: number;
  trustScore: number;
  trustLabel: string;
  /** سه شاخص اعتبار خام (null یعنی هنوز ثبت نشده) */
  punctualityScore: number | null;
  satisfactionScore: number | null;
  qualityScore: number | null;
  ratingCount: number;
  completedJobs: number;
  collateralVerified: boolean;
  affiliatedShopName: string | null;
  experienceYears: number | null;
  bio: string | null;
  memberSince: {
    jalaliDate: string;
    durationText: string;
    totalDays: number;
  };
}

/* ─────────── بنر شرایط ویژه مشتری ─────────── */

/** بنر خانه موبایل — از تنظیمات سرور؛ مقادیر پیش‌فرض فقط برای پیش از بارگذاری */
export const MOBILE_PROMO_BANNER = {
  visible: true,
  text: "پرداخت اقساطی و گارانتی نصب — جزئیات از تنظیمات سرور",
} as const;

/* ─────────── فیلتر ویترین ─────────── */

/** فیلتر نصاب‌ها بر اساس شغل (رجیستری مشاغل — بیلد 013) روی داده واقعی سرور */
export function filterInstallersByTradeKey(
  installers: readonly ApiShowcaseInstaller[],
  tradeKey: string,
): ApiShowcaseInstaller[] {
  if (tradeKey === "all") {
    return [...installers].sort((a, b) => b.rating - a.rating || b.completedJobs - a.completedJobs);
  }
  const matched = installers.filter(
    (installer) => installer.mainTrade === tradeKey || installer.secondaryTrades.includes(tradeKey),
  );
  return [...matched].sort((a, b) => b.rating - a.rating || b.completedJobs - a.completedJobs);
}

/* ─────────── متن منتخب‌ها (API واقعی) ─────────── */

interface ShowcaseContextValue {
  /** لیست نصاب‌های ویترین از سرور — در حالت خطا [] است */
  installers: ApiShowcaseInstaller[];
  loading: boolean;
  errorMessage: string | null;
  reload: () => Promise<void>;
  /** نقشه منتخب‌های مشتری — کلید id پرونده (API واقعی) */
  favorites: Record<string, true>;
  /** تغییر وضعیت منتخب — وضعیت جدید (true = افزوده شد) را برمی‌گرداند */
  toggleFavorite: (id: string) => Promise<boolean>;
  /** آیا این نصاب در منتخب‌هاست؟ */
  isFavorite: (id: string) => boolean;
  /** فهرست منتخب‌ها */
  favoriteList: ApiShowcaseInstaller[];
  favoritesLoading: boolean;
}

const ShowcaseContext = createContext<ShowcaseContextValue | null>(null);

/** تأمین‌کننده ویترین و منتخب‌ها — در ریشه اپ (app/_layout.tsx) نصب می‌شود */
export function ShowcaseProvider({ children }: { children: ReactNode }) {
  const { user } = useSession();
  const [installers, setInstallers] = useState<ApiShowcaseInstaller[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<Record<string, true>>({});
  const [favoritesLoading, setFavoritesLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const data = await apiGet<{ ok: boolean; installers: ApiShowcaseInstaller[] }>("/api/showcase/installers");
      setInstallers(data.installers);
    } catch (error) {
      setErrorMessage(connectionErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** منتخب‌های واقعی مشتری — فقط با نشست معتبر */
  const loadFavorites = useCallback(async () => {
    if (!user) {
      setFavorites({});
      return;
    }
    setFavoritesLoading(true);
    try {
      const data = await apiGet<{ ok: boolean; favorites: { id: string }[] }>("/api/customer/favorites");
      const next: Record<string, true> = {};
      for (const entry of data.favorites) next[entry.id] = true;
      setFavorites(next);
    } catch {
      // منتخب‌ها در دسترس نیست — صادقانه خالی نشان داده می‌شود
      setFavorites({});
    } finally {
      setFavoritesLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadFavorites();
  }, [loadFavorites]);

  const toggleFavorite = useCallback(
    async (id: string): Promise<boolean> => {
      const nextIsFavorite = !(id in favorites);
      try {
        const data = await apiPost<{ favorited: boolean }>("/api/customer/favorites", { installerId: id });
        if (data.favorited) {
          setFavorites((prev) => ({ ...prev, [id]: true }));
          return true;
        }
        setFavorites((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
        return false;
      } catch {
        // خطای اتصال — وضعیت بدون تغییر می‌ماند؛ هیچ موفقیت جعلی نشان داده نمی‌شود
        return id in favorites;
      }
    },
    [favorites],
  );

  const isFavorite = useMemo(() => (id: string) => id in favorites, [favorites]);

  const favoriteList = useMemo(
    () => installers.filter((installer) => installer.id in favorites),
    [installers, favorites],
  );

  const value = useMemo<ShowcaseContextValue>(
    () => ({
      installers,
      loading,
      errorMessage,
      reload: load,
      favorites,
      toggleFavorite,
      isFavorite,
      favoriteList,
      favoritesLoading,
    }),
    [installers, loading, errorMessage, load, favorites, toggleFavorite, isFavorite, favoriteList, favoritesLoading],
  );

  return <ShowcaseContext.Provider value={value}>{children}</ShowcaseContext.Provider>;
}

/** هوک ویترین — فقط داخل ShowcaseProvider */
export function useShowcase(): ShowcaseContextValue {
  const context = useContext(ShowcaseContext);
  if (!context) {
    throw new Error("useShowcase باید داخل ShowcaseProvider استفاده شود");
  }
  return context;
}

/** اسکلت ویترین برای حالت بارگذاری — ترکیب SkeletonList استاندارد */
export function ShowcaseSkeleton() {
  return <SkeletonList rows={3} />;
}

/* ─────────── اجزای نمایش مشترک خانه و پروفایل ─────────── */

/** رنگ نشان رتبه برای سه نفر اول جدول رقابت ستاره‌ای */
const RANK_TOP_COLORS: Record<number, { bg: string; text: string }> = {
  1: { bg: "#f59e0b", text: "#ffffff" },
  2: { bg: "#64748b", text: "#ffffff" },
  3: { bg: "#b45309", text: "#ffffff" },
};

/** ردیف ستاره‌ها — «۴٫۹ (۱۳۲ نظر)» با ارقام فارسی */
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
export function InstallerBadges({ installer }: { installer: ApiShowcaseInstaller }) {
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
export function installerSpecialtiesLine(installer: ApiShowcaseInstaller): string {
  return installer.specialties.map((key) => getSpecialtyLabel(key)).join("، ");
}

/** خط شغل‌ها از رجیستری مشاغل — «🔧 کناف‌کار، نصاب پرده» (بیلد 013) */
export function installerTradesLine(installer: ApiShowcaseInstaller): string {
  const parts: string[] = [];
  if (installer.mainTrade) parts.push(getTradeLabel(installer.mainTrade));
  for (const key of installer.secondaryTrades) parts.push(getTradeLabel(key));
  return parts.length > 0 ? `🔧 ${parts.join("، ")}` : "🔧 شغل ثبت نشده";
}

/** روزشمار عضویت نصاب — «⏳ عضو نیروکار از ... پیش» (بیلد 013، از سرور) */
export function installerMembershipLine(installer: ApiShowcaseInstaller): string {
  return installer.memberSince?.durationText ?? "⏳ عضو نیروکار";
}

interface InstallerCardProps {
  installer: ApiShowcaseInstaller;
  /** رتبه در جدول رقابت ستاره‌ای — از ۱ */
  rank: number;
}

/** کارت نصاب در جدول رقابت ستاره‌ای — کل کارت به پروفایل عمومی می‌رود */
export function InstallerCard({ installer, rank }: InstallerCardProps) {
  const router = useRouter();
  const rankTop = rank <= 3 ? RANK_TOP_COLORS[rank] : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`پروفایل نصاب ${installer.fullName}`}
      onPress={() => router.push({ pathname: "/installer", params: { id: installer.id } })}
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
          {/* بیلد 013 — شغل از رجیستری مشاغل + روزشمار عضویت (بیلد 014: از سرور) */}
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
        {installer.experienceYears ? (
          <Text style={styles.statItem}>🕐 سابقه {toPersianDigits(installer.experienceYears)} سال</Text>
        ) : null}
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
