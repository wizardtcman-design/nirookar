import { Ionicons } from "@expo/vector-icons";
import { useScreenTelemetry } from "../src/hooks/use-screen-telemetry";
import { useRouter } from "expo-router";
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useCallback, useEffect, useState } from "react";

import { AppShell, AppTextField, ConnectionBanner, HonestNotice, PrimaryButton, SkeletonList } from "../src/ui";
import { COLORS, RADII, SPACING } from "../src/theme";
import { apiGet, apiPost, connectionErrorMessage } from "../src/lib/api-client";
import { compressImageTo200KB } from "../src/image-compressor";
import { toPersianDigits } from "@shared/installer-catalog";
import { TRANSPORT_TIME_WINDOW_FA, computeTransportFare, type TransportCalculatorConfig } from "@shared/vanetbar-core";
import * as ImagePicker from "expo-image-picker";

/**
 * فرم سفارش حمل وانت بار موبایل — بیلد 027 (S3 سند مادر — همگام کامل با وب).
 * ورود از کارت «وانت بار می‌خواهم» خانهٔ مشتری و جستجو؛ دو روش قیمت
 * PROPOSAL/CALCULATOR — پیش‌نمایش کرایه با فرمول مشترک و مبلغ رسمی روی سرور.
 */

interface VanetbarConfig {
  vanetbar: {
    enabled: boolean;
    defaultPricingMethod: "PROPOSAL" | "CALCULATOR";
    allowCalculator: boolean;
    maxPhotos: number;
    photoMaxKb: number;
    serviceAreas: string[];
    loadTypes: { key: string; labelFa: string; isActive: boolean }[];
    calculator: TransportCalculatorConfig | null;
    bulkyLoadTypes: string[];
  };
}

const money = (n: number) => `${n.toLocaleString("fa-IR")} تومان`;

export default function VanetbarOrderScreen() {
  useScreenTelemetry("vanetbar-order");
  const router = useRouter();
  const [config, setConfig] = useState<VanetbarConfig["vanetbar"] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [originArea, setOriginArea] = useState("");
  const [destinationArea, setDestinationArea] = useState("");
  const [loadType, setLoadType] = useState("");
  const [loadDescription, setLoadDescription] = useState("");
  const [itemsCount, setItemsCount] = useState("1");
  const [itemsDimensions, setItemsDimensions] = useState("");
  const [originFloor, setOriginFloor] = useState("0");
  const [destinationFloor, setDestinationFloor] = useState("0");
  const [originElevator, setOriginElevator] = useState(false);
  const [destinationElevator, setDestinationElevator] = useState(false);
  const [helperNeeded, setHelperNeeded] = useState(false);
  const [timeWindow, setTimeWindow] = useState<"MORNING" | "AFTERNOON" | "EVENING">("MORNING");
  const [distance, setDistance] = useState("5");
  const [method, setMethod] = useState<"PROPOSAL" | "CALCULATOR">("PROPOSAL");
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiGet<VanetbarConfig & { ok?: boolean }>("/api/platform/config");
      if (data.ok && data.vanetbar) {
        setConfig(data.vanetbar);
        setLoadType((previous) => previous || data.vanetbar.loadTypes[0]?.key || "");
        setMethod(data.vanetbar.defaultPricingMethod);
      }
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const farePreview = (() => {
    if (!config?.calculator || method !== "CALCULATOR") return null;
    return computeTransportFare(
      {
        estimatedDistanceKm: Number(distance) || 1,
        originFloor: Number(originFloor) || 0,
        destinationFloor: Number(destinationFloor) || 0,
        originElevator,
        destinationElevator,
        helperNeeded,
        loadType,
        transportDate: new Date().toISOString(),
        timeWindow,
      },
      config.calculator,
      config.bulkyLoadTypes,
    );
  })();

  const pickPhotos = async () => {
    if (!config) return;
    const result = await ImagePicker.launchImageLibraryAsync({ quality: 0.6, allowsMultipleSelection: true, selectionLimit: config.maxPhotos - photos.length });
    if (result.canceled || result.assets.length === 0) return;
    const taken = [...photos];
    for (const asset of result.assets.slice(0, config.maxPhotos - taken.length)) {
      const compressed = await compressImageTo200KB(asset.uri);
      taken.push(compressed.dataUrl);
    }
    setPhotos(taken);
  };

  const submit = async () => {
    if (!originArea || !destinationArea) {
      Alert.alert("خطا", "انتخاب محلهٔ مبدأ و مقصد الزامی است.");
      return;
    }
    setBusy(true);
    try {
      const data = await apiPost<{ ok: boolean; error?: string; order?: { orderNumber: string } }>("/api/orders", {
        serviceKind: "TRANSPORT",
        transport: {
          originArea,
          destinationArea,
          loadType,
          loadDescription,
          itemsCount: Number(itemsCount) || 1,
          itemsDimensions,
          originFloor: Number(originFloor) || 0,
          destinationFloor: Number(destinationFloor) || 0,
          originElevator,
          destinationElevator,
          helperNeeded,
          transportDate: new Date().toISOString(),
          timeWindow,
          estimatedDistanceKm: Number(distance) || 1,
          photos,
          method,
        },
      });
      Alert.alert("ثبت شد", `سفارش حمل ${data.order?.orderNumber ?? ""} ثبت شد — وانت بارهای همان محله اعلان می‌گیرند.`, [
        { text: "باشه", onPress: () => router.replace("/panel") },
      ]);
    } catch (err) {
      Alert.alert("خطا", connectionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell active="home" title="سفارش حمل بار">
      {error ? <ConnectionBanner message={error} onRetry={() => void load()} busy={loading} /> : null}
      {loading ? (
        <SkeletonList rows={5} />
      ) : error ? (
        <HonestNotice title="خطا" body={error} />
      ) : !config || !config.enabled ? (
        <HonestNotice title="غیرفعال" body="خدمت حمل وانت بار در حال حاضر فعال نیست." />
      ) : (
        <ScrollView contentContainerStyle={{ padding: SPACING.md, gap: SPACING.md, paddingBottom: 120 }} keyboardShouldPersistTaps="handled">
          <HonestNotice
            title="سفر حمل"
            body="سفارش شما فقط برای وانت بارهای تأییدشدهٔ محلهٔ مبدأ ارسال می‌شود؛ پس از پرداخت امانی، شماره و نشانی باز می‌شود."
          />

          <View style={styles.card}>
            <Text style={styles.cardTitle}>🗺 مسیر حمل</Text>
            <Text style={styles.fieldLabel}>محلهٔ مبدأ</Text>
            <View style={styles.chipWrap}>
              {config.serviceAreas.map((area) => (
                <Pressable key={area} accessibilityRole="button" onPress={() => setOriginArea(area)} style={[styles.chip, originArea === area && styles.chipActive]}>
                  <Text style={[styles.chipText, originArea === area && styles.chipTextActive]}>{area}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.fieldLabel}>محلهٔ مقصد</Text>
            <View style={styles.chipWrap}>
              {config.serviceAreas.map((area) => (
                <Pressable key={area} accessibilityRole="button" onPress={() => setDestinationArea(area)} style={[styles.chip, destinationArea === area && styles.chipActive]}>
                  <Text style={[styles.chipText, destinationArea === area && styles.chipTextActive]}>{area}</Text>
                </Pressable>
              ))}
            </View>
            <AppTextField label="فاصلهٔ حدودی (کیلومتر)" value={distance} onChangeText={(value) => setDistance(value.replace(/[^\d]/g, ""))} keyboardType="numeric" />
            <Text style={styles.fieldLabel}>بازهٔ ساعتی</Text>
            <View style={styles.chipWrap}>
              {(["MORNING", "AFTERNOON", "EVENING"] as const).map((window) => (
                <Pressable key={window} accessibilityRole="button" onPress={() => setTimeWindow(window)} style={[styles.chip, timeWindow === window && styles.chipActive]}>
                  <Text style={[styles.chipText, timeWindow === window && styles.chipTextActive]}>{TRANSPORT_TIME_WINDOW_FA[window]}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>📦 مشخصات بار</Text>
            <Text style={styles.fieldLabel}>نوع بار</Text>
            <View style={styles.chipWrap}>
              {config.loadTypes.map((type) => (
                <Pressable key={type.key} accessibilityRole="button" onPress={() => setLoadType(type.key)} style={[styles.chip, loadType === type.key && styles.chipActive]}>
                  <Text style={[styles.chipText, loadType === type.key && styles.chipTextActive]}>{type.labelFa}</Text>
                </Pressable>
              ))}
            </View>
            <AppTextField label="تعداد اقلام" value={itemsCount} onChangeText={(value) => setItemsCount(value.replace(/[^\d]/g, ""))} keyboardType="numeric" />
            <AppTextField label="ابعاد تقریبی" value={itemsDimensions} onChangeText={setItemsDimensions} />
            <View style={styles.rowGap}>
              <View style={{ flex: 1 }}>
                <AppTextField label="طبقهٔ مبدأ (۰=همکف)" value={originFloor} onChangeText={(value) => setOriginFloor(value.replace(/[^\d]/g, ""))} keyboardType="numeric" />
              </View>
              <View style={{ flex: 1 }}>
                <AppTextField label="طبقهٔ مقصد (۰=همکف)" value={destinationFloor} onChangeText={(value) => setDestinationFloor(value.replace(/[^\d]/g, ""))} keyboardType="numeric" />
              </View>
            </View>
            <View style={styles.chipWrap}>
              <Pressable accessibilityRole="button" onPress={() => setOriginElevator(!originElevator)} style={[styles.chip, originElevator && styles.chipActive]}>
                <Text style={[styles.chipText, originElevator && styles.chipTextActive]}>آسانسور مبدأ</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => setDestinationElevator(!destinationElevator)} style={[styles.chip, destinationElevator && styles.chipActive]}>
                <Text style={[styles.chipText, destinationElevator && styles.chipTextActive]}>آسانسور مقصد</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => setHelperNeeded(!helperNeeded)} style={[styles.chip, helperNeeded && styles.chipActive]}>
                <Text style={[styles.chipText, helperNeeded && styles.chipTextActive]}>نیاز به کمک‌کار</Text>
              </Pressable>
            </View>
            <AppTextField label="توضیح بار" value={loadDescription} onChangeText={setLoadDescription} multiline />
            <Pressable accessibilityRole="button" onPress={() => void pickPhotos()} style={styles.photoButton}>
              <Text style={styles.photoButtonText}>
                📷 عکس‌های بار ({toPersianDigits(photos.length)} از {toPersianDigits(config.maxPhotos)})
              </Text>
            </Pressable>
            {photos.length > 0 ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {photos.map((photo, index) => (
                  <Image key={index} source={{ uri: photo }} style={styles.photoThumb} />
                ))}
              </View>
            ) : null}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>💰 روش قیمت‌گذاری</Text>
            <View style={styles.chipWrap}>
              <Pressable accessibilityRole="button" onPress={() => setMethod("PROPOSAL")} style={[styles.chip, method === "PROPOSAL" && styles.chipActive]}>
                <Text style={[styles.chipText, method === "PROPOSAL" && styles.chipTextActive]}>دریافت پیشنهاد وانت بارها</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => config.allowCalculator && setMethod("CALCULATOR")}
                style={[styles.chip, method === "CALCULATOR" && styles.chipActive, !config.allowCalculator && { opacity: 0.4 }]}
              >
                <Text style={[styles.chipText, method === "CALCULATOR" && styles.chipTextActive]}>کرایهٔ محاسبه‌شدهٔ قطعی</Text>
              </Pressable>
            </View>
            {method === "CALCULATOR" && farePreview ? (
              <View style={styles.fareBox}>
                {farePreview.lines.map((line) => (
                  <View key={line.labelFa} style={styles.fareLine}>
                    <Text style={styles.fareLabel}>{line.labelFa}</Text>
                    <Text style={styles.fareValue}>{money(line.amount)}</Text>
                  </View>
                ))}
                <View style={[styles.fareLine, styles.fareTotal]}>
                  <Text style={styles.fareLabelBold}>مبلغ قطعی</Text>
                  <Text style={styles.fareValueBold}>{money(farePreview.total)}</Text>
                </View>
                <Text style={styles.hint}>مبلغ رسمی هنگام ثبت روی سرور محاسبه و snapshot می‌شود.</Text>
              </View>
            ) : null}
            {method === "PROPOSAL" ? (
              <Text style={styles.hint}>پس از ثبت، وانت بارهای تأییدشدهٔ محلهٔ مبدأ مبلغ و زمان پیشنهاد می‌دهند و شما یکی را انتخاب می‌کنید.</Text>
            ) : null}
          </View>

          <PrimaryButton label={busy ? "در حال ثبت…" : "ثبت سفارش حمل"} onPress={() => void submit()} disabled={busy} />
        </ScrollView>
      )}
    </AppShell>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#fff",
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  cardTitle: { fontSize: 14, fontWeight: "800", color: COLORS.navy, marginBottom: SPACING.xs },
  fieldLabel: { fontSize: 12, fontWeight: "700", color: COLORS.slateLight, marginTop: SPACING.xs },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6, marginBottom: SPACING.xs },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: "#E2E8F0", paddingHorizontal: 12, paddingVertical: 7, backgroundColor: "#fff" },
  chipActive: { backgroundColor: COLORS.amberBg, borderColor: COLORS.amberBg },
  chipText: { fontSize: 12, fontWeight: "700", color: COLORS.slateLight },
  chipTextActive: { color: "#fff" },
  rowGap: { flexDirection: "row", gap: 8 },
  photoButton: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#CBD5E1",
    borderRadius: RADII.md,
    paddingVertical: 12,
    alignItems: "center",
  },
  photoButtonText: { fontSize: 12.5, fontWeight: "700", color: COLORS.slateLight },
  photoThumb: { width: 56, height: 56, borderRadius: SPACING.sm, borderWidth: 1, borderColor: "#E2E8F0" },
  fareBox: { backgroundColor: "#F8FAFC", borderRadius: RADII.md, padding: SPACING.sm, marginTop: SPACING.xs, gap: 4 },
  fareLine: { flexDirection: "row", justifyContent: "space-between" },
  fareLabel: { fontSize: 12.5, color: COLORS.slateLight },
  fareValue: { fontSize: 12.5, color: COLORS.slateLight, fontWeight: "700" },
  fareTotal: { borderTopWidth: 1, borderTopColor: "#E2E8F0", paddingTop: 6 },
  fareLabelBold: { fontSize: 13, fontWeight: "800", color: COLORS.navy },
  fareValueBold: { fontSize: 13, fontWeight: "800", color: COLORS.navy },
  hint: { fontSize: 11, color: "#94A3B8", lineHeight: 17 },
});
