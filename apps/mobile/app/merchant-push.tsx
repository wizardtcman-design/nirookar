import { Ionicons } from "@expo/vector-icons";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useCallback, useEffect, useState } from "react";

import { AppShell, PrimaryButton, SkeletonList } from "../src/ui";
import { COLORS, RADII, SPACING } from "../src/theme";
import { apiGet, apiPost, connectionErrorMessage } from "../src/lib/api-client";
import { useScreenTelemetry } from "../src/hooks/use-screen-telemetry";
import { useSession } from "../src/session";
import { QUIET_HOURS_NOTICE_FA } from "@shared/push-core";
import { toPersianDigits } from "@shared/installer-catalog";

/**
 * ارسال پیام مستقیم بازرگان به مشتریان خودش — بیلد 028 (S11 سند مادر — همگام کامل با وب).
 * فرم سه مرحله‌ای: محتوا → مخاطب → پیش‌نمایش و تأیید.
 * گیرنده = کاربران با سفارش COMPLETED با این کسب‌وکار؛ فقط شمارش — بدون دیدن شماره.
 */

interface ProductOption {
  id: string;
  title: string;
}

interface PreviewResult {
  recipients: number;
  requiresApproval: boolean;
  limits: { maxPerDay: number; maxPerWeek: number; maxRecipients: number };
}

const STEPS_FA = ["محتوا", "مخاطب", "پیش‌نمایش"];

export default function MerchantPushScreen() {
  useScreenTelemetry("/merchant-push");
  const { user } = useSession();
  const [step, setStep] = useState(0);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState<"ALL" | "PRODUCT" | "RANGE">("ALL");
  const [productId, setProductId] = useState("");
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ recipients: number; message: string } | null>(null);

  const isShop = user?.role === "shop";

  /* محصولات فروشگاه برای مخاطب «خریداران محصول خاص» */
  useEffect(() => {
    if (!isShop) return;
    void (async () => {
      try {
        const data = await apiGet<{ ok: boolean; products?: Array<{ id: string; title: string }> }>("/api/shop/products?limit=50");
        setProducts((data.products ?? []).map((product) => ({ id: product.id, title: product.title })));
      } catch {
        /* فهرست اختیاری */
      }
    })();
  }, [isShop]);

  const loadPreview = useCallback(async (): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      const data = await apiPost<{ ok: boolean; error?: string; recipients?: number; requiresApproval?: boolean; limits?: PreviewResult["limits"] }>(
        "/api/push/merchant",
        {
          action: "PREVIEW",
          audience,
          productId: audience === "PRODUCT" ? productId : undefined,
        },
      );
      if (!data.ok) {
        setError(data.error ?? "برآورد گیرندگان ناموفق بود.");
        return false;
      }
      setPreview({
        recipients: data.recipients ?? 0,
        requiresApproval: Boolean(data.requiresApproval),
        limits: data.limits ?? { maxPerDay: 1, maxPerWeek: 3, maxRecipients: 500 },
      });
      return true;
    } catch (err) {
      setError(connectionErrorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  }, [audience, productId]);

  async function handleSend() {
    setBusy(true);
    setError(null);
    try {
      const data = await apiPost<{ ok: boolean; error?: string; recipients?: number; message?: string }>("/api/push/merchant", {
        action: "SEND",
        audience,
        productId: audience === "PRODUCT" ? productId : undefined,
        title,
        body,
      });
      if (!data.ok) {
        setError(data.error ?? "ارسال ناموفق بود.");
        return;
      }
      setSent({ recipients: data.recipients ?? 0, message: data.message ?? "ارسال شد." });
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <AppShell active="home" title="ارسال پیام مستقیم">
        <View style={styles.doneCard}>
          <Ionicons name="checkmark-circle" size={36} color="#047857" />
          <Text style={styles.doneTitle}>درخواست ارسال ثبت شد</Text>
          <Text style={styles.doneHint}>{sent.message}</Text>
          <Text style={styles.doneHint}>تعداد گیرندگان: {toPersianDigits(sent.recipients)}</Text>
          <PrimaryButton
            label="پیام جدید"
            onPress={() => {
              setSent(null);
              setStep(0);
              setTitle("");
              setBody("");
              setPreview(null);
            }}
          />
        </View>
      </AppShell>
    );
  }

  return (
    <AppShell active="home" title="ارسال پیام مستقیم">
      {/* نوار پیشرفت */}
      <View style={styles.progressRow}>
        {STEPS_FA.map((label, index) => (
          <View key={label} style={styles.progressItem}>
            <View style={[styles.progressDot, index < step ? styles.progressDone : index === step ? styles.progressCurrent : styles.progressIdle]}>
              <Text style={[styles.progressText, index <= step ? styles.progressTextActive : null]}>{toPersianDigits(index + 1)}</Text>
            </View>
            <Text style={[styles.progressLabel, index === step ? styles.progressLabelActive : null]}>{label}</Text>
          </View>
        ))}
      </View>

      {step === 0 ? (
        <View style={styles.card}>
          <Text style={styles.label}>عنوان پیام</Text>
          <TextInput style={styles.input} value={title} onChangeText={(value) => setTitle(value.slice(0, 60))} />
          <Text style={styles.label}>متن پیام</Text>
          <TextInput style={[styles.input, styles.multiline]} value={body} onChangeText={(value) => setBody(value.slice(0, 200))} multiline />
          <Text style={styles.hintText}>
            متن پوش کوتاه و ملایم می‌ماند — شماره، آدرس و محتوای حساس در پیام پوش ارسال نمی‌شود.
          </Text>
          <PrimaryButton label="مرحلهٔ بعد" disabled={title.trim().length < 3 || body.trim().length < 3} onPress={() => setStep(1)} />
        </View>
      ) : null}

      {step === 1 ? (
        <View style={styles.card}>
          <Text style={styles.label}>مخاطب</Text>
          <View style={styles.audienceRow}>
            <AudienceChip active={audience === "ALL"} label="همهٔ مشتریان" onPress={() => setAudience("ALL")} />
            {isShop ? <AudienceChip active={audience === "PRODUCT"} label="خریداران محصول خاص" onPress={() => setAudience("PRODUCT")} /> : null}
            <AudienceChip active={audience === "RANGE"} label="بازهٔ زمانی" onPress={() => setAudience("RANGE")} />
          </View>
          {audience === "PRODUCT" ? (
            <>
              <Text style={styles.label}>محصول</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.audienceRow}>
                {products.map((product) => (
                  <AudienceChip key={product.id} active={productId === product.id} label={product.title} onPress={() => setProductId(product.id)} />
                ))}
                {products.length === 0 ? <Text style={styles.hintText}>محصولی ثبت نشده است.</Text> : null}
              </ScrollView>
            </>
          ) : null}
          {audience === "RANGE" ? (
            <Text style={styles.hintText}>خریداران ۳۰ روز گذشته (ساده‌شدهٔ موبایل — بازهٔ کامل در وب).</Text>
          ) : null}
          <Text style={styles.noticeText}>{QUIET_HOURS_NOTICE_FA}</Text>
          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          <PrimaryButton label="بازگشت" color={COLORS.navy} onPress={() => setStep(0)} />
          <PrimaryButton
            label={busy ? "در حال برآورد…" : "برآورد گیرندگان"}
            disabled={busy || (audience === "PRODUCT" && !productId)}
            onPress={() =>
              void (async () => {
                const ok = await loadPreview();
                if (ok) setStep(2);
              })()
            }
          />
        </View>
      ) : null}

      {step === 2 && preview ? (
        <View style={styles.card}>
          <Text style={styles.stepTitle}>پیش‌نمایش و تأیید</Text>
          <View style={styles.previewCard}>
            <Text style={styles.previewTitle}>{title}</Text>
            <Text style={styles.previewBody}>{body}</Text>
          </View>
          <Text style={styles.priceRow}>تعداد گیرندگان: {toPersianDigits(preview.recipients)}</Text>
          <Text style={styles.hintText}>
            سقف روز / هفته / گیرنده: {toPersianDigits(preview.limits.maxPerDay)} / {toPersianDigits(preview.limits.maxPerWeek)} / {toPersianDigits(preview.limits.maxRecipients)}
          </Text>
          {preview.requiresApproval ? (
            <Text style={styles.noticeText}>تعداد گیرندگان بالای سقف تأیید است — ارسال پس از تأیید مدیریت انجام می‌شود.</Text>
          ) : null}
          <Text style={styles.hintText}>
            شماره و آدرس گیرندگان دیده نمی‌شود — فقط شمارش. گیرنده فقط مشتری‌هایی است که با شما سفارش تکمیل‌شده داشته‌اند.
          </Text>
          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          <PrimaryButton label="بازگشت" color={COLORS.navy} onPress={() => setStep(1)} />
          <PrimaryButton label={busy ? "در حال ارسال…" : "تأیید و ارسال"} disabled={busy} onPress={() => void handleSend()} />
        </View>
      ) : null}
    </AppShell>
  );
}

function AudienceChip({ active, label, onPress }: { active: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.audienceChip, active ? styles.chipActive : null, pressed && { opacity: 0.9 }]}
    >
      <Text style={[styles.chipText, active ? styles.chipTextActive : null]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  progressRow: { flexDirection: "row-reverse", justifyContent: "space-between", marginBottom: SPACING.xs },
  progressItem: { alignItems: "center", flex: 1 },
  progressDot: { width: 28, height: 28, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  progressDone: { backgroundColor: "#10b981" },
  progressCurrent: { backgroundColor: COLORS.teal },
  progressIdle: { backgroundColor: "#e2e8f0" },
  progressText: { fontSize: 11, fontWeight: "800", color: COLORS.textSecondary },
  progressTextActive: { color: "#fff" },
  progressLabel: { marginTop: 3, fontSize: 10, fontWeight: "700", color: "#94a3b8" },
  progressLabelActive: { color: COLORS.textPrimary },
  card: { borderRadius: RADII.md, borderWidth: 1, borderColor: "#e2e8f0", backgroundColor: "#fff", padding: SPACING.sm, gap: 4 },
  stepTitle: { fontSize: 13.5, fontWeight: "800", color: COLORS.textPrimary, textAlign: "right" },
  label: { fontSize: 12, fontWeight: "700", color: COLORS.textSecondary, textAlign: "right", marginTop: 4 },
  input: { minHeight: 46, borderRadius: RADII.md, borderWidth: 1, borderColor: "#e2e8f0", paddingHorizontal: 12, fontSize: 13, fontWeight: "600", color: COLORS.textPrimary, textAlign: "right" },
  multiline: { minHeight: 80, textAlignVertical: "top", padding: 10 },
  hintText: { fontSize: 11, fontWeight: "600", color: "#94a3b8", lineHeight: 17, textAlign: "right" },
  noticeText: { fontSize: 11.5, fontWeight: "700", color: "#92400e", backgroundColor: "#fffbeb", borderRadius: RADII.sm, padding: 8, textAlign: "right" },
  errorText: { fontSize: 12, fontWeight: "700", color: "#b91c1c", textAlign: "center" },
  audienceRow: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 6, paddingVertical: 4 },
  audienceChip: { minHeight: 36, paddingHorizontal: 10, borderRadius: 999, borderWidth: 1, borderColor: "#e2e8f0", backgroundColor: "#fff", alignItems: "center", justifyContent: "center", maxWidth: 200 },
  chipActive: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  chipText: { fontSize: 11.5, fontWeight: "800", color: COLORS.textSecondary },
  chipTextActive: { color: "#fff" },
  previewCard: { borderRadius: RADII.md, backgroundColor: "#f8fafc", padding: SPACING.sm },
  previewTitle: { fontSize: 13.5, fontWeight: "800", color: COLORS.textPrimary, textAlign: "right" },
  previewBody: { marginTop: 4, fontSize: 12.5, fontWeight: "600", color: COLORS.textSecondary, textAlign: "right", lineHeight: 19 },
  priceRow: { fontSize: 12.5, fontWeight: "800", color: COLORS.textPrimary, textAlign: "right" },
  doneCard: { borderRadius: RADII.lg, backgroundColor: "#ecfdf5", padding: SPACING.xl, alignItems: "center", gap: SPACING.xs },
  doneTitle: { fontSize: 15, fontWeight: "800", color: "#065f46" },
  doneHint: { fontSize: 12, fontWeight: "700", color: "#047857", textAlign: "center" },
});
