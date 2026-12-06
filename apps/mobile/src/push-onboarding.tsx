import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";

import { useSession } from "./session";
import { apiGet } from "./lib/api-client";
import {
  grantOnboarding,
  postponeOnboarding,
  readPushStatus,
  shouldShowOnboarding,
} from "./push-client";
import { COLORS, RADII, SPACING } from "./theme";
import { PUSH_ONBOARDING_FA } from "@shared/push-core";

/**
 * آنبوردینگ پوش — بیلد 028 (S9 سند مادر): Bottom Sheet فارسی در اولین اجرا.
 *
 * - متن: «برای اینکه از سفارش‌ها، پیام‌ها و پیشنهادهای ویژه باخبر شوید، اجازهٔ اعلان بدهید.»
 * - دو دکمه: «اجازه می‌دهم» (مجوز سیستم‌عامل + ثبت توکن) و «بعداً» (تا reaskAfterDays).
 * - پس از اتمام اولین سفارش یا اولین پیام چت موفق یک‌بار دیگر با متن به‌روز نمایش
 *   داده می‌شود (رویداد niroomatch:push-reask → emitPushReask از صفحات سفارش/چت).
 * - بدون google-services.json: بنر «اعلان‌های فوری در این نصب فعال نیستند» در تنظیمات.
 */

interface PushOnboardingContextValue {
  /** درخواست نمایش دوباره پس از اولین سفارش/پیام (S9) */
  requestReask: () => void;
  /** وضعیت پوش دستگاه — برای بنر تنظیمات */
  pushReady: boolean;
  pushReason: string | null;
  refreshStatus: () => Promise<void>;
}

const PushOnboardingContext = createContext<PushOnboardingContextValue>({
  requestReask: () => undefined,
  pushReady: false,
  pushReason: null,
  refreshStatus: async () => undefined,
});

export function usePushOnboarding(): PushOnboardingContextValue {
  return useContext(PushOnboardingContext);
}

type ReaskListener = () => void;
const reaskListeners = new Set<ReaskListener>();

/** رویداد «اولین سفارش/پیام موفق» — صفحات سفارش/چت فراخوانی می‌کنند (S9) */
export function emitPushReask(): void {
  for (const listener of reaskListeners) {
    listener();
  }
}

export function PushOnboardingProvider({ children }: { children: ReactNode }) {
  const { sessionState } = useSession();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [updated, setUpdated] = useState(false);
  const [pushReady, setPushReady] = useState(false);
  const [pushReason, setPushReason] = useState<string | null>(null);

  const refreshStatus = useCallback(async () => {
    try {
      const [status, server] = await Promise.all([
        readPushStatus(),
        apiGet<{ ok: boolean; ready?: boolean; reason?: string }>("/api/push/status").catch(() => null),
      ]);
      setPushReady(Boolean(server?.ready) && status.osPermission === "granted");
      setPushReason(server?.ready ? null : (server?.reason ?? PUSH_ONBOARDING_FA.notReadyBanner));
    } catch {
      /* بی‌صدا */
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  /* نمایش اولین بار + listener رویداد reask */
  useEffect(() => {
    if (!sessionState) return;
    let cancelled = false;
    void (async () => {
      const show = await shouldShowOnboarding();
      if (!cancelled && show) setVisible(true);
    })();

    const listener: ReaskListener = () => {
      void (async () => {
        const show = await shouldShowOnboarding();
        if (!cancelled && show) {
          setUpdated(true);
          setVisible(true);
        }
      })();
    };
    reaskListeners.add(listener);
    return () => {
      cancelled = true;
      reaskListeners.delete(listener);
    };
  }, [sessionState]);

  const allow = useCallback(async () => {
    setBusy(true);
    try {
      await grantOnboarding();
      await refreshStatus();
    } finally {
      setBusy(false);
      setVisible(false);
    }
  }, [refreshStatus]);

  const later = useCallback(async () => {
    await postponeOnboarding();
    setVisible(false);
  }, []);

  const value = useMemo<PushOnboardingContextValue>(
    () => ({
      requestReask: () => emitPushReask(),
      pushReady,
      pushReason,
      refreshStatus,
    }),
    [pushReady, pushReason, refreshStatus],
  );

  return (
    <PushOnboardingContext.Provider value={value}>
      {children}
      <Modal visible={visible} transparent animationType="slide" onRequestClose={() => void later()}>
        <View style={styles.backdrop}>
          <Pressable style={styles.backdropTouch} onPress={() => void later()} accessibilityLabel="بستن" />
          <View style={styles.sheet}>
            <Text style={styles.title}>{PUSH_ONBOARDING_FA.sheetTitle}</Text>
            <Text style={styles.body}>
              {updated ? PUSH_ONBOARDING_FA.updatedBody : PUSH_ONBOARDING_FA.sheetBody}
            </Text>
            <View style={styles.buttonRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={PUSH_ONBOARDING_FA.allow}
                onPress={() => void allow()}
                disabled={busy}
                style={({ pressed }) => [styles.allowButton, pressed && { opacity: 0.9 }, busy && { opacity: 0.6 }]}
              >
                <Text style={styles.allowText}>{busy ? "…" : PUSH_ONBOARDING_FA.allow}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={PUSH_ONBOARDING_FA.later}
                onPress={() => void later()}
                style={({ pressed }) => [styles.laterButton, pressed && { opacity: 0.9 }]}
              >
                <Text style={styles.laterText}>{PUSH_ONBOARDING_FA.later}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </PushOnboardingContext.Provider>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(15, 30, 61, 0.45)", justifyContent: "flex-end" },
  backdropTouch: { flex: 1 },
  sheet: {
    backgroundColor: "#fff",
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    padding: SPACING.lg,
    paddingBottom: SPACING.xl,
  },
  title: { fontSize: 16, fontWeight: "800", color: COLORS.textPrimary, textAlign: "right" },
  body: { marginTop: SPACING.sm, fontSize: 13, lineHeight: 21, fontWeight: "600", color: COLORS.textSecondary, textAlign: "right" },
  buttonRow: { flexDirection: "row-reverse", gap: SPACING.sm, marginTop: SPACING.lg },
  allowButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: RADII.md,
    backgroundColor: COLORS.teal,
    alignItems: "center",
    justifyContent: "center",
  },
  allowText: { color: "#fff", fontSize: 13.5, fontWeight: "800" },
  laterButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  laterText: { color: COLORS.textSecondary, fontSize: 13.5, fontWeight: "800" },
});
