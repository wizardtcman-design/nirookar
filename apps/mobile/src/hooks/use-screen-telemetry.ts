import { useFocusEffect } from "expo-router";
import { useCallback, useRef } from "react";

import { trackScreenView } from "../lib/telemetry";

/**
 * هوک SCREEN_VIEW خودکار — بیلد 021 (دستور مالک بخش ۱.۳).
 *
 * در هر صفحه expo-router با useFocusEffect صدا زده می‌شود؛ هر بار صفحه
 * فوکوس می‌گیرد یک رویداد SCREEN_VIEW با مسیر صفحه ثبت می‌شود.
 */
export function useScreenTelemetry(path: string): void {
  const lastTrackedRef = useRef<number>(0);

  useFocusEffect(
    useCallback(() => {
      // ضد ثبت تکراری زیر ۵۰۰ میلی‌ثانیه (نبض فوکوس در ناوبری)
      const now = Date.now();
      if (now - lastTrackedRef.current < 500) return;
      lastTrackedRef.current = now;
      trackScreenView(path);
    }, [path]),
  );
}
