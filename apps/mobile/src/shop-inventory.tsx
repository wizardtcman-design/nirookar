/**
 * بیلد 024 — انبار اختیاری فروشگاه در موبایل (همگام با وب inventory-tab.tsx).
 * سگمنت‌های «انبار» و «کاردکس» زیربخش محصولات پنل فروشگاه.
 *
 * قانون طلایی: انبار ابزار اختیاری پشت‌صحنه است — با انبار خاموش فقط یک کارت
 * آرام فعال‌سازی دیده می‌شود و فروشگاه بدون محدودیت کار می‌کند.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { INVENTORY_MOVEMENT_FA, type InventoryMovementType } from "@shared/inventory-core";
import { toPersianDigits } from "@shared/installer-catalog";
import { COLORS } from "./theme";
import { apiGet, apiPatch, apiPost } from "./lib/api-client";

interface InventorySettings {
  globalEnabled: boolean;
  shopInventoryEnabled: boolean;
  shopLowStockThresholdDefault: number | null;
  globalDefaultLowStockThreshold: number;
  bulkAdjustMaxItems: number;
}

interface InventoryItem {
  productId: string;
  title: string;
  sku: string | null;
  isActive: boolean;
  trackStock: boolean;
  onHand: number | null;
  reserved: number | null;
  available: number | null;
  threshold: number | null;
  status: "UNLIMITED" | "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
  label: string;
  lastMovementAt: string | null;
}

interface InventoryListData {
  items: InventoryItem[];
  total: number;
  kpi: { tracked: number; low: number; out: number };
  inventoryActive: boolean;
  bulkAdjustMaxItems: number;
}

interface MovementRow {
  id: string;
  productId: string;
  productTitle: string;
  type: string;
  quantity: number;
  onHandAfter: number;
  reason: string | null;
  createdAt: string;
}

const STATUS_CHIP: Record<string, { bg: string; color: string }> = {
  UNLIMITED: { bg: COLORS.slateLight, color: COLORS.textSecondary },
  IN_STOCK: { bg: "#ecfdf5", color: "#047857" },
  LOW_STOCK: { bg: COLORS.amberBg, color: COLORS.amberText },
  OUT_OF_STOCK: { bg: "#fef2f2", color: "#b91c1c" },
};

const MANUAL_TYPES: InventoryMovementType[] = ["IN_PURCHASE", "OUT_DAMAGE", "ADJUST_SET", "ADJUST_DELTA"];

function faDateTime(iso: string): string {
  return new Date(iso).toLocaleString("fa-IR", { dateStyle: "short", timeStyle: "short" });
}

function KpiBox({ label, value, tone }: { label: string; value: string; tone: "navy" | "amber" | "rose" }) {
  const colors: Record<string, { border: string; bg: string; text: string; label: string }> = {
    navy: { border: COLORS.border, bg: COLORS.white, text: COLORS.navy, label: COLORS.textSecondary },
    amber: { border: COLORS.amberBorder, bg: COLORS.amberBg, text: COLORS.amberText, label: COLORS.amberText },
    rose: { border: "#fecaca", bg: "#fef2f2", text: "#b91c1c", label: "#dc2626" },
  };
  const palette = colors[tone];
  return (
    <View style={{ flex: 1, borderRadius: 16, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.bg, padding: 12, alignItems: "center" }}>
      <Text style={{ fontSize: 10.5, fontWeight: "700", color: palette.label }}>{label}</Text>
      <Text style={{ fontSize: 18, fontWeight: "900", color: palette.text, marginTop: 2 }}>{value}</Text>
    </View>
  );
}

export function InventorySection({ mode }: { mode: "items" | "kardex" }) {
  const [settings, setSettings] = useState<InventorySettings | null>(null);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [thresholdInput, setThresholdInput] = useState("");
  const [list, setList] = useState<InventoryListData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  /* مودال حرکت */
  const [movementTarget, setMovementTarget] = useState<InventoryItem | null>(null);
  const [movementType, setMovementType] = useState<InventoryMovementType>("IN_PURCHASE");
  const [movementQty, setMovementQty] = useState("");
  const [movementReason, setMovementReason] = useState("");
  const [movementBusy, setMovementBusy] = useState(false);

  /* کاردکس یک کالا */
  const [kardexItem, setKardexItem] = useState<InventoryItem | null>(null);
  const [kardexRows, setKardexRows] = useState<MovementRow[] | null>(null);
  const [kardexLoading, setKardexLoading] = useState(false);

  const loadSettings = useCallback(async () => {
    try {
      const data = await apiGet<{ ok: boolean; inventory: InventorySettings }>("/api/shop/inventory/settings");
      setSettings(data.inventory);
      setThresholdInput(data.inventory.shopLowStockThresholdDefault != null ? String(data.inventory.shopLowStockThresholdDefault) : "");
    } catch {
      setSettings(null);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (searchInput.trim()) params.set("q", searchInput.trim());
      if (statusFilter !== "all") params.set("status", statusFilter);
      const data = await apiGet<InventoryListData>(`/api/shop/inventory?${params.toString()}`);
      setList(data);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "خطا در خواندن انبار");
    } finally {
      setLoading(false);
    }
  }, [searchInput, statusFilter]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    void load();
  }, [load]);

  const inventoryActive = Boolean(settings?.globalEnabled && settings.shopInventoryEnabled);

  /* debounce جستجو */
  const debouncedLoad = useMemo(() => {
    const timer = setTimeout(() => void load(), 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  useEffect(() => {
    return debouncedLoad;
  }, [debouncedLoad]);

  /* ── کارت آرام فعال‌سازی (انبار خاموش) ── */
  if (!inventoryActive) {
    return (
      <View style={{ gap: 12 }}>
        <View style={{ borderRadius: 20, borderWidth: 1, borderStyle: "dashed", borderColor: COLORS.border, backgroundColor: COLORS.white, padding: 24, alignItems: "center", gap: 10 }}>
          <Ionicons name="cube-outline" size={30} color={COLORS.textMuted} />
          <Text style={{ fontSize: 15, fontWeight: "900", color: COLORS.navy, textAlign: "center" }}>مدیریت موجودی (اختیاری)</Text>
          <Text style={{ fontSize: 12, lineHeight: 20, color: COLORS.textSecondary, textAlign: "center" }}>
            فروشگاه شما بدون محدودیت موجودی کار می‌کند — همهٔ کالاها قابل خرید آنلاین هستند و هیچ بج موجودی در ویترین دیده نمی‌شود.
            اگر مایلید موجودی کالاها را ردیابی کنید (کاردکس، رزرو خودکار و هشدار کم‌موجودی)، فعال کنید.
          </Text>
          {settings?.globalEnabled === false ? (
            <Text style={{ fontSize: 11, fontWeight: "700", color: COLORS.amberText, textAlign: "center" }}>
              انبار فروشگاه‌ها در سطح پلتفرم موقتاً خاموش است.
            </Text>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="فعال‌سازی مدیریت موجودی"
              onPress={() => {
                setSettingsBusy(true);
                apiPatch<{ ok: boolean }>("/api/shop/inventory/settings", { inventoryEnabled: true })
                  .then(async () => {
                    await loadSettings();
                    await load();
                  })
                  .catch(() => undefined)
                  .finally(() => setSettingsBusy(false));
              }}
              style={({ pressed }) => ({
                marginTop: 6,
                borderRadius: 14,
                backgroundColor: COLORS.teal,
                paddingHorizontal: 20,
                paddingVertical: 12,
                opacity: settingsBusy || pressed ? 0.85 : 1,
              })}
            >
              <Text style={{ color: COLORS.white, fontSize: 13, fontWeight: "900" }}>
                {settingsBusy ? "در حال فعال‌سازی..." : "فعال‌سازی مدیریت موجودی"}
              </Text>
            </Pressable>
          )}
        </View>
        <View style={{ borderRadius: 14, backgroundColor: COLORS.amberBg, borderWidth: 1, borderColor: COLORS.amberBorder, padding: 12 }}>
          <Text style={{ fontSize: 11, lineHeight: 19, color: COLORS.amberText }}>
            چرا اختیاری است؟ ویترین، سبد خرید، تخفیف و پرداخت امانی برای همهٔ فروشگاه‌ها یکسان است — انبار فقط ابزار پشت‌صحنه است و هیچ فروشگاهی به‌خاطر خاموش بودن آن محروم نمی‌شود.
          </Text>
        </View>
      </View>
    );
  }

  /* ── حالت روشن ── */
  const kpi = list?.kpi ?? { tracked: 0, low: 0, out: 0 };

  function openKardex(item: InventoryItem) {
    setKardexItem(item);
    setKardexRows(null);
    setKardexLoading(true);
    apiGet<{ movements: MovementRow[] }>(`/api/shop/inventory/movements?productId=${encodeURIComponent(item.productId)}&pageSize=100`)
      .then((data) => setKardexRows(data.movements))
      .catch(() => setKardexItem(null))
      .finally(() => setKardexLoading(false));
  }

  function submitMovement() {
    if (!movementTarget) return;
    setMovementBusy(true);
    apiPost<{ ok: boolean; onHandAfter: number }>("/api/shop/inventory/movements", {
      productId: movementTarget.productId,
      type: movementType,
      quantity: Number(movementQty.replace(/[^\d]/g, "") || "0"),
      reason: movementReason.trim(),
    })
      .then((result) => {
        setMovementTarget(null);
        setMovementQty("");
        setMovementReason("");
        return load().then(() => result);
      })
      .catch(() => undefined)
      .finally(() => setMovementBusy(false));
  }

  return (
    <View style={{ gap: 12 }}>
      {/* KPI */}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <KpiBox label="کالای انباردار" value={toPersianDigits(kpi.tracked)} tone="navy" />
        <KpiBox label="کم‌موجود" value={toPersianDigits(kpi.low)} tone="amber" />
        <KpiBox label="ناموجود" value={toPersianDigits(kpi.out)} tone="rose" />
      </View>

      {/* نوار تنظیمات آستانه */}
      <View style={{ borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.white, padding: 12, gap: 8 }}>
        <Text style={{ fontSize: 12, fontWeight: "900", color: COLORS.navy }}>آستانه پیش‌فرض هشدار فروشگاه</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <TextInput
            value={thresholdInput}
            onChangeText={(value) => setThresholdInput(value.replace(/[^\d]/g, ""))}
            keyboardType="number-pad"
            placeholder="—"
            placeholderTextColor={COLORS.textMuted}
            style={{ flex: 1, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13, color: COLORS.text, textAlign: "center" }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="ذخیره آستانه"
            onPress={() => {
              setSettingsBusy(true);
              apiPatch("/api/shop/inventory/settings", {
                lowStockThresholdDefault: thresholdInput ? Number(thresholdInput) : null,
              })
                .then(async () => {
                  await loadSettings();
                })
                .catch(() => undefined)
                .finally(() => setSettingsBusy(false));
            }}
            style={({ pressed }) => ({ borderRadius: 12, backgroundColor: COLORS.teal, paddingHorizontal: 16, paddingVertical: 9, opacity: pressed ? 0.85 : 1 })}
          >
            <Text style={{ color: COLORS.white, fontSize: 12, fontWeight: "900" }}>ذخیره</Text>
          </Pressable>
        </View>
      </View>

      {mode === "items" ? (
        <>
          {/* فیلترها */}
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            {[
              { key: "all", label: "همه" },
              { key: "tracked", label: "انباردار" },
              { key: "low", label: "کم‌موجود" },
              { key: "out", label: "ناموجود" },
              { key: "untracked", label: "نامحدود" },
            ].map((chip) => (
              <Pressable
                key={chip.key}
                accessibilityRole="button"
                accessibilityLabel={`فیلتر ${chip.label}`}
                onPress={() => setStatusFilter(chip.key)}
                style={({ pressed }) => ({
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: statusFilter === chip.key ? COLORS.teal : COLORS.border,
                  backgroundColor: statusFilter === chip.key ? COLORS.tealLight : COLORS.white,
                  paddingHorizontal: 12,
                  paddingVertical: 7,
                  opacity: pressed ? 0.85 : 1,
                })}
              >
                <Text style={{ fontSize: 11, fontWeight: statusFilter === chip.key ? "900" : "700", color: statusFilter === chip.key ? COLORS.tealDark : COLORS.textSecondary }}>{chip.label}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            value={searchInput}
            onChangeText={setSearchInput}
            placeholder="جستجوی عنوان یا کد کالا..."
            placeholderTextColor={COLORS.textMuted}
            style={{ borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.white, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13, color: COLORS.text }}
          />

          {loading ? (
            <ActivityIndicator color={COLORS.coral} style={{ paddingVertical: 32 }} />
          ) : error ? (
            <Text style={{ color: COLORS.danger, fontSize: 12.5, fontWeight: "700", paddingVertical: 16, textAlign: "center" }}>{error}</Text>
          ) : (list?.items.length ?? 0) === 0 ? (
            <View style={{ alignItems: "center", gap: 8, borderRadius: 20, borderWidth: 1, borderStyle: "dashed", borderColor: COLORS.border, backgroundColor: COLORS.white, padding: 24 }}>
              <Ionicons name="cube-outline" size={28} color={COLORS.textMuted} />
              <Text style={{ fontSize: 14, fontWeight: "900", color: COLORS.navy }}>قلمی برای نمایش نیست</Text>
              <Text style={{ fontSize: 11.5, lineHeight: 19, color: COLORS.textSecondary, textAlign: "center" }}>
                ردیابی هر کالا از فرم محصول روشن می‌شود؛ سپس از همین‌جا موجودی ثبت کنید.
              </Text>
            </View>
          ) : (
            <View style={{ gap: 8 }}>
              {list?.items.map((item) => {
                const chip = STATUS_CHIP[item.status] ?? STATUS_CHIP.UNLIMITED;
                return (
                  <Pressable
                    key={item.productId}
                    accessibilityRole="button"
                    accessibilityLabel={`اقدامات انبار ${item.title}`}
                    onPress={() => {
                      setMovementTarget(item);
                      setMovementType("IN_PURCHASE");
                      setMovementQty("");
                      setMovementReason("");
                    }}
                    style={({ pressed }) => ({
                      borderRadius: 16,
                      borderWidth: 1,
                      borderColor: COLORS.border,
                      backgroundColor: COLORS.white,
                      padding: 12,
                      opacity: pressed ? 0.95 : 1,
                    })}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <Text style={{ flex: 1, fontSize: 13, fontWeight: "900", color: COLORS.navy }} numberOfLines={2}>{item.title}</Text>
                      <View style={{ borderRadius: 999, backgroundColor: chip.bg, paddingHorizontal: 8, paddingVertical: 3 }}>
                        <Text style={{ fontSize: 9.5, fontWeight: "900", color: chip.color }}>{item.label}</Text>
                      </View>
                    </View>
                    <Text style={{ marginTop: 4, fontSize: 11, color: COLORS.textSecondary, lineHeight: 17 }}>
                      موجودی: {item.onHand != null ? toPersianDigits(item.onHand) : "—"} — رزروشده: {item.reserved != null ? toPersianDigits(item.reserved) : "—"} — قابل فروش: {item.available != null ? toPersianDigits(item.available) : "—"}
                      {item.lastMovementAt ? ` — آخرین تغییر: ${faDateTime(item.lastMovementAt)}` : ""}
                    </Text>
                    <View style={{ marginTop: 8, flexDirection: "row", gap: 6 }}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`افزودن موجودی ${item.title}`}
                        onPress={() => {
                          setMovementTarget(item);
                          setMovementType("IN_PURCHASE");
                          setMovementQty("");
                          setMovementReason("");
                        }}
                        style={({ pressed }) => ({ borderRadius: 10, borderWidth: 1, borderColor: "#a7f3d0", backgroundColor: "#ecfdf5", paddingHorizontal: 10, paddingVertical: 7, flexDirection: "row", alignItems: "center", gap: 4, opacity: pressed ? 0.85 : 1 })}
                      >
                        <Ionicons name="add-circle-outline" size={13} color="#047857" />
                        <Text style={{ fontSize: 10.5, fontWeight: "900", color: "#047857" }}>افزودن</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`اصلاح موجودی ${item.title}`}
                        onPress={() => {
                          setMovementTarget(item);
                          setMovementType("ADJUST_SET");
                          setMovementQty(item.onHand != null ? String(item.onHand) : "");
                          setMovementReason("");
                        }}
                        style={({ pressed }) => ({ borderRadius: 10, borderWidth: 1, borderColor: "#ddd6fe", backgroundColor: "#f5f3ff", paddingHorizontal: 10, paddingVertical: 7, flexDirection: "row", alignItems: "center", gap: 4, opacity: pressed ? 0.85 : 1 })}
                      >
                        <Ionicons name="options-outline" size={13} color="#6d28d9" />
                        <Text style={{ fontSize: 10.5, fontWeight: "900", color: "#6d28d9" }}>اصلاح</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`کاردکس ${item.title}`}
                        onPress={() => openKardex(item)}
                        style={({ pressed }) => ({ borderRadius: 10, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.white, paddingHorizontal: 10, paddingVertical: 7, flexDirection: "row", alignItems: "center", gap: 4, opacity: pressed ? 0.85 : 1 })}
                      >
                        <Ionicons name="list-outline" size={13} color={COLORS.textSecondary} />
                        <Text style={{ fontSize: 10.5, fontWeight: "900", color: COLORS.textSecondary }}>کاردکس</Text>
                      </Pressable>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </>
      ) : (
        /* ── کاردکس کل فروشگاه ── */
        <KardexList />
      )}

      {/* مودال حرکت */}
      <Modal visible={movementTarget !== null} transparent animationType="fade" onRequestClose={() => setMovementTarget(null)}>
        <Pressable style={{ flex: 1, backgroundColor: "rgba(15,42,67,0.45)", justifyContent: "flex-end" }} onPress={() => setMovementTarget(null)}>
          <Pressable style={{ backgroundColor: COLORS.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, gap: 12 }} onPress={() => undefined}>
            <Text style={{ fontSize: 15, fontWeight: "900", color: COLORS.navy, textAlign: "right" }}>
              {INVENTORY_MOVEMENT_FA[movementType]} — {movementTarget?.title ?? ""}
            </Text>
            <Text style={{ fontSize: 11, color: COLORS.textSecondary }}>
              موجودی فعلی: {movementTarget?.onHand != null ? toPersianDigits(movementTarget.onHand) : "—"} — قابل فروش: {movementTarget?.available != null ? toPersianDigits(movementTarget.available) : "—"}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {MANUAL_TYPES.map((type) => (
                <Pressable
                  key={type}
                  accessibilityRole="button"
                  accessibilityLabel={INVENTORY_MOVEMENT_FA[type]}
                  onPress={() => setMovementType(type)}
                  style={({ pressed }) => ({
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: movementType === type ? COLORS.teal : COLORS.border,
                    backgroundColor: movementType === type ? COLORS.tealLight : COLORS.white,
                    paddingHorizontal: 10,
                    paddingVertical: 8,
                    opacity: pressed ? 0.85 : 1,
                  })}
                >
                  <Text style={{ fontSize: 11, fontWeight: movementType === type ? "900" : "700", color: movementType === type ? COLORS.tealDark : COLORS.textSecondary }}>{INVENTORY_MOVEMENT_FA[type]}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              value={movementQty}
              onChangeText={(value) => setMovementQty(value.replace(/[^\d]/g, ""))}
              keyboardType="number-pad"
              placeholder={movementType === "ADJUST_SET" ? "مقدار جدید موجودی" : "مقدار"}
              placeholderTextColor={COLORS.textMuted}
              style={{ borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13, color: COLORS.text, textAlign: "right" }}
            />
            <TextInput
              value={movementReason}
              onChangeText={setMovementReason}
              placeholder={
                movementType === "OUT_DAMAGE" || movementType === "ADJUST_SET" || movementType === "ADJUST_DELTA"
                  ? "دلیل * (اجباری)"
                  : "دلیل (اختیاری)"
              }
              placeholderTextColor={COLORS.textMuted}
              style={{ borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13, color: COLORS.text, textAlign: "right" }}
            />
            <Text style={{ fontSize: 10, color: COLORS.textMuted, lineHeight: 16 }}>
              کاردکس فقط-افزودنی است — حرکات هیچ‌وقت ویرایش یا حذف نمی‌شوند؛ اصلاح فقط با حرکت جدید.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="ثبت حرکت"
              disabled={movementBusy || !movementQty}
              onPress={submitMovement}
              style={({ pressed }) => ({ borderRadius: 14, backgroundColor: COLORS.teal, paddingVertical: 13, alignItems: "center", opacity: movementBusy || pressed ? 0.7 : 1 })}
            >
              <Text style={{ color: COLORS.white, fontSize: 13.5, fontWeight: "900" }}>{movementBusy ? "در حال ثبت..." : "ثبت حرکت در کاردکس"}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* مودال کاردکس یک کالا */}
      <Modal visible={kardexItem !== null} transparent animationType="fade" onRequestClose={() => setKardexItem(null)}>
        <Pressable style={{ flex: 1, backgroundColor: "rgba(15,42,67,0.45)", justifyContent: "flex-end" }} onPress={() => setKardexItem(null)}>
          <Pressable style={{ backgroundColor: COLORS.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, maxHeight: "78%" }} onPress={() => undefined}>
            <Text style={{ fontSize: 15, fontWeight: "900", color: COLORS.navy, textAlign: "right", marginBottom: 4 }}>کاردکس — {kardexItem?.title ?? ""}</Text>
            <Text style={{ fontSize: 10.5, color: COLORS.textMuted, textAlign: "right", marginBottom: 10 }}>تاریخ‌ها شمسی — جمع حرکات = موجودی فعلی</Text>
            <ScrollView style={{ maxHeight: 380 }} showsVerticalScrollIndicator={false}>
              {kardexLoading ? (
                <ActivityIndicator color={COLORS.coral} style={{ paddingVertical: 24 }} />
              ) : (kardexRows?.length ?? 0) === 0 ? (
                <Text style={{ fontSize: 12, color: COLORS.textSecondary, textAlign: "center", paddingVertical: 24 }}>هنوز حرکتی ثبت نشده است.</Text>
              ) : (
                <View style={{ gap: 8 }}>
                  {kardexRows?.map((row) => (
                    <View key={row.id} style={{ borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.white, padding: 10 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                        <Text style={{ fontSize: 11.5, fontWeight: "900", color: COLORS.navy, flex: 1 }} numberOfLines={1}>{INVENTORY_MOVEMENT_FA[row.type as InventoryMovementType] ?? row.type}</Text>
                        <Text style={{ fontSize: 13, fontWeight: "900", color: row.quantity > 0 ? "#047857" : row.quantity < 0 ? "#b91c1c" : COLORS.textSecondary }}>
                          {row.quantity > 0 ? "+" : ""}
                          {toPersianDigits(row.quantity)}
                        </Text>
                      </View>
                      <Text style={{ marginTop: 3, fontSize: 10.5, color: COLORS.textSecondary }}>
                        پس از حرکت: {toPersianDigits(row.onHandAfter)} — {faDateTime(row.createdAt)}
                      </Text>
                      {row.reason ? <Text style={{ marginTop: 2, fontSize: 10.5, color: COLORS.textSecondary }}>دلیل: {row.reason}</Text> : null}
                    </View>
                  ))}
                </View>
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

/** کاردکس کل فروشگاه موبایل */
function KardexList() {
  const [rows, setRows] = useState<MovementRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiGet<{ movements: MovementRow[] }>("/api/shop/inventory/movements?pageSize=100")
      .then((data) => setRows(data.movements))
      .catch((loadError: unknown) => setError(loadError instanceof Error ? loadError.message : "خطا در خواندن کاردکس"))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <ActivityIndicator color={COLORS.coral} style={{ paddingVertical: 32 }} />;
  if (error) return <Text style={{ color: COLORS.danger, fontSize: 12.5, fontWeight: "700", textAlign: "center", paddingVertical: 16 }}>{error}</Text>;
  if ((rows?.length ?? 0) === 0) {
    return (
      <View style={{ alignItems: "center", gap: 8, borderRadius: 20, borderWidth: 1, borderStyle: "dashed", borderColor: COLORS.border, backgroundColor: COLORS.white, padding: 24 }}>
        <Ionicons name="receipt-outline" size={28} color={COLORS.textMuted} />
        <Text style={{ fontSize: 14, fontWeight: "900", color: COLORS.navy }}>کاردکس خالی است</Text>
        <Text style={{ fontSize: 11.5, lineHeight: 19, color: COLORS.textSecondary, textAlign: "center" }}>
          با اولین فروش یا ثبت موجودی، حرکات اینجا زمان‌دار نمایش داده می‌شوند.
        </Text>
      </View>
    );
  }
  return (
    <View style={{ gap: 8 }}>
      {rows?.map((row) => (
        <View key={row.id} style={{ borderRadius: 16, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.white, padding: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontSize: 12.5, fontWeight: "900", color: COLORS.navy }} numberOfLines={1}>{row.productTitle}</Text>
              <Text style={{ fontSize: 10, color: COLORS.textSecondary, marginTop: 2 }}>{INVENTORY_MOVEMENT_FA[row.type as InventoryMovementType] ?? row.type}</Text>
            </View>
            <Text style={{ fontSize: 14, fontWeight: "900", color: row.quantity > 0 ? "#047857" : row.quantity < 0 ? "#b91c1c" : COLORS.textSecondary }}>
              {row.quantity > 0 ? "+" : ""}
              {toPersianDigits(row.quantity)}
            </Text>
          </View>
          <Text style={{ marginTop: 4, fontSize: 10, color: COLORS.textSecondary }}>
            پس از حرکت: {toPersianDigits(row.onHandAfter)} — {faDateTime(row.createdAt)}
            {row.reason ? ` — دلیل: ${row.reason}` : ""}
          </Text>
        </View>
      ))}
    </View>
  );
}
