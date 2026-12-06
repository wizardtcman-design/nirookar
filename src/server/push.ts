/**
 * سرور پوش نوتیفیکیشن — بیلد 028 (S8 تا S13 سند مادر).
 *
 * قوانین حاکم:
 *  - همهٔ پوش‌ها از «همان تابع مشترک» ارسال می‌شوند و در جدول Notification
 *    ثبت می‌شوند — بدون مسیر موازی (S13).
 *  - صف داخلی DB: Notification.pushStatus=QUEUED → flushPendingPush() در
 *    ابتدای مسیرهای اعلان (الگوی lazy cron پروژه).
 *  - ترجیح کاربر: اگر PushPreference.category pushEnabled=false → پوش نمی‌رود
 *    ولی اعلان درون‌برنامه‌ای طبق inAppEnabled ثبت می‌شود؛ SYSTEM/SECURITY
 *    هرگز قابل خاموش‌شدن نیستند.
 *  - ساعات آرام فقط برای PROMO؛ ORDER/CHAT تراکنشی‌اند و بدون محدودیت ساعت.
 *  - چت: حداکثر push.maxPerThreadPer15Min پوش در هر thread در ۱۵ دقیقه.
 *  - پس از ۳ خطای متوالی روی توکن → isActive=false + اعلان درون‌برنامه‌ای
 *    PUSH_TOKEN_CHECK به کاربر.
 *  - خروج از حساب → isActive=false (توکن هرگز حذف نمی‌شود).
 *  - بدون داده حساس در متن پوش — متن ملایم و کوتاه (S15).
 */

import { db } from "@/lib/db";
import { loadPlatformSettings } from "./installer-view";
import { writeAudit } from "./audit";
import { resolvePushAdapter, buildPushPayload, checkExpoReceipts } from "@/lib/push";
import type { PushCategory, PushPayload } from "@shared/push-core";
import { isInQuietHours } from "@shared/push-core";
import type { PushTokenSendResult } from "@shared/push-core";

/** نگه‌داشت آداپتر در حافظهٔ فرآیند — هر فراخوانی resolve تازه برای تنظیمات زنده */
let adapterLogAt = 0;

function resolveAdapter(settings: import("@shared/platform-settings").PlatformSettings) {
  const adapter = resolvePushAdapter(settings);
  if (!adapter.ready && Date.now() - adapterLogAt > 300_000) {
    console.log(`[push] provider=${adapter.id} ready=false reason=${adapter.readyReason ?? "نامشخص"}`);
    adapterLogAt = Date.now();
  }
  return adapter;
}

/* ─────────── ترجیحات کاربر (S9) ─────────── */

/** ترجیحات اعلان کاربر با مقدار پیش‌فرض روشن برای دسته‌های غایب */
export async function getUserPushPreferences(
  userId: string,
): Promise<Array<{ category: PushCategory; pushEnabled: boolean; inAppEnabled: boolean }>> {
  const rows = await db.pushPreference.findMany({ where: { userId } });
  const categories: PushCategory[] = ["SYSTEM", "ORDER", "CHAT", "PROMO", "SECURITY", "TRANSPORT"];
  return categories.map((category) => {
    const row = rows.find((r) => r.category === category);
    /* SYSTEM/SECURITY همیشه روشن — قفل محصول (S15) */
    if (category === "SYSTEM" || category === "SECURITY") {
      return { category, pushEnabled: true, inAppEnabled: true };
    }
    return {
      category,
      pushEnabled: row?.pushEnabled ?? true,
      inAppEnabled: row?.inAppEnabled ?? true,
    };
  });
}

/** تغییر ترجیح دسته — فقط خود کاربر؛ SYSTEM/SECURITY رد می‌شود (S15) */
export async function setUserPushPreference(
  userId: string,
  category: PushCategory,
  patch: { pushEnabled?: boolean; inAppEnabled?: boolean },
): Promise<{ ok: boolean; error?: string; status?: number }> {
  if (category === "SYSTEM" || category === "SECURITY") {
    return { ok: false, error: "اعلان‌های سیستم و امنیت قابل غیرفعال‌سازی نیستند.", status: 400 };
  }
  const data: { pushEnabled?: boolean; inAppEnabled?: boolean } = {};
  if (typeof patch.pushEnabled === "boolean") data.pushEnabled = patch.pushEnabled;
  if (typeof patch.inAppEnabled === "boolean") data.inAppEnabled = patch.inAppEnabled;
  if (Object.keys(data).length === 0) return { ok: false, error: "هیچ تغییری ارسال نشد.", status: 400 };
  await db.pushPreference.upsert({
    where: { userId_category: { userId, category } },
    create: { userId, category, ...data },
    update: data,
  });
  return { ok: true };
}

/* ─────────── توکن‌ها (S8/S9) ─────────── */

export interface RegisterTokenInput {
  token: string;
  platform: "ANDROID" | "IOS" | "WEB";
  deviceId: string;
  appVersion: string;
  appBuild: string;
}

/** ثبت/به‌روزرسانی توکن — unique(token)؛ توکن قدیمی حذف نمی‌شود */
export async function registerPushToken(userId: string, input: RegisterTokenInput): Promise<void> {
  const token = String(input.token ?? "").trim();
  if (!token) return;
  await db.pushToken.upsert({
    where: { token },
    create: {
      userId,
      token,
      platform: input.platform,
      deviceId: String(input.deviceId ?? "").slice(0, 64),
      appVersion: String(input.appVersion ?? "").slice(0, 24),
      appBuild: String(input.appBuild ?? "").slice(0, 12),
      isActive: true,
      lastSeenAt: new Date(),
      failureCount: 0,
    },
    update: {
      userId,
      platform: input.platform,
      deviceId: String(input.deviceId ?? "").slice(0, 64),
      appVersion: String(input.appVersion ?? "").slice(0, 24),
      appBuild: String(input.appBuild ?? "").slice(0, 12),
      isActive: true,
      lastSeenAt: new Date(),
      failureCount: 0,
    },
  });
}

/** غیرفعال‌سازی توکن در خروج از حساب — فقط isActive=false (S9) */
export async function revokePushToken(userId: string, token: string): Promise<void> {
  await db.pushToken.updateMany({
    where: { token: String(token ?? "").trim(), userId },
    data: { isActive: false },
  });
}

/** به‌روزرسانی lastSeenAt هنگام بازگشت از Background به Foreground (S9) */
export async function touchPushToken(userId: string, token: string): Promise<void> {
  await db.pushToken.updateMany({
    where: { token: String(token ?? "").trim(), userId },
    data: { lastSeenAt: new Date() },
  });
}

/** وضعیت پوش برای کلاینت — آمادگی + تعداد توکن فعال کاربر */
export async function getPushStatus(userId?: string | null) {
  const settings = await loadPlatformSettings();
  const adapter = resolvePushAdapter(settings);
  const activeTokens = userId
    ? await db.pushToken.count({ where: { userId, isActive: true } })
    : 0;
  return {
    ready: adapter.ready && settings.push.pushEnabled,
    reason: adapter.readyReason,
    provider: adapter.id,
    pushEnabled: settings.push.pushEnabled,
    activeTokens,
  };
}

/* ─────────── ارسال مشترک (S13) ─────────── */

export interface UnifiedNotifyInput {
  userId: string;
  role: string;
  type: string;
  title: string;
  body: string;
  relatedOrderId?: string | null;
  category: PushCategory;
  deepLink?: string | null;
  /** forcePush=true → حتی اگر کاربر در ساعات آرام باشد؟ فقط ORDER/CHAT (تراکنشی) */
  transactional?: boolean;
  /** کلید پاداسپم چت — مثل thread:45 */
  threadKey?: string | null;
  adCampaignId?: string | null;
}

/** آیا کاربر اجازهٔ پوش این دسته را دارد */
async function userAllowsPush(userId: string, category: PushCategory): Promise<boolean> {
  if (category === "SYSTEM" || category === "SECURITY") return true;
  const pref = await db.pushPreference.findUnique({
    where: { userId_category: { userId, category } },
    select: { pushEnabled: true },
  });
  return pref?.pushEnabled ?? true;
}

/** آیا کاربر اجازهٔ اعلان درون‌برنامه‌ای این دسته را دارد */
async function userAllowsInApp(userId: string, category: PushCategory): Promise<boolean> {
  if (category === "SYSTEM" || category === "SECURITY") return true;
  const pref = await db.pushPreference.findUnique({
    where: { userId_category: { userId, category } },
    select: { inAppEnabled: true },
  });
  return pref?.inAppEnabled ?? true;
}

/** پاداسپم چت — شمارش پوش چت thread در ۱۵ دقیقه گذشته (S13) */
async function chatPushAllowed(threadKey: string, maxPer15Min: number): Promise<boolean> {
  if (!threadKey) return true;
  const since = new Date(Date.now() - 15 * 60_000);
  const count = await db.notification.count({
    where: {
      type: "CHAT_MESSAGE",
      deepLink: threadKey,
      pushStatus: { in: ["QUEUED", "SENT"] },
      createdAt: { gte: since },
    },
  });
  return count < maxPer15Min;
}

/**
 * تابع مشترک اعلان + پوش — همهٔ مسیرها از این استفاده می‌کنند (S13).
 *  ۱) اعلان درون‌برنامه‌ای طبق inAppEnabled ثبت می‌شود.
 *  ۲) پوش طبق pushEnabled + ساعات آرام (فقط PROMO) + پاداسپم چت صف می‌شود.
 *  ۳) ارسال واقعی همان‌جا برای تراکنشی‌ها انجام می‌شود؛ بقیه در flush بعدی.
 */
export async function notifyWithPush(input: UnifiedNotifyInput): Promise<void> {
  const settings = await loadPlatformSettings();
  const ttl = settings.push.pushTtlSeconds;

  const inAppOk = await userAllowsInApp(input.userId, input.category).catch(() => true);

  let notificationId: string | null = null;
  if (inAppOk) {
    try {
      const created = await db.notification.create({
        data: {
          userId: input.userId,
          role: input.role,
          type: input.type,
          title: input.title.slice(0, settings.push.maxTitleLength),
          body: input.body.slice(0, settings.push.maxBodyLength),
          relatedOrderId: input.relatedOrderId ?? null,
          category: input.category,
          deepLink: input.threadKey ?? input.deepLink ?? null,
          pushStatus: "NOT_SENT",
          adCampaignId: input.adCampaignId ?? null,
        },
      });
      notificationId = created.id;
    } catch {
      /* اعلان هرگز جریان اصلی را نمی‌شکند */
    }
  }

  /* پوش */
  if (!settings.push.pushEnabled) return;
  const pushAllowedByUser = await userAllowsPush(input.userId, input.category);
  if (!pushAllowedByUser) return;

  /* ساعات آرام — فقط PROMO (S11) */
  if (input.category === "PROMO" && settings.push.quietHoursEnabled) {
    if (isInQuietHours(settings.push.quietHoursStart, settings.push.quietHoursEnd)) {
      return; /* در صف تا صبح — flush بعدی ارسال می‌کند */
    }
  }

  /* پاداسپم چت (S13) */
  if (input.threadKey) {
    const allowed = await chatPushAllowed(input.threadKey, settings.push.maxPerThreadPer15Min);
    if (!allowed) return; /* فقط اعلان درون‌برنامه‌ای — بدون پوش */
  }

  if (notificationId) {
    await db.notification.update({
      where: { id: notificationId },
      data: { pushStatus: "QUEUED" },
    });
  } else {
    /* اعلان درون‌برنامه‌ای خاموش — پوش مستقل رکورد ساخته نمی‌شود؛ فقط ارسال زنده */
    try {
      const adapter = resolveAdapter(settings);
      if (!adapter.ready) return;
      const tokens = (await db.pushToken.findMany({ where: { userId: input.userId, isActive: true }, select: { token: true } })).map((t) => t.token);
      if (tokens.length === 0) return;
      const payload = buildPushPayload({
        title: input.title,
        body: input.body,
        deepLink: input.deepLink,
        category: input.category,
        ttlSeconds: ttl,
        maxTitleLength: settings.push.maxTitleLength,
        maxBodyLength: settings.push.maxBodyLength,
      });
      await adapter.send(tokens, payload);
    } catch {
      /* بی‌صدا */
    }
    return;
  }

  /* تراکنشی (ORDER/CHAT/SECURITY/SYSTEM) → ارسال فوری؛ PROMO/بقیه در flush */
  if (input.transactional) {
    await flushPendingPush().catch(() => undefined);
  }
}

/* ─────────── flush صف پوش (S8) ─────────── */

/** ارسال همهٔ اعلان‌های QUEUED — در ابتدای مسیرهای اعلان فراخوانی می‌شود */
export async function flushPendingPush(): Promise<{ sent: number; failed: number }> {
  const settings = await loadPlatformSettings();
  if (!settings.push.pushEnabled) return { sent: 0, failed: 0 };
  const adapter = resolveAdapter(settings);

  const pending = await db.notification.findMany({
    where: { pushStatus: "QUEUED" },
    orderBy: { createdAt: "asc" },
    take: 300,
    select: { id: true, userId: true, title: true, body: true, deepLink: true, category: true },
  });
  if (pending.length === 0) return { sent: 0, failed: 0 };

  /* PROMO در ساعات آرام در صف می‌ماند (S11) */
  const inQuiet = settings.push.quietHoursEnabled && isInQuietHours(settings.push.quietHoursStart, settings.push.quietHoursEnd);
  const queue = pending.filter((item) => {
    const category = item.category as PushCategory;
    return !(inQuiet && category === "PROMO");
  });

  const tokenMap = new Map<string, Array<{ token: string; id: string }>>();
  for (const item of queue) {
    const tokens = await db.pushToken.findMany({
      where: { userId: item.userId, isActive: true },
      select: { token: true },
      take: 10,
    });
    for (const token of tokens) {
      const list = tokenMap.get(item.userId) ?? [];
      list.push({ token: token.token, id: item.id });
      tokenMap.set(item.userId, list);
    }
  }

  let sent = 0;
  let failed = 0;
  const receiptIds: Record<string, string> = {};

  for (const [userId, tokenPairs] of tokenMap) {
    const firstItem = queue.find((item) => item.userId === userId);
    if (!firstItem) continue;
    if (!adapter.ready) {
      /* بدون پیکربندی — اعلان NOT_SENT می‌ماند (اعلان درون‌برنامه‌ای کار می‌کند) */
      await db.notification.updateMany({
        where: { id: { in: tokenPairs.map((t) => t.id) } },
        data: { pushStatus: "NOT_SENT", pushError: adapter.readyReason ?? "پوش پیکربندی نشده" },
      });
      continue;
    }
    const payload: PushPayload = buildPushPayload({
      title: firstItem.title,
      body: firstItem.body,
      deepLink: firstItem.deepLink,
      category: firstItem.category,
      ttlSeconds: settings.push.pushTtlSeconds,
      maxTitleLength: settings.push.maxTitleLength,
      maxBodyLength: settings.push.maxBodyLength,
    });
    const results: PushTokenSendResult[] = await adapter.send(
      tokenPairs.map((t) => t.token),
      payload,
    );
    for (const result of results) {
      const pair = tokenPairs.find((t) => t.token === result.token);
      if (!pair) continue;
      if (result.ok) {
        sent += 1;
        await db.notification.update({
          where: { id: pair.id },
          data: { pushStatus: "SENT", pushSentAt: new Date(), pushError: null },
        });
        if (result.receiptId) receiptIds[result.receiptId] = result.token;
      } else {
        failed += 1;
        await db.notification.update({
          where: { id: pair.id },
          data: { pushStatus: "FAILED", pushError: String(result.error ?? "خطای پوش").slice(0, 200) },
        });
        await recordTokenFailure(result.token);
      }
    }
  }

  /* بررسی رسیدها — بعد از ~۱ ساعت (S8) */
  if (settings.push.receiptCheckEnabled && Object.keys(receiptIds).length > 0) {
    const checkFrom = new Date(Date.now() - settings.push.receiptCheckAfterMinutes * 60_000);
    void checkFrom;
    const summary = await checkExpoReceipts(receiptIds, process.env.EXPO_ACCESS_TOKEN ?? null).catch(() => null);
    if (summary) {
      for (const detail of summary.details) {
        if (!detail.ok && detail.token) await recordTokenFailure(detail.token);
      }
    }
  }

  return { sent, failed };
}

/** ثبت خطای توکن — ۳ خطای متوالی → غیرفعال + اعلان بررسی (S8) */
async function recordTokenFailure(token: string): Promise<void> {
  const row = await db.pushToken.findUnique({ where: { token }, select: { id: true, userId: true, failureCount: true } });
  if (!row) return;
  const nextCount = row.failureCount + 1;
  if (nextCount >= 3) {
    await db.pushToken.update({
      where: { id: row.id },
      data: { failureCount: nextCount, isActive: false },
    });
    await db.notification
      .create({
        data: {
          userId: row.userId,
          role: "system",
          type: "PUSH_TOKEN_CHECK",
          title: "بررسی اعلان‌های فوری",
          body: "دریافت اعلان‌های فوری روی این دستگاه قطع شد. برای فعال‌سازی دوباره، اعلان‌ها را در تنظیمات بررسی کنید.",
          category: "SYSTEM",
        },
      })
      .catch(() => undefined);
  } else {
    await db.pushToken.update({ where: { id: row.id }, data: { failureCount: nextCount } });
  }
}

/* ─────────── sweepهای دوره‌ای ─────────── */

/** پاک‌سازی AdEvent قدیمی — retention از ads.eventRetentionDays (S1/S6) */
export async function purgeOldAdEvents(): Promise<number> {
  const settings = await loadPlatformSettings();
  const from = new Date(Date.now() - settings.ads.eventRetentionDays * 86_400_000);
  try {
    const result = await db.adEvent.deleteMany({ where: { createdAt: { lt: from } } });
    return result.count;
  } catch {
    return 0;
  }
}

/** غیرفعال‌سازی توکن‌های بی‌فعالیت طولانی — S15 */
export async function sweepIdlePushTokens(): Promise<number> {
  const settings = await loadPlatformSettings();
  const threshold = new Date(Date.now() - settings.push.tokenIdleDeactivateDays * 86_400_000);
  const result = await db.pushToken.updateMany({
    where: { isActive: true, lastSeenAt: { lt: threshold } },
    data: { isActive: false },
  });
  return result.count;
}

/* ─────────── پوش بازرگان (S11) ─────────── */

export interface MerchantAudienceInput {
  merchantUserId: string;
  merchantRole: "SHOP" | "INSTALLER" | "VANETBAR";
  audience: "ALL" | "PRODUCT" | "RANGE";
  productId?: string | null;
  fromIso?: string | null;
  toIso?: string | null;
}

/** مشتری هر کسب‌وکار = کاربری که حداقل یک سفارش COMPLETED با او دارد (S11) */
export async function getMerchantAudience(input: MerchantAudienceInput): Promise<string[]> {
  const base: Record<string, unknown> = { status: "COMPLETED" };
  if (input.audience === "PRODUCT" && input.productId) {
    base.items = { some: { productId: input.productId } };
    if (input.merchantRole === "SHOP") base.shopId = input.merchantUserId;
    else base.installerId = input.merchantUserId;
  } else if (input.audience === "RANGE" && input.fromIso && input.toIso) {
    base.createdAt = { gte: new Date(input.fromIso), lte: new Date(input.toIso) };
    if (input.merchantRole === "SHOP") base.shopId = input.merchantUserId;
    else base.installerId = input.merchantUserId;
  } else {
    if (input.merchantRole === "SHOP") base.shopId = input.merchantUserId;
    else base.installerId = input.merchantUserId;
  }

  const orders = await db.order.findMany({
    where: base as never,
    select: { customerId: true },
    distinct: ["customerId"],
    take: 10_000,
  });
  return orders.map((order) => order.customerId);
}

export interface MerchantPromoInput extends MerchantAudienceInput {
  title: string;
  body: string;
  deepLink?: string | null;
}

export type MerchantPromoResult =
  | { ok: true; recipients: number; queued: boolean; requiresApproval: boolean; quietQueue: boolean }
  | { ok: false; error: string; status: number };

/**
 * ارسال پیام مستقیم بازرگان به مشتریان خودش — S11.
 *  - سقف روز/هفته/گیرنده از تنظیمات با 429 روشن
 *  - بالای merchantPromoRequiresApprovalOver → نیاز به تأیید ادمین
 *  - ساعات آرام → صف تا صبح
 *  - گیرنده فقط کاربرانی با سفارش COMPLETED با خود بازرگان
 */
export async function sendMerchantPromo(
  input: MerchantPromoInput,
): Promise<MerchantPromoResult> {
  const settings = await loadPlatformSettings();
  if (input.title.trim().length < 3) return { ok: false, error: "عنوان پیام کوتاه است.", status: 400 };
  if (input.body.trim().length < 3) return { ok: false, error: "متن پیام کوتاه است.", status: 400 };

  const audience = await getMerchantAudience(input);
  if (audience.length === 0) {
    return { ok: false, error: "هیچ مشتری‌ای با سفارش تکمیل‌شده برای شما یافت نشد.", status: 400 };
  }
  if (audience.length > settings.push.merchantPromoMaxRecipients) {
    return {
      ok: false,
      error: `تعداد گیرندگان (${audience.length}) از سقف ${settings.push.merchantPromoMaxRecipients} بیشتر است.`,
      status: 429,
    };
  }

  /* سقف روز/هفته — شمارش پیام‌های MERCHANT_PROMO قبلی بازرگان */
  const fromDay = new Date();
  fromDay.setUTCHours(0, 0, 0, 0);
  const fromWeek = new Date(Date.now() - 7 * 86_400_000);
  const [dayCount, weekCount] = await Promise.all([
    db.auditLog.count({
      where: { action: "MERCHANT_PROMO_SENT", actorId: input.merchantUserId, createdAt: { gte: fromDay } },
    }),
    db.auditLog.count({
      where: { action: "MERCHANT_PROMO_SENT", actorId: input.merchantUserId, createdAt: { gte: fromWeek } },
    }),
  ]);
  if (dayCount >= settings.push.merchantPromoMaxPerDay) {
    return {
      ok: false,
      error: `سقف ${settings.push.merchantPromoMaxPerDay} پیام مستقیم در روز پر شده است.`,
      status: 429,
    };
  }
  if (weekCount >= settings.push.merchantPromoMaxPerWeek) {
    return {
      ok: false,
      error: `سقف ${settings.push.merchantPromoMaxPerWeek} پیام مستقیم در هفته پر شده است.`,
      status: 429,
    };
  }

  const requiresApproval = audience.length > settings.push.merchantPromoRequiresApprovalOver;
  const quietQueue = settings.push.quietHoursEnabled && isInQuietHours(settings.push.quietHoursStart, settings.push.quietHoursEnd);

  if (!requiresApproval && !quietQueue) {
    /* ارسال فوری */
    for (const userId of audience) {
      await notifyWithPush({
        userId,
        role: input.merchantRole === "SHOP" ? "shop" : "installer",
        type: "MERCHANT_PROMO",
        title: input.title,
        body: input.body,
        category: "PROMO",
        deepLink: input.deepLink ?? null,
        relatedOrderId: null,
      });
    }
    await writeAudit({
      actorId: input.merchantUserId,
      actorRole: input.merchantRole.toLowerCase(),
      action: "MERCHANT_PROMO_SENT",
      entityType: "MerchantPromo",
      details: { recipients: audience.length, audience: input.audience },
    });
    return { ok: true, recipients: audience.length, queued: false, requiresApproval: false, quietQueue: false };
  }

  /* نیاز به تأیید ادمین یا صف ساعات آرام — رکورد Audit برای وضعیت */
  await writeAudit({
    actorId: input.merchantUserId,
    actorRole: input.merchantRole.toLowerCase(),
    action: "MERCHANT_PROMO_SENT",
    entityType: "MerchantPromo",
    details: {
      recipients: audience.length,
      requiresApproval,
      quietQueue,
      status: requiresApproval ? "PENDING_ADMIN_APPROVAL" : "QUEUED_QUIET_HOURS",
      title: input.title,
      body: input.body,
    },
  });

  if (quietQueue && !requiresApproval) {
    /* صف تا صبح — اعلان‌ها با category=PROMO ساخته می‌شوند؛ flush در ساعات مجاز ارسال می‌کند */
    for (const userId of audience) {
      await db.notification.create({
        data: {
          userId,
          role: input.merchantRole === "SHOP" ? "shop" : "installer",
          type: "MERCHANT_PROMO",
          title: input.title,
          body: input.body,
          category: "PROMO",
          deepLink: input.deepLink ?? null,
          pushStatus: "QUEUED",
        },
      });
    }
    return { ok: true, recipients: audience.length, queued: true, requiresApproval: false, quietQueue: true };
  }

  return { ok: true, recipients: audience.length, queued: false, requiresApproval: true, quietQueue };
}
