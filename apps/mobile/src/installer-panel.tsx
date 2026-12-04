import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { Pressable, StyleSheet, Text, View, Image } from "react-native";
import { useMemo, useState, type ComponentProps, type ReactNode } from "react";

import { AppTextField, HonestNotice, PrimaryButton, SegmentedTabs, StatusChip, type ProfileStatus } from "./ui";
import { COLORS, RADII, SPACING } from "./theme";
import { tradeLabels } from "./use-auth-form";
import { compressImageTo200KB } from "./image-compressor";
import type { RegisteredUser } from "./session";
import {
  AVAILABLE_TRADES,
  getTradeLabel,
  isAvailableTradeKey,
  MAX_SECONDARY_TRADES,
} from "@shared/trades";
import { formatMembershipDuration } from "@shared/membership";
import { calculateInstallerRating, TRUST_SCORE_FA, type TrustScoreKey } from "@shared/rating";
import { toPersianDigits, SEED_SHOWCASE_SHOPS } from "@shared/installer-catalog";
import { DEFAULT_PLATFORM_SETTINGS } from "@shared/platform-settings";

/**
 * پنل نصاب موبایل — بیلد 013 (دستور مالک): بازطراحی کامل با تب‌بندی،
 * هم‌تراز با نسخه وب:
 *
 *  ۱) پروفایل من — نام، موبایل، روزشمار عضویت، وضعیت احراز هویت، شغل اصلی +
 *     تا ۲ شغل فرعی از رجیستری، سه شاخص اعتبار و ستاره موتور رتبه‌بندی
 *  ۲) نمونه‌کارهای من — افزودن با فشرده‌ساز تضمینی ۲۰۰KB + حذف (نمایشی تا اتصال API)
 *  ۳) فروشگاه وابسته — لیست فروشگاه‌ها و درخواست اتصال (تأیید این بیلد فقط با ادمین وب)
 *  ۴) درخواست‌های مشتری — صادقانه: 🚧 در بیلد 015 فعال می‌شود
 *  ۵) کیف پول و تسویه — صادقانه: 🚧 در گام ۹ (کیف پول دفتری) فعال می‌شود
 */

type IoniconName = ComponentProps<typeof Ionicons>["name"];

type InstallerPanelTab = "profile" | "portfolio" | "shop" | "orders" | "wallet";

const INSTALLER_TABS: readonly { key: InstallerPanelTab; label: string; icon: IoniconName }[] = [
  { key: "profile", label: "پروفایل من", icon: "person-outline" },
  { key: "portfolio", label: "نمونه‌کارهای من", icon: "images-outline" },
  { key: "shop", label: "فروشگاه وابسته", icon: "storefront-outline" },
  { key: "orders", label: "درخواست‌های مشتری", icon: "receipt-outline" },
  { key: "wallet", label: "کیف پول و تسویه", icon: "wallet-outline" },
] as const;

export interface InstallerDashboardProps {
  user: RegisteredUser;
  docStatus: ProfileStatus;
  /** کارت «تکمیل احراز هویت و مدارک» از پنل والد (همان ماشین وضعیت وب) */
  documentsCard: ReactNode;
}

export function InstallerDashboard({ user, docStatus, documentsCard }: InstallerDashboardProps) {
  const [activeTab, setActiveTab] = useState<InstallerPanelTab>("profile");

  return (
    <>
      <SegmentedTabs
        options={INSTALLER_TABS.map(({ key, label }) => ({ id: key, label }))}
        value={activeTab}
        onChange={setActiveTab}
        accentColor={COLORS.tealDark}
      />

      {activeTab === "profile" ? <ProfileTab user={user} docStatus={docStatus} documentsCard={documentsCard} /> : null}
      {activeTab === "portfolio" ? <PortfolioTab /> : null}
      {activeTab === "shop" ? <ShopTab /> : null}
      {activeTab === "orders" ? (
        <View style={styles.placeholderCard}>
          <Text style={styles.placeholderEmoji}>🚧</Text>
          <Text style={styles.placeholderTitle}>درخواست‌های مشتری در بیلد 015 فعال می‌شود</Text>
          <Text style={styles.placeholderBody}>
            دریافت سفارش و پیگیری درخواست‌ها پس از ساخت سیستم سفارش (نقشه راه تأییدشده مالک) در همین تب فعال می‌شود.
          </Text>
        </View>
      ) : null}
      {activeTab === "wallet" ? (
        <View style={styles.placeholderCard}>
          <Text style={styles.placeholderEmoji}>🚧</Text>
          <Text style={styles.placeholderTitle}>کیف پول و تسویه در گام ۹ (کیف پول دفتری) فعال می‌شود</Text>
          <Text style={styles.placeholderBody}>
            تسویه سفارش‌ها به شبا تأییدشده شما پس از فعال شدن سیستم سفارش و کیف پول دفتری انجام می‌شود.
          </Text>
        </View>
      ) : null}
    </>
  );
}

/* ─────────── تب ۱: پروفایل من ─────────── */

function ProfileTab({
  user,
  docStatus,
  documentsCard,
}: {
  user: RegisteredUser;
  docStatus: ProfileStatus;
  documentsCard: ReactNode;
}) {
  // روزشمار عضویت — از تاریخ عضویت حساب (بیلد 013)
  const membership = useMemo(
    () => formatMembershipDuration(user.createdAt ?? new Date().toISOString()),
    [user.createdAt],
  );

  // شغل‌ها — نمایشی در نشست؛ پس از اتصال API از سرور خوانده می‌شود
  const [mainTrade, setMainTrade] = useState(user.mainTrade ?? "");
  const [secondaryTrades, setSecondaryTrades] = useState<string[]>(user.secondaryTrades ?? []);
  const [tradesSavedNote, setTradesSavedNote] = useState(false);

  // موتور رتبه‌بندی — همان موتور مشترک وب با تنظیمات پیش‌فرض پلتفرم
  const rating = useMemo(
    () =>
      calculateInstallerRating(
        { punctualityScore: 90, satisfactionScore: 88, qualityScore: 86 },
        DEFAULT_PLATFORM_SETTINGS,
      ),
    [],
  );
  const trustItems: { key: TrustScoreKey; value: number }[] = [
    { key: "punctuality", value: 90 },
    { key: "satisfaction", value: 88 },
    { key: "quality", value: 86 },
  ];

  function toggleSecondary(key: string) {
    setTradesSavedNote(false);
    setSecondaryTrades((prev) => {
      if (key === mainTrade) return prev;
      if (prev.includes(key)) return prev.filter((entry) => entry !== key);
      if (prev.length >= MAX_SECONDARY_TRADES) return prev;
      return [...prev, key];
    });
  }

  function selectMain(key: string) {
    setTradesSavedNote(false);
    setMainTrade(key);
    setSecondaryTrades((prev) => prev.filter((entry) => entry !== key));
  }

  return (
    <>
      {/* کارت هویت + روزشمار عضویت */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="person-circle-outline" size={18} color={COLORS.navy} />
          <Text style={styles.sectionCardTitle}>پروفایل من</Text>
        </View>
        <Text style={styles.profileName}>{user.displayName}</Text>
        <Text style={styles.profilePhone}>{user.phone}</Text>
        <Text style={styles.membershipLine}>{membership.durationText}</Text>
        <Text style={styles.membershipJalali}>تاریخ عضویت: {membership.jalaliDate}</Text>
        <View style={styles.statusChipWrap}>
          <StatusChip status={docStatus} />
        </View>
      </View>

      {/* کارت مرحله‌ای احراز هویت و مدارک — همان ماشین وضعیت وب */}
      {documentsCard}

      {/* شغل‌های من — رجیستری مشاغل ساختمانی */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="construct-outline" size={16} color={COLORS.navy} />
          <Text style={styles.sectionCardTitle}>شغل‌های من (رجیستری مشاغل)</Text>
        </View>
        <Text style={styles.fieldHint}>
          شغل اصلی الزامی است و تا {toPersianDigits(MAX_SECONDARY_TRADES)} شغل فرعی می‌توانید انتخاب کنید. شغل‌های
          «🔒 به‌زودی» هنوز فعال نیستند.
        </Text>

        <Text style={styles.tradesLabel}>شغل اصلی</Text>
        <View style={styles.specialtyWrap}>
          {AVAILABLE_TRADES.map((trade) => {
            const active = mainTrade === trade.key;
            return (
              <Pressable
                key={trade.key}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                onPress={() => selectMain(trade.key)}
                style={({ pressed }) => [
                  styles.tradeChip,
                  active && styles.tradeChipMainActive,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text style={[styles.tradeChipText, active && styles.tradeChipTextActive]}>
                  {trade.emoji ? `${trade.emoji} ` : ""}
                  {trade.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.tradesLabel}>شغل فرعی</Text>
        <View style={styles.specialtyWrap}>
          {AVAILABLE_TRADES.map((trade) => {
            const active = secondaryTrades.includes(trade.key);
            const blocked = trade.key === mainTrade;
            return (
              <Pressable
                key={trade.key}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: active, disabled: blocked }}
                onPress={() => !blocked && toggleSecondary(trade.key)}
                style={({ pressed }) => [
                  styles.tradeChip,
                  active && styles.tradeChipSecondaryActive,
                  blocked && styles.tradeChipBlocked,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text style={[styles.tradeChipText, active && styles.tradeChipTextActive]}>
                  {trade.emoji ? `${trade.emoji} ` : ""}
                  {trade.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {!isAvailableTradeKey(mainTrade) && mainTrade !== "" ? (
          <Text style={styles.tradeWarning}>شغل ذخیره‌شده قبلی شما دیگر فعال نیست؛ شغل جدید انتخاب کنید.</Text>
        ) : null}
        <Text style={styles.tradesSummary}>
          خلاصه: {mainTrade ? tradeLabels(mainTrade, secondaryTrades) : "— شغل اصلی را انتخاب کنید"}
        </Text>
        <PrimaryButton
          label={tradesSavedNote ? "✓ شغل‌ها ثبت شد (نمایشی)" : "ذخیره شغل‌ها"}
          color={COLORS.teal}
          onPress={() => setTradesSavedNote(true)}
          disabled={!mainTrade}
        />
        <Text style={styles.demoNote}>
          ذخیره در این نسخه نمایشی است؛ پس از اتصال موبایل به API، شغل‌ها در پرونده واقعی شما ذخیره می‌شود.
        </Text>
      </View>

      {/* شاخص‌های اعتبار و ستاره — موتور رتبه‌بندی مشترک */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="star" size={16} color="#f59e0b" />
          <Text style={styles.sectionCardTitle}>شاخص‌های اعتبار من</Text>
        </View>
        <Text style={styles.trustSummary}>
          ستاره: {toPersianDigits(rating.stars.toFixed(1).replace(".", "٫"))} از ۵ — {rating.label} (
          {toPersianDigits(rating.score)})
        </Text>
        <View style={styles.trustBars}>
          {trustItems.map((item) => (
            <View key={item.key} style={styles.trustRow}>
              <Text style={styles.trustLabel}>{TRUST_SCORE_FA[item.key]}</Text>
              <View style={styles.trustTrack}>
                <View style={[styles.trustFill, { width: `${Math.min(100, Math.max(0, item.value))}%` }]} />
              </View>
              <Text style={styles.trustValue}>{toPersianDigits(item.value)}٪</Text>
            </View>
          ))}
        </View>
        <Text style={styles.demoNote}>
          ستاره شما با میانگین وزن‌دار سه شاخص بالا محاسبه می‌شود؛ وزن‌ها در تنظیمات پنل مدیریت تعیین می‌شود.
        </Text>
      </View>
    </>
  );
}

/* ─────────── تب ۲: نمونه‌کارهای من (فشرده‌ساز تضمینی ۲۰۰KB) ─────────── */

interface DemoPortfolioItem {
  id: string;
  title: string;
  tradeId: string;
  description: string;
  imageUrl: string | null;
  imageKb: number | null;
}

const MAX_PORTFOLIO_ITEMS = DEFAULT_PLATFORM_SETTINGS.maxPortfolioItems;

function PortfolioTab() {
  const [items, setItems] = useState<DemoPortfolioItem[]>([]);
  const [title, setTitle] = useState("");
  const [tradeId, setTradeId] = useState("");
  const [description, setDescription] = useState("");
  const [image, setImage] = useState<{ dataUrl: string; originalKb: number; compressedKb: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ title?: string; tradeId?: string; description?: string }>({});

  async function pickImage() {
    setBusy(true);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setErrors((prev) => ({ ...prev, title: "اجازه دسترسی به گالری داده نشد" }));
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 1,
      });
      if (result.canceled || result.assets.length === 0) return;
      const compressed = await compressImageTo200KB(result.assets[0].uri);
      setImage({
        dataUrl: compressed.dataUrl,
        originalKb: compressed.originalKb,
        compressedKb: compressed.compressedKb,
      });
    } catch {
      setErrors((prev) => ({ ...prev, title: "پردازش تصویر ناموفق بود" }));
    } finally {
      setBusy(false);
    }
  }

  function handleAdd() {
    const nextErrors: typeof errors = {};
    if (title.trim().length < 3) nextErrors.title = "عنوان نمونه‌کار را کامل بنویسید";
    if (!tradeId) nextErrors.tradeId = "شغل مرتبط را انتخاب کنید";
    if (description.trim().length < 5) nextErrors.description = "توضیح کوتاه را کامل بنویسید";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    if (items.length >= MAX_PORTFOLIO_ITEMS) return;

    setItems((prev) => [
      ...prev,
      {
        id: `demo-${Date.now()}`,
        title: title.trim(),
        tradeId,
        description: description.trim(),
        imageUrl: image?.dataUrl ?? null,
        imageKb: image?.compressedKb ?? null,
      },
    ]);
    setTitle("");
    setTradeId("");
    setDescription("");
    setImage(null);
  }

  const full = items.length >= MAX_PORTFOLIO_ITEMS;

  return (
    <>
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="images-outline" size={16} color={COLORS.navy} />
          <Text style={styles.sectionCardTitle}>📸 نمونه‌کارهای من</Text>
          <View style={styles.counterChip}>
            <Text style={styles.counterText}>
              {toPersianDigits(items.length)} از {toPersianDigits(MAX_PORTFOLIO_ITEMS)}
            </Text>
          </View>
        </View>
        <Text style={styles.fieldHint}>
          نمونه‌کارهای این بخش در پروفایل عمومی شما نمایش داده می‌شود. تصویر به‌صورت خودکار به زیر ۲۰۰ کیلوبایت فشرده
          می‌شود.
        </Text>
      </View>

      {items.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>هنوز نمونه‌کاری ثبت نکرده‌اید — اولین نمونه‌کار را با فرم زیر اضافه کنید.</Text>
        </View>
      ) : (
        items.map((item) => (
          <View key={item.id} style={styles.portfolioCard}>
            {item.imageUrl ? (
              <Image source={{ uri: item.imageUrl }} style={styles.portfolioImage} resizeMode="cover" />
            ) : (
              <View style={styles.portfolioPlaceholder}>
                <Text style={styles.portfolioPlaceholderEmoji}>📸</Text>
              </View>
            )}
            <View style={styles.portfolioBody}>
              <View style={styles.portfolioHeadRow}>
                <Text style={styles.portfolioTitle}>{item.title}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`حذف نمونه‌کار ${item.title}`}
                  onPress={() => setItems((prev) => prev.filter((entry) => entry.id !== item.id))}
                  style={({ pressed }) => [styles.deleteButton, pressed && { opacity: 0.8 }]}
                >
                  <Ionicons name="trash-outline" size={16} color={COLORS.danger} />
                </Pressable>
              </View>
              <Text style={styles.portfolioTrade}>
                🔧 {getTradeLabel(item.tradeId)}
                {item.imageKb ? ` — فشرده‌شده: ${toPersianDigits(item.imageKb)}KB ✅` : ""}
              </Text>
              <Text style={styles.portfolioDescription}>{item.description}</Text>
            </View>
          </View>
        ))
      )}

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="add-circle-outline" size={16} color={COLORS.tealDark} />
          <Text style={styles.sectionCardTitle}>افزودن نمونه‌کار جدید</Text>
        </View>

        <AppTextField
          label="عنوان نمونه‌کار"
          placeholder="مثلاً دیوار تی‌وی پذیرایی ۲۰ متری"
          value={title}
          onChangeText={(value) => {
            setTitle(value);
            setErrors((prev) => ({ ...prev, title: undefined }));
          }}
          error={errors.title}
        />

        <Text style={styles.tradesLabel}>شغل مرتبط (از رجیستری)</Text>
        <View style={styles.specialtyWrap}>
          {AVAILABLE_TRADES.map((trade) => {
            const active = tradeId === trade.key;
            return (
              <Pressable
                key={trade.key}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                onPress={() => {
                  setTradeId(trade.key);
                  setErrors((prev) => ({ ...prev, tradeId: undefined }));
                }}
                style={({ pressed }) => [
                  styles.tradeChip,
                  active && styles.tradeChipMainActive,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text style={[styles.tradeChipText, active && styles.tradeChipTextActive]}>
                  {trade.emoji ? `${trade.emoji} ` : ""}
                  {trade.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {errors.tradeId ? <Text style={styles.fieldInlineError}>{errors.tradeId}</Text> : null}

        <Pressable
          accessibilityRole="button"
          onPress={() => void pickImage()}
          disabled={busy}
          style={({ pressed }) => [styles.imagePickButton, pressed && { opacity: 0.9 }, busy && { opacity: 0.6 }]}
        >
          <Ionicons name="cloud-upload-outline" size={18} color={COLORS.navy} />
          <Text style={styles.imagePickText}>
            {busy
              ? "در حال فشرده‌سازی زیر ۲۰۰KB..."
              : image
                ? `حجم اصلی: ${toPersianDigits(image.originalKb)}KB ← فشرده‌شده: ${toPersianDigits(image.compressedKb)}KB ✅`
                : "انتخاب عکس نمونه‌کار (اختیاری — خودکار فشرده می‌شود)"}
          </Text>
        </Pressable>

        <AppTextField
          label="توضیح کوتاه"
          placeholder="مثلاً اجرا با پانل ام‌دی‌اف و نور خطی"
          multiline
          value={description}
          onChangeText={(value) => {
            setDescription(value);
            setErrors((prev) => ({ ...prev, description: undefined }));
          }}
          error={errors.description}
        />

        {full ? (
          <Text style={styles.tradeWarning}>سقف نمونه‌کارها پر شده است؛ ابتدا یکی را حذف کنید.</Text>
        ) : null}

        <PrimaryButton label="ثبت نمونه‌کار" color={COLORS.teal} onPress={handleAdd} disabled={full || busy} />
        <Text style={styles.demoNote}>
          ذخیره در این نسخه نمایشی (در همین نشست) است؛ پس از اتصال موبایل به API، نمونه‌کارها در پروفایل عمومی واقعی
          شما منتشر می‌شود.
        </Text>
      </View>
    </>
  );
}

/* ─────────── تب ۳: فروشگاه وابسته (درخواست اتصال) ─────────── */

function ShopTab() {
  const [requests, setRequests] = useState<Record<string, "PENDING">>({});

  return (
    <>
      <HonestNotice
        title="چطور کار می‌کند؟"
        body="فروشگاه مورد نظر را انتخاب و درخواست اتصال بفرستید. تأیید نهایی در این نسخه فقط توسط ادمین (نسخه وب) انجام می‌شود؛ پس از تأیید، برچسب «🏪 نصاب منتخب [فروشگاه]» در پروفایل عمومی شما می‌نشیند. تا وقتی تأیید نشده، پروفایل شما برچسب فروشگاه ندارد."
      />

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Ionicons name="storefront-outline" size={16} color={COLORS.navy} />
          <Text style={styles.sectionCardTitle}>فروشگاه‌های همکار نیروکار</Text>
        </View>
        {SEED_SHOWCASE_SHOPS.map((shop) => {
          const pending = requests[shop.shopId] === "PENDING";
          return (
            <View key={shop.shopId} style={styles.shopRow}>
              <View style={styles.shopInfo}>
                <Text style={styles.shopName}>🏪 {shop.shopName}</Text>
                <Text style={styles.shopDescription} numberOfLines={2}>
                  {shop.description}
                </Text>
              </View>
              {pending ? (
                <View style={styles.pendingChip}>
                  <Text style={styles.pendingChipText}>در انتظار تأیید ادمین</Text>
                </View>
              ) : (
                <PrimaryButton
                  label="درخواست اتصال"
                  color={COLORS.teal}
                  onPress={() => setRequests((prev) => ({ ...prev, [shop.shopId]: "PENDING" }))}
                  style={styles.requestButton}
                />
              )}
            </View>
          );
        })}
        <Text style={styles.demoNote}>
          لیست و درخواست در این نسخه نمایشی است؛ پس از اتصال موبایل به API، درخواست واقعی برای ادمین ارسال می‌شود.
        </Text>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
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

  /* پروفایل */
  profileName: { fontSize: 16, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  profilePhone: { fontSize: 12, color: COLORS.textSecondary, textAlign: "right", fontVariant: ["tabular-nums"] },
  membershipLine: { fontSize: 12, fontWeight: "800", color: COLORS.tealDark, textAlign: "right" },
  membershipJalali: { fontSize: 11, color: COLORS.textMuted, textAlign: "right" },
  statusChipWrap: { alignSelf: "flex-start", marginTop: 2 },

  /* شغل‌ها */
  fieldHint: { fontSize: 11, lineHeight: 18, color: COLORS.textMuted, textAlign: "right" },
  fieldInlineError: { fontSize: 12, color: COLORS.danger, textAlign: "right" },
  tradesLabel: { fontSize: 12.5, fontWeight: "800", color: COLORS.navy, textAlign: "right", marginTop: 4 },
  specialtyWrap: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 },
  tradeChip: {
    backgroundColor: COLORS.slateLight,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  tradeChipMainActive: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  tradeChipSecondaryActive: { backgroundColor: COLORS.tealDark, borderColor: COLORS.tealDark },
  tradeChipBlocked: { opacity: 0.4 },
  tradeChipText: { fontSize: 12, fontWeight: "700", color: COLORS.textSecondary },
  tradeChipTextActive: { color: COLORS.white, fontWeight: "800" },
  tradeWarning: { fontSize: 11.5, color: COLORS.danger, textAlign: "right" },
  tradesSummary: { fontSize: 12, fontWeight: "800", color: COLORS.navy, textAlign: "right" },
  demoNote: { fontSize: 10.5, lineHeight: 17, color: COLORS.textMuted, textAlign: "right" },

  /* شاخص‌های اعتبار */
  trustSummary: { fontSize: 12.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  trustBars: { gap: 8 },
  trustRow: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  trustLabel: { width: 84, fontSize: 11.5, fontWeight: "700", color: COLORS.textSecondary, textAlign: "right" },
  trustTrack: { flex: 1, height: 9, borderRadius: 999, backgroundColor: COLORS.slateLight, overflow: "hidden" },
  trustFill: { height: "100%", borderRadius: 999, backgroundColor: COLORS.teal },
  trustValue: { width: 44, fontSize: 11.5, fontWeight: "900", color: COLORS.navy, textAlign: "left" },

  /* نمونه‌کار */
  counterChip: {
    backgroundColor: COLORS.slateLight,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  counterText: { fontSize: 10.5, fontWeight: "800", color: COLORS.textSecondary },
  emptyCard: {
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    marginTop: SPACING.md,
  },
  emptyText: { fontSize: 12, lineHeight: 20, color: COLORS.textSecondary, textAlign: "right" },
  portfolioCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: "hidden",
    marginTop: SPACING.md,
  },
  portfolioImage: { width: "100%", height: 170 },
  portfolioPlaceholder: {
    width: "100%",
    height: 100,
    backgroundColor: COLORS.tealLight,
    alignItems: "center",
    justifyContent: "center",
  },
  portfolioPlaceholderEmoji: { fontSize: 26 },
  portfolioBody: { padding: SPACING.md, gap: 6 },
  portfolioHeadRow: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 8 },
  portfolioTitle: { flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  deleteButton: {
    width: 34,
    height: 34,
    borderRadius: RADII.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fef2f2",
  },
  portfolioTrade: { fontSize: 11, fontWeight: "800", color: COLORS.tealDark, textAlign: "right" },
  portfolioDescription: { fontSize: 11.5, lineHeight: 19, color: COLORS.textSecondary, textAlign: "right" },
  imagePickButton: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: SPACING.md,
    backgroundColor: COLORS.slateLight,
  },
  imagePickText: { flex: 1, fontSize: 11.5, fontWeight: "700", color: COLORS.navy, textAlign: "right", lineHeight: 18 },

  /* فروشگاه وابسته */
  shopRow: {
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    padding: SPACING.md,
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.md,
  },
  shopInfo: { flex: 1, minWidth: 0, gap: 3 },
  shopName: { fontSize: 13, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  shopDescription: { fontSize: 10.5, lineHeight: 17, color: COLORS.textSecondary, textAlign: "right" },
  requestButton: { height: 40, paddingHorizontal: 12 },
  pendingChip: {
    backgroundColor: COLORS.amberBg,
    borderColor: COLORS.amberBorder,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  pendingChipText: { fontSize: 10.5, fontWeight: "800", color: COLORS.amberText },

  /* placeholders */
  placeholderCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: COLORS.border,
    padding: SPACING.xl,
    marginTop: SPACING.md,
    alignItems: "center",
    gap: SPACING.sm,
  },
  placeholderEmoji: { fontSize: 26 },
  placeholderTitle: { fontSize: 13.5, fontWeight: "900", color: COLORS.navy, textAlign: "center" },
  placeholderBody: { fontSize: 11.5, lineHeight: 19, color: COLORS.textSecondary, textAlign: "center" },
});
