import { db } from "@/lib/db";
import {
  type BroadcastAudiencePayload,
  type BroadcastAudienceType,
  type BroadcastStatus,
  BROADCAST_AUDIENCE_TYPE_FA,
  isBroadcastAudiencePayload,
} from "@shared/broadcast-core";
import { loadPlatformSettings } from "@/server/installer-view";
import { writeAudit } from "@/server/audit";

/**
 * موتور اعلان گروهی (Broadcast) — بیلد 021.
 *
 *  - resolveAudience: پیدا کردن مخاطبین با فیلتر audienceType + payload
 *    (فقط کاربران ACTIVE و بدون حذف نرم).
 *  - sendBroadcast: ساخت رکورد Notification برای هر مخاطب + snapshot recipientCount.
 *  - fireDueScheduledBroadcasts: lazy cron — هر broadcast زمان‌داری که
 *    scheduledAt آن گذشته باشد ارسال می‌شود (الگوی auto-approve بیلد ۰۱۷:
 *    فراخوانی در GET /api/notifications به‌جای cron خارجی).
 *  - estimateAudience: پیش‌نمایش تعداد مخاطب قبل از ارسال.
 */

/** نقش‌های واقعی کاربران (نقش‌های مدیریتی هرگز مخاطب broadcast نیستند) */
const USER_ROLES = ["customer", "installer", "shop"] as const;

/** اعتبارسنجی payload مخاطب — ورودی نامعتبر → مخاطب خالی (صادقانه) */
function safePayload(raw: string | null | undefined): BroadcastAudiencePayload {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return isBroadcastAudiencePayload(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export interface AudienceWhere {
  where: {
    deletedAt: null;
    status?: never;
    role?: { in: typeof USER_ROLES[number][] };
    cityProfile?: never;
    OR?: unknown[];
  };
  count: number;
}

/** ساخت where مخاطبین — برای estimate و send یکسان */
async function buildAudienceWhere(
  audienceType: BroadcastAudienceType,
  payloadRaw: string | null,
): Promise<{ userIds: string[] | null; where: Record<string, unknown> }> {
  const payload = safePayload(payloadRaw);
  const base: Record<string, unknown> = {
    deletedAt: null,
    role: { in: [...USER_ROLES] },
  };

  switch (audienceType) {
    case "ALL":
      return { userIds: null, where: base };

    case "ROLE": {
      const roles = (payload.roles ?? []).filter((r): r is typeof USER_ROLES[number] =>
        (USER_ROLES as readonly string[]).includes(r),
      );
      if (roles.length === 0) return { userIds: [], where: base };
      return { userIds: null, where: { ...base, role: { in: roles } } };
    }

    case "CITY": {
      const cities = payload.cities ?? [];
      if (cities.length === 0) return { userIds: [], where: base };
      // شهر از پروفایل نقش مربوطه خوانده می‌شود (CustomerProfile.city / InstallerProfile.city / ShopProfile.city)
      return {
        userIds: null,
        where: {
          ...base,
          OR: [
            { customerProfile: { city: { in: cities } } },
            { installerProfile: { city: { in: cities } } },
            { shopProfile: { city: { in: cities } } },
          ],
        },
      };
    }

    case "TRADE": {
      const trades = payload.trades ?? [];
      if (trades.length === 0) return { userIds: [], where: base };
      const profiles = await db.installerProfile.findMany({
        where: { OR: [{ mainTrade: { in: trades } }, { secondaryTrades: { not: null } }] },
        select: { userId: true, mainTrade: true, secondaryTrades: true },
      });
      // شغل فرعی JSON آرایه است — فیلتر دقیق در حافظه
      const userIds = profiles
        .filter((p) => {
          if (p.mainTrade && trades.includes(p.mainTrade)) return true;
          try {
            const secondary: unknown = p.secondaryTrades ? JSON.parse(p.secondaryTrades) : [];
            return Array.isArray(secondary) && secondary.some((s) => trades.includes(String(s)));
          } catch {
            return false;
          }
        })
        .map((p) => p.userId);
      return { userIds, where: base };
    }

    case "SHOP_CATEGORY": {
      const categories = payload.shopCategories ?? [];
      if (categories.length === 0) return { userIds: [], where: base };
      const profiles = await db.shopProfile.findMany({ where: { categoryCode: { in: categories } }, select: { userId: true } });
      return { userIds: profiles.map((p) => p.userId), where: base };
    }

    case "CUSTOM": {
      // ترکیب دلخواه: (نقش‌ها ∪ شهرها ∪ شغل‌ها ∪ دسته‌ها) — هر زیرمجموعه اختیاری
      const conditions: Record<string, unknown>[] = [];
      const roles = (payload.roles ?? []).filter((r) => (USER_ROLES as readonly string[]).includes(r));
      if (roles.length > 0) conditions.push({ role: { in: roles } });
      if ((payload.cities ?? []).length > 0) {
        conditions.push({
          OR: [
            { customerProfile: { city: { in: payload.cities } } },
            { installerProfile: { city: { in: payload.cities } } },
            { shopProfile: { city: { in: payload.cities } } },
          ],
        });
      }
      if ((payload.trades ?? []).length > 0) {
        const trades = payload.trades ?? [];
        const profiles = await db.installerProfile.findMany({
          where: { mainTrade: { in: trades } },
          select: { userId: true },
        });
        if (profiles.length > 0) conditions.push({ id: { in: profiles.map((p) => p.userId) } });
      }
      if ((payload.shopCategories ?? []).length > 0) {
        const profiles = await db.shopProfile.findMany({
          where: { categoryCode: { in: payload.shopCategories ?? [] } },
          select: { userId: true },
        });
        if (profiles.length > 0) conditions.push({ id: { in: profiles.map((p) => p.userId) } });
      }
      if (conditions.length === 0) return { userIds: [], where: base };
      return { userIds: null, where: { ...base, OR: conditions } };
    }

    default:
      return { userIds: [], where: base };
  }
}

/** تعداد مخاطب — پیش‌نمایش زنده فرم ادمین */
export async function estimateAudience(
  audienceType: BroadcastAudienceType,
  payloadRaw: string | null,
): Promise<number> {
  const { userIds, where } = await buildAudienceWhere(audienceType, payloadRaw);
  if (userIds) return userIds.length;
  return db.user.count({ where: where as never });
}

/** پیامک وضعیت «فعال» — کاربر غیرفعال حذف نرم‌شده و فاقد پروفایل ممکن است؛ ساده: status=ACTIVE روی پروفایل‌ها */
function withProfileStatusFilter(where: Record<string, unknown>): Record<string, unknown> {
  // مشتری فیلتر وضعیت پروفایل ندارد؛ نصاب/فروشگاه فقط پروفایل ACTIVE مخاطب‌اند.
  return {
    AND: [
      where,
      {
        OR: [
          { role: "customer", deletedAt: null },
          { role: "installer", deletedAt: null, installerProfile: { status: "ACTIVE" } },
          { role: "shop", deletedAt: null, shopProfile: { status: "ACTIVE" } },
        ],
      },
    ],
  };
}

/**
 * ارسال واقعی یک broadcast — ساخت Notification برای هر مخاطب.
 * برمی‌گرداند تعداد رکوردهای ساخته‌شده. اگر مخاطبی نبود → 0 (بنر قرمز «به هیچ‌کس ارسال نشد»).
 */
export async function sendBroadcastNow(broadcastId: string): Promise<{ sentTo: number; capped: boolean }> {
  const broadcast = await db.broadcastNotification.findUnique({ where: { id: broadcastId } });
  if (!broadcast) return { sentTo: 0, capped: false };
  if (broadcast.status === "SENT" || broadcast.status === "CANCELLED") {
    return { sentTo: broadcast.recipientCount, capped: false };
  }

  const settings = await loadPlatformSettings();
  const { userIds, where } = await buildAudienceWhere(
    broadcast.audienceType as BroadcastAudienceType,
    broadcast.audiencePayload,
  );

  let targetIds: string[];
  if (userIds) {
    // مخاطبین از لیست صریح — فیلتر حذف نرم و وضعیت پروفایل
    const active = await db.user.findMany({
      where: withProfileStatusFilter({ id: { in: userIds } }) as never,
      select: { id: true, role: true },
    });
    targetIds = active.map((u) => u.id);
  } else {
    const active = await db.user.findMany({
      where: withProfileStatusFilter(where) as never,
      select: { id: true, role: true },
    });
    targetIds = active.map((u) => u.id);
  }

  let capped = false;
  if (targetIds.length > settings.broadcast.maxRecipientsPerSend) {
    targetIds = targetIds.slice(0, settings.broadcast.maxRecipientsPerSend);
    capped = true;
  }

  if (targetIds.length === 0) {
    await db.broadcastNotification.update({
      where: { id: broadcastId },
      data: { status: "SENT", sentAt: new Date(), recipientCount: 0 },
    });
    return { sentTo: 0, capped };
  }

  await db.broadcastNotification.update({ where: { id: broadcastId }, data: { status: "SENDING" } });

  const now = new Date();

  /* بیلد 028 (S12) — پوش واقعی در کنار اعلان درون‌برنامه‌ای:
     - دستهٔ پوش از broadcast.pushCategory (SYSTEM یا PROMO)
     - PROMO فقط برای کاربرانی که PushPreference.category=PROMO روشن دارند
     - گیرندگان دارای توکن فعال → pushStatus=QUEUED؛ بقیه NOT_SENT
     - flush واقعی در پایان همین فراخوانی انجام می‌شود */
  const pushCategory = broadcast.pushCategory === "PROMO" ? "PROMO" : "SYSTEM";
  let promoAllowed: Set<string> = new Set();
  if (pushCategory === "PROMO") {
    const prefs = await db.pushPreference.findMany({
      where: { category: "PROMO", pushEnabled: true, userId: { in: targetIds } },
      select: { userId: true },
    });
    promoAllowed = new Set(prefs.map((pref) => pref.userId));
  }
  const tokenOwners = await db.pushToken.findMany({
    where: { isActive: true, userId: { in: targetIds } },
    select: { userId: true },
    distinct: ["userId"],
  });
  const tokenOwnerSet = new Set(tokenOwners.map((token) => token.userId));

  // ساخت رکوردها دسته‌ای — chunk
  const rows = targetIds.map((userId) => {
    const pushEligible =
      tokenOwnerSet.has(userId) && (pushCategory !== "PROMO" || promoAllowed.has(userId));
    return {
      userId,
      role: "BROADCAST",
      type: "BROADCAST",
      title: broadcast.title,
      body: broadcast.body,
      broadcastId: broadcast.id,
      imageUrl: broadcast.imageUrl,
      linkType: broadcast.linkType,
      linkTarget: broadcast.linkTarget,
      category: pushCategory,
      deepLink: buildDeepLinkForBroadcast(broadcast.linkType, broadcast.linkTarget),
      pushStatus: pushEligible ? "QUEUED" : "NOT_SENT",
      createdAt: now,
    };
  });
  for (let i = 0; i < rows.length; i += 80) {
    await db.notification.createMany({ data: rows.slice(i, i + 80) });
  }

  await db.broadcastNotification.update({
    where: { id: broadcastId },
    data: { status: "SENT", sentAt: now, recipientCount: targetIds.length },
  });

  /* بیلد 028 (S12) — flush پوش واقعی برای صف‌های تازه — هرگز جریان اصلی نمی‌شکند */
  const { flushPendingPush } = await import("./push");
  await flushPendingPush().catch(() => undefined);

  return { sentTo: targetIds.length, capped };
}

/** دیپ‌لینک استاندارد broadcast — بیلد 028 (S10) */
function buildDeepLinkForBroadcast(linkType: string, linkTarget: string | null): string | null {
  if (linkType === "NONE" || !linkTarget) return "nirookar://notification/list";
  switch (linkType) {
    case "ORDER":
      return `nirookar://order/${linkTarget}`;
    case "SHOP":
      return `nirookar://shop/${linkTarget}`;
    case "INSTALLER":
      return `nirookar://post/${linkTarget}`;
    case "POST":
      return `nirookar://post/${linkTarget}`;
    case "EXTERNAL":
      return `nirookar://ad/${linkTarget}`;
    default:
      return "nirookar://notification/list";
  }
}

/**
 * lazy cron — broadcastهای زمان‌داری که سررسیدشان گذشته ارسال می‌شوند.
 * در GET /api/notifications و endpointهای ادمین صدا زده می‌شود (بدون cron خارجی).
 */
export async function fireDueScheduledBroadcasts(): Promise<{ fired: string[] }> {
  const due = await db.broadcastNotification.findMany({
    where: { status: "SCHEDULED", scheduledAt: { lte: new Date() } },
    select: { id: true },
    take: 5,
  });
  const fired: string[] = [];
  for (const item of due) {
    try {
      const result = await sendBroadcastNow(item.id);
      fired.push(`${item.id}:${result.sentTo}`);
    } catch {
      await db.broadcastNotification.update({ where: { id: item.id }, data: { status: "FAILED" } });
    }
  }
  return { fired };
}

/** خواندن payload به‌صورت امن برای APIها */
export function parseAudiencePayload(raw: string | null): BroadcastAudiencePayload {
  return safePayload(raw);
}

/** لیبل فارسی مخاطب برای خروجی API */
export function audienceTypeLabel(audienceType: string): string {
  return BROADCAST_AUDIENCE_TYPE_FA[audienceType as BroadcastAudienceType] ?? audienceType;
}

/** ثبت Audit برای عملیات broadcast */
export async function auditBroadcast(
  actor: { id: string; displayName: string; role: string },
  action: string,
  broadcastId: string,
  details?: Record<string, unknown>,
): Promise<void> {
  await writeAudit({
    actorId: actor.id,
    actorName: actor.displayName,
    actorRole: actor.role,
    action,
    entityType: "BroadcastNotification",
    entityId: broadcastId,
    details: details ?? null,
  });
}

export type { BroadcastStatus };
