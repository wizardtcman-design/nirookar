import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Alert, Image, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useCallback, useEffect, useState, type ReactNode } from "react";

import { ESCROW_TRANSPARENCY_FA } from "@shared/order-core";
import { toPersianDigits } from "@shared/installer-catalog";

import { apiDelete, apiGet, apiPatch, apiPost, connectionErrorMessage } from "./lib/api-client";
import { COLORS, RADII, SPACING } from "./theme";
import { ConnectionBanner, PrimaryButton, SkeletonList } from "./ui";
import { SandboxPaymentModal, type PaymentIntentData } from "./escrow-shared";
import { formatToman } from "./orders-shared";

/**
 * سبد خرید و چک‌اوت بازار محصولات موبایل — بیلد ۰۲۲ (دستور مالک، بخش ۴.۲ و ۴.۳).
 *
 *  - GET /api/cart → گروه‌بندی به تفکیک فروشگاه (سبد چند فروشگاهی واقعی)
 *  - استپر تعداد (PATCH /api/cart/items/[id]) + حذف قلم (DELETE) + پاک‌سازی کل سبد
 *  - کوپن: POST /api/cart/apply-coupon → بازخوانی سبد با ?couponCode=
 *  - چک‌اوت به تفکیک هر فروشگاه: آدرس/تلفن گیرنده → بازبینی → POST /api/orders
 *    { type:"PRODUCT", ... } → درگاه شبیه‌سازی بومی (PRODUCT_PAYMENT) همان چرخه امانی
 *  - بنر امانی و راهنمای چند فروشگاهی صادقانه.
 *
 * هیچ مبلغ یا قلم جعلی وجود ندارد؛ همه چیز از سرور می‌آید و خطاها عیناً نمایش داده می‌شوند.
 */

/* ─────────── مدل‌های داده (آینه پاسخ GET /api/cart) ─────────── */

interface CartItemData {
  id: string;
  productId: string;
  title: string;
  photoCover: string | null;
  price: number;
  comparePrice: number | null;
  quantity: number;
  /** بیلد 024 — سقف قابل فروش (null = نامحدود)؛ فیلد قدیمی stock حذف شد */
  maxQuantity: number | null;
  availabilityStatus: string;
  availabilityLabel: string;
  lineTotal: number;
  discountAmount: number;
  lineTotalAfterDiscount: number;
}

interface CartShopGroup {
  shopId: string;
  shopName: string;
  items: CartItemData[];
  subtotal: number;
  discountTotal: number;
  appliedDiscounts: { discountId: string; discountTitle: string; productId: string; amountOff: number }[];
  appliedCoupon: { id: string; title: string; savings: number } | null;
  shippingCost: number;
  shippingFree: boolean;
  total: number;
}

interface CartData {
  ok: boolean;
  shopGroups: CartShopGroup[];
  cartItemsCount: number;
  cartLinesCount: number;
  totals: { subtotal: number; discount: number; shipping: number; total: number };
  limits: { maxQuantityPerItem: number; maxItems: number };
  bnpl: { enabled: boolean; installmentsCount: number; label: string; minAmount: number; maxAmount: number; eligible: boolean };
}

interface CouponApplyResult {
  ok: boolean;
  valid: boolean;
  discountTitle?: string;
  discountAmount?: number;
  appliedShopIds?: string[];
  error?: string;
}

/* ─────────── سکشن اصلی سبد ─────────── */

export function MarketCartSection({ onCountChange }: { onCountChange?: (count: number) => void }) {
  const router = useRouter();
  const [cart, setCart] = useState<CartData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  /* کوپن */
  const [couponInput, setCouponInput] = useState("");
  const [couponApplied, setCouponApplied] = useState<{ code: string; title: string; discountAmount: number; appliedShopIds: string[] } | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [couponBusy, setCouponBusy] = useState(false);

  /* چک‌اوت */
  const [checkoutShop, setCheckoutShop] = useState<CartShopGroup | null>(null);
  const [checkoutStep, setCheckoutStep] = useState<"form" | "review">("form");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [useBnpl, setUseBnpl] = useState(false);
  const [creating, setCreating] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  /* درگاه پرداخت */
  const [paymentIntent, setPaymentIntent] = useState<PaymentIntentData | null>(null);
  const [payingOrderNumber, setPayingOrderNumber] = useState<string | null>(null);

  const load = useCallback(async (couponCode?: string | null) => {
    setError(null);
    try {
      const suffix = couponCode ? `?couponCode=${encodeURIComponent(couponCode)}` : "";
      const data = await apiGet<CartData>(`/api/cart${suffix}`);
      if (!data.ok) throw new Error("خواندن سبد خرید ناموفق بود");
      setCart(data);
      onCountChange?.(data.cartItemsCount);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [onCountChange]);

  useEffect(() => {
    void load(couponApplied?.code ?? null);
    // فقط در mount — کوپن پس از اعمال صریح بازخوانی می‌کند
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load(couponApplied?.code ?? null);
  }, [load, couponApplied]);

  /* ── تغییر تعداد / حذف قلم ── */

  async function changeQuantity(item: CartItemData, nextQuantity: number) {
    if (!cart) return;
    if (nextQuantity < 1) return;
    setBusyItemId(item.id);
    setActionMessage(null);
    try {
      await apiPatch(`/api/cart/items/${encodeURIComponent(item.id)}`, { quantity: nextQuantity });
      await load(couponApplied?.code ?? null);
    } catch (err) {
      Alert.alert("تغییر تعداد ناموفق", connectionErrorMessage(err));
    } finally {
      setBusyItemId(null);
    }
  }

  async function removeItem(item: CartItemData) {
    setBusyItemId(item.id);
    setActionMessage(null);
    try {
      await apiDelete(`/api/cart/items/${encodeURIComponent(item.id)}`);
      await load(couponApplied?.code ?? null);
    } catch (err) {
      Alert.alert("حذف قلم ناموفق", connectionErrorMessage(err));
    } finally {
      setBusyItemId(null);
    }
  }

  async function clearCart() {
    try {
      await apiDelete("/api/cart");
      setCouponApplied(null);
      setCouponInput("");
      await load(null);
    } catch (err) {
      Alert.alert("پاک‌سازی سبد ناموفق", connectionErrorMessage(err));
    }
  }

  /* ── کوپن ── */

  async function applyCoupon() {
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      setCouponError("کد تخفیف را وارد کنید.");
      return;
    }
    setCouponBusy(true);
    setCouponError(null);
    try {
      const result = await apiPost<CouponApplyResult>("/api/cart/apply-coupon", { code });
      if (!result.ok || !result.valid) {
        setCouponError(result.error ?? "کد تخفیف قابل اعمال نیست.");
        return;
      }
      setCouponApplied({
        code,
        title: result.discountTitle ?? code,
        discountAmount: result.discountAmount ?? 0,
        appliedShopIds: result.appliedShopIds ?? [],
      });
      await load(code);
    } catch (err) {
      setCouponError(connectionErrorMessage(err));
    } finally {
      setCouponBusy(false);
    }
  }

  async function removeCoupon() {
    setCouponApplied(null);
    setCouponInput("");
    setCouponError(null);
    await load(null);
  }

  /* ── چک‌اوت ── */

  function startCheckout(group: CartShopGroup) {
    setCheckoutShop(group);
    setCheckoutStep("form");
    setCheckoutError(null);
    setUseBnpl(false);
  }

  function closeCheckout() {
    setCheckoutShop(null);
    setCheckoutStep("form");
    setCheckoutError(null);
  }

  async function createOrder() {
    if (!checkoutShop || !cart) return;
    const trimmedAddress = address.trim();
    const trimmedPhone = phone.replace(/[\u06F0-\u06F9\u0660-\u0669]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d) >= 0 ? "۰۱۲۳۴۵۶۷۸۹".indexOf(d) : d)).replace(/\D/g, "");
    if (trimmedAddress.length < 10) {
      setCheckoutError("آدرس دقیق گیرنده الزامی است (حداقل ۱۰ کاراکتر).");
      return;
    }
    if (!/^09\d{9}$/.test(trimmedPhone)) {
      setCheckoutError("شماره تماس گیرنده معتبر نیست (۰۹xxxxxxxxx).");
      return;
    }
    setCreating(true);
    setCheckoutError(null);
    try {
      const couponForShop =
        couponApplied && couponApplied.appliedShopIds.includes(checkoutShop.shopId) ? couponApplied.code : null;
      const result = await apiPost<{
        ok: boolean;
        order: { id: string; orderNumber: string; orderType: string; status: string; statusLabel: string };
        paymentIntent: PaymentIntentData;
        error?: string;
      }>("/api/orders", {
        type: "PRODUCT",
        shopId: checkoutShop.shopId,
        items: checkoutShop.items.map((item) => ({ productId: item.productId, quantity: item.quantity })),
        shippingAddress: trimmedAddress,
        shippingPhone: trimmedPhone,
        shippingNotes: notes.trim() || undefined,
        couponCode: couponForShop ?? undefined,
        useBnpl,
      });
      closeCheckout();
      setPayingOrderNumber(result.order.orderNumber);
      setPaymentIntent(result.paymentIntent);
      await load(couponApplied?.code ?? null);
    } catch (err) {
      setCheckoutError(connectionErrorMessage(err));
    } finally {
      setCreating(false);
    }
  }

  function closePaymentModal() {
    setPaymentIntent(null);
    setPayingOrderNumber(null);
    void load(null);
  }

  if (loading) {
    return (
      <View style={styles.wrapper}>
        <SkeletonList rows={4} />
      </View>
    );
  }

  if (error && !cart) {
    return (
      <View style={styles.wrapper}>
        <ConnectionBanner message={error} onRetry={() => void load(null)} busy={loading} />
      </View>
    );
  }

  const shopGroups = cart?.shopGroups ?? [];
  const totals = cart?.totals;
  const bnplEligible = cart?.bnpl.eligible ?? false;

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={COLORS.teal} colors={[COLORS.teal]} />
        }
      >
        {/* ── سربرگ سبد ── */}
        <View style={styles.headerCard}>
          <View style={styles.headerRow}>
            <Ionicons name="cart" size={16} color={COLORS.navy} />
            <Text style={styles.headerTitle}>🛒 سبد خرید من</Text>
            {(cart?.cartLinesCount ?? 0) > 0 ? (
              <Text style={styles.headerCount}>{toPersianDigits(cart?.cartItemsCount ?? 0)} عدد در {toPersianDigits(cart?.cartLinesCount ?? 0)} ردیف</Text>
            ) : null}
          </View>
          {(cart?.shopGroups.length ?? 0) > 1 ? (
            <Text style={styles.multiShopHint}>
              🏬 سبد شما شامل {toPersianDigits(cart?.shopGroups.length ?? 0)} فروشگاه است — ثبت سفارش و پرداخت به تفکیک هر فروشگاه انجام می‌شود.
            </Text>
          ) : null}
        </View>

        {shopGroups.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="cart-outline" size={26} color={COLORS.textMuted} />
            <Text style={styles.emptyTitle}>سبد خرید شما خالی است</Text>
            <Text style={styles.emptyHint}>از تب «🔍 کشف» یا پروفایل فروشگاه‌ها، محصول اضافه کنید.</Text>
            <PrimaryButton label="رفتن به کشف و جستجو" onPress={() => router.replace({ pathname: "/panel", params: { tab: "discover" } })} />
          </View>
        ) : (
          <>
            {/* ── گروه‌های فروشگاهی ── */}
            {shopGroups.map((group) => (
              <View key={group.shopId} style={styles.shopCard}>
                <View style={styles.shopHeadRow}>
                  <Ionicons name="storefront" size={15} color={COLORS.tealDark} />
                  <Text style={styles.shopName}>{group.shopName}</Text>
                </View>

                {group.items.map((item) => (
                  <View key={item.id} style={styles.itemRow}>
                    <View style={styles.itemPhotoWrap}>
                      {item.photoCover ? (
                        <Image source={{ uri: item.photoCover }} style={styles.itemPhoto} />
                      ) : (
                        <Ionicons name="cube-outline" size={18} color={COLORS.textMuted} />
                      )}
                    </View>
                    <View style={styles.itemBody}>
                      <Text style={styles.itemTitle} numberOfLines={2}>{item.title}</Text>
                      <View style={styles.itemPriceRow}>
                        <Text style={styles.itemPrice}>{formatToman(item.price)}</Text>
                        {item.comparePrice !== null && item.comparePrice > item.price ? (
                          <Text style={styles.itemCompare}>{formatToman(item.comparePrice)}</Text>
                        ) : null}
                      </View>
                      {item.discountAmount > 0 ? (
                        <Text style={styles.itemDiscountLine}>🎁 {formatToman(item.discountAmount)} تخفیف</Text>
                      ) : null}
                      <View style={styles.stepperRow}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`کاهش تعداد ${item.title}`}
                          onPress={() => void changeQuantity(item, item.quantity - 1)}
                          disabled={busyItemId === item.id || item.quantity <= 1}
                          style={({ pressed }) => [styles.stepperButton, (busyItemId === item.id || item.quantity <= 1) && { opacity: 0.5 }, pressed && { opacity: 0.7 }]}
                        >
                          <Ionicons name="remove" size={14} color={COLORS.navy} />
                        </Pressable>
                        <Text style={styles.stepperValue}>{toPersianDigits(item.quantity)}</Text>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`افزایش تعداد ${item.title}`}
                          onPress={() => void changeQuantity(item, item.quantity + 1)}
                          disabled={busyItemId === item.id || (item.maxQuantity != null ? item.quantity >= item.maxQuantity : false)}
                          style={({ pressed }) => [styles.stepperButton, (busyItemId === item.id || (item.maxQuantity != null ? item.quantity >= item.maxQuantity : false)) && { opacity: 0.5 }, pressed && { opacity: 0.7 }]}
                        >
                          <Ionicons name="add" size={14} color={COLORS.navy} />
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`حذف ${item.title} از سبد`}
                          onPress={() => void removeItem(item)}
                          disabled={busyItemId === item.id}
                          style={({ pressed }) => [styles.itemDelete, pressed && { opacity: 0.7 }]}
                        >
                          <Ionicons name="trash-outline" size={15} color={COLORS.danger} />
                        </Pressable>
                      </View>
                    </View>
                    <Text style={styles.itemLineTotal}>{formatToman(item.lineTotalAfterDiscount)}</Text>
                  </View>
                ))}

                <View style={styles.groupTotalsBox}>
                  <TotalRow label="جمع اقلام" value={group.subtotal} />
                  {group.discountTotal > 0 ? (
                    <TotalRow label="تخفیف" value={-group.discountTotal} highlight />
                  ) : null}
                  <TotalRow
                    label="هزینه ارسال"
                    value={group.shippingCost}
                    suffix={group.shippingFree ? " (رایگان)" : ""}
                  />
                  <View style={styles.groupTotalRow}>
                    <Text style={styles.groupTotalLabel}>جمع این فروشگاه</Text>
                    <Text style={styles.groupTotalValue}>{formatToman(group.total)}</Text>
                  </View>
                </View>

                <PrimaryButton
                  label="✅ ادامه به چک‌اوت این فروشگاه"
                  color={COLORS.teal}
                  onPress={() => startCheckout(group)}
                />
              </View>
            ))}

            {/* ── کوپن ── */}
            <View style={styles.couponCard}>
              <Text style={styles.couponTitle}>🎟️ کد تخفیف</Text>
              {couponApplied ? (
                <View style={styles.couponAppliedBox}>
                  <Text style={styles.couponAppliedText}>
                    ✅ «{couponApplied.title}» اعمال شد — صرفه‌جویی {formatToman(couponApplied.discountAmount)}
                  </Text>
                  <Pressable accessibilityRole="button" onPress={() => void removeCoupon()} style={styles.couponRemoveButton}>
                    <Text style={styles.couponRemoveText}>حذف کد</Text>
                  </Pressable>
                </View>
              ) : (
                <>
                  <View style={styles.couponRow}>
                    <TextInput
                      style={styles.couponInput}
                      value={couponInput}
                      onChangeText={setCouponInput}
                      placeholder="کد کوپن را وارد کنید"
                      placeholderTextColor={COLORS.textMuted}
                      autoCapitalize="characters"
                      autoCorrect={false}
                      textAlign="right"
                    />
                    <PrimaryButton label={couponBusy ? "..." : "اعمال"} color={COLORS.navy} onPress={() => void applyCoupon()} disabled={couponBusy} />
                  </View>
                  {couponError ? <Text style={styles.couponError}>{couponError}</Text> : null}
                </>
              )}
            </View>

            {/* ── جمع کل سبد ── */}
            {totals ? (
              <View style={styles.grandCard}>
                <Text style={styles.grandTitle}>جمع کل سبد (همه فروشگاه‌ها)</Text>
                <TotalRow label="جمع اقلام" value={totals.subtotal} />
                {totals.discount > 0 ? <TotalRow label="مجموع تخفیف" value={-totals.discount} highlight /> : null}
                <TotalRow label="مجموع ارسال" value={totals.shipping} />
                <View style={styles.groupTotalRow}>
                  <Text style={styles.grandTotalLabel}>مبلغ قابل پرداخت</Text>
                  <Text style={styles.grandTotalValue}>{formatToman(totals.total)}</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    Alert.alert("پاک‌سازی کل سبد", "همه اقلام سبد حذف می‌شود. مطمئن هستید؟", [
                      { text: "انصراف", style: "cancel" },
                      { text: "پاک‌سازی", style: "destructive", onPress: () => void clearCart() },
                    ]);
                  }}
                  style={({ pressed }) => [styles.clearCartButton, pressed && { opacity: 0.8 }]}
                >
                  <Ionicons name="trash-outline" size={13} color={COLORS.danger} />
                  <Text style={styles.clearCartText}>پاک‌سازی کل سبد</Text>
                </Pressable>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      {/* ── مودال چک‌اوت (فرم + بازبینی) ── */}
      {checkoutShop ? (
        <ModalWrapper onClose={closeCheckout} title={`چک‌اوت — ${checkoutShop.shopName}`}>
          {checkoutStep === "form" ? (
            <View style={styles.checkoutForm}>
              <Text style={styles.checkoutHint}>
                آدرس و شماره تماس گیرنده برای فروشگاه فقط پس از پرداخت امانی باز می‌شود.
              </Text>
              <Text style={styles.fieldLabel}>آدرس دقیق گیرنده *</Text>
              <TextInput
                style={[styles.textArea, styles.input]}
                value={address}
                onChangeText={setAddress}
                placeholder="خیابان، کوچه، پلاک، واحد — شهر"
                placeholderTextColor={COLORS.textMuted}
                multiline
              />
              <Text style={styles.fieldLabel}>شماره تماس گیرنده *</Text>
              <TextInput
                style={styles.input}
                value={phone}
                onChangeText={setPhone}
                placeholder="09xxxxxxxxx"
                placeholderTextColor={COLORS.textMuted}
                keyboardType="phone-pad"
              />
              <Text style={styles.fieldLabel}>یادداشت برای فروشگاه (اختیاری)</Text>
              <TextInput
                style={[styles.textArea, styles.input]}
                value={notes}
                onChangeText={setNotes}
                placeholder="مثلاً: ارسال بعد از ساعت ۱۷"
                placeholderTextColor={COLORS.textMuted}
                multiline
              />
              {bnplEligible ? (
                <View style={styles.bnplRow}>
                  <Switch
                    value={useBnpl}
                    onValueChange={setUseBnpl}
                    trackColor={{ false: COLORS.border, true: COLORS.teal }}
                    thumbColor={COLORS.white}
                  />
                  <Text style={styles.bnplText}>💳 درخواست خرید اقساطی ({cart?.bnpl.label ?? ""})</Text>
                </View>
              ) : null}
              {checkoutError ? <Text style={styles.checkoutError}>{checkoutError}</Text> : null}
              <PrimaryButton
                label="بازبینی و پرداخت ←"
                color={COLORS.teal}
                onPress={() => {
                  if (address.trim().length < 10) {
                    setCheckoutError("آدرس دقیق گیرنده الزامی است (حداقل ۱۰ کاراکتر).");
                    return;
                  }
                  if (!/^09\d{9}$/.test(phone.replace(/[\u06F0-\u06F9]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/\D/g, ""))) {
                    setCheckoutError("شماره تماس گیرنده معتبر نیست (۰۹xxxxxxxxx).");
                    return;
                  }
                  setCheckoutStep("review");
                  setCheckoutError(null);
                }}
              />
            </View>
          ) : (
            <View style={styles.checkoutForm}>
              <View style={styles.escrowBanner}>
                <Text style={styles.escrowBannerText}>
                  🔒 مبلغ در حساب امانی نگه داشته می‌شود تا دریافت محصول را تأیید کنید.
                </Text>
              </View>
              {checkoutShop.items.map((item) => (
                <View key={item.id} style={styles.reviewRow}>
                  <Text style={styles.reviewTitle} numberOfLines={1}>
                    {item.title} × {toPersianDigits(item.quantity)}
                  </Text>
                  <Text style={styles.reviewValue}>{formatToman(item.lineTotalAfterDiscount)}</Text>
                </View>
              ))}
              <TotalRow label="جمع اقلام" value={checkoutShop.subtotal} />
              {checkoutShop.discountTotal > 0 ? <TotalRow label="تخفیف" value={-checkoutShop.discountTotal} highlight /> : null}
              <TotalRow label="ارسال" value={checkoutShop.shippingCost} />
              <View style={styles.groupTotalRow}>
                <Text style={styles.groupTotalLabel}>مبلغ پرداخت امانی</Text>
                <Text style={styles.groupTotalValue}>{formatToman(checkoutShop.total)}</Text>
              </View>
              <View style={styles.reviewAddressBox}>
                <Text style={styles.reviewAddressTitle}>آدرس گیرنده</Text>
                <Text style={styles.reviewAddressText}>{address.trim()}</Text>
                <Text style={styles.reviewAddressText}>تماس: {toPersianDigits(phone)}</Text>
                {notes.trim() ? <Text style={styles.reviewAddressText}>یادداشت: {notes.trim()}</Text> : null}
              </View>
              {checkoutError ? <Text style={styles.checkoutError}>{checkoutError}</Text> : null}
              <PrimaryButton
                label={creating ? "در حال ثبت سفارش..." : `🔒 پرداخت امانی ${formatToman(checkoutShop.total)}`}
                color="#047857"
                onPress={() => void createOrder()}
                disabled={creating}
              />
              <PrimaryButton label="← بازگشت به فرم" color={COLORS.textMuted} onPress={() => setCheckoutStep("form")} disabled={creating} />
            </View>
          )}
        </ModalWrapper>
      ) : null}

      {/* ── درگاه پرداخت شبیه‌سازی بومی — همان چرخه امانی PRODUCT_PAYMENT ── */}
      {paymentIntent ? (
        <SandboxPaymentModal
          intent={paymentIntent}
          orderNumber={payingOrderNumber}
          extraTransparency={ESCROW_TRANSPARENCY_FA}
          onClosed={closePaymentModal}
          onPaid={closePaymentModal}
        />
      ) : null}
    </>
  );
}

/* ─────────── اجزای کمکی ─────────── */

function TotalRow({ label, value, highlight, suffix }: { label: string; value: number; highlight?: boolean; suffix?: string }) {
  return (
    <View style={styles.totalRow}>
      <Text style={styles.totalLabel}>{label}{suffix ?? ""}</Text>
      <Text style={[styles.totalValue, highlight && { color: "#047857" }]}>{formatToman(Math.abs(value))}</Text>
    </View>
  );
}

/** پوسته مودال همه‌صفحه‌ای — الگوی مودال‌های پنل (escrow-shared) */
function ModalWrapper({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.modalBackdrop} onPress={onClose}>
        <Pressable style={styles.modalInner}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeadRow}>
              <Text style={styles.modalTitle}>{title}</Text>
              <Pressable accessibilityRole="button" onPress={onClose} hitSlop={10} style={styles.modalCloseButton}>
                <Ionicons name="close" size={18} color={COLORS.textSecondary} />
              </Pressable>
            </View>
            <ScrollView style={styles.modalBody} nestedScrollEnabled showsVerticalScrollIndicator={false}>
              {children}
            </ScrollView>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/* ─────────── استایل‌ها ─────────── */

const styles = StyleSheet.create({
  wrapper: { gap: SPACING.sm },
  scrollContent: { gap: SPACING.sm + 2, paddingBottom: SPACING.xl },

  headerCard: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.xl,
    padding: SPACING.md,
    gap: 6,
  },
  headerRow: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  headerTitle: { flex: 1, fontSize: 13.5, fontWeight: "900", color: COLORS.navy },
  headerCount: { fontSize: 11, fontWeight: "800", color: COLORS.textSecondary, fontVariant: ["tabular-nums"] },
  multiShopHint: {
    fontSize: 11,
    lineHeight: 19,
    fontWeight: "700",
    color: COLORS.amberText,
    backgroundColor: COLORS.amberBg,
    borderWidth: 1,
    borderColor: COLORS.amberBorder,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    overflow: "hidden",
    textAlign: "right",
  },

  emptyCard: {
    alignItems: "center",
    gap: SPACING.sm,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.xl,
    paddingVertical: SPACING.xl,
    paddingHorizontal: SPACING.lg,
  },
  emptyTitle: { fontSize: 14, fontWeight: "900", color: COLORS.navy },
  emptyHint: { fontSize: 11.5, color: COLORS.textSecondary, textAlign: "center", lineHeight: 18 },

  /* کارت هر فروشگاه */
  shopCard: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.xl,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  shopHeadRow: { flexDirection: "row-reverse", alignItems: "center", gap: 6, marginBottom: 2 },
  shopName: { fontSize: 12.5, fontWeight: "900", color: COLORS.tealDark },

  itemRow: {
    flexDirection: "row-reverse",
    alignItems: "flex-start",
    gap: SPACING.sm,
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
  },
  itemPhotoWrap: {
    width: 52,
    height: 52,
    borderRadius: RADII.md,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  itemPhoto: { width: 52, height: 52 },
  itemBody: { flex: 1, minWidth: 0, gap: 4 },
  itemTitle: { fontSize: 12, fontWeight: "800", color: COLORS.navy, lineHeight: 18 },
  itemPriceRow: { flexDirection: "row-reverse", alignItems: "baseline", gap: 6 },
  itemPrice: { fontSize: 11, fontWeight: "900", color: COLORS.tealDark, fontVariant: ["tabular-nums"] },
  itemCompare: { fontSize: 9.5, color: COLORS.textMuted, textDecorationLine: "line-through", fontVariant: ["tabular-nums"] },
  itemDiscountLine: { fontSize: 9.5, fontWeight: "800", color: "#047857" },
  itemLineTotal: { fontSize: 11, fontWeight: "900", color: COLORS.navy, fontVariant: ["tabular-nums"] },

  stepperRow: { flexDirection: "row-reverse", alignItems: "center", gap: SPACING.sm },
  stepperButton: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
  },
  stepperValue: { fontSize: 13, fontWeight: "900", color: COLORS.navy, minWidth: 22, textAlign: "center", fontVariant: ["tabular-nums"] },
  itemDelete: { marginRight: "auto", padding: 4 },

  groupTotalsBox: { backgroundColor: COLORS.white, borderRadius: RADII.md, padding: SPACING.sm + 2, gap: 4 },
  totalRow: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" },
  totalLabel: { fontSize: 11, color: COLORS.textSecondary, fontWeight: "700" },
  totalValue: { fontSize: 11.5, fontWeight: "900", color: COLORS.navy, fontVariant: ["tabular-nums"] },
  groupTotalRow: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 6,
    marginTop: 2,
  },
  groupTotalLabel: { fontSize: 12, fontWeight: "900", color: COLORS.navy },
  groupTotalValue: { fontSize: 13, fontWeight: "900", color: COLORS.tealDark, fontVariant: ["tabular-nums"] },

  /* کوپن */
  couponCard: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.xl,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  couponTitle: { fontSize: 12.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  couponRow: { flexDirection: "row-reverse", alignItems: "center", gap: SPACING.sm },
  couponInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    backgroundColor: COLORS.slateLight,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    fontSize: 13,
    color: COLORS.text,
    textAlign: "right",
  },
  couponError: { fontSize: 11, fontWeight: "800", color: COLORS.danger, textAlign: "right" },
  couponAppliedBox: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.sm,
    backgroundColor: "#ecfdf5",
    borderWidth: 1,
    borderColor: "#a7f3d0",
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
  },
  couponAppliedText: { flex: 1, fontSize: 11, fontWeight: "800", color: "#047857", lineHeight: 17 },
  couponRemoveButton: { padding: 4 },
  couponRemoveText: { fontSize: 10.5, fontWeight: "900", color: COLORS.danger },

  /* جمع کل */
  grandCard: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.xl,
    padding: SPACING.md,
    gap: 4,
  },
  grandTitle: { fontSize: 12.5, fontWeight: "900", color: COLORS.navy, textAlign: "right", marginBottom: 2 },
  grandTotalLabel: { fontSize: 13, fontWeight: "900", color: COLORS.navy },
  grandTotalValue: { fontSize: 15, fontWeight: "900", color: COLORS.tealDark, fontVariant: ["tabular-nums"] },
  clearCartButton: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 8,
    marginTop: 4,
  },
  clearCartText: { fontSize: 11, fontWeight: "800", color: COLORS.danger },

  /* مودال چک‌اوت */
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.45)",
    justifyContent: "flex-end",
  },
  modalInner: {
    backgroundColor: COLORS.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "92%",
    paddingBottom: SPACING.lg,
  },
  modalCard: { gap: SPACING.sm, padding: SPACING.lg },
  modalHeadRow: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  modalTitle: { flex: 1, fontSize: 14, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  modalCloseButton: { padding: 6 },
  modalBody: { maxHeight: 560, marginTop: SPACING.sm },

  checkoutForm: { gap: SPACING.sm + 2 },
  checkoutHint: { fontSize: 11, lineHeight: 18, color: COLORS.textSecondary, textAlign: "right" },
  fieldLabel: { fontSize: 11.5, fontWeight: "900", color: COLORS.navy, textAlign: "right", marginTop: 4 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    backgroundColor: COLORS.white,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    fontSize: 13,
    color: COLORS.text,
    textAlign: "right",
  },
  textArea: { minHeight: 70, textAlignVertical: "top" },
  bnplRow: { flexDirection: "row-reverse", alignItems: "center", gap: SPACING.sm + 4 },
  bnplText: { flex: 1, fontSize: 11, fontWeight: "800", color: "#6d28d9", lineHeight: 17 },
  checkoutError: { fontSize: 11.5, fontWeight: "800", color: COLORS.danger, lineHeight: 18 },

  escrowBanner: {
    borderWidth: 1,
    borderColor: COLORS.amberBorder,
    backgroundColor: COLORS.amberBg,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
  },
  escrowBannerText: { fontSize: 11.5, fontWeight: "800", lineHeight: 19, color: COLORS.amberText, textAlign: "right" },
  reviewRow: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: COLORS.white,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 8,
    gap: SPACING.sm,
  },
  reviewTitle: { flex: 1, fontSize: 11.5, fontWeight: "800", color: COLORS.navy },
  reviewValue: { fontSize: 11.5, fontWeight: "900", color: COLORS.tealDark, fontVariant: ["tabular-nums"] },
  reviewAddressBox: {
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    padding: SPACING.sm + 2,
    gap: 3,
  },
  reviewAddressTitle: { fontSize: 11, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  reviewAddressText: { fontSize: 11, lineHeight: 18, color: COLORS.textSecondary, textAlign: "right" },
});
