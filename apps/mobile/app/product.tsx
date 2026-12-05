import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";

import { AppShell } from "../src/ui";
import { useScreenTelemetry } from "../src/hooks/use-screen-telemetry";
import { MarketProductDetail } from "../src/market-product";
import { COLORS, RADII, SPACING } from "../src/theme";

/**
 * صفحه جزئیات محصول بازار — بیلد ۰۲۲.
 *
 * الگوی ناوبری هم‌سان با پروفایل فروشگاه: مسیر /product با پارامترهای
 * shopUserId + productId (از ویترین فروشگاه، سرچ یکپارچه یا محصولات مشابه).
 */
export default function ProductScreen() {
  /* بیلد 022 — Telemetry خودکار صفحه */
  useScreenTelemetry("/product");

  const params = useLocalSearchParams<{ shopUserId?: string; productId?: string }>();
  const shopUserId = typeof params.shopUserId === "string" ? params.shopUserId : "";
  const productId = typeof params.productId === "string" ? params.productId : "";

  const hasParams = shopUserId.length > 0 && productId.length > 0;

  return (
    <AppShell active="home" title="جزئیات محصول">
      {hasParams ? (
        <MarketProductDetail shopUserId={shopUserId} productId={productId} />
      ) : (
        <View style={styles.missingCard}>
          <Ionicons name="link-outline" size={24} color={COLORS.textMuted} />
          <Text style={styles.missingText}>لینک محصول نامعتبر است — از ویترین فروشگاه‌ها محصول را باز کنید.</Text>
        </View>
      )}
    </AppShell>
  );
}

const styles = StyleSheet.create({
  missingCard: {
    alignItems: "center",
    gap: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderStyle: "dashed",
    borderRadius: RADII.xl,
    backgroundColor: COLORS.slateLight,
    padding: SPACING.xl,
  },
  missingText: {
    fontSize: 12.5,
    fontWeight: "800",
    color: COLORS.textSecondary,
    textAlign: "center",
    lineHeight: 20,
  },
});
