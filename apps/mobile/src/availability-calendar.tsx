import { Ionicons } from "@expo/vector-icons";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useCallback, useEffect, useMemo, useState } from "react";

import { SLOT_QUICK_PRESETS } from "@shared/order-core";
import { toPersianDigits } from "@shared/installer-catalog";

import { AppTextField, ConnectionBanner, PrimaryButton, SkeletonList } from "./ui";
import { COLORS, RADII, SPACING } from "./theme";
import { apiDelete, apiGet, apiPatch, apiPost, connectionErrorMessage } from "./lib/api-client";
import { SlotStatusChip, slotLabelFa, type AvailabilitySlotData, type InstallerAvailabilityData } from "./orders-shared";

/**
 * تقویم ظرفیت نصاب موبایل — بیلد ۰۱۶ (دستور مالک، گام ۶).
 *
 * نمای ۷ روز آینده + دکمه‌های سریع «صبح (۸-۱۲) / عصر (۱۴-۱۸) / شب (۱۹-۲۲)» +
 * فرم شیفت دلخواه (تاریخ YYYY-MM-DD + ساعت ۲۴ ساعته). ویرایش ساعت، مسدود/آزاد
 * و حذف شیفت؛ شیفت رزروشده فقط با لغو سفارش آزاد می‌شود (پیام صادقانه سرور).
 * همه اعداد فارسی و تاریخ شمسی (قانون موبایل).
 */

interface DayColumn {
  date: string;
  slots: AvailabilitySlotData[];
}

function buildWeekGroups(slots: AvailabilitySlotData[], today: string): DayColumn[] {
  const byDate = new Map<string, AvailabilitySlotData[]>();
  for (const slot of slots) {
    const list = byDate.get(slot.date) ?? [];
    list.push(slot);
    byDate.set(slot.date, list);
  }
  const days: DayColumn[] = [];
  const base = new Date(`${today}T12:00:00`);
  for (let offset = 0; offset < 7; offset += 1) {
    const date = new Date(base.getTime() + offset * 86_400_000);
    const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    days.push({ date: iso, slots: byDate.get(iso) ?? [] });
  }
  return days;
}

export function AvailabilityCalendarTab() {
  const [data, setData] = useState<InstallerAvailabilityData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busySlotId, setBusySlotId] = useState<string | null>(null);

  /* فرم شیفت دلخواه */
  const [formOpen, setFormOpen] = useState(false);
  const [formDate, setFormDate] = useState("");
  const [formStart, setFormStart] = useState("08:00");
  const [formEnd, setFormEnd] = useState("12:00");
  const [formBusy, setFormBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGet<InstallerAvailabilityData & { ok: boolean }>("/api/installer/availability");
      setData(result);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, []);

  const days = useMemo(() => (data ? buildWeekGroups(data.slots, data.today) : []), [data]);

  async function createQuickPreset(date: string, start: string, end: string) {
    setBusySlotId(date);
    try {
      await apiPost("/api/installer/availability", { date, startTime: start, endTime: end });
      await load();
    } catch (err) {
      Alert.alert("خطا", connectionErrorMessage(err));
    } finally {
      setBusySlotId(null);
    }
  }

  async function handleCreate() {
    setFormBusy(true);
    try {
      await apiPost("/api/installer/availability", {
        date: formDate.trim(),
        startTime: formStart.trim(),
        endTime: formEnd.trim(),
      });
      Alert.alert("شیفت ثبت شد", "شیفت جدید در تقویم ظرفیت شما ثبت شد.");
      setFormOpen(false);
      await load();
    } catch (err) {
      Alert.alert("خطا", connectionErrorMessage(err));
    } finally {
      setFormBusy(false);
    }
  }

  async function toggleBlock(slot: AvailabilitySlotData) {
    setBusySlotId(slot.id);
    try {
      await apiPatch(`/api/installer/availability/${slot.id}`, {
        status: slot.status === "BLOCKED" ? "AVAILABLE" : "BLOCKED",
      });
      await load();
    } catch (err) {
      Alert.alert("خطا", connectionErrorMessage(err));
    } finally {
      setBusySlotId(null);
    }
  }

  async function handleDelete(slot: AvailabilitySlotData) {
    Alert.alert("حذف شیفت", `شیفت «${slotLabelFa(slot.date, slot.startTime, slot.endTime)}» حذف شود؟`, [
      { text: "انصراف", style: "cancel" },
      {
        text: "حذف",
        style: "destructive",
        onPress: () => {
          void (async () => {
            setBusySlotId(slot.id);
            try {
              await apiDelete(`/api/installer/availability/${slot.id}`);
              await load();
            } catch (err) {
              Alert.alert("خطا", connectionErrorMessage(err));
            } finally {
              setBusySlotId(null);
            }
          })();
        },
      },
    ]);
  }

  return (
    <View style={styles.sectionCard}>
      <View style={styles.headerRow}>
        <View style={styles.headerTitleRow}>
          <Ionicons name="calendar-outline" size={16} color={COLORS.navy} />
          <Text style={styles.sectionTitle}>تقویم ظرفیت</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="ثبت شیفت جدید"
          onPress={() => {
            setFormDate(data?.today ?? "");
            setFormOpen(true);
          }}
          style={({ pressed }) => [styles.addButton, pressed && { opacity: 0.9 }]}
        >
          <Ionicons name="add" size={14} color={COLORS.white} />
          <Text style={styles.addButtonText}>شیفت جدید</Text>
        </Pressable>
      </View>

      {data && !data.hasFreeSlotNext7Days ? (
        <View style={styles.warnBox}>
          <Text style={styles.warnText}>
            برای قبول سفارش، حداقل یک شیفت آزاد در ۷ روز آینده داشته باشید — با دکمه‌های سریع زیر در یک کلیک شیفت بسازید.
          </Text>
        </View>
      ) : null}

      {loading ? (
        <SkeletonList rows={3} />
      ) : error ? (
        <ConnectionBanner message={error} onRetry={() => void load()} busy={loading} />
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.weekRow}>
          {days.map((day) => {
            const isToday = data?.today === day.date;
            return (
              <View key={day.date} style={[styles.dayCard, isToday && styles.dayCardToday]}>
                <Text style={styles.dayTitle}>
                  {slotLabelFa(day.date, "12:00", "12:00").split(" — ")[0]}
                  {isToday ? " (امروز)" : ""}
                </Text>

                {/* دکمه‌های سریع شیفت آماده */}
                <View style={styles.presetRow}>
                  {SLOT_QUICK_PRESETS.map((preset) => {
                    const occupied = day.slots.some((slot) => slot.startTime === preset.start);
                    return (
                      <Pressable
                        key={preset.key}
                        accessibilityRole="button"
                        disabled={occupied || busySlotId === day.date}
                        onPress={() => void createQuickPreset(day.date, preset.start, preset.end)}
                        style={[styles.presetPill, (occupied || busySlotId === day.date) && styles.presetPillDisabled]}
                      >
                        <Text style={styles.presetText}>
                          {preset.emoji} {preset.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {day.slots.length === 0 ? (
                  <Text style={styles.dayEmpty}>شیفت ثبت نشده</Text>
                ) : (
                  <View style={styles.slotList}>
                    {day.slots.map((slot) => (
                      <View key={slot.id} style={styles.slotCard}>
                        <View style={styles.slotTopRow}>
                          <Text style={styles.slotTime}>
                            {toPersianDigits(slot.startTime)} تا {toPersianDigits(slot.endTime)}
                          </Text>
                          <SlotStatusChip status={slot.status} />
                        </View>
                        {slot.status === "BOOKED" && slot.orderNumber ? (
                          <Text style={styles.slotOrder}>سفارش {slot.orderNumber}</Text>
                        ) : null}
                        {slot.status !== "BOOKED" ? (
                          <View style={styles.slotActions}>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={slot.status === "BLOCKED" ? "آزادسازی شیفت" : "مسدود کردن شیفت"}
                              onPress={() => void toggleBlock(slot)}
                              disabled={busySlotId === slot.id}
                              style={styles.slotActionButton}
                            >
                              <Text style={styles.slotActionText}>
                                {slot.status === "BLOCKED" ? "آزادسازی" : "مسدود"}
                              </Text>
                            </Pressable>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel="حذف شیفت"
                              onPress={() => void handleDelete(slot)}
                              disabled={busySlotId === slot.id}
                              style={styles.slotActionButton}
                            >
                              <Text style={[styles.slotActionText, { color: COLORS.danger }]}>حذف</Text>
                            </Pressable>
                          </View>
                        ) : (
                          <Text style={styles.slotLockedHint}>برای حذف، ابتدا سفارش را لغو کنید</Text>
                        )}
                      </View>
                    ))}
                  </View>
                )}
              </View>
            );
          })}
        </ScrollView>
      )}

      {data ? (
        <Text style={styles.settingsHint}>
          سقف شیفت: {toPersianDigits(data.settings.maxSlotsPerDay)} در روز — حداقل مدت: {toPersianDigits(data.settings.slotDurationMinutes)} دقیقه — تا {toPersianDigits(data.settings.advanceBookingDays)} روز آینده (تنظیم پنل ادمین).
        </Text>
      ) : null}

      {/* فرم شیفت دلخواه */}
      {formOpen ? (
        <View style={styles.sheetOverlay}>
          <View style={styles.sheetCard}>
            <Text style={styles.sheetTitle}>شیفت جدید</Text>
            <Text style={styles.sheetHint}>تاریخ و بازه ساعت آزاد خود را ثبت کنید — مشتری و پیشنهادها به همین شیفت گره می‌خورند.</Text>
            <AppTextField
              label="تاریخ (فرمت YYYY-MM-DD)"
              placeholder="مثلاً 2026-12-06"
              value={formDate}
              onChangeText={(text) => setFormDate(text.replace(/[^\d-]/g, "").slice(0, 10))}
            />
            <AppTextField
              label="ساعت شروع (۲۴ ساعته)"
              placeholder="مثلاً 08:00"
              value={formStart}
              onChangeText={(text) => setFormStart(text.replace(/[^\d:]/g, "").slice(0, 5))}
            />
            <AppTextField
              label="ساعت پایان (۲۴ ساعته)"
              placeholder="مثلاً 12:00"
              value={formEnd}
              onChangeText={(text) => setFormEnd(text.replace(/[^\d:]/g, "").slice(0, 5))}
            />
            <View style={styles.formButtonsRow}>
              <PrimaryButton
                label={formBusy ? "در حال ثبت..." : "ثبت شیفت"}
                color={COLORS.teal}
                onPress={() => void handleCreate()}
                disabled={formBusy || formDate.length < 10}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                label="انصراف"
                color={COLORS.textMuted}
                onPress={() => setFormOpen(false)}
                disabled={formBusy}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

/* ─────────── استایل‌ها ─────────── */

const styles = StyleSheet.create({
  sectionCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm + 2,
  },
  headerRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  headerTitleRow: { flexDirection: "row-reverse", alignItems: "center", gap: 8, flex: 1 },
  sectionTitle: { fontSize: 13.5, fontWeight: "900", color: COLORS.navy, flex: 1, textAlign: "right" },
  addButton: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 4,
    backgroundColor: COLORS.teal,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  addButtonText: { fontSize: 11.5, fontWeight: "900", color: COLORS.white },
  warnBox: {
    backgroundColor: COLORS.amberBg,
    borderColor: COLORS.amberBorder,
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  warnText: { fontSize: 11, lineHeight: 18, fontWeight: "700", color: COLORS.amberText, textAlign: "right" },
  weekRow: { gap: SPACING.sm, paddingVertical: 2 },
  dayCard: {
    width: 210,
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  dayCardToday: { borderColor: COLORS.teal, borderWidth: 2 },
  dayTitle: { fontSize: 12, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  presetRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  presetPill: {
    borderRadius: RADII.md,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: COLORS.teal,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: COLORS.white,
  },
  presetPillDisabled: { opacity: 0.4 },
  presetText: { fontSize: 10.5, fontWeight: "800", color: COLORS.tealDark },
  dayEmpty: { fontSize: 10.5, color: COLORS.textMuted, textAlign: "center", paddingVertical: 8 },
  slotList: { gap: SPACING.xs },
  slotCard: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    gap: 4,
  },
  slotTopRow: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 6 },
  slotTime: { fontSize: 12, fontWeight: "900", color: COLORS.navy, writingDirection: "ltr" },
  slotOrder: { fontSize: 10.5, fontWeight: "700", color: COLORS.tealDark, textAlign: "right" },
  slotActions: { flexDirection: "row-reverse", gap: 6 },
  slotActionButton: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: COLORS.white,
  },
  slotActionText: { fontSize: 10.5, fontWeight: "800", color: COLORS.textSecondary },
  slotLockedHint: { fontSize: 10, color: COLORS.textMuted, textAlign: "right" },
  settingsHint: { fontSize: 10.5, lineHeight: 17, color: COLORS.textMuted, textAlign: "right" },

  sheetOverlay: {
    position: "absolute",
    inset: 0,
    backgroundColor: "rgba(15,23,42,0.45)",
    borderRadius: RADII.xl,
    justifyContent: "flex-end",
    padding: SPACING.md,
  },
  sheetCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  sheetTitle: { fontSize: 14, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  sheetHint: { fontSize: 11, lineHeight: 18, color: COLORS.textSecondary, textAlign: "right" },
  formButtonsRow: { flexDirection: "row-reverse", gap: SPACING.sm },
});
