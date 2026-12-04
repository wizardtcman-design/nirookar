import type { CustomerWalletData, ShowcaseInstallerCard, ShowcaseInstallerProfile } from "@/types/showcase";
import type { ShowcaseFilterCategory } from "@shared/installer-catalog";

/**
 * سرویس کلاینت ویترین نصاب‌ها (گام ۴ بخش اول) — متصل به API Routes واقعی.
 *
 * همه پاسخ‌ها فاقد داده تماسی نصاب هستند (قانون ضد تبانی)؛ این سرویس فقط
 * JSON تمیز را به لایه UI برمی‌گرداند و خطاها را صادقانه propagate می‌کند.
 */

export interface ShowcaseListResult {
  cityLabel: string;
  installers: ShowcaseInstallerCard[];
  /** فیلترهای ویترین از رجیستری مشاغل — بیلد 013 */
  filterCategories?: ShowcaseFilterCategory[];
}

export interface PlatformPromoConfig {
  bnplEnabled: boolean;
  bnplInstallments: number;
  bnplLabel: string;
  warrantyEnabled: boolean;
  warrantyMaxMonths: number | null;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    credentials: "same-origin",
  });

  const data = (await response.json().catch(() => null)) as (T & { ok?: boolean; error?: string }) | null;
  if (!response.ok || !data || data.ok === false) {
    const message = data && typeof data.error === "string" ? data.error : "خطای ارتباط با سرور. دوباره تلاش کنید.";
    throw new Error(message);
  }
  return data;
}

export const showcaseApi = {
  /** جدول رقابت ستاره‌ای — با فیلتر اختیاری کلید شغل (بیلد 013) */
  async list(trade?: string): Promise<ShowcaseListResult> {
    const query = trade && trade !== "all" ? `?trade=${encodeURIComponent(trade)}` : "";
    return requestJson<ShowcaseListResult>(`/api/showcase/installers${query}`);
  },

  /** پروفایل عمومی نصاب (بدون شماره و آدرس — قفل ضد تبانی) */
  async getProfile(installerId: string): Promise<ShowcaseInstallerProfile> {
    const result = await requestJson<{ ok: true; profile: ShowcaseInstallerProfile }>(
      `/api/showcase/installers/${encodeURIComponent(installerId)}`,
    );
    return result.profile;
  },

  /** toggle منتخب — فقط مشتری لاگین‌شده؛ true = افزوده شد */
  async toggleFavorite(installerId: string): Promise<boolean> {
    const result = await requestJson<{ favorited: boolean }>("/api/customer/favorites", {
      method: "POST",
      body: JSON.stringify({ installerProfileId: installerId }),
    });
    return result.favorited;
  },

  /** لیست منتخب‌های من — فقط مشتری لاگین‌شده */
  async listFavorites(): Promise<ShowcaseInstallerCard[]> {
    const result = await requestJson<{ favorites: ShowcaseInstallerCard[] }>("/api/customer/favorites");
    return result.favorites;
  },

  /** کیف پول و اعتبار اقساطی — پویا از تنظیمات ادمین */
  async getWallet(): Promise<CustomerWalletData> {
    const result = await requestJson<{ wallet: CustomerWalletData }>("/api/customer/wallet");
    return result.wallet;
  },
};

/** پیکربندی عمومی پلتفرم برای بنر شرایط ویژه مشتری */
export async function fetchPlatformPromoConfig(): Promise<PlatformPromoConfig> {
  const response = await fetch("/api/platform/config", { credentials: "same-origin" });
  const data = (await response.json().catch(() => null)) as Partial<PlatformPromoConfig> | null;
  if (!response.ok || !data) {
    throw new Error("خطای ارتباط با سرور. دوباره تلاش کنید.");
  }
  return {
    bnplEnabled: Boolean(data.bnplEnabled),
    bnplInstallments: Number(data.bnplInstallments ?? 0),
    bnplLabel: String(data.bnplLabel ?? ""),
    warrantyEnabled: Boolean(data.warrantyEnabled),
    warrantyMaxMonths: typeof data.warrantyMaxMonths === "number" ? data.warrantyMaxMonths : null,
  };
}
