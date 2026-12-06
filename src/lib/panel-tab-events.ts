"use client";

/**
 * بیلد 026 — رویداد سراسری پیمایش منوی کشویی به تب پنل.
 * Drawer مسیرهای رجیستری را به (نما + تب) ترجمه می‌کند؛ پنل‌ها با این هوک
 * تب خود را همگام می‌کنند. نگاشت کلید رجیستری → کلید تب پنل در هر پنل.
 */

import { useEffect } from "react";
import type { ViewId } from "@/lib/navigation";

export interface PanelTabEventDetail {
  view: ViewId;
  tab?: string;
}

/** شنونده رویداد سراسری «nirookar:panel-tab» — بازکردن تب هدف پنل */
export function usePanelTabEvent(
  view: ViewId,
  mapping: Record<string, string>,
  setTab: (tab: string) => void,
): void {
  useEffect(() => {
    function handler(event: Event) {
      const detail = (event as CustomEvent).detail as PanelTabEventDetail | undefined;
      if (!detail || detail.view !== view) return;
      const mapped = detail.tab ? mapping[detail.tab] : undefined;
      if (mapped) setTab(mapped);
    }
    window.addEventListener("nirookar:panel-tab", handler);
    return () => window.removeEventListener("nirookar:panel-tab", handler);
  }, [view, mapping, setTab]);
}
