import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { COLORS, RADII, SPACING } from "./theme";
import { apiGet, apiPatch, connectionErrorMessage } from "./lib/api-client";
import { SHOP_CATEGORIES_REGISTRY } from "@shared/shop-categories";

/**
 * کارت «دسته فروشگاه + فروشگاه‌های مکمل کسب‌وکار شما» موبایل — بیلد ۰۱۸.
 * هم‌تراز با کامپوننت وب shop-category-card.tsx:
 * - دسته از SHOP_CATEGORIES_REGISTRY (۱۷ دسته) — PATCH /api/shop/category
 * - پیشنهاد مکمل از نقشه معکوس شغل→فروشگاه (سرور می‌فرستد)
 */

interface ShopCategoryCardMobileProps {
  initialCategoryCode: string | null;
  onChanged?: () => void;
}

interface CategoryApiResult {
  ok: boolean;
  categoryCode: string;
  complementCategories: { code: string; title: string; icon: string; description: string }[];
  relatedTrades: { key: string; label: string; emoji: string; available: boolean }[];
}

export function ShopCategoryCardMobile({ initialCategoryCode, onChanged }: ShopCategoryCardMobileProps) {
  const [categoryCode, setCategoryCode] = useState<string>(initialCategoryCode ?? "general_tools");
  const [complement, setComplement] = useState<CategoryApiResult["complementCategories"]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    try {
      const data = await apiGet<CategoryApiResult>("/api/shop/category");
      setCategoryCode(data.categoryCode);
      setComplement(data.complementCategories ?? []);
      setError(null);
    } catch {
      /* بی‌صدا — کارت پیشنهاد اختیاری است */
    }
  }, []);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  async function save(code: string) {
    setSaving(true);
    setError(null);
    try {
      const data = await apiPatch<CategoryApiResult>("/api/shop/category", { categoryCode: code });
      setCategoryCode(data.categoryCode);
      setComplement(data.complementCategories ?? []);
      onChanged?.();
    } catch (saveError) {
      setError(connectionErrorMessage(saveError));
    } finally {
      setSaving(false);
    }
  }

  const current = SHOP_CATEGORIES_REGISTRY.find((category) => category.code === categoryCode);

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Ionicons name="storefront-outline" size={16} color={COLORS.teal} />
        <Text style={styles.title}>دسته‌بندی فروشگاه</Text>
        <Text style={styles.currentBadge}>{current ? `${current.icon} ${current.title}` : "انتخاب نشده"}</Text>
      </View>
      <Text style={styles.hint}>
        دسته فروشگاه شما کلید «فروشگاه مکمل هر شغل» است — در بیلد ۰۱۹ مشتریان با جستجوی هوشمند شما را از همین دسته پیدا می‌کنند.
      </Text>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillRow}>
        {SHOP_CATEGORIES_REGISTRY.map((category) => {
          const active = category.code === categoryCode;
          return (
            <Pressable
              key={category.code}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              disabled={saving}
              onPress={() => void save(category.code)}
              style={[styles.pill, active && styles.pillActive]}
            >
              <Text style={[styles.pillText, active && styles.pillTextActive]}>
                {category.icon} {category.title}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {saving ? <Text style={styles.saving}>در حال ذخیره…</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      {/* پیشنهاد «فروشگاه‌های مکمل کسب‌وکار شما» — عیناً طبق دستور مالک */}
      {complement.length > 0 ? (
        <View style={styles.complementCard}>
          <Text style={styles.complementTitle}>🤝 فروشگاه‌های مکمل کسب‌وکار شما</Text>
          <Text style={styles.complementHint}>
            کسب‌وکار شما مکمل مشاغل ساختمانی است؛ این دسته‌ها در کنار شما بیشترین هم‌افزایی را دارند:
          </Text>
          <View style={styles.complementList}>
            {complement.map((category) => (
              <View key={category.code} style={styles.complementPill}>
                <Text style={styles.complementPillText}>
                  {category.icon} {category.title}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  headerRow: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  title: { fontSize: 13.5, fontWeight: "800", color: COLORS.navy, flex: 1 },
  currentBadge: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.slateLight,
    paddingHorizontal: 10,
    paddingVertical: 5,
    fontSize: 11,
    fontWeight: "800",
    color: COLORS.textSecondary,
    overflow: "hidden",
  },
  hint: { fontSize: 11.5, lineHeight: 19, color: COLORS.textSecondary },
  pillRow: { gap: SPACING.sm, paddingVertical: 4 },
  pill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  pillActive: { backgroundColor: COLORS.tealLight, borderColor: COLORS.teal },
  pillText: { fontSize: 11.5, fontWeight: "800", color: COLORS.textSecondary },
  pillTextActive: { color: COLORS.tealDark },
  saving: { fontSize: 11, color: COLORS.teal, textAlign: "center" },
  error: { fontSize: 11, color: COLORS.danger, textAlign: "center" },
  complementCard: {
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: "#a7f3d0",
    backgroundColor: "#ecfdf5",
    padding: SPACING.md,
    gap: 6,
  },
  complementTitle: { fontSize: 12.5, fontWeight: "800", color: "#047857" },
  complementHint: { fontSize: 11, lineHeight: 18, color: "#059669" },
  complementList: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 6 },
  complementPill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#6ee7b7",
    backgroundColor: COLORS.white,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  complementPillText: { fontSize: 10.5, fontWeight: "700", color: "#047857" },
});
