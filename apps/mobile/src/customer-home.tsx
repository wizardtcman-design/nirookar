import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useCallback, useEffect, useRef, useState } from "react";

import { apiGet, connectionErrorMessage } from "./lib/api-client";
import {
  fetchHomeSliderAds,
  trackAdImpression,
  trackAdClick,
  type AdSlide,
} from "./ads-client";
import { cacheGetOrFetch } from "./lib/cache";
import { COLORS, RADII, SPACING } from "./theme";
import { PrimaryButton, SkeletonList } from "./ui";
import { MobilePostCardItem, type MobilePostCard } from "./customer-posts";
import { toPersianDigits } from "@shared/installer-catalog";

/**
 * تب «🏠 خانه» مشتری موبایل — بازطراحی Rich Home — بیلد 020 (دستور مالک، بخش ۴ و ۱۰).
 *
 * هم‌ساخت کامل وب (GET /api/customer/home با یک درخواست):
 *  - Hero گرادیان سرمه‌ای-فیروزه‌ای: «سلام، [نام] 👋 / امروز چی لازم داری؟» + نوار جستجو
 *  - اسلایدشو بنرها با auto-play ۵ ثانیه + نقطه‌های نشانگر + مکث با لمس طولانی
 *  - chips دسته‌بندی → تب کشف با فیلتر
 *  - 🏆 برترین نصاب‌ها (اسکرول افقی snap) → پروفایل عمومی نصاب
 *  - کارت وانت بار (گرادیان نارنجی-کهربایی — قبل از سکشن فروشگاه‌ها، نه پنهان)
 *  - 🏪 فروشگاه‌های منتخب → پروفایل سبک فروشگاه
 *  - 📢 آگهی‌های مشتریان → جزئیات آگهی
 *  - Pull-to-refresh + کش AsyncStorage پنج‌دقیقه‌ای
 */

const AUTO_PLAY_MS = 5000;

interface HomeBanner {
  id: string;
  title: string;
  subtitle: string | null;
  imageUrl: string;
  linkType: "EXTERNAL" | "SHOP" | "INSTALLER" | "POST" | "NONE";
  linkTarget: string | null;
}

interface CustomerHomeData {
  ok: boolean;
  greeting: { name: string };
  banners: HomeBanner[];
  chipTrades: { key: string; label: string; emoji: string }[];
  featuredInstallers: {
    id: string;
    name: string;
    mainTrade: string | null;
    rating: number;
    ratingCount: number;
    completedJobs: number;
    collateralVerified: boolean;
    affiliatedShopName: string | null;
    portfolioCoverUrl: string | null;
  }[];
  featuredShops: {
    id: string;
    name: string;
    categoryCode: string;
    categoryTitle: string;
    logoUrl: string | null;
    affiliatedInstallersCount: number;
  }[];
  vanetbarCard: boolean;
  recentPosts: MobilePostCard[];
  error?: string;
}

export function CustomerHomeSection() {
  const router = useRouter();
  const [home, setHome] = useState<CustomerHomeData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [queryInput, setQueryInput] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
  /* ── بیلد 028 — اسلایدر تبلیغات از AdCampaign با fallback بنر legacy (S2) ── */
  const [adSlides, setAdSlides] = useState<AdSlide[] | null>(null);
  const [adAutoplaySeconds, setAdAutoplaySeconds] = useState(5);

  const loadHome = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await cacheGetOrFetch<CustomerHomeData>("customer_home_v1", () =>
        apiGet<CustomerHomeData>("/api/customer/home"),
      );
      if (!data.ok) throw new Error(data.error ?? "خطا در دریافت خانه");
      setHome(data);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHome();
  }, [loadHome, reloadKey]);

  /* بیلد 028 — بارگیری اسلایدهای تبلیغات */
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const slider = await fetchHomeSliderAds();
      if (cancelled) return;
      if (slider && slider.slides.length > 0) {
        setAdSlides(slider.slides);
        setAdAutoplaySeconds(Math.max(2, Math.round(slider.autoplaySeconds || 5)));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  if (loading) {
    return (
      <>
        <View style={styles.heroSkeleton}>
          <View style={styles.skeletonLine} />
          <View style={[styles.skeletonLine, { width: "60%" }]} />
          <View style={styles.skeletonSearch} />
        </View>
        <SkeletonList rows={4} />
      </>
    );
  }

  if (error || !home) {
    return (
      <View style={styles.errorCard}>
        <Text style={styles.errorText}>{error ?? "داده خانه یافت نشد."}</Text>
        <PrimaryButton label="تلاش دوباره" onPress={() => setReloadKey((key) => key + 1)} />
      </View>
    );
  }

  function goDiscover(query: string, category: string) {
    router.replace({ pathname: "/panel", params: { tab: "discover", q: query, categoryCode: category } });
  }

  return (
    <>
      {/* ── Hero گرادیان سرمه‌ای-فیروزه‌ای (135deg طبق دستور مالک) ── */}
      <LinearGradient
        colors={["#0f1e3d", "#1e3a5f", "#14b8a6"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hero}
      >
        <Text style={styles.heroGreeting}>سلام، {home.greeting.name} 👋</Text>
        <Text style={styles.heroQuestion}>امروز چی لازم داری؟</Text>
        <View style={styles.heroSearchWrap}>
          <Ionicons name="search" size={17} color={COLORS.textMuted} style={styles.heroSearchIcon} />
          <TextInput
            style={styles.heroSearchInput}
            value={queryInput}
            onChangeText={setQueryInput}
            onSubmitEditing={() => goDiscover(queryInput.trim(), "all")}
            placeholder="جستجو در خدمات، فروشگاه‌ها و آگهی‌ها…"
            placeholderTextColor={COLORS.textMuted}
            returnKeyType="search"
            accessibilityLabel="جستجو در خدمات، فروشگاه‌ها و آگهی‌ها"
          />
        </View>
      </LinearGradient>

      {/* ── اسلایدشو تبلیغات — بیلد 028: ابتدا AdCampaign، سپس fallback بنر legacy ── */}
      {adSlides && adSlides.length > 0 ? (
        <AdSlideshow
          slides={adSlides}
          autoplaySeconds={adAutoplaySeconds}
          onOpen={(slide) => handleAdSlideOpen(slide, setSelectedPostId, router)}
        />
      ) : home.banners.length > 0 ? (
        <BannerSlideshow banners={home.banners} onOpen={(banner) => handleBannerOpen(banner, setSelectedPostId, router)} />
      ) : null}

      {/* ── chips دسته‌بندی ── */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipBar}>
        <Chip label="همه" icon="✨" onPress={() => goDiscover("", "all")} />
        {home.chipTrades.map((trade) => (
          <Chip key={trade.key} label={trade.label} icon={trade.emoji} onPress={() => goDiscover("", trade.key)} />
        ))}
        <Chip label="بیشتر" icon="➕" onPress={() => goDiscover("", "all")} />
      </ScrollView>

      {/* ── 🏆 برترین نصاب‌ها ── */}
      {home.featuredInstallers.length > 0 ? (
        <View style={styles.sectionCard}>
          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle}>🏆 برترین نصاب‌ها</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="مشاهده همه نصاب‌ها"
              onPress={() => router.replace({ pathname: "/panel", params: { tab: "showcase" } })}
              style={({ pressed }) => [styles.seeAll, pressed && { opacity: 0.85 }]}
            >
              <Text style={styles.seeAllText}>مشاهده همه</Text>
              <Ionicons name="chevron-back" size={13} color={COLORS.tealDark} />
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cardRow}>
            {home.featuredInstallers.map((installer) => (
              <Pressable
                key={installer.id}
                accessibilityRole="button"
                accessibilityLabel={`پروفایل نصاب ${installer.name}`}
                onPress={() => router.push({ pathname: "/installer", params: { id: installer.id } })}
                style={({ pressed }) => [styles.miniCard, pressed && { opacity: 0.92 }]}
              >
                <View style={styles.miniCover}>
                  {installer.portfolioCoverUrl ? (
                    <Image source={{ uri: installer.portfolioCoverUrl }} style={styles.miniCoverImage} />
                  ) : (
                    <Text style={styles.miniCoverEmoji}>👷</Text>
                  )}
                </View>
                <Text style={styles.miniName} numberOfLines={1}>{installer.name}</Text>
                <Text style={styles.miniStars}>
                  ★ {toPersianDigits(installer.rating.toFixed(1))} — 📦 {toPersianDigits(installer.completedJobs)} نصب
                </Text>
                {installer.collateralVerified ? <Text style={styles.miniBadge}>🛡️ دارای سفته</Text> : null}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {/* ── کارت وانت بار — گرادیان نارنجی-کهربایی، بالای فروشگاه‌ها (رفع پنهان‌بودن) ── */}
      {home.vanetbarCard ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="ثبت سفارش حمل بار با وانت بار"
          onPress={() => router.push("/vanetbar-order")}
          style={({ pressed }) => [pressed && { opacity: 0.95 }]}
        >
          <LinearGradient
            colors={["#f59e0b", "#f97316", "#ea580c"]}
            start={{ x: 1, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={styles.vanetbarCard}
          >
            <View style={styles.vanetbarCircle} />
            <View style={styles.vanetbarCircleSmall} />
            <View style={styles.vanetbarIconWrap}>
              <Text style={styles.vanetbarIconEmoji}>🚚</Text>
            </View>
            <View style={styles.vanetbarTextWrap}>
              <Text style={styles.vanetbarTitle}>وانت بار دارم</Text>
              <Text style={styles.vanetbarSubtitle}>حمل بار دکوراسیون و مصالح — آنی و با ضمانت</Text>
            </View>
            <View style={styles.vanetbarCta}>
              <Text style={styles.vanetbarCtaText}>ثبت سفارش حمل</Text>
            </View>
          </LinearGradient>
        </Pressable>
      ) : null}

      {/* ── 🏪 فروشگاه‌های منتخب ── */}
      {home.featuredShops.length > 0 ? (
        <View style={styles.sectionCard}>
          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle}>🏪 فروشگاه‌های منتخب</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="مشاهده همه فروشگاه‌ها"
              onPress={() => goDiscover("", "all")}
              style={({ pressed }) => [styles.seeAll, pressed && { opacity: 0.85 }]}
            >
              <Text style={styles.seeAllText}>مشاهده همه</Text>
              <Ionicons name="chevron-back" size={13} color={COLORS.tealDark} />
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cardRow}>
            {home.featuredShops.map((shop) => (
              <Pressable
                key={shop.id}
                accessibilityRole="button"
                accessibilityLabel={`پروفایل فروشگاه ${shop.name}`}
                onPress={() => router.push({ pathname: "/shop-profile", params: { id: shop.id } })}
                style={({ pressed }) => [styles.miniCard, pressed && { opacity: 0.92 }]}
              >
                <View style={styles.miniCover}>
                  {shop.logoUrl ? (
                    <Image source={{ uri: shop.logoUrl }} style={styles.miniCoverImage} />
                  ) : (
                    <Ionicons name="storefront-outline" size={20} color={COLORS.teal} />
                  )}
                </View>
                <Text style={styles.miniName} numberOfLines={1}>{shop.name}</Text>
                <Text style={styles.miniStars} numberOfLines={1}>🏪 {shop.categoryTitle}</Text>
                <Text style={styles.miniBadge}>
                  {toPersianDigits(shop.affiliatedInstallersCount)} نصاب وابسته
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {/* ── 📢 آگهی‌های مشتریان ── */}
      {home.recentPosts.length > 0 ? (
        <View style={styles.sectionCard}>
          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle}>📢 آگهی‌های مشتریان</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="مشاهده همه آگهی‌ها"
              onPress={() => router.replace({ pathname: "/panel", params: { tab: "posts" } })}
              style={({ pressed }) => [styles.seeAll, pressed && { opacity: 0.85 }]}
            >
              <Text style={styles.seeAllText}>مشاهده همه</Text>
              <Ionicons name="chevron-back" size={13} color={COLORS.tealDark} />
            </Pressable>
          </View>
          <View style={styles.postListWrap}>
            {home.recentPosts.map((post) => (
              <MobilePostCardItem key={post.id} post={post} onPress={() => setSelectedPostId(post.id)} />
            ))}
          </View>
        </View>
      ) : null}

      <Text style={styles.versionHint}>
        کش داده خانه: پنج دقیقه — برای داده تازه صفحه را از بالا بکشید (Pull-to-refresh).
      </Text>
    </>
  );
}

/* ── بیلد 028 — پیمایش اسلاید تبلیغ (هم‌ساخت وب؛ click tracking + ناوبری) ── */
function handleAdSlideOpen(
  slide: AdSlide,
  setSelectedPostId: (id: string) => void,
  router: ReturnType<typeof useRouter>,
) {
  if (slide.campaignId) trackAdClick(slide.campaignId);
  switch (slide.linkType) {
    case "SHOP":
      if (slide.linkTarget) {
        router.replace({ pathname: "/panel", params: { tab: "showcase" } });
      }
      break;
    case "INSTALLER":
      if (slide.linkTarget) {
        router.replace({ pathname: "/panel", params: { tab: "showcase" } });
      }
      break;
    case "POST":
      if (slide.linkTarget) setSelectedPostId(slide.linkTarget);
      break;
    case "INTRODUCE":
      /* اسلاید پیشنهادی جایگاه خالی روز → صفحهٔ عمومی تبلیغات (S2، هم‌ساخت وب) */
      router.push("/advertise");
      break;
    case "EXTERNAL":
      /* S15 — هشدار «خروج از برنامه» پیش از باز کردن لینک بیرونی */
      import("react-native").then(({ Linking, Alert }) => {
        Alert.alert(
          "خروج از برنامه",
          "این تبلیغ به سایت بیرونی اشاره دارد. ادامه می‌دهید؟",
          [
            { text: "انصراف", style: "cancel" },
            {
              text: "ادامه",
              style: "default",
              onPress: () => {
                void Linking.openURL(slide.linkTarget ?? "").catch(() => undefined);
              },
            },
          ],
        );
      }).catch(() => undefined);
      break;
    case "NONE":
    default:
      break;
  }
}

/* ── بیلد 028 — اسلایدشو تبلیغات با نشانگر «تبلیغ» و ایمپرشن (S2) ── */
function AdSlideshow({
  slides,
  autoplaySeconds,
  onOpen,
}: {
  slides: AdSlide[];
  autoplaySeconds: number;
  onOpen: (slide: AdSlide) => void;
}) {
  const trackRef = useRef<ScrollView>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const widthRef = useRef(0);

  /* auto-play از تنظیمات ادمین */
  useEffect(() => {
    if (slides.length <= 1) return;
    const timer = setInterval(() => {
      setActiveIndex((current) => {
        const next = (current + 1) % slides.length;
        const width = widthRef.current;
        if (trackRef.current && width > 0) {
          trackRef.current.scrollTo({ x: next * width, animated: true });
        }
        return next;
      });
    }, Math.max(2, Math.round(autoplaySeconds)) * 1000);
    return () => clearInterval(timer);
  }, [slides.length, autoplaySeconds]);

  /* ایمپرشن — اسلاید فعال پس از حداقل یک ثانیه در دید */
  useEffect(() => {
    const active = slides[Math.min(activeIndex, slides.length - 1)];
    if (!active?.campaignId) return;
    const timer = setTimeout(() => {
      if (active.campaignId) trackAdImpression(active.campaignId);
    }, 1100);
    return () => clearTimeout(timer);
  }, [activeIndex, slides]);

  if (slides.length === 0) return null;

  return (
    <View>
      <ScrollView
        ref={trackRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={(event) => {
          const width = event.nativeEvent.layoutMeasurement.width;
          widthRef.current = width;
          const index = Math.round(event.nativeEvent.contentOffset.x / Math.max(1, width));
          if (index !== activeIndex) setActiveIndex(index);
        }}
        scrollEventThrottle={64}
        style={styles.bannerTrack}
      >
        {slides.map((slide) => (
          <Pressable
            key={slide.id}
            accessibilityRole="button"
            accessibilityLabel={`اسلاید: ${slide.title}`}
            onPress={() => onOpen(slide)}
            style={({ pressed }) => [styles.bannerSlide, pressed && { opacity: 0.95 }]}
          >
            {slide.imageUrl ? (
              <Image source={{ uri: slide.imageUrl }} style={styles.bannerImage} />
            ) : (
              <View style={[styles.bannerImage, styles.bannerImageFallback]} />
            )}
            <View style={styles.bannerGradient}>
              {slide.isAd ? (
                <View style={adStyles.adBadge}>
                  <Text style={adStyles.adBadgeText}>تبلیغ</Text>
                </View>
              ) : null}
              {slide.kind === "INTRODUCE" ? (
                <View style={adStyles.introduceBadge}>
                  <Text style={adStyles.introduceBadgeText}>جایگاه خالی این روز</Text>
                </View>
              ) : null}
              <Text style={styles.bannerTitle}>{slide.title}</Text>
              {slide.subtitle ? <Text style={styles.bannerSubtitle}>{slide.subtitle}</Text> : null}
            </View>
          </Pressable>
        ))}
      </ScrollView>
      {slides.length > 1 ? (
        <View style={styles.dotRow}>
          {slides.map((slide, index) => (
            <View
              key={`dot-${slide.id}`}
              style={[styles.dot, index === activeIndex ? styles.dotActive : styles.dotIdle]}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const adStyles = StyleSheet.create({
  adBadge: {
    position: "absolute",
    top: 10,
    left: 12,
    backgroundColor: "rgba(245, 158, 11, 0.92)",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  adBadgeText: { color: "#fff", fontSize: 10, fontWeight: "800" },
  introduceBadge: {
    position: "absolute",
    top: 10,
    right: 12,
    backgroundColor: "rgba(20, 184, 166, 0.92)",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  introduceBadgeText: { color: "#fff", fontSize: 10, fontWeight: "800" },
});

function handleBannerOpen(
  banner: HomeBanner,
  setSelectedPostId: (id: string) => void,
  router: ReturnType<typeof useRouter>,
) {
  switch (banner.linkType) {
    case "SHOP":
      if (banner.linkTarget) router.push({ pathname: "/shop-profile", params: { id: banner.linkTarget } });
      break;
    case "INSTALLER":
      if (banner.linkTarget) router.push({ pathname: "/installer", params: { id: banner.linkTarget } });
      break;
    case "POST":
      if (banner.linkTarget) setSelectedPostId(banner.linkTarget);
      break;
    case "EXTERNAL":
      if (banner.linkTarget) {
        /* لینک خارجی فقط با تأیید صریح کاربر — هم‌ساخت وب */
        import("react-native").then(({ Linking, Alert }) => {
          Alert.alert("باز کردن لینک خارجی", `${banner.linkTarget}\n\nنیروکار مسئول محتوای سایت مقصد نیست. ادامه می‌دهید؟`, [
            { text: "انصراف", style: "cancel" },
            { text: "باز کن", onPress: () => void Linking.openURL(banner.linkTarget ?? "") },
          ]);
        });
      }
      break;
    case "NONE":
    default:
      break;
  }
}

/* ─────────── اسلایدشو — auto-play ۵ ثانیه + snap ─────────── */

function BannerSlideshow({
  banners,
  onOpen,
}: {
  banners: HomeBanner[];
  onOpen: (banner: HomeBanner) => void;
}) {
  const trackRef = useRef<ScrollView>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const widthRef = useRef(0);

  /* auto-play هر ۵ ثانیه — هم‌ساخت وب */
  useEffect(() => {
    if (banners.length <= 1) return;
    const timer = setInterval(() => {
      setActiveIndex((current) => {
        const next = (current + 1) % banners.length;
        const width = widthRef.current;
        if (trackRef.current && width > 0) {
          trackRef.current.scrollTo({ x: next * width, animated: true });
        }
        return next;
      });
    }, AUTO_PLAY_MS);
    return () => clearInterval(timer);
  }, [banners.length]);

  if (banners.length === 0) return null;

  return (
    <View>
      <ScrollView
        ref={trackRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={(event) => {
          const width = event.nativeEvent.layoutMeasurement.width;
          widthRef.current = width;
          const index = Math.round(event.nativeEvent.contentOffset.x / Math.max(1, width));
          if (index !== activeIndex) setActiveIndex(index);
        }}
        scrollEventThrottle={64}
        style={styles.bannerTrack}
      >
        {banners.map((banner) => (
          <Pressable
            key={banner.id}
            accessibilityRole="button"
            accessibilityLabel={`بنر: ${banner.title}`}
            onPress={() => onOpen(banner)}
            style={({ pressed }) => [styles.bannerSlide, pressed && { opacity: 0.95 }]}
          >
            <Image source={{ uri: banner.imageUrl }} style={styles.bannerImage} />
            <View style={styles.bannerGradient}>
              <Text style={styles.bannerTitle}>{banner.title}</Text>
              {banner.subtitle ? <Text style={styles.bannerSubtitle}>{banner.subtitle}</Text> : null}
            </View>
          </Pressable>
        ))}
      </ScrollView>
      {banners.length > 1 ? (
        <View style={styles.dotRow}>
          {banners.map((banner, index) => (
            <View
              key={`dot-${banner.id}`}
              style={[styles.dot, index === activeIndex ? styles.dotActive : styles.dotIdle]}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Chip({ label, icon, onPress }: { label: string; icon: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.chip, pressed && { opacity: 0.9 }]}
    >
      <Text style={styles.chipText}>
        {icon} {label}
      </Text>
    </Pressable>
  );
}

/* ─────────── استایل‌ها ─────────── */

const styles = StyleSheet.create({
  heroSkeleton: {
    backgroundColor: "#e2e8f0",
    borderRadius: RADII.xl,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  skeletonLine: { height: 20, borderRadius: 999, backgroundColor: "#cbd5e1" },
  skeletonSearch: { height: 48, borderRadius: RADII.lg, backgroundColor: "#cbd5e1", marginTop: SPACING.xs },

  hero: {
    borderRadius: RADII.xl,
    padding: SPACING.lg,
    paddingBottom: SPACING.xl + 6,
    gap: 6,
    overflow: "hidden",
  },
  heroGreeting: { fontSize: 17, fontWeight: "900", color: COLORS.white },
  heroQuestion: { fontSize: 12.5, fontWeight: "700", color: "rgba(255,255,255,0.85)" },
  heroSearchWrap: { marginTop: SPACING.xs, position: "relative" },
  heroSearchIcon: { position: "absolute", right: 14, top: 15, zIndex: 1 },
  heroSearchInput: {
    minHeight: 48,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.white,
    paddingHorizontal: 44,
    paddingRight: 44,
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.navy,
    textAlign: "right",
  },

  bannerTrack: { borderRadius: RADII.xl, overflow: "hidden" },
  bannerSlide: { width: "100%", aspectRatio: 16 / 9 },
  bannerImage: { ...StyleSheet.absoluteFillObject, width: "100%", height: "100%" },
  bannerImageFallback: { backgroundColor: "#134e4a" },
  bannerGradient: {
    position: "absolute",
    right: 0,
    left: 0,
    bottom: 0,
    padding: SPACING.md,
    backgroundColor: "rgba(15,42,67,0.55)",
  },
  bannerTitle: { color: COLORS.white, fontSize: 14, fontWeight: "900", textAlign: "right" },
  bannerSubtitle: { marginTop: 2, color: "rgba(255,255,255,0.85)", fontSize: 11.5, fontWeight: "700", textAlign: "right" },
  dotRow: { flexDirection: "row", justifyContent: "center", gap: 6, marginTop: 8 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  dotActive: { backgroundColor: COLORS.teal },
  dotIdle: { backgroundColor: "#cbd5e1" },

  chipBar: { gap: SPACING.xs, paddingVertical: SPACING.xs },
  chip: {
    minHeight: 38,
    paddingHorizontal: SPACING.md,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    alignItems: "center",
    justifyContent: "center",
  },
  chipText: { fontSize: 12, fontWeight: "800", color: COLORS.textSecondary },

  sectionCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  sectionHead: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: SPACING.sm },
  sectionTitle: { fontSize: 14.5, fontWeight: "900", color: COLORS.navy },
  seeAll: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 2,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(15,118,110,0.4)",
    backgroundColor: COLORS.tealLight,
    paddingHorizontal: 10,
    minHeight: 32,
  },
  seeAllText: { fontSize: 11, fontWeight: "800", color: COLORS.tealDark },
  cardRow: { gap: SPACING.sm, paddingVertical: 2 },
  miniCard: {
    width: 150,
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: 4,
  },
  miniCover: {
    width: 48,
    height: 48,
    borderRadius: RADII.md,
    backgroundColor: COLORS.slateLight,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  miniCoverImage: { width: 48, height: 48, borderRadius: RADII.md },
  miniCoverEmoji: { fontSize: 20 },
  miniName: { fontSize: 13, fontWeight: "900", color: COLORS.navy },
  miniStars: { fontSize: 10.5, fontWeight: "700", color: COLORS.textSecondary },
  miniBadge: { fontSize: 10, fontWeight: "800", color: "#047857" },

  vanetbarCard: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.md,
    borderRadius: RADII.xl,
    padding: SPACING.lg,
    overflow: "hidden",
  },
  vanetbarCircle: { position: "absolute", left: -32, top: -40, width: 128, height: 128, borderRadius: 64, backgroundColor: "rgba(255,255,255,0.10)" },
  vanetbarCircleSmall: { position: "absolute", left: -8, bottom: -16, width: 64, height: 64, borderRadius: 32, backgroundColor: "rgba(255,255,255,0.10)" },
  vanetbarIconWrap: {
    width: 56,
    height: 56,
    borderRadius: RADII.lg,
    backgroundColor: "rgba(255,255,255,0.20)",
    alignItems: "center",
    justifyContent: "center",
  },
  vanetbarIconEmoji: { fontSize: 28 },
  vanetbarTextWrap: { flex: 1, minWidth: 0 },
  vanetbarTitle: { fontSize: 16, fontWeight: "900", color: COLORS.white },
  vanetbarSubtitle: { marginTop: 3, fontSize: 11.5, fontWeight: "700", lineHeight: 18, color: "rgba(255,255,255,0.92)" },
  vanetbarCta: {
    borderRadius: RADII.md,
    backgroundColor: COLORS.white,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
  },
  vanetbarCtaText: { fontSize: 12.5, fontWeight: "900", color: "#ea580c" },

  postListWrap: { gap: SPACING.sm },
  versionHint: { fontSize: 10, lineHeight: 16, color: COLORS.textMuted, textAlign: "center", paddingVertical: SPACING.xs },

  errorCard: { backgroundColor: COLORS.white, borderRadius: RADII.xl, borderWidth: 1, borderColor: "#fecaca", padding: SPACING.xl, gap: SPACING.md },
  errorText: { color: "#b91c1c", fontSize: 13, fontWeight: "700", textAlign: "center" },
});
