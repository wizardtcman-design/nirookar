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
 *
 * بیلد 028 (S12/AC18) — گیت تأیید دوم:
 *  - اگر گیرندگان تخمینی بیش از notifications.requireConfirmationOver باشد، یا
 *    ارسال‌های امروز سازنده به سقف notifications.adminBroadcastMaxPerDay رسیده باشد،
 *    ارسال بدون تأیید دومین ادمین SUPER_ADMIN (متمایز از فرستنده) مسدود می‌شود.
 *  - مسدودی در ردیف broadcast (needsSuperApproval=true) ثبت و پیام روشن برمی‌گردد.
 */
export type SendBroadcastOutcome =
  | { status: "NOT_FOUND" }
  | { status: "BLOCKED_SUPER_APPROVAL"; estimated: number; reason: string }
  | { status: "SENT"; sentTo: number; capped: boolean };

export async function sendBroadcastNow(broadcastId: string, sender?: { id: string; displayName: string; role: string }): Promise<SendBroadcastOutcome> {
  const broadcast = await db.broadcastNotification.findUnique({ where: { id: broadcastId } });
  if (!broadcast) return { status: "NOT_FOUND" };
  if (broadcast.status === "SENT" || broadcast.status === "CANCELLED") {
    return { status: "SENT", sentTo: broadcast.recipientCount, capped: false };
  }

  const settings = await loadPlatformSettings();

  /* بیلد 028 (S12) — گیت تأیید دوم SUPER_ADMIN:
     - گیرندگان تخمینی بیش از notifications.requireConfirmationOver، یا
     - ارسال‌های امروز سازنده به سقف notifications.adminBroadcastMaxPerDay رسیده
     بدون تأیید دومین ادمین SUPER_ADMIN متمایز از فرستنده ارسال نمی‌شود. */
  if (sender) {
    const gate = await buildAudienceWhere(
      broadcast.audienceType as BroadcastAudienceType,
      broadcast.audiencePayload,
    );
    let estimated: number;
    if (gate.userIds) {
      const active = await db.user.findMany({
        where: withProfileStatusFilter({ id: { in: gate.userIds } }) as never,
        select: { id: true },
      });
      estimated = active.length;
    } else {
      estimated = await db.user.count({ where: withProfileStatusFilter(gate.where) as never });
    }
    const fromDay = new Date();
    fromDay.setUTCHours(0, 0, 0, 0);
    const sentToday = await db.auditLog.count({
      where: { action: "BROADCAST_SENT", actorId: broadcast.creatorId, createdAt: { gte: fromDay } },
    });
    const overRecipients = estimated > settings.push.requireConfirmationOver;
    const overDailyCap = sentToday >= settings.push.adminBroadcastMaxPerDay;
    if ((overRecipients || overDailyCap) && !broadcast.superApprovedById) {
      await db.broadcastNotification.update({
        where: { id: broadcastId },
        data: { needsSuperApproval: true },
      });
      return {
        status: "BLOCKED_SUPER_APPROVAL",
        estimated,
        reason: overRecipients
          ? `تعداد گیرندگان (${estimated.toLocaleString("fa-IR")}) از سقف ${settings.push.requireConfirmationOver.toLocaleString("fa-IR")} بیشتر است — تأیید دومین ادمین با نقش SUPER_ADMIN الزامی است.`
          : `سقف ${settings.push.adminBroadcastMaxPerDay.toLocaleString("fa-IR")} ارسال گروهی در امروز پر شده است — تأیید دومین ادمین با نقش SUPER_ADMIN الزامی است.`,
      };
    }
  }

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
    return { status: "SENT", sentTo: 0, capped };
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

  return { status: "SENT", sentTo: targetIds.length, capped };
}

/**
 * تأیید دومین ادمین SUPER_ADMIN — بیلد 028 (S12/AC18).
 * فقط نقش super_admin؛ متمایز از سازندهٔ broadcast؛ یک‌بار برای هر broadcast.
 */
export async function approveBroadcastSuper(
  broadcastId: string,
  approver: { id: string; displayName: string; role: string },
): Promise<{ ok: boolean; error?: string; status?: number }> {
  if (approver.role !== "super_admin") {
    return { ok: false, error: "تأیید دوم فقط با نقش SUPER_ADMIN ممکن است.", status: 403 };
  }
  const broadcast = await db.broadcastNotification.findUnique({ where: { id: broadcastId } });
  if (!broadcast) return { ok: false, error: "اعلان یافت نشد.", status: 404 };
  if (broadcast.status === "SENT" || broadcast.status === "CANCELLED") {
    return { ok: false, error: "این اعلان دیگر نیازی به تأیید ندارد.", status: 409 };
  }
  if (broadcast.creatorId === approver.id) {
    return { ok: false, error: "تأیید دوم باید توسط ادمین دیگری غیر از فرستنده ثبت شود.", status: 403 };
  }
  if (broadcast.superApprovedById) {
    return { ok: false, error: "تأیید دوم قبلاً ثبت شده است.", status: 409 };
  }
  await db.broadcastNotification.update({
    where: { id: broadcastId },
    data: {
      needsSuperApproval: true,
      superApprovedById: approver.id,
      superApprovedByName: approver.displayName,
      superApprovedAt: new Date(),
    },
  });
  await writeAudit({
    actorId: approver.id,
    actorName: approver.displayName,
    actorRole: "admin",
    action: "BROADCAST_SUPER_APPROVED",
    entityType: "BroadcastNotification",
    entityId: broadcastId,
    details: { title: broadcast.title, creatorId: broadcast.creatorId },
  });
  return { ok: true };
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
      /* بیلد 028 — broadcast نیازمند تأیید دوم SUPER_ADMIN که هنوز تأیید نشده
         در صف موعد ارسال نمی‌شود و برای اقدام دستی ادمین می‌ماند. */
      const row = await db.broadcastNotification.findUnique({ where: { id: item.id }, select: { needsSuperApproval: true, superApprovedById: true } });
      if (row?.needsSuperApproval && !row.superApprovedById) {
        continue;
      }
      const result = await sendBroadcastNow(item.id);
      if (result.status === "SENT") fired.push(`${item.id}:${result.sentTo}`);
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
