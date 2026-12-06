import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useState } from "react";

import { AppShell, PrimaryButton } from "../src/ui";
import { COLORS, RADII, SPACING } from "../src/theme";
import { apiPost, connectionErrorMessage } from "../src/lib/api-client";
import { useScreenTelemetry } from "../src/hooks/use-screen-telemetry";
import { AD_PLACEMENT_FA, type AdPlacement } from "@shared/ads-core";

/**
 * صفحهٔ عمومی تبلیغات /advertise — بیلد 028 (S4 سند مادر — همگام کامل با وب).
 * استعلام تبلیغ‌دهندهٔ بیرونی — بدون ساخت حساب؛ سقف نرخ ۳ استعلام/روز/IP از تنظیمات.
 */

const PLACEMENTS: AdPlacement[] = ["HOME_SLIDER", "CATEGORY_TOP", "SEARCH_FEATURED", "PRODUCT_GRID_BOOST"];

export default function AdvertiseScreen() {
  useScreenTelemetry("/advertise");
  const router = useRouter();
  const [businessName, setBusinessName] = useState("");
  const [contactName, setContactName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [placement, setPlacement] = useState<AdPlacement>("HOME_SLIDER");
  const [days, setDays] = useState("7");
  const [budget, setBudget] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await apiPost("/api/advertise", {
        businessName,
        contactName,
        phone,
        email: email || undefined,
        placement,
        daysIntended: Math.max(1, Math.round(Number(days) || 1)),
        budget: budget || undefined,
        message,
      });
      setDone(true);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <AppShell active="home" title="تبلیغ در نیروکار">
        <View style={styles.doneCard}>
          <Ionicons name="megaphone" size={36} color="#047857" />
          <Text style={styles.doneTitle}>استعلام شما ثبت شد</Text>
          <Text style={styles.doneHint}>کارشناسان ما در اسرع وقت با شما تماس می‌گیرند.</Text>
          <PrimaryButton label="بازگشت به خانه" onPress={() => router.replace("/panel")} />
        </View>
      </AppShell>
    );
  }

  return (
    <AppShell active="home" title="تبلیغ در نیروکار">
      <View style={styles.hero}>
        <Text style={styles.heroTitle}>کسب‌وکار خود را در صفحهٔ اول دیده کنید</Text>
        <Text style={styles.heroBody}>
          جایگاه‌های ویژهٔ اسلایدر صفحهٔ اول، صفحهٔ دسته‌بندی و نتایج جستجو — روزانه با قیمت شفاف.
        </Text>
      </View>

      <View style={styles.form}>
        <Field label="نام کسب‌وکار *" value={businessName} onChange={setBusinessName} />
        <Field label="نام رابط *" value={contactName} onChange={setContactName} />
        <Field label="شماره تماس *" value={phone} onChange={setPhone} ltr placeholder="09xxxxxxxxx" />
        <Field label="ایمیل (اختیاری)" value={email} onChange={setEmail} ltr />

        <View style={styles.fieldWrap}>
          <Text style={styles.label}>جایگاه موردنظر</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {PLACEMENTS.map((item) => (
              <Pressable
                key={item}
                accessibilityRole="button"
                accessibilityLabel={AD_PLACEMENT_FA[item]}
                onPress={() => setPlacement(item)}
                style={({ pressed }) => [
                  styles.chip,
                  placement === item ? styles.chipActive : null,
                  pressed && { opacity: 0.9 },
                ]}
              >
                <Text style={[styles.chipText, placement === item ? styles.chipTextActive : null]}>
                  {AD_PLACEMENT_FA[item]}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        <View style={styles.fieldWrap}>
          <Text style={styles.label}>تعداد روز</Text>
          <TextInput
            style={[styles.input, { width: 110 }]}
            value={days}
            onChangeText={(value) => setDays(value.replace(/[^0-9]/g, ""))}
            keyboardType="number-pad"
            textAlign="center"
          />
        </View>
        <Field label="بودجهٔ پیشنهادی (اختیاری)" value={budget} onChange={setBudget} />
        <View style={styles.fieldWrap}>
          <Text style={styles.label}>توضیحات *</Text>
          <TextInput
            style={[styles.input, { minHeight: 90, textAlignVertical: "top" }]}
            value={message}
            onChangeText={setMessage}
            multiline
          />
        </View>
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        <PrimaryButton
          label={busy ? "در حال ارسال…" : "ارسال استعلام"}
          disabled={busy || !businessName.trim() || !contactName.trim() || !phone.trim() || !message.trim()}
          onPress={() => void submit()}
        />
        <Text style={styles.hint}>
          سقف استعلام روزانه از تنظیمات مدیریت خوانده می‌شود؛ تبلیغ‌دهندهٔ بیرونی نیازی به حساب کاربری ندارد.
        </Text>
      </View>
    </AppShell>
  );
}

function Field({
  label,
  value,
  onChange,
  ltr,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  ltr?: boolean;
  placeholder?: string;
}) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, ltr && { textAlign: "left" }]}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={COLORS.textMuted}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    borderRadius: RADII.lg,
    backgroundColor: COLORS.navy,
    padding: SPACING.md,
  },
  heroTitle: { color: "#fff", fontSize: 15, fontWeight: "800", textAlign: "right" },
  heroBody: { marginTop: 4, color: "rgba(255,255,255,0.85)", fontSize: 12, fontWeight: "700", lineHeight: 19, textAlign: "right" },
  form: { marginTop: SPACING.sm, borderRadius: RADII.lg, borderWidth: 1, borderColor: "#e2e8f0", backgroundColor: "#fff", padding: SPACING.md, gap: SPACING.xs },
  fieldWrap: { marginTop: SPACING.xs },
  label: { fontSize: 12.5, fontWeight: "700", color: COLORS.textSecondary, textAlign: "right" },
  input: {
    marginTop: 4,
    minHeight: 46,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    paddingHorizontal: 12,
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.textPrimary,
    textAlign: "right",
  },
  chipRow: { gap: SPACING.xs, paddingVertical: 4 },
  chip: { minHeight: 38, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: "#e2e8f0", backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  chipActive: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  chipText: { fontSize: 11.5, fontWeight: "800", color: COLORS.textSecondary },
  chipTextActive: { color: "#fff" },
  errorText: { color: "#b91c1c", fontSize: 12, fontWeight: "700", textAlign: "center" },
  hint: { fontSize: 10.5, fontWeight: "600", color: "#94a3b8", lineHeight: 17, textAlign: "right" },
  doneCard: { borderRadius: RADII.lg, backgroundColor: "#ecfdf5", padding: SPACING.xl, alignItems: "center", gap: SPACING.xs },
  doneTitle: { fontSize: 15, fontWeight: "800", color: "#065f46" },
  doneHint: { fontSize: 12, fontWeight: "700", color: "#047857", textAlign: "center" },
});
