import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import * as Linking from "expo-linking";
import { useRouter } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useCallback, useEffect, useMemo, useState } from "react";

import { AppShell, PrimaryButton, SkeletonList } from "../src/ui";
import { COLORS, RADII, SPACING } from "../src/theme";
import { apiGet, apiPost, connectionErrorMessage } from "../src/lib/api-client";
import { useScreenTelemetry } from "../src/hooks/use-screen-telemetry";
import { useSession } from "../src/session";
import { compressImageTo200KB } from "../src/image-compressor";
import {
  AD_PLACEMENT_FA,
  AD_STATUS_FA,
  ADS_FA,
  allowedPlacementsForAdvertiser,
  calculateAdPrice,
  type AdPlacement,
  type AdvertiserType,
} from "@shared/ads-core";
import { toPersianDigits } from "@shared/installer-catalog";
import { formatJalaliDateTime } from "../src/orders-shared";

/**
 * مرکز تبلیغات تبلیغ‌دهنده موبایل — بیلد 028 (S3 سند مادر — همگام کامل با وب).
 * چهار تب: خرید تبلیغ (فرم ۵ مرحله‌ای)، کمپین‌های من، آمار و کلیک‌ها، سوالات متداول.
 * صفر هاردکد — همهٔ قیمت/سقف از تنظیمات ادمین (GET /api/ads/config).
 */

interface AdPackageView {
  id: string;
  name: string;
  placement: string;
  position: number;
  basePriceDaily: number;
  minDays: number;
  maxDays: number;
  allowedAdvertiserTypes: string[];
  description: string | null;
}

interface AdConfig {
  requireApproval: boolean;
  allowWalletPayment: boolean;
  allowGatewayPayment?: boolean;
  durationDiscountTiers: Array<{ minDays: number; percent: number }>;
  maxTitleLength: number;
  maxSubtitleLength: number;
}

interface CampaignView {
  id: string;
  title: string;
  placement: string;
  position: number;
  status: string;
  startAt: string;
  endAt: string;
  daysBooked: number;
  priceTotal: number;
  discountApplied: number;
  pricePaid: number;
  impressions: number;
  uniqueImpressions: number;
  clicks: number;
  uniqueClicks: number;
  ctr: number;
  costPerClick: number;
  remainingDays: number;
  rejectionReason: string | null;
}

const TABS = [
  { id: "buy", label: "خرید تبلیغ" },
  { id: "campaigns", label: "کمپین‌های من" },
  { id: "stats", label: "آمار و کلیک‌ها" },
  { id: "faq", label: "سوالات متداول" },
] as const;

type TabId = (typeof TABS)[number]["id"];

const STEPS_FA = ["جایگاه", "تاریخ‌ها", "محتوا", "پیش‌نمایش", "پرداخت"];

export default function AdsCenterScreen() {
  useScreenTelemetry("/ads-center");
  const router = useRouter();
  const { user } = useSession();
  const [tab, setTab] = useState<TabId>("buy");
  const [advertiserType, setAdvertiserType] = useState<AdvertiserType>("SHOP");

  useEffect(() => {
    if (!user) return;
    setAdvertiserType(user.role === "shop" ? "SHOP" : user.role === "installer" ? "INSTALLER" : "SHOP");
    void (async () => {
      try {
        const data = await apiGet<{ ok: boolean; dashboardType?: string }>("/api/me/panel-context");
        if (data.ok && data.dashboardType) {
          setAdvertiserType(
            data.dashboardType === "SHOP" ? "SHOP" : data.dashboardType === "VANETBAR" ? "VANETBAR" : "INSTALLER",
          );
        }
      } catch {
        /* پیش‌فرض */
      }
    })();
  }, [user]);

  const done = useCallback(() => {
    setTab("campaigns");
  }, []);

  return (
    <AppShell active="home" title="تبلیغات من">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabRow}>
        {TABS.map((item) => (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityLabel={item.label}
            onPress={() => setTab(item.id)}
            style={({ pressed }) => [
              styles.tabChip,
              tab === item.id ? styles.tabChipActive : null,
              pressed && { opacity: 0.9 },
            ]}
          >
            <Text style={[styles.tabText, tab === item.id ? styles.tabTextActive : null]}>{item.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {tab === "buy" ? <BuyWizard advertiserType={advertiserType} onDone={done} /> : null}
      {tab === "campaigns" ? <CampaignsList isShop={advertiserType === "SHOP"} onGoMerchant={() => router.push("/merchant-push")} /> : null}
      {tab === "stats" ? <StatsTab /> : null}
      {tab === "faq" ? <AdsFaq /> : null}
    </AppShell>
  );
}

/* ─────────── فرم خرید ۵ مرحله‌ای ─────────── */

function BuyWizard({ advertiserType, onDone }: { advertiserType: AdvertiserType; onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [packages, setPackages] = useState<AdPackageView[]>([]);
  const [config, setConfig] = useState<AdConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedPkg, setSelectedPkg] = useState<AdPackageView | null>(null);
  const [bookedDays, setBookedDays] = useState<string[]>([]);
  const [startDate, setStartDate] = useState("");
  const [days, setDays] = useState(3);
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [linkType, setLinkType] = useState("NONE");
  const [linkTarget, setLinkTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [createdStatus, setCreatedStatus] = useState("");

  const allowedPlacements = useMemo(() => allowedPlacementsForAdvertiser(advertiserType), [advertiserType]);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      try {
        const [pkgData, configData] = await Promise.all([
          apiGet<{ ok: boolean; packages?: AdPackageView[] }>("/api/ads/packages"),
          apiGet<{ ok: boolean; settings?: AdConfig }>("/api/ads/config"),
        ]);
        if (pkgData.ok) {
          setPackages((pkgData.packages ?? []).filter((pkg) => allowedPlacements.includes(pkg.placement as AdPlacement)));
        }
        if (configData.ok && configData.settings) setConfig(configData.settings);
      } catch (err) {
        setError(connectionErrorMessage(err));
      } finally {
        setLoading(false);
      }
    })();
  }, [allowedPlacements]);

  /* تقویم روزهای رزروشده برای جایگاه انتخابی */
  useEffect(() => {
    if (!selectedPkg) return;
    void (async () => {
      try {
        const data = await apiGet<{ ok: boolean; bookedDays?: string[] }>(
          `/api/ads/slots?placement=${selectedPkg.placement}&position=${selectedPkg.position}&days=30`,
        );
        setBookedDays(data.bookedDays ?? []);
      } catch {
        setBookedDays([]);
      }
    })();
  }, [selectedPkg]);

  const price = useMemo(() => {
    if (!selectedPkg || !config) return null;
    return calculateAdPrice(selectedPkg.basePriceDaily, days, config.durationDiscountTiers);
  }, [selectedPkg, days, config]);

  const calendarDays = useMemo(() => {
    const out: Array<{ iso: string; day: number; label: string; booked: boolean }> = [];
    const now = new Date();
    for (let offset = 0; offset < 30; offset += 1) {
      const date = new Date(now.getTime() + offset * 86_400_000);
      const iso = date.toISOString().slice(0, 10);
      out.push({
        iso,
        day: date.getDate(),
        label: date.toLocaleDateString("fa-IR", { month: "short" }),
        booked: bookedDays.includes(iso),
      });
    }
    return out;
  }, [bookedDays]);

  async function pickImage() {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setSubmitError("اجازهٔ دسترسی به گالری داده نشد.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.9,
      });
      if (result.canceled || result.assets.length === 0) return;
      const compressed = await compressImageTo200KB(result.assets[0].uri);
      setImageUrl(compressed.dataUrl);
    } catch {
      setSubmitError("انتخاب یا فشرده‌سازی تصویر ناموفق بود.");
    }
  }

  async function submitCampaign() {
    if (!selectedPkg || !imageUrl || !startDate) return;
    setBusy(true);
    setSubmitError(null);
    try {
      const data = await apiPost<{ ok: boolean; error?: string; campaignId?: string; status?: string }>("/api/ads/campaigns", {
        packageId: selectedPkg.id,
        position: selectedPkg.position,
        title,
        subtitle: subtitle || undefined,
        imageUrl,
        linkType,
        linkTarget: linkTarget || undefined,
        startDate,
        days,
      });
      if (!data.ok) {
        setSubmitError(data.error ?? "ثبت کمپین ناموفق بود.");
        return;
      }
      setCreatedId(data.campaignId ?? null);
      setCreatedStatus(data.status ?? "");
      setStep(4);
    } catch (err) {
      setSubmitError(connectionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function payFromWallet() {
    if (!createdId) return;
    setBusy(true);
    setSubmitError(null);
    try {
      const data = await apiPost<{ ok: boolean; error?: string }>(`/api/ads/campaigns/${createdId}/pay`);
      if (!data.ok) {
        setSubmitError(data.error ?? "پرداخت ناموفق بود.");
        return;
      }
      onDone();
    } catch (err) {
      setSubmitError(connectionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  /** بیلد 028 — پرداخت با درگاه (سندباکس/زرین‌پال) — صفحهٔ درگاه در مرورگر باز می‌شود */
  async function payFromGateway() {
    if (!createdId) return;
    setBusy(true);
    setSubmitError(null);
    try {
      const data = await apiPost<{ ok: boolean; error?: string; redirectUrl?: string }>(`/api/ads/campaigns/${createdId}/pay-gateway`);
      if (!data.ok || !data.redirectUrl) {
        setSubmitError(data.error ?? "شروع پرداخت در درگاه ناموفق بود.");
        return;
      }
      /* redirectUrl نسبی است — آدرس مطلق با API Base ساخته و در مرورگر باز می‌شود؛
         صفحهٔ درگاه پس از پایان به اپ برمی‌گرداند (پیام روشن قبل از باز شدن). */
      const { getApiBaseUrl } = await import("../src/lib/api-client");
      const base = (await getApiBaseUrl()).replace(/\/$/, "");
      await Linking.openURL(`${base}${data.redirectUrl}`);
    } catch (err) {
      setSubmitError(connectionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const titleMax = config?.maxTitleLength ?? 40;
  const subtitleMax = config?.maxSubtitleLength ?? 60;

  /* مرحلهٔ نهایی — ثبت شد / پرداخت */
  if (step === 4 && createdId) {
    return (
      <View style={styles.card}>
        <Ionicons name="checkmark-circle" size={36} color="#047857" style={{ alignSelf: "center" }} />
        <Text style={styles.stepTitle}>کمپین ثبت شد</Text>
        {createdStatus === "PENDING_APPROVAL" ? (
          <Text style={styles.hintText}>{ADS_FA.requireApprovalNotice}</Text>
        ) : createdStatus === "APPROVED_PENDING_PAYMENT" ? (
          <Text style={styles.hintText}>کمپین تأیید شد — برای فعال‌سازی پرداخت را انجام دهید.</Text>
        ) : (
          <Text style={styles.hintText}>کمپین فعال شد.</Text>
        )}
        {submitError ? <Text style={styles.errorText}>{submitError}</Text> : null}
        {createdStatus === "APPROVED_PENDING_PAYMENT" && config?.allowWalletPayment ? (
          <PrimaryButton label={busy ? "در حال پرداخت…" : "پرداخت از کیف پول"} disabled={busy} onPress={() => void payFromWallet()} />
        ) : null}
        {createdStatus === "APPROVED_PENDING_PAYMENT" && (config?.allowGatewayPayment ?? true) ? (
          <PrimaryButton label={busy ? "در حال اتصال به درگاه…" : "پرداخت با درگاه (کارت بانکی)"} color={COLORS.navy} disabled={busy} onPress={() => void payFromGateway()} />
        ) : null}
        <PrimaryButton label="رفتن به کمپین‌های من" color={COLORS.navy} onPress={onDone} />
      </View>
    );
  }

  return (
    <View style={{ gap: SPACING.xs }}>
      {/* نوار پیشرفت */}
      <View style={styles.progressRow}>
        {STEPS_FA.map((label, index) => (
          <View key={label} style={styles.progressItem}>
            <View style={[styles.progressDot, index < step ? styles.progressDone : index === step ? styles.progressCurrent : styles.progressIdle]}>
              <Text style={[styles.progressText, (index <= step) ? styles.progressTextActive : null]}>
                {toPersianDigits(index + 1)}
              </Text>
            </View>
            <Text style={[styles.progressLabel, index === step ? styles.progressLabelActive : null]}>{label}</Text>
          </View>
        ))}
      </View>

      {loading ? (
        <SkeletonList rows={3} />
      ) : error ? (
        <View style={styles.card}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : step === 0 ? (
        <View style={{ gap: SPACING.xs }}>
          {packages.length === 0 ? (
            <View style={styles.card}>
              <Text style={styles.hintText}>در حال حاضر بسته‌ای برای نقش شما فعال نیست.</Text>
            </View>
          ) : (
            packages.map((pkg) => (
              <Pressable
                key={pkg.id}
                accessibilityRole="button"
                accessibilityLabel={pkg.name}
                onPress={() => {
                  setSelectedPkg(pkg);
                  setStartDate("");
                  setStep(1);
                }}
                style={({ pressed }) => [styles.card, pressed && { opacity: 0.9 }]}
              >
                <View style={styles.rowBetween}>
                  <Text style={styles.pkgName}>{pkg.name}</Text>
                  <View style={styles.priceBadge}>
                    <Text style={styles.priceBadgeText}>{toPersianDigits(pkg.basePriceDaily.toLocaleString("fa-IR"))} تومان / روز</Text>
                  </View>
                </View>
                {pkg.description ? <Text style={styles.pkgDesc}>{pkg.description}</Text> : null}
                <Text style={styles.pkgMeta}>
                  {AD_PLACEMENT_FA[pkg.placement as AdPlacement]} — محدودهٔ {toPersianDigits(pkg.minDays)} تا {toPersianDigits(pkg.maxDays)} روز
                </Text>
              </Pressable>
            ))
          )}
        </View>
      ) : null}

      {step === 1 && selectedPkg ? (
        <View style={styles.card}>
          <Text style={styles.stepTitle}>تقویم ۳۰ روز آینده — روزهای رزروشده غیرفعال‌اند</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.calRow}>
            {calendarDays.map((day) => (
              <Pressable
                key={day.iso}
                accessibilityRole="button"
                accessibilityLabel={day.booked ? `روز ${toPersianDigits(day.day)} — رزرو شده` : `روز ${toPersianDigits(day.day)} ${day.label}`}
                disabled={day.booked}
                onPress={() => setStartDate(day.iso)}
                style={[
                  styles.calCell,
                  day.booked ? styles.calBooked : startDate === day.iso ? styles.calSelected : styles.calIdle,
                ]}
              >
                <Text style={[styles.calDay, (startDate === day.iso || day.booked) && styles.calDayMuted]}>{toPersianDigits(day.day)}</Text>
                <Text style={styles.calMonth}>{day.booked ? "رزرو شده" : day.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <View style={styles.stepper}>
            <Pressable accessibilityRole="button" accessibilityLabel="کاهش روز" onPress={() => setDays((value) => Math.max(selectedPkg.minDays, value - 1))} style={styles.stepBtn}>
              <Ionicons name="remove" size={16} color={COLORS.text} />
            </Pressable>
            <Text style={styles.stepValue}>{toPersianDigits(days)} روز</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="افزایش روز" onPress={() => setDays((value) => Math.min(selectedPkg.maxDays, value + 1))} style={styles.stepBtn}>
              <Ionicons name="add" size={16} color={COLORS.text} />
            </Pressable>
          </View>
          <PrimaryButton label="بازگشت" color={COLORS.navy} onPress={() => setStep(0)} />
          <PrimaryButton label="ادامه" disabled={!startDate} onPress={() => setStep(2)} />
        </View>
      ) : null}

      {step === 2 && selectedPkg ? (
        <View style={styles.card}>
          <Text style={styles.stepTitle}>محتوای تبلیغ</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="انتخاب تصویر" onPress={() => void pickImage()} style={styles.imagePick}>
            {imageUrl ? (
              <ScrollView contentContainerStyle={styles.previewWrap} horizontal>
                <ScrollView style={styles.previewImageWrap} maximumZoomScale={1}>
                  <Text style={styles.previewHint}>تصویر انتخاب شد (فشرده‌شده زیر ۲۰۰ کیلوبایت)</Text>
                </ScrollView>
              </ScrollView>
            ) : (
              <Text style={styles.imagePickText}>انتخاب تصویر از گالری — فشرده‌سازی خودکار تا ۲۰۰ کیلوبایت</Text>
            )}
          </Pressable>
          {imageUrl ? <Text style={styles.hintText}>تصویر انتخاب شد و فشرده شد.</Text> : null}
          <Text style={styles.label}>عنوان (حداکثر {toPersianDigits(titleMax)} کاراکتر)</Text>
          <TextInputNative value={title} onChangeText={(value) => setTitle(value.slice(0, titleMax))} multiline />
          <Text style={styles.label}>زیرعنوان (اختیاری — حداکثر {toPersianDigits(subtitleMax)})</Text>
          <TextInputNative value={subtitle} onChangeText={(value) => setSubtitle(value.slice(0, subtitleMax))} multiline />
          <Text style={styles.label}>نوع لینک</Text>
          <View style={styles.linkRow}>
            <LinkChip active={linkType === "NONE"} label="بدون لینک" onPress={() => { setLinkType("NONE"); setLinkTarget(""); }} />
            {advertiserType === "SHOP" ? <LinkChip active={linkType === "SHOP"} label="فروشگاه خودم" onPress={() => { setLinkType("SHOP"); setLinkTarget(""); }} /> : null}
            {advertiserType === "INSTALLER" ? <LinkChip active={linkType === "INSTALLER"} label="پروفایل خودم" onPress={() => { setLinkType("INSTALLER"); setLinkTarget(""); }} /> : null}
            {advertiserType === "VANETBAR" ? <LinkChip active={linkType === "VANETBAR"} label="پروفایل وانت بار" onPress={() => { setLinkType("VANETBAR"); setLinkTarget(""); }} /> : null}
            <LinkChip active={linkType === "EXTERNAL"} label="لینک بیرونی" onPress={() => { setLinkType("EXTERNAL"); setLinkTarget(""); }} />
          </View>
          {linkType === "EXTERNAL" ? (
            <>
              <Text style={styles.label}>آدرس بیرونی (http/https)</Text>
              <TextInputNative value={linkTarget} onChangeText={setLinkTarget} ltr />
            </>
          ) : null}
          {submitError ? <Text style={styles.errorText}>{submitError}</Text> : null}
          <PrimaryButton label="بازگشت" color={COLORS.navy} onPress={() => setStep(1)} />
          <PrimaryButton
            label="پیش‌نمایش و قیمت"
            disabled={
              !imageUrl ||
              title.trim().length < 3 ||
              (linkType === "EXTERNAL" && !/^https?:\/\//.test(linkTarget))
            }
            onPress={() => setStep(3)}
          />
        </View>
      ) : null}

      {step === 3 && selectedPkg && price ? (
        <View style={{ gap: SPACING.xs }}>
          <View style={styles.card}>
            <Text style={styles.stepTitle}>پیش‌نمایش واقعی داخل اسلایدر</Text>
            {imageUrl ? (
              <View style={styles.previewBox}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={{ minWidth: 260 }}>
                    <Text style={styles.previewTitle}>{title}</Text>
                    {subtitle ? <Text style={styles.previewSubtitle}>{subtitle}</Text> : null}
                  </View>
                </ScrollView>
                <View style={styles.adBadge}>
                  <Text style={styles.adBadgeText}>{ADS_FA.adBadge}</Text>
                </View>
              </View>
            ) : null}
            <Text style={styles.priceRow}>هزینهٔ روزانه: {toPersianDigits(selectedPkg.basePriceDaily.toLocaleString("fa-IR"))} تومان</Text>
            <Text style={styles.priceRow}>تاریخ شروع: {formatJalaliDateTime(startDate)}</Text>
            <Text style={styles.priceRow}>مدت: {toPersianDigits(days)} روز</Text>
            {price.discountApplied > 0 ? (
              <Text style={styles.discountRow}>
                تخفیف چنده‌روزه ({toPersianDigits(price.discountPercent)}٪): −{toPersianDigits(price.discountApplied.toLocaleString("fa-IR"))} تومان
              </Text>
            ) : null}
            <Text style={styles.priceTotal}>مبلغ نهایی: {toPersianDigits(price.pricePaid.toLocaleString("fa-IR"))} تومان</Text>
            {config?.requireApproval ? <Text style={styles.noticeText}>{ADS_FA.requireApprovalNotice}</Text> : null}
            {submitError ? <Text style={styles.errorText}>{submitError}</Text> : null}
          </View>
          <PrimaryButton label="ویرایش محتوا" color={COLORS.navy} onPress={() => setStep(2)} />
          <PrimaryButton label={busy ? "در حال ثبت…" : "ثبت کمپین"} disabled={busy} onPress={() => void submitCampaign()} />
        </View>
      ) : null}
    </View>
  );
}

/* helperهای فرم */

function TextInputNative({ value, onChangeText, multiline, ltr }: { value: string; onChangeText: (value: string) => void; multiline?: boolean; ltr?: boolean }) {
  return (
    <View style={[styles.input, multiline && styles.inputMultiline]}>
      <TextInputImport value={value} onChangeText={onChangeText} multiline={multiline} ltr={ltr} />
    </View>
  );
}

function TextInputImport({ value, onChangeText, multiline, ltr }: { value: string; onChangeText: (value: string) => void; multiline?: boolean; ltr?: boolean }) {
  const { TextInput } = require("react-native");
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      multiline={multiline}
      style={{ flex: 1, fontSize: 13, fontWeight: "600", color: COLORS.text, textAlign: ltr ? "left" : "right" }}
    />
  );
}

function LinkChip({ active, label, onPress }: { active: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.linkChip, active ? styles.chipActive : null]}>
      <Text style={[styles.chipText, active ? styles.chipTextActive : null]}>{label}</Text>
    </Pressable>
  );
}

/* ─────────── کمپین‌های من ─────────── */

function CampaignsList({ isShop, onGoMerchant }: { isShop: boolean; onGoMerchant: () => void }) {
  const [campaigns, setCampaigns] = useState<CampaignView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  /* بیلد 028 — تنظیمات پرداخت برای انتخاب روش پرداخت (S3 مرحلهٔ ۵) */
  const [config, setConfig] = useState<AdConfig | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [listData, configData] = await Promise.all([
        apiGet<{ ok: boolean; campaigns?: CampaignView[] }>("/api/ads/campaigns"),
        apiGet<{ ok: boolean; settings?: AdConfig }>("/api/ads/config"),
      ]);
      setCampaigns(listData.campaigns ?? []);
      if (configData.ok && configData.settings) setConfig(configData.settings);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function cancelCampaign(id: string) {
    const { Alert } = await import("react-native");
    Alert.alert("لغو کمپین", "این کمپین لغو شود؟ بازگشت وجه طبق سیاست لغو انجام می‌شود.", [
      { text: "انصراف", style: "cancel" },
      {
        text: "لغو کمپین",
        style: "destructive",
        onPress: () => {
          setBusyId(id);
          void apiPost<{ ok: boolean; error?: string }>(`/api/ads/campaigns/${id}/cancel`)
            .then(() => load())
            .finally(() => setBusyId(null));
        },
      },
    ]);
  }

  async function payCampaign(id: string) {
    setBusyId(id);
    try {
      await apiPost(`/api/ads/campaigns/${id}/pay`);
      void load();
    } catch {
      /* خطا بی‌صدا — لیست به‌روز می‌شود */
    } finally {
      setBusyId(null);
    }
  }

  /** بیلد 028 — پرداخت درگاهی کمپین موجود از لیست */
  async function payCampaignGateway(id: string) {
    setBusyId(id);
    try {
      const data = await apiPost<{ ok: boolean; error?: string; redirectUrl?: string }>(`/api/ads/campaigns/${id}/pay-gateway`);
      if (!data.ok || !data.redirectUrl) return;
      const { getApiBaseUrl } = await import("../src/lib/api-client");
      const base = (await getApiBaseUrl()).replace(/\/$/, "");
      await Linking.openURL(`${base}${data.redirectUrl}`);
    } catch {
      /* خطا بی‌صدا — لیست به‌روز می‌شود */
    } finally {
      setBusyId(null);
    }
  }

  async function extendCampaign(id: string) {
    const { Alert } = await import("react-native");
    Alert.alert("تمدید کمپین", "تمدید با همان خلاقیت و تاریخ جدید از فردا ثبت می‌شود.", [
      { text: "انصراف", style: "cancel" },
      {
        text: "تمدید ۳ روزه",
        onPress: () => {
          setBusyId(id);
          void apiPost<{ ok: boolean; error?: string }>(`/api/ads/campaigns/${id}/extend`, { days: 3 })
            .then(() => load())
            .finally(() => setBusyId(null));
        },
      },
    ]);
  }

  if (loading) return <SkeletonList rows={3} />;
  if (error) {
    return (
      <View style={styles.card}>
        <Text style={styles.errorText}>{error}</Text>
      </View>
    );
  }
  if (campaigns.length === 0) {
    return (
      <View style={styles.card}>
        <Ionicons name="megaphone-outline" size={32} color="#cbd5e1" style={{ alignSelf: "center" }} />
        <Text style={styles.emptyTitle}>هنوز کمپینی ندارید</Text>
        <Text style={styles.emptyHint}>از تب «خرید تبلیغ» اولین کمپین خود را بسازید.</Text>
      </View>
    );
  }

  return (
    <View style={{ gap: SPACING.xs }}>
      {campaigns.map((campaign) => (
        <View key={campaign.id} style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.pkgName} numberOfLines={1}>
              {campaign.title}
            </Text>
            <View style={styles.statusBadge}>
              <Text style={styles.statusBadgeText}>
                {AD_STATUS_FA[campaign.status as keyof typeof AD_STATUS_FA] ?? campaign.status}
              </Text>
            </View>
          </View>
          <Text style={styles.pkgMeta}>
            {AD_PLACEMENT_FA[campaign.placement as AdPlacement]} — جایگاه {toPersianDigits(campaign.position)} — {toPersianDigits(campaign.daysBooked)} روز
          </Text>
          <Text style={styles.pkgMeta}>
            نمایش: {toPersianDigits(campaign.impressions.toLocaleString("fa-IR"))} | کلیک: {toPersianDigits(campaign.clicks.toLocaleString("fa-IR"))} | CTR: {toPersianDigits(campaign.ctr)}٪
          </Text>
          <Text style={styles.pkgMeta}>مبلغ: {toPersianDigits(campaign.pricePaid.toLocaleString("fa-IR"))} تومان</Text>
          {campaign.rejectionReason ? <Text style={styles.rejectText}>دلیل رد: {campaign.rejectionReason}</Text> : null}
          <View style={styles.actionRow}>
            {campaign.status === "APPROVED_PENDING_PAYMENT" ? (
              <MiniButton label="پرداخت از کیف پول" onPress={() => void payCampaign(campaign.id)} disabled={busyId === campaign.id} />
            ) : null}
            {campaign.status === "APPROVED_PENDING_PAYMENT" && (config?.allowGatewayPayment ?? true) ? (
              <MiniButton label="پرداخت با درگاه" onPress={() => void payCampaignGateway(campaign.id)} disabled={busyId === campaign.id} />
            ) : null}
            {["DRAFT", "PENDING_APPROVAL", "APPROVED_PENDING_PAYMENT", "EXPIRED", "REJECTED", "CANCELLED"].includes(campaign.status) ? (
              <MiniButton label="تمدید" onPress={() => void extendCampaign(campaign.id)} disabled={busyId === campaign.id} />
            ) : null}
            {["DRAFT", "PENDING_APPROVAL", "APPROVED_PENDING_PAYMENT", "ACTIVE", "PAUSED"].includes(campaign.status) ? (
              <MiniButton label="لغو" danger onPress={() => void cancelCampaign(campaign.id)} disabled={busyId === campaign.id} />
            ) : null}
          </View>
        </View>
      ))}
      {isShop ? <MiniButton label="ارسال پیام مستقیم به مشتریان" onPress={onGoMerchant} /> : null}
    </View>
  );
}

function MiniButton({ label, onPress, disabled, danger }: { label: string; onPress: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.miniButton,
        danger ? styles.miniButtonDanger : null,
        disabled && { opacity: 0.5 },
        pressed && { opacity: 0.85 },
      ]}
    >
      <Text style={[styles.miniButtonText, danger ? styles.miniButtonTextDanger : null]}>{label}</Text>
    </Pressable>
  );
}

/* ─────────── آمار ─────────── */

function StatsTab() {
  const [data, setData] = useState<{ totals?: { impressions: number; clicks: number; ctr: number; costPerClick: number; spend: number }; campaigns?: CampaignView[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGet<{ ok: boolean; totals?: { impressions: number; clicks: number; ctr: number; costPerClick: number; spend: number }; campaigns?: CampaignView[] }>("/api/ads/stats");
      setData(result);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <SkeletonList rows={3} />;
  if (error || !data?.totals) {
    return (
      <View style={styles.card}>
        <Text style={styles.emptyTitle}>آماری برای نمایش وجود ندارد.</Text>
      </View>
    );
  }

  const cards = [
    { label: "نمایش (Impression)", value: toPersianDigits(data.totals.impressions.toLocaleString("fa-IR")) },
    { label: "کلیک", value: toPersianDigits(data.totals.clicks.toLocaleString("fa-IR")) },
    { label: "CTR", value: `${toPersianDigits(data.totals.ctr)}٪` },
    { label: "هزینهٔ هر کلیک", value: `${toPersianDigits(data.totals.costPerClick.toLocaleString("fa-IR"))} تومان` },
    { label: "هزینهٔ کل", value: `${toPersianDigits(data.totals.spend.toLocaleString("fa-IR"))} تومان` },
  ];

  return (
    <View style={{ gap: SPACING.xs }}>
      <View style={styles.statsGrid}>
        {cards.map((card) => (
          <View key={card.label} style={styles.statCard}>
            <Text style={styles.statLabel}>{card.label}</Text>
            <Text style={styles.statValue}>{card.value}</Text>
          </View>
        ))}
      </View>
      <MiniButton label="تازه‌سازی آمار" onPress={() => void load()} />
    </View>
  );
}

/* ─────────── سوالات متداول ─────────── */

function AdsFaq() {
  const faqs = [
    { q: "جایگاه‌های اسلایدر خانه چطور فروش می‌روند؟", a: "هر جایگاه (۱ تا ۶) در هر روز فقط به یک کمپین تعلق دارد؛ روزهای رزروشده در تقویم با برچسب «رزرو شده» غیرفعال‌اند." },
    { q: "تخفیف چنده‌روزه چگونه محاسبه می‌شود؟", a: "طبق لایه‌های تخفیف مدیریت؛ مبلغ نهایی در پیش‌نمایش و پرداخت یکسان است و پس از خرید تغییر نمی‌کند." },
    { q: "اگر کمپین من رد شود چه می‌شود؟", a: "مبلغ پرداختی کامل به کیف پول شما بازمی‌گردد و دلیل رد نمایش داده می‌شود." },
    { q: "لغو کمپین چگونه است؟", a: "قبل از شروع بازگشت کامل؛ پس از شروع طبق سیاست لغو مدیریت." },
    { q: "لینک تبلیغ به چی اشاره کند؟", a: "فقط به موجودیت خودتان: فروشگاه، پروفایل، محصول خودتان یا آدرس بیرونی با http/https." },
  ];
  return (
    <View style={{ gap: SPACING.xs }}>
      {faqs.map((faq) => (
        <View key={faq.q} style={styles.card}>
          <View style={styles.cardHead}>
            <Ionicons name="help-circle" size={16} color={COLORS.teal} />
            <Text style={styles.faqQuestion}>{faq.q}</Text>
          </View>
          <Text style={styles.faqAnswer}>{faq.a}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  tabRow: { gap: SPACING.xs, paddingVertical: 2 },
  tabChip: { minHeight: 40, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: "#e2e8f0", backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  tabChipActive: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  tabText: { fontSize: 12.5, fontWeight: "800", color: COLORS.textSecondary },
  tabTextActive: { color: "#fff" },
  progressRow: { flexDirection: "row-reverse", justifyContent: "space-between", marginBottom: SPACING.xs },
  progressItem: { alignItems: "center", flex: 1 },
  progressDot: { width: 28, height: 28, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  progressDone: { backgroundColor: "#10b981" },
  progressCurrent: { backgroundColor: COLORS.teal },
  progressIdle: { backgroundColor: "#e2e8f0" },
  progressText: { fontSize: 11, fontWeight: "800", color: COLORS.textSecondary },
  progressTextActive: { color: "#fff" },
  progressLabel: { marginTop: 3, fontSize: 10, fontWeight: "700", color: "#94a3b8" },
  progressLabelActive: { color: COLORS.text },
  card: { borderRadius: RADII.md, borderWidth: 1, borderColor: "#e2e8f0", backgroundColor: "#fff", padding: SPACING.sm, gap: SPACING.xs },
  cardHead: { flexDirection: "row-reverse", alignItems: "center", gap: 6 },
  stepTitle: { fontSize: 13.5, fontWeight: "800", color: COLORS.text, textAlign: "right" },
  rowBetween: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 6 },
  pkgName: { flex: 1, fontSize: 13.5, fontWeight: "800", color: COLORS.text },
  priceBadge: { backgroundColor: "rgba(20,184,166,0.12)", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  priceBadgeText: { fontSize: 10.5, fontWeight: "800", color: COLORS.tealDark },
  pkgDesc: { fontSize: 12, fontWeight: "600", color: COLORS.textMuted, textAlign: "right" },
  pkgMeta: { fontSize: 11, fontWeight: "700", color: "#94a3b8", textAlign: "right" },
  statusBadge: { backgroundColor: "#f1f5f9", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  statusBadgeText: { fontSize: 10, fontWeight: "800", color: COLORS.textSecondary },
  rejectText: { fontSize: 11.5, fontWeight: "700", color: "#b91c1c", backgroundColor: "#fef2f2", borderRadius: SPACING.sm, padding: 8, textAlign: "right" },
  actionRow: { flexDirection: "row-reverse", gap: 6, flexWrap: "wrap" },
  miniButton: { minHeight: 40, paddingHorizontal: 14, borderRadius: RADII.md, borderWidth: 1, borderColor: "#e2e8f0", backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  miniButtonDanger: { borderColor: "#fecaca", backgroundColor: "#fef2f2" },
  miniButtonText: { fontSize: 12, fontWeight: "800", color: COLORS.textSecondary },
  miniButtonTextDanger: { color: "#b91c1c" },
  calRow: { gap: 6, paddingVertical: 4 },
  calCell: { width: 46, minHeight: 56, borderRadius: SPACING.sm, borderWidth: 1, borderColor: "#e2e8f0", backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  calSelected: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  calBooked: { backgroundColor: "#f1f5f9", borderColor: "#e2e8f0" },
  calIdle: { backgroundColor: "#fff" },
  calDay: { fontSize: 12, fontWeight: "800", color: COLORS.text },
  calDayMuted: { color: "#94a3b8" },
  calMonth: { fontSize: 9, fontWeight: "700", color: "#94a3b8" },
  stepper: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: SPACING.sm, marginVertical: 4 },
  stepBtn: { width: 36, height: 36, borderRadius: RADII.md, borderWidth: 1, borderColor: "#e2e8f0", alignItems: "center", justifyContent: "center" },
  stepValue: { fontSize: 13.5, fontWeight: "800", color: COLORS.text },
  imagePick: { minHeight: 48, borderRadius: RADII.md, borderWidth: 1, borderStyle: "dashed", borderColor: "#cbd5e1", alignItems: "center", justifyContent: "center", padding: SPACING.sm },
  imagePickText: { fontSize: 12, fontWeight: "700", color: COLORS.textMuted, textAlign: "center" },
  previewWrap: { flexDirection: "row-reverse" },
  previewImageWrap: { maxHeight: 40 },
  previewHint: { fontSize: 11, fontWeight: "700", color: COLORS.tealDark },
  input: { minHeight: 46, borderRadius: RADII.md, borderWidth: 1, borderColor: "#e2e8f0", padding: SPACING.xs, flexDirection: "row-reverse", alignItems: "center" },
  inputMultiline: { minHeight: 70, alignItems: "flex-start" },
  label: { fontSize: 12, fontWeight: "700", color: COLORS.textSecondary, textAlign: "right", marginTop: 4 },
  linkRow: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 6 },
  linkChip: { minHeight: 36, paddingHorizontal: 10, borderRadius: 999, borderWidth: 1, borderColor: "#e2e8f0", backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  chipActive: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  chipText: { fontSize: 11.5, fontWeight: "800", color: COLORS.textSecondary },
  chipTextActive: { color: "#fff" },
  previewBox: { borderRadius: RADII.md, backgroundColor: "#0f1e3d", padding: SPACING.sm, minHeight: 90, justifyContent: "flex-end" },
  previewTitle: { color: "#fff", fontSize: 14, fontWeight: "800", textAlign: "right" },
  previewSubtitle: { color: "rgba(255,255,255,0.85)", fontSize: 11.5, fontWeight: "700", textAlign: "right" },
  adBadge: { position: "absolute", top: 8, left: 8, backgroundColor: "rgba(245,158,11,0.92)", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  adBadgeText: { color: "#fff", fontSize: 10, fontWeight: "800" },
  priceRow: { fontSize: 12.5, fontWeight: "700", color: COLORS.textSecondary, textAlign: "right" },
  discountRow: { fontSize: 12.5, fontWeight: "800", color: "#047857", textAlign: "right" },
  priceTotal: { fontSize: 14, fontWeight: "800", color: COLORS.text, textAlign: "right", borderTopWidth: 1, borderTopColor: "#e2e8f0", paddingTop: 6 },
  noticeText: { fontSize: 11.5, fontWeight: "700", color: "#92400e", backgroundColor: "#fffbeb", borderRadius: SPACING.sm, padding: 8, textAlign: "right" },
  errorText: { fontSize: 12, fontWeight: "700", color: "#b91c1c", textAlign: "center" },
  hintText: { fontSize: 11.5, fontWeight: "600", color: COLORS.textMuted, textAlign: "center" },
  emptyTitle: { fontSize: 13, fontWeight: "800", color: COLORS.textSecondary, textAlign: "center" },
  emptyHint: { fontSize: 12, fontWeight: "600", color: "#94a3b8", textAlign: "center" },
  statsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  statCard: { width: "47.5%", flexGrow: 1, borderRadius: RADII.md, borderWidth: 1, borderColor: "#e2e8f0", backgroundColor: "#fff", padding: SPACING.xs },
  statLabel: { fontSize: 10.5, fontWeight: "700", color: COLORS.textMuted, textAlign: "right" },
  statValue: { marginTop: 4, fontSize: 14, fontWeight: "800", color: COLORS.text, textAlign: "right" },
  faqQuestion: { flex: 1, fontSize: 12.5, fontWeight: "800", color: COLORS.text, textAlign: "right" },
  faqAnswer: { marginTop: 6, fontSize: 12, lineHeight: 19, fontWeight: "600", color: COLORS.textSecondary, textAlign: "right" },
});
