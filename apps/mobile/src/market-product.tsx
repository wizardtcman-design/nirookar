import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Image, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useCallback, useEffect, useState } from "react";

import { AVAILABLE_SHOP_CATEGORIES } from "@shared/shop-categories";
import { PUBLIC_PRODUCT_SORT_FA, type PublicProductSort } from "@shared/shop-products";

import { apiGet, apiPost, connectionErrorMessage } from "./lib/api-client";
import { COLORS, RADII, SPACING } from "./theme";
import { ConnectionBanner, PrimaryButton, SkeletonList } from "./ui";
import { StartChatButton } from "./chat";
import { useSession } from "./session";
import { formatToman } from "./orders-shared";
import { toPersianDigits } from "@shared/installer-catalog";
import { RatingsPanelMobile } from "../src/ratings-complaints";

/**
 * بلوک‌های مشترک «بازار باسلامی» موبایل — بیلد ۰۲۲ (دستور مالک، بخش ۴ و ۵).
 *
 *  - MarketProductCard: کارت محصول عمومی (لیست/ویترین/مشابه‌ها) — عکس، قیمت با
 *    خط‌خورده comparePrice، بِج موجودی، نام فروشگاه.
 *  - MarketProductDetail: جزئیات کامل محصول از GET /api/shops/{shopUserId}/products/{productId}
 *    گالری افقی با نمایشگر صفحه، باکس قیمت، فروشنده، استپر تعداد، «افزودن به سبد»
 *    (فقط حساب مشتری — قانون RBAC سرور)، گفتگوی امن و محصولات مشابه.
 *
 * هیچ داده نمایشی جعلی وجود ندارد؛ همه مبلغ‌ها/موجودی از سرور واقعی می‌آید.
 */

/* ─────────── مدل‌های داده ─────────── */

/** کارت محصول عمومی — پاسخ GET /api/shops/{id}/products و products[] سرچ یکپارچه */
export interface PublicProductCardData {
  id: string;
  title: string;
  price: number;
  comparePrice: number | null;
  photoCover: string | null;
  /** بیلد 024 — وضعیت از helper مشترک هسته؛ فیلد قدیمی stock حذف شد */
  availability?: {
    status: "UNLIMITED" | "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
    available: number | null;
    label: string;
  };
  purchasable?: boolean;
  salesCount?: number;
  categoryCode?: string;
  categoryTitle?: string;
  isFeatured?: boolean;
  shopId?: string;
  shopName?: string;
}

interface ProductDetailResponse {
  ok: boolean;
  product: {
    id: string;
    title: string;
    description: string;
    price: number;
    comparePrice: number | null;
    discountAmount: number;
    priceAfterDiscount: number;
    photos: string[];
    tags: string[];
    availability: {
      status: "UNLIMITED" | "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
      available: number | null;
      label: string;
      maxQuantity: number | null;
    };
    purchasable: boolean;
    salesCount: number;
    viewsCount: number;
    categoryCode: string;
    categoryTitle: string;
    isFeatured: boolean;
    shipping: { defaultCost: number; freeMinSpend: number };
  };
  shop: {
    id: string;
    name: string;
    membershipDurationText: string;
    memberSinceJalali: string;
  };
  similar: PublicProductCardData[];
  bnpl: { enabled: boolean; installmentsCount: number; label: string };
  error?: string;
}

/* ─────────── قالب‌بندی قیمت ─────────── */

/** قیمت تومان با ارقام فارسی (بدون کلمه تومان — برای باکس‌های فشرده) */
function priceNumber(value: number): string {
  return toPersianDigits(Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "٬"));
}

/* ─────────── کارت محصول عمومی ─────────── */

export function MarketProductCard({
  product,
  onPress,
  width,
  boostBadge,
}: {
  product: PublicProductCardData;
  onPress: () => void;
  /** عرض کارت — برای اسکرول افقی؛ undefined یعنی نصف عرض (گرید دوستونی) */
  width?: number;
  /** بیلد 028 — بج «پیشنهاد ویژه» برای محصول ارتقایافتهٔ PRODUCT_GRID_BOOST (S2) */
  boostBadge?: boolean;
}) {
  /* بیلد 024 — قانون طلایی: کالای نامحدود هیچ بج موجودی ندارد؛ بج فقط برای انباردار */
  const availability = product.availability ?? null;
  const outOfStock = availability ? availability.status === "OUT_OF_STOCK" : false;
  const hasCompare = product.comparePrice !== null && (product.comparePrice ?? 0) > product.price;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`جزئیات محصول ${product.title}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        width != null ? { width } : null,
        outOfStock && styles.cardOutOfStock,
        pressed && { opacity: 0.92 },
      ]}
    >
      <View style={styles.cardPhotoWrap}>
        {product.photoCover ? (
          <Image source={{ uri: product.photoCover }} style={styles.cardPhoto} />
        ) : (
          <Ionicons name="cube-outline" size={26} color={COLORS.textMuted} />
        )}
        {product.isFeatured ? (
          <View style={styles.featuredBadge}>
            <Text style={styles.featuredBadgeText}>ویژه</Text>
          </View>
        ) : null}
        {boostBadge ? (
          <View style={styles.boostBadge}>
            <Text style={styles.boostBadgeText}>پیشنهاد ویژه</Text>
          </View>
        ) : null}
        {outOfStock ? (
          <View style={styles.outOfStockOverlay}>
            <Text style={styles.outOfStockText}>ناموجود</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.cardTitle} numberOfLines={2}>{product.title}</Text>
      {product.shopName ? (
        <Text style={styles.cardShop} numberOfLines={1}>🏪 {product.shopName}</Text>
      ) : null}
      <View style={styles.cardPriceRow}>
        <Text style={styles.cardPrice}>{priceNumber(product.price)}</Text>
        <Text style={styles.cardPriceUnit}>تومان</Text>
        {hasCompare ? <Text style={styles.cardCompare}>{priceNumber(product.comparePrice ?? 0)}</Text> : null}
      </View>
      {availability && availability.status === "LOW_STOCK" ? (
        <Text style={styles.cardLowStock}>{availability.label}</Text>
      ) : null}
    </Pressable>
  );
}

/** مسیر باز کردن جزئیات محصول — الگوی ناوبری پروفایل فروشگاه (پارامتر route) */
export function openProduct(router: ReturnType<typeof useRouter>, shopUserId: string, productId: string) {
  router.push({ pathname: "/product", params: { shopUserId, productId } });
}

/* ─────────── سکشن «محصولات فروشگاه» در پروفایل عمومی فروشگاه ─────────── */

interface ShopProductsSectionProps {
  shopUserId: string;
  shopName?: string;
}

export function ShopProductsSection({ shopUserId }: ShopProductsSectionProps) {
  const router = useRouter();
  const [products, setProducts] = useState<PublicProductCardData[]>([]);
  const [featured, setFeatured] = useState<PublicProductCardData[]>([]);
  const [categoriesUsed, setCategoriesUsed] = useState<{ code: string; title: string }[]>([]);
  const [activeCategory, setActiveCategory] = useState("all");
  const [sort, setSort] = useState<PublicProductSort>("featured");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params: string[] = [`sort=${sort}`];
      if (activeCategory !== "all") params.push(`categoryCode=${encodeURIComponent(activeCategory)}`);
      params.push("pageSize=12");
      const data = await apiGet<{
        ok: boolean;
        products: PublicProductCardData[];
        categoriesUsed: { code: string; title: string }[];
        error?: string;
      }>(`/api/shops/${encodeURIComponent(shopUserId)}/products?${params.join("&")}`);
      if (!data.ok) throw new Error(data.error ?? "خطا در دریافت محصولات");
      setProducts(data.products);
      setFeatured(data.products.filter((product) => product.isFeatured));
      setCategoriesUsed(data.categoriesUsed ?? []);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [shopUserId, activeCategory, sort]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>🛍️ محصولات فروشگاه</Text>
        <View style={styles.sortRowInline}>
          {(["featured", "cheapest", "expensive", "newest"] as PublicProductSort[]).map((key) => (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityState={{ selected: sort === key }}
              onPress={() => setSort(key)}
              style={({ pressed }) => [styles.sortChip, sort === key && styles.sortChipActive, pressed && { opacity: 0.9 }]}
            >
              <Text style={[styles.sortChipText, sort === key && styles.sortChipTextActive]}>
                {PUBLIC_PRODUCT_SORT_FA[key]}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {categoriesUsed.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryChipsRow}>
          <Pressable
            onPress={() => setActiveCategory("all")}
            style={({ pressed }) => [styles.categoryChip, activeCategory === "all" && styles.categoryChipActive, pressed && { opacity: 0.9 }]}
          >
            <Text style={[styles.categoryChipText, activeCategory === "all" && styles.categoryChipTextActive]}>همه</Text>
          </Pressable>
          {categoriesUsed.map((category) => (
            <Pressable
              key={category.code}
              onPress={() => setActiveCategory(category.code)}
              style={({ pressed }) => [styles.categoryChip, activeCategory === category.code && styles.categoryChipActive, pressed && { opacity: 0.9 }]}
            >
              <Text style={[styles.categoryChipText, activeCategory === category.code && styles.categoryChipTextActive]}>
                {category.title}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      {loading ? (
        <SkeletonList rows={2} />
      ) : error ? (
        <ConnectionBanner message={error} onRetry={() => void load()} busy={loading} />
      ) : products.length === 0 ? (
        <Text style={styles.emptyText}>هنوز محصولی در این فروشگاه ثبت نشده است.</Text>
      ) : (
        <>
          {/* محصولات ویژه — اسکرول افقی */}
          {featured.length > 0 && activeCategory === "all" ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.featuredRow}>
              {featured.map((product) => (
                <MarketProductCard
                  key={`featured-${product.id}`}
                  product={product}
                  width={148}
                  onPress={() => openProduct(router, shopUserId, product.id)}
                />
              ))}
            </ScrollView>
          ) : null}
          {/* گرید دوستونی بقیه محصولات */}
          <View style={styles.gridWrap}>
            {products.map((product) => (
              <MarketProductCard
                key={product.id}
                product={product}
                onPress={() => openProduct(router, shopUserId, product.id)}
              />
            ))}
          </View>
        </>
      )}
    </View>
  );
}

/* ─────────── صفحه جزئیات محصول ─────────── */

export function MarketProductDetail({
  shopUserId,
  productId,
}: {
  shopUserId: string;
  productId: string;
}) {
  const router = useRouter();
  const { user } = useSession();
  const { width: windowWidth } = useWindowDimensions();
  const [data, setData] = useState<ProductDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const [addedMessage, setAddedMessage] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const [photoIndex, setPhotoIndex] = useState(0);

  const isCustomer = user?.role === "customer";

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGet<ProductDetailResponse>(
        `/api/shops/${encodeURIComponent(shopUserId)}/products/${encodeURIComponent(productId)}`,
      );
      if (!result.ok) throw new Error(result.error ?? "محصول یافت نشد");
      setData(result);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [shopUserId, productId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function addToCart(nextQuantity: number) {
    if (!data) return;
    setAdding(true);
    setAddError(null);
    setAddedMessage(null);
    try {
      const result = await apiPost<{ ok: boolean; quantity: number; error?: string }>("/api/cart/items", {
        productId: data.product.id,
        quantity: nextQuantity,
      });
      setAddedMessage(`✅ ${toPersianDigits(result.quantity)} عدد به سبد اضافه شد — از تب «🛒 سبد» ادامه دهید.`);
    } catch (err) {
      setAddError(connectionErrorMessage(err));
    } finally {
      setAdding(false);
    }
  }

  if (loading) {
    return <SkeletonList rows={4} />;
  }
  if (error || !data) {
    return (
      <View style={styles.notFoundCard}>
        <Ionicons name="cube-outline" size={26} color={COLORS.textMuted} />
        <Text style={styles.notFoundText}>{error ?? "محصول یافت نشد"}</Text>
        <PrimaryButton label="تلاش دوباره" onPress={() => void load()} />
        <PrimaryButton label="بازگشت" color={COLORS.textMuted} onPress={() => router.back()} />
      </View>
    );
  }

  /* گالری هم‌عرض کانتینر — پیمایش صفحه‌ای روی هر اندازه صفحه */
  const galleryInnerWidth = windowWidth - 2 * SPACING.lg - 2;

  const product = data.product;
  const shop = data.shop;
  const bestPrice = product.priceAfterDiscount < product.price ? product.priceAfterDiscount : product.price;
  const hasCompare = product.comparePrice !== null && (product.comparePrice ?? 0) > product.price;
  const savedAmount = hasCompare ? (product.comparePrice ?? 0) - product.price : 0;
  const autoDiscount = product.discountAmount > 0;
  const isCustomerGated = !isCustomer;

  return (
    <>
      {/* ── گالری عکس‌ها — اسکرول افقی با نمایشگر صفحه (بدون react-native-svg) ── */}
      <View style={styles.galleryCard}>
        {product.photos.length > 0 ? (
          <>
            <ScrollView
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onScroll={(event) => {
                const index = Math.round(event.nativeEvent.contentOffset.x / event.nativeEvent.layoutMeasurement.width);
                if (index !== photoIndex) setPhotoIndex(index);
              }}
              scrollEventThrottle={100}
            >
              {product.photos.map((photo, index) => (
                <Image
                  key={`${photo}-${index}`}
                  source={{ uri: photo }}
                  style={{ width: galleryInnerWidth, height: Math.min(320, galleryInnerWidth * 0.88) }}
                  resizeMode="cover"
                />
              ))}
            </ScrollView>
            {product.photos.length > 1 ? (
              <View style={styles.dotsRow}>
                {product.photos.map((_, index) => (
                  <View key={index} style={[styles.dot, index === photoIndex && styles.dotActive]} />
                ))}
              </View>
            ) : null}
          </>
        ) : (
          <View style={styles.galleryPlaceholder}>
            <Ionicons name="image-outline" size={40} color={COLORS.textMuted} />
          </View>
        )}
      </View>

      {/* ── باکس عنوان و قیمت ── */}
      <View style={styles.infoCard}>
        <Text style={styles.detailTitle}>{product.title}</Text>
        {product.categoryTitle ? (
          <View style={styles.categoryBadgeWrap}>
            <View style={styles.categoryBadge}>
              <Text style={styles.categoryBadgeText}>
                {AVAILABLE_SHOP_CATEGORIES.find((category) => category.code === product.categoryCode)?.icon ?? "🛍️"} {product.categoryTitle}
              </Text>
            </View>
            {product.isFeatured ? (
              <View style={styles.featuredBadgeBig}>
                <Text style={styles.featuredBadgeText}>ویژه فروشگاه</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        <View style={styles.priceBox}>
          <View style={styles.priceRow}>
            <Text style={styles.priceValue}>{priceNumber(bestPrice)}</Text>
            <Text style={styles.priceUnit}>تومان</Text>
          </View>
          {hasCompare ? (
            <Text style={styles.compareLine}>
              <Text style={styles.compareStrikethrough}>{priceNumber(product.comparePrice ?? 0)}</Text>
              {"  "}تومان خط‌خورده
            </Text>
          ) : null}
          {autoDiscount ? (
            <Text style={styles.discountLine}>
              🎁 {priceNumber(product.discountAmount)} تومان تخفیف فعال روی این محصول
            </Text>
          ) : null}
          {savedAmount > 0 ? (
            <Text style={styles.saveLine}>💰 ذخیره شما: {priceNumber(savedAmount)} تومان</Text>
          ) : null}
        </View>

        <View style={styles.metaRow}>
          {/* بیلد 024 — بج وضعیت فقط برای کالای انباردار */}
          {product.availability.status !== "UNLIMITED" ? (
            <Text
              style={
                product.availability.status === "OUT_OF_STOCK"
                  ? styles.stockOut
                  : product.availability.status === "LOW_STOCK"
                    ? { fontSize: 11.5, fontWeight: "900", color: COLORS.amberText }
                    : styles.stockOk
              }
            >
              {product.availability.status === "OUT_OF_STOCK" ? "❌ این کالا فعلاً موجود نیست" : product.availability.label}
            </Text>
          ) : null}
          <Text style={styles.metaItem}>👁️ {toPersianDigits(product.viewsCount)} بازدید</Text>
          <Text style={styles.metaItem}>🛒 {toPersianDigits(product.salesCount)} فروش</Text>
        </View>

        {data.bnpl.enabled && bestPrice >= 2_000_000 ? (
          <Text style={styles.bnplLine}>
            💳 خرید اقساطی: {data.bnpl.label} — مبلغ در بازه مجاز اقساط است
          </Text>
        ) : null}

        {product.description ? (
          <View style={styles.descriptionBox}>
            <Text style={styles.descriptionTitle}>توضیحات محصول</Text>
            <Text style={styles.descriptionText}>{product.description}</Text>
          </View>
        ) : null}
      </View>

      {/* ── فروشنده ── */}
      <View style={styles.sellerCard}>
        <View style={styles.sellerRow}>
          <Ionicons name="storefront" size={20} color={COLORS.tealDark} />
          <View style={styles.sellerText}>
            <Text style={styles.sellerName}>{shop.name}</Text>
            <Text style={styles.sellerMeta}>⏳ {shop.membershipDurationText}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="پروفایل فروشگاه"
            onPress={() => router.push({ pathname: "/shop-profile", params: { id: shop.id } })}
            style={({ pressed }) => [styles.sellerProfileButton, pressed && { opacity: 0.9 }]}
          >
            <Text style={styles.sellerProfileText}>پروفایل فروشگاه</Text>
          </Pressable>
        </View>
        <View style={styles.shippingBox}>
          <Text style={styles.shippingLine}>
            🚚 هزینه ارسال: {formatToman(product.shipping.defaultCost)} — خرید بالای {formatToman(product.shipping.freeMinSpend)} رایگان
          </Text>
        </View>
        <StartChatButton peerRole="SHOP" peerId={shop.id} peerName={shop.name} />
      </View>

      {/* ── بیلد 025 — امتیاز چندمعیاره محصول ── */}
      <RatingsPanelMobile targetType="PRODUCT" targetId={product.id} />

      {/* ── افزودن به سبد ── */}
      <View style={styles.cartCard}>
        {product.purchasable ? (
          <>
            <View style={styles.stepperRow}>
              <Text style={styles.stepperLabel}>تعداد:</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="کاهش تعداد"
                onPress={() => setQuantity((value) => Math.max(1, value - 1))}
                style={styles.stepperButton}
              >
                <Ionicons name="remove" size={16} color={COLORS.navy} />
              </Pressable>
              <Text style={styles.stepperValue}>{toPersianDigits(quantity)}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="افزایش تعداد"
                onPress={() => setQuantity((value) => Math.min(product.availability.maxQuantity ?? 99, value + 1))}
                style={styles.stepperButton}
              >
                <Ionicons name="add" size={16} color={COLORS.navy} />
              </Pressable>
            </View>
            <Text style={styles.lineTotalText}>جمع: {formatToman(bestPrice * quantity)}</Text>
            <PrimaryButton
              label={adding ? "در حال افزودن..." : isCustomer ? "🛒 افزودن به سبد" : "🛒 افزودن به سبد (فقط حساب مشتری)"}
              color={COLORS.teal}
              onPress={() => void addToCart(quantity)}
              disabled={adding || !isCustomer}
            />
            {addedMessage ? <Text style={styles.addedMessage}>{addedMessage}</Text> : null}
            {addError ? <Text style={styles.addError}>{addError}</Text> : null}
            {/* قانون سبد خرید — فقط حساب مشتری (RBAC سرور)؛ برای بقیه نقش‌ها صادقانه */}
            {isCustomerGated ? (
              <Text style={styles.gatedHint}>
                سبد خرید فقط با حساب مشتری فعال است — با حساب «{user ? "نقش فعلی" : "مهمان"}» نمی‌توانید سفارش محصول ثبت کنید.
              </Text>
            ) : null}
            <Text style={styles.escrowNote}>
              🔒 مبلغ در حساب امانی نیروکار نگه داشته می‌شود تا دریافت محصول را تأیید کنید.
            </Text>
          </>
        ) : (
          <View style={styles.outOfStockBox}>
            <Text style={styles.outOfStockBoxText}>این محصول فعلاً ناموجود است — بعداً سر بزنید.</Text>
          </View>
        )}
      </View>

      {/* ── محصولات مشابه ── */}
      {data.similar.length > 0 ? (
        <View style={styles.similarCard}>
          <Text style={styles.similarTitle}>محصولات مشابه این فروشگاه</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.featuredRow}>
            {data.similar.map((similarProduct) => (
              <MarketProductCard
                key={similarProduct.id}
                product={similarProduct}
                width={148}
                onPress={() => openProduct(router, shopUserId, similarProduct.id)}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}
    </>
  );
}

/* ─────────── استایل‌ها ─────────── */

const styles = StyleSheet.create({
  sectionCard: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.xl,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  sectionHeaderRow: { gap: SPACING.xs },
  sectionTitle: { fontSize: 13.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  sortRowInline: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 6 },
  sortChip: {
    backgroundColor: COLORS.slateLight,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  sortChipActive: { backgroundColor: COLORS.navy },
  sortChipText: { fontSize: 10.5, fontWeight: "800", color: COLORS.textSecondary },
  sortChipTextActive: { color: COLORS.white },
  categoryChipsRow: { gap: 6, paddingVertical: 2 },
  categoryChip: {
    backgroundColor: COLORS.slateLight,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  categoryChipActive: { backgroundColor: COLORS.teal },
  categoryChipText: { fontSize: 11, fontWeight: "800", color: COLORS.textSecondary },
  categoryChipTextActive: { color: COLORS.white },
  emptyText: { fontSize: 12, color: COLORS.textSecondary, textAlign: "center", paddingVertical: SPACING.sm + 4 },

  /* کارت محصول */
  card: {
    flexGrow: 1,
    flexBasis: "47%",
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.lg,
    padding: SPACING.sm + 2,
    gap: 4,
  },
  cardOutOfStock: { opacity: 0.72 },
  cardPhotoWrap: {
    width: "100%",
    aspectRatio: 1.15,
    borderRadius: RADII.md,
    backgroundColor: COLORS.slateLight,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    marginBottom: 2,
  },
  cardPhoto: { width: "100%", height: "100%" },
  featuredBadge: {
    position: "absolute",
    top: 6,
    right: 6,
    backgroundColor: "#f59e0b",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  featuredBadgeText: { color: COLORS.white, fontSize: 9.5, fontWeight: "900" },

  boostBadge: {
    position: "absolute",
    bottom: 6,
    right: 6,
    backgroundColor: COLORS.teal,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  boostBadgeText: { color: "#fff", fontSize: 9, fontWeight: "800" },
  outOfStockOverlay: {
    position: "absolute",
    backgroundColor: "rgba(15,23,42,0.55)",
    paddingVertical: 4,
    paddingHorizontal: 12,
    borderRadius: 999,
  },
  outOfStockText: { color: COLORS.white, fontSize: 11, fontWeight: "900" },
  cardTitle: { fontSize: 12.5, fontWeight: "800", color: COLORS.navy, minHeight: 32, textAlign: "right" },
  cardShop: { fontSize: 10, color: COLORS.textMuted, textAlign: "right" },
  cardPriceRow: { flexDirection: "row-reverse", alignItems: "baseline", gap: 3, flexWrap: "wrap" },
  cardPrice: { fontSize: 13, fontWeight: "900", color: COLORS.tealDark, fontVariant: ["tabular-nums"] },
  cardPriceUnit: { fontSize: 9, color: COLORS.textMuted },
  cardCompare: {
    fontSize: 10,
    color: COLORS.textMuted,
    textDecorationLine: "line-through",
    fontVariant: ["tabular-nums"],
  },
  cardLowStock: { fontSize: 9.5, fontWeight: "800", color: COLORS.amberText },

  gridWrap: {
    flexDirection: "row-reverse",
    flexWrap: "wrap",
    gap: SPACING.sm,
    justifyContent: "flex-start",
  },
  featuredRow: { gap: SPACING.sm, paddingVertical: 2 },

  /* گالری */
  galleryCard: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.xl,
    overflow: "hidden",
  },
  galleryPlaceholder: { height: 220, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.slateLight },
  dotsRow: { flexDirection: "row", justifyContent: "center", gap: 5, paddingVertical: 8 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: COLORS.border },
  dotActive: { backgroundColor: COLORS.teal },

  /* جزئیات */
  infoCard: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.xl,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  detailTitle: { fontSize: 16, fontWeight: "900", color: COLORS.navy, textAlign: "right", lineHeight: 25 },
  categoryBadgeWrap: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 6, alignItems: "center" },
  categoryBadge: { backgroundColor: COLORS.slateLight, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  categoryBadgeText: { fontSize: 10.5, fontWeight: "800", color: COLORS.textSecondary },
  featuredBadgeBig: { backgroundColor: "#fffbeb", borderWidth: 1, borderColor: "#fcd34d", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  priceBox: {
    backgroundColor: COLORS.tealLight,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 4,
  },
  priceRow: { flexDirection: "row-reverse", alignItems: "baseline", gap: 5 },
  priceValue: { fontSize: 21, fontWeight: "900", color: COLORS.tealDark, fontVariant: ["tabular-nums"] },
  priceUnit: { fontSize: 11, color: COLORS.tealDark, fontWeight: "700" },
  compareLine: { fontSize: 11, color: COLORS.textSecondary, textAlign: "right" },
  compareStrikethrough: { textDecorationLine: "line-through", fontVariant: ["tabular-nums"] },
  discountLine: { fontSize: 11, fontWeight: "800", color: COLORS.coralDark, textAlign: "right" },
  saveLine: { fontSize: 11.5, fontWeight: "900", color: "#047857", textAlign: "right" },
  metaRow: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 10, alignItems: "center" },
  stockOk: { fontSize: 11.5, fontWeight: "900", color: "#047857" },
  stockOut: { fontSize: 11.5, fontWeight: "900", color: COLORS.danger },
  metaItem: { fontSize: 10.5, color: COLORS.textMuted, fontVariant: ["tabular-nums"] },
  bnplLine: { fontSize: 11, fontWeight: "800", color: "#6d28d9", lineHeight: 18 },
  descriptionBox: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: SPACING.sm, gap: 4 },
  descriptionTitle: { fontSize: 12, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  descriptionText: { fontSize: 11.5, lineHeight: 21, color: COLORS.textSecondary, textAlign: "right" },

  /* فروشنده */
  sellerCard: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.xl,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  sellerRow: { flexDirection: "row-reverse", alignItems: "center", gap: SPACING.sm },
  sellerText: { flex: 1, minWidth: 0, gap: 2 },
  sellerName: { fontSize: 13.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  sellerMeta: { fontSize: 10.5, color: COLORS.textMuted },
  sellerProfileButton: {
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  sellerProfileText: { fontSize: 10.5, fontWeight: "900", color: COLORS.navy },
  shippingBox: { backgroundColor: COLORS.slateLight, borderRadius: RADII.md, padding: SPACING.sm + 2 },
  shippingLine: { fontSize: 10.5, lineHeight: 18, color: COLORS.textSecondary, textAlign: "right" },

  /* افزودن به سبد */
  cartCard: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.xl,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  stepperRow: { flexDirection: "row-reverse", alignItems: "center", gap: SPACING.sm + 4 },
  stepperLabel: { fontSize: 12, fontWeight: "900", color: COLORS.navy },
  stepperButton: {
    width: 32,
    height: 32,
    borderRadius: RADII.md,
    backgroundColor: COLORS.slateLight,
    alignItems: "center",
    justifyContent: "center",
  },
  stepperValue: { fontSize: 15, fontWeight: "900", color: COLORS.navy, minWidth: 26, textAlign: "center", fontVariant: ["tabular-nums"] },
  lineTotalText: { fontSize: 12, fontWeight: "800", color: COLORS.tealDark, textAlign: "right" },
  addedMessage: { fontSize: 11.5, fontWeight: "800", color: "#047857", lineHeight: 18 },
  addError: { fontSize: 11.5, fontWeight: "800", color: COLORS.danger, lineHeight: 18 },
  gatedHint: { fontSize: 10.5, lineHeight: 17, color: COLORS.amberText, textAlign: "right" },
  escrowNote: {
    fontSize: 10.5,
    lineHeight: 18,
    color: COLORS.amberText,
    backgroundColor: COLORS.amberBg,
    borderWidth: 1,
    borderColor: COLORS.amberBorder,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    textAlign: "right",
    overflow: "hidden",
  },
  outOfStockBox: { alignItems: "center", paddingVertical: SPACING.sm },
  outOfStockBoxText: { fontSize: 12, fontWeight: "800", color: COLORS.textSecondary },

  /* مشابه‌ها */
  similarCard: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.xl,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  similarTitle: { fontSize: 12.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },

  notFoundCard: {
    alignItems: "center",
    gap: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderStyle: "dashed",
    borderRadius: RADII.xl,
    backgroundColor: COLORS.slateLight,
    padding: SPACING.xl,
  },
  notFoundText: { fontSize: 13, fontWeight: "900", color: COLORS.navy, textAlign: "center" },
});
