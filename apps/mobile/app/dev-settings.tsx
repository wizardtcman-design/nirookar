import { Ionicons } from "@expo/vector-icons";
import { useScreenTelemetry } from "../src/hooks/use-screen-telemetry";
import { useRouter } from "expo-router";
import { Alert, Pressable, StyleSheet, TextInput, Text, View } from "react-native";
import { useCallback, useEffect, useState } from "react";

import { AppShell, PrimaryButton, SubPageHeader } from "../src/ui";
import { COLORS, RADII, SPACING } from "../src/theme";
import { getRoleTitle, isAdminRole, useSession, type AppRole } from "../src/session";
import {
  clearSessionToken,
  connectionErrorMessage,
  connectionErrorCode,
  getApiBaseUrl,
  getBuildApiBaseUrl,
  setApiBaseUrl,
  testApiConnection,
  type HealthResult,
} from "../src/lib/api-client";
import { APP_BUILD, APP_VERSION } from "@shared/version-core";

/**
 * صفحه پنهان «تنظیمات توسعه‌دهنده» — بیلد 014 (دستور مالک، بخش ۴).
 *
 * ورود: در صفحه «درباره ما» با نگه‌داشتن طولانی (۳ ثانیه) روی شماره نسخه.
 *
 * امکانات:
 *  - فیلد آدرس سرور (API Base URL) — پیش‌فرض از EXPO_PUBLIC_API_BASE_URL؛
 *  - دکمه «تست اتصال» → GET /api/health → نتیجه سبز/قرمز با کد خطا؛
 *  - دکمه «ذخیره» → در SecureStore (کلید nirookar_api_base)؛
 *  - دکمه «پاک کردن توکن و خروج کامل» → خروج واقعی (حذف نشست سرور + SecureStore)؛
 *  - نمایش وضعیت فعلی: «کاربر وارد شده: نام — نقش» یا «خارج از حساب».
 */
export default function DevSettingsScreen() {
  /* بیلد 021 — Telemetry خودکار صفحه */
  useScreenTelemetry("/dev-settings");

  const router = useRouter();
  const { user, logout, connection, retryConnection } = useSession();

  const [baseUrl, setBaseUrl] = useState("");
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<
    { kind: "ok"; version: string; build: string } | { kind: "error"; message: string; code: string } | null
  >(null);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    void getApiBaseUrl().then((value) => setBaseUrl(value));
  }, []);

  /** تست اتصال واقعی — GET /api/health (بدون احراز هویت) */
  const handleTest = useCallback(async () => {
    setTesting(true);
    setTestResult(null);
    setSavedNote(null);
    try {
      const health: HealthResult = await testApiConnection();
      setTestResult({ kind: "ok", version: health.version, build: health.build });
    } catch (error) {
      setTestResult({ kind: "error", message: connectionErrorMessage(error), code: connectionErrorCode(error) });
    } finally {
      setTesting(false);
    }
  }, []);

  /** ذخیره آدرس سرور در SecureStore + پاک کردن کش + تلاش دوباره نشست */
  const handleSave = useCallback(async () => {
    await setApiBaseUrl(baseUrl);
    setSavedNote(baseUrl.trim() ? "آدرس سرور ذخیره شد — اپ از این پس به همین سرور وصل می‌شود." : "آدرس پاک شد — به متغیر ساخت EXPO_PUBLIC_API_BASE_URL برمی‌گردد.");
    void retryConnection();
  }, [baseUrl, retryConnection]);

  /** پاک کردن توکن و خروج کامل — حذف نشست سرور + SecureStore (بیلد 014) */
  const handleFullLogout = useCallback(() => {
    Alert.alert(
      "پاک کردن توکن و خروج کامل",
      "نشست شما از سرور حذف می‌شود و توکن از SecureStore پاک می‌گردد. ادامه می‌دهید؟",
      [
        { text: "انصراف", style: "cancel" },
        {
          text: "خروج کامل",
          style: "destructive",
          onPress: () => {
            setLoggingOut(true);
            void logout()
              .then(async () => {
                await clearSessionToken();
                setSavedNote("توکن پاک شد و از حساب خارج شدید.");
              })
              .finally(() => setLoggingOut(false));
          },
        },
      ],
    );
  }, [logout]);

  const roleTitle = user ? (isAdminRole(user.role) ? getRoleTitle(user.role) : getRoleTitle(user.role as AppRole)) : null;

  return (
    <View style={{ flex: 1, backgroundColor: "#f5f7fb" }}>
      <View style={{ paddingHorizontal: SPACING.lg, paddingTop: SPACING.lg }}>
        <SubPageHeader title="تنظیمات توسعه‌دهنده" onBack={() => router.back()} />
      </View>

      <View style={styles.container}>
        {/* وضعیت فعلی */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Ionicons name="person-circle-outline" size={18} color={COLORS.navy} />
            <Text style={styles.cardTitle}>وضعیت فعلی</Text>
          </View>
          <Text style={styles.statusText}>
            {user
              ? `کاربر وارد شده: ${user.displayName} — نقش: ${roleTitle}`
              : "خارج از حساب"}
          </Text>
          <Text style={styles.statusMeta}>
            اتصال سرور نشست: {connection === "ok" ? "برقرار" : connection === "error" ? "قطع" : "نامشخص"} — نسخه اپ: {APP_VERSION} (بیلد {APP_BUILD})
          </Text>
        </View>

        {/* آدرس سرور */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Ionicons name="server-outline" size={18} color={COLORS.navy} />
            <Text style={styles.cardTitle}>آدرس سرور (API Base URL)</Text>
          </View>
          <TextInput
            value={baseUrl}
            onChangeText={(value) => {
              setBaseUrl(value);
              setSavedNote(null);
              setTestResult(null);
            }}
            placeholder="مثلاً https://api.example.com"
            placeholderTextColor={COLORS.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            style={[styles.input, { writingDirection: "ltr", textAlign: "left" }]}
          />
          {baseUrl.trim() === "" ? (
            <Text style={styles.metaText}>
              خالی = متغیر ساخت EXPO_PUBLIC_API_BASE_URL{getBuildApiBaseUrl() ? ` (${getBuildApiBaseUrl()})` : " که ست نشده است"}
            </Text>
          ) : null}

          <View style={styles.buttonRow}>
            <Pressable
              accessibilityRole="button"
              onPress={() => void handleTest()}
              disabled={testing}
              style={({ pressed }) => [styles.testButton, pressed && { opacity: 0.9 }, testing && { opacity: 0.6 }]}
            >
              <Ionicons name="pulse-outline" size={15} color="#ffffff" />
              <Text style={styles.testButtonText}>{testing ? "در حال تست..." : "تست اتصال"}</Text>
            </Pressable>
            <PrimaryButton label="ذخیره" color={COLORS.teal} onPress={() => void handleSave()} style={styles.saveButton} />
          </View>

          {savedNote ? <Text style={styles.savedNote}>{savedNote}</Text> : null}

          {/* نتیجه تست اتصال — سبز/قرمز با کد خطا (دستور مالک) */}
          {testResult?.kind === "ok" ? (
            <View style={styles.resultOk}>
              <Ionicons name="checkmark-circle" size={16} color="#047857" />
              <Text style={styles.resultOkText}>
                اتصال موفق بود — نسخه سرور {testResult.version} (بیلد {testResult.build})
              </Text>
            </View>
          ) : null}
          {testResult?.kind === "error" ? (
            <View style={styles.resultError}>
              <Ionicons name="close-circle" size={16} color="#b91c1c" />
              <Text style={styles.resultErrorText}>
                اتصال ناموفق — {testResult.message} (کد: {testResult.code})
              </Text>
            </View>
          ) : null}
        </View>

        {/* خروج کامل */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Ionicons name="log-out-outline" size={18} color={COLORS.danger} />
            <Text style={styles.cardTitleDanger}>خروج کامل</Text>
          </View>
          <Text style={styles.statusText}>
            پاک کردن توکن (nirookar_token / nirookar_role) از SecureStore و حذف نشست از سرور.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={handleFullLogout}
            disabled={loggingOut}
            style={({ pressed }) => [styles.logoutButton, pressed && { opacity: 0.85 }, loggingOut && { opacity: 0.6 }]}
          >
            <Ionicons name="trash-outline" size={15} color="#b91c1c" />
            <Text style={styles.logoutButtonText}>{loggingOut ? "در حال پاک کردن..." : "پاک کردن توکن و خروج کامل"}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, gap: SPACING.md, paddingHorizontal: SPACING.lg, paddingTop: SPACING.md },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  cardHeader: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  cardTitle: { fontSize: 13.5, fontWeight: "900", color: COLORS.navy, flex: 1 },
  cardTitleDanger: { fontSize: 13.5, fontWeight: "900", color: COLORS.danger, flex: 1 },
  statusText: { fontSize: 12.5, fontWeight: "800", color: COLORS.text, textAlign: "right" },
  statusMeta: { fontSize: 11, color: COLORS.textMuted, textAlign: "right", lineHeight: 17 },
  metaText: { fontSize: 10.5, color: COLORS.textMuted, textAlign: "right", lineHeight: 16 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    backgroundColor: COLORS.slateLight,
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    fontSize: 13,
    color: COLORS.text,
    textAlign: "left",
  },
  buttonRow: { flexDirection: "row-reverse", alignItems: "center", gap: SPACING.md },
  testButton: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 6,
    backgroundColor: COLORS.navy,
    borderRadius: RADII.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  testButtonText: { fontSize: 12, fontWeight: "900", color: "#ffffff" },
  saveButton: { height: 42, paddingHorizontal: 18 },
  savedNote: { fontSize: 11, fontWeight: "800", color: COLORS.tealDark, textAlign: "right", lineHeight: 17 },
  resultOk: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#ecfdf5",
    borderColor: "#a7f3d0",
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  resultOkText: { flex: 1, fontSize: 11.5, fontWeight: "800", color: "#047857", lineHeight: 17 },
  resultError: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#fef2f2",
    borderColor: "#fecaca",
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  resultErrorText: { flex: 1, fontSize: 11.5, fontWeight: "800", color: "#b91c1c", lineHeight: 17 },
  logoutButton: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#fef2f2",
    borderColor: "#fecaca",
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingVertical: 12,
  },
  logoutButtonText: { fontSize: 12.5, fontWeight: "900", color: "#b91c1c" },
});
