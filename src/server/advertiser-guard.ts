/**
 * هویت تبلیغ‌دهنده برای APIهای تبلیغات — بیلد 028 (S3/S15).
 * از panel-context مشترک (بیلد 026) مشتق می‌شود: INSTALLER/VANETBAR/SHOP.
 */

import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import type { AdvertiserType } from "@shared/ads-core";

export interface AdvertiserIdentity {
  userId: string;
  type: AdvertiserType;
  /** شناسه فروشگاه فقط برای نقش shop */
  shopId: string | null;
  /** نقش اعلان */
  notifyRole: "shop" | "installer";
}

export type AdvertiserGuard =
  | { ok: true; identity: AdvertiserIdentity }
  | { ok: false; error: string; status: number };

/** تعیین هویت تبلیغ‌دهنده از نشست — مشتری/ادمین/وارد‌نشده رد می‌شوند (S15) */
export async function resolveAdvertiser(): Promise<AdvertiserGuard> {
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return { ok: false, error: "برای این عملیات باید وارد شوید.", status: 401 };
  }
  if (sessionUser.role === "shop") {
    const profile = await db.shopProfile.findUnique({
      where: { userId: sessionUser.id },
      select: { userId: true },
    });
    if (!profile) {
      return { ok: false, error: "پروفایل فروشگاه یافت نشد.", status: 403 };
    }
    return {
      ok: true,
      identity: {
        userId: sessionUser.id,
        type: "SHOP",
        shopId: sessionUser.id,
        notifyRole: "shop",
      },
    };
  }
  if (sessionUser.role === "installer") {
    const profile = await db.installerProfile.findUnique({
      where: { userId: sessionUser.id },
      select: { providerKind: true },
    });
    if (!profile) {
      return { ok: false, error: "پروفایل یافت نشد.", status: 403 };
    }
    return {
      ok: true,
      identity: {
        userId: sessionUser.id,
        type: profile.providerKind === "TRANSPORT" ? "VANETBAR" : "INSTALLER",
        shopId: null,
        notifyRole: "installer",
      },
    };
  }
  /* مشتری نمی‌تواند تبلیغ‌دهنده باشد (S3) */
  return { ok: false, error: "خرید تبلیغ فقط برای فروشگاه، نصاب و وانت بار ممکن است.", status: 403 };
}
