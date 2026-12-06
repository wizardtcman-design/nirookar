import { db } from "@/lib/db";
import { isAppEventType, isTelemetryPlatform, type TelemetryEventInput } from "@shared/telemetry";
import { loadPlatformSettings } from "@/server/installer-view";

/**
 * زیرساخت Telemetry سرور — بیلد 021 (نسخه 0.1.11).
 *
 *  - ingestEvent: ثبت یک رویداد append-only + همگام‌سازی DeviceInstall + lastActiveAt کاربر.
 *  - ingestBatch: حداکثر ۵۰ رویداد (صف آفلاین موبایل).
 *  - rate limiter حافظه‌ای: حداکثر ۶۰ رویداد در دقیقه برای هر deviceId (دستور مالک بخش ۱.۲).
 *  - bootstrapTelemetryOnce: backfill تاریخی یک‌باره — اگر AppEvent/DeviceInstall خالی بودند
 *    و کاربران قبلاً وجود داشتند، برای هر کاربر یک APP_LAUNCH از createdAt ساخته می‌شود تا
 *    نمودار «روند ثبت‌نام» از روز اول داده داشته باشد (بخش ۷).
 *  - runRetentionCleanup: پاک‌سازی lazy ۲۴ ساعته — AppEventهای قدیمی‌تر از
 *    analytics.retentionDays حذف می‌شوند؛ DeviceInstall برای آمار بلندمدت نگه داشته می‌شود (بخش ۸).
 */

/* ─────────── Rate limiter حافظه‌ای per-device ─────────── */

const RATE_LIMIT_PER_MINUTE = 60;
const RATE_WINDOW_MS = 60_000;

const rateBuckets = new Map<string, { windowStart: number; count: number }>();

/** بررسی و شمارش سهمیه rate — true یعنی مجاز */
function consumeRateAllowance(deviceId: string): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(deviceId);
  if (!bucket || now - bucket.windowStart >= RATE_WINDOW_MS) {
    rateBuckets.set(deviceId, { windowStart: now, count: 1 });
    return true;
  }
  if (bucket.count >= RATE_LIMIT_PER_MINUTE) return false;
  bucket.count += 1;
  return true;
}

/** پاک‌سازی حافظه rate limiter — هر فراخوانی entries کهنه را دور می‌ریزد */
function sweepRateBuckets(): void {
  const now = Date.now();
  for (const [key, bucket] of rateBuckets) {
    if (now - bucket.windowStart >= RATE_WINDOW_MS * 2) rateBuckets.delete(key);
  }
}

/* ─────────── ورودی معتبر ─────────── */

export interface IngestResult {
  ok: boolean
  error?: string;
  installed?: boolean;
}

/** ثبت یک رویداد — همه اعتبارسنجی‌ها سمت سرور */
export async function ingestEvent(
  input: TelemetryEventInput,
  session?: { id: string; role: string } | null,
): Promise<IngestResult> {
  if (!isAppEventType(input.eventType)) {
    return { ok: false, error: "نوع رویداد نامعتبر است." };
  }
  const platform = isTelemetryPlatform(input.platform) ? input.platform : null;
  if (!platform) {
    return { ok: false, error: "پلتفرم نامعتبر است." };
  }

  const deviceId = input.deviceId ? String(input.deviceId).slice(0, 64) : null;
  if (deviceId && !consumeRateAllowance(deviceId)) {
    return { ok: false, error: "تعداد رویداد بیش از حد مجاز (۶۰ در دقیقه)." };
  }
  if (rateBuckets.size > 5_000) sweepRateBuckets();

  const metadata = sanitizeMetadata(input.metadata);
  const appVersion = input.appVersion ? String(input.appVersion).slice(0, 32) : null;
  const appBuild = input.appBuild ? String(input.appBuild).slice(0, 16) : null;
  const clientTime = parseClientTimestamp(input.clientTimestamp);

  await db.appEvent.create({
    data: {
      eventType: input.eventType,
      userId: session?.id ?? null,
      role: session?.role ?? null,
      sessionId: input.sessionId ? String(input.sessionId).slice(0, 64) : null,
      platform,
      appVersion,
      appBuild,
      deviceId,
      metadata: JSON.stringify(metadata),
      ...(clientTime ? { createdAt: clientTime } : {}),
    },
  });

  let installed = false;

  // همگام‌سازی DeviceInstall — با اولین رویداد هر دستگاه = نصب جدید
  // ایدمپوتنت در برابر مسابقهٔ هم‌زمانی: create تکراری با P2002 بی‌صدا رد می‌شود
  if (deviceId) {
    try {
      await db.deviceInstall.create({
        data: {
          deviceId,
          platform,
          appVersion,
          appBuild,
          userId: session?.id ?? null,
          ...(clientTime ? { firstSeenAt: clientTime, lastSeenAt: clientTime } : {}),
        },
      });
      installed = true;
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code === "P2002") {
        // دستگاه هم‌زمان توسط درخواست موازی ثبت شده — فقط به‌روزرسانی شود
        await db.deviceInstall
          .update({
            where: { deviceId },
            data: {
              lastSeenAt: new Date(),
              appVersion,
              appBuild,
              ...(session?.id ? { userId: session.id } : {}),
            },
          })
          .catch(() => undefined);
      } else {
        throw error;
      }
    }
  }

  // به‌روزرسانی lastActiveAt کاربر — برای ستون «آخرین فعالیت» مدیریت کاربران
  if (session?.id) {
    await db.user.update({ where: { id: session.id }, data: { lastActiveAt: new Date() } }).catch(() => undefined);
  }

  return { ok: true, installed };
}

/** ارسال گروهی موبایل — حداکثر ۵۰ رویداد */
export async function ingestBatch(
  events: TelemetryEventInput[],
  session?: { id: string; role: string } | null,
): Promise<{ accepted: number; rejected: number; newInstalls: number }> {
  const safeList = Array.isArray(events) ? events.slice(0, 50) : [];
  let accepted = 0;
  let rejected = 0;
  let newInstalls = 0;

  for (const item of safeList) {
    try {
      const result = await ingestEvent(item, session);
      if (result.ok) {
        accepted += 1;
        if (result.installed) newInstalls += 1;
      } else {
        rejected += 1;
      }
    } catch {
      rejected += 1;
    }
  }

  return { accepted, rejected, newInstalls };
}

/** پاک‌سازی metadata — فقط مقادیر JSON ساده و کوچک */
function sanitizeMetadata(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>).slice(0, 12)) {
    if (typeof value === "string") out[key.slice(0, 40)] = value.slice(0, 200);
    else if (typeof value === "number" || typeof value === "boolean") out[key.slice(0, 40)] = value;
  }
  return out;
}

function parseClientTimestamp(raw: unknown): Date | null {
  if (typeof raw !== "string" || !raw) return null;
  const date = new Date(raw);
  // فقط زمان‌های منطقی (نه آینده نه خیلی گذشته) پذیرفته می‌شوند — ضد دستکاری
  const now = Date.now();
  const diff = now - date.getTime();
  if (Number.isNaN(date.getTime())) return null;
  if (diff < -5 * 60_000 || diff > 365 * 24 * 3_600_000) return null;
  return date;
}

/* ─────────── Bootstrap تاریخی یک‌باره (بخش ۷) ─────────── */

const BOOTSTRAP_KEY = "singleton";
const BOOTSTRAP_FLAG = "telemetry_bootstrapped_021";

/**
 * backfill یک‌باره — فقط اگر جدول AppEvent خالی و DeviceInstall خالی باشد.
 * برای هر کاربر یک APP_LAUNCH با createdAt او ساخته می‌شود + DeviceInstall
 * مصنوعی با deviceId هش‌شده از شناسه کاربر (فقط برای شمارش تاریخی).
 * پرچم انجام در PlatformSettings.metadataJson ذخیره می‌شود تا یک‌بار اجرا شود.
 */
export async function bootstrapTelemetryOnce(): Promise<{ bootstrapped: boolean; created: number }> {
  const flagRow = await db.platformSettings.findUnique({ where: { id: BOOTSTRAP_KEY } });
  if (flagRow?.dataJson?.includes(BOOTSTRAP_FLAG)) {
    return { bootstrapped: false, created: 0 };
  }

  const [eventCount, installCount, users] = await Promise.all([
    db.appEvent.count(),
    db.deviceInstall.count(),
    db.user.findMany({ select: { id: true, createdAt: true, role: true }, orderBy: { createdAt: "asc" } }),
  ]);

  let created = 0;
  if (eventCount === 0 && installCount === 0 && users.length > 0) {
    const rows = users.map((user) => {
      // deviceId تاریخی از hash شناسه کاربر — فقط برای شمارش، معرف دستگاه واقعی نیست
      const syntheticDeviceId = `legacy-${user.id.slice(-16)}`;
      return {
        eventType: "APP_LAUNCH",
        userId: user.id,
        role: user.role.toUpperCase(),
        platform: "WEB",
        appVersion: null,
        appBuild: null,
        deviceId: syntheticDeviceId,
        metadata: JSON.stringify({ backfill: true }),
        createdAt: user.createdAt,
      };
    });
    // ثبت دسته‌ای — chunk برای جلوگیری از limit پارامتر SQLite
    for (let i = 0; i < rows.length; i += 80) {
      await db.appEvent.createMany({ data: rows.slice(i, i + 80) });
    }
    const installs = users.map((user) => ({
      deviceId: `legacy-${user.id.slice(-16)}`,
      platform: "WEB",
      firstSeenAt: user.createdAt,
      lastSeenAt: user.createdAt,
      userId: user.id,
    }));
    for (let i = 0; i < installs.length; i += 80) {
      await db.deviceInstall.createMany({ data: installs.slice(i, i + 80) });
    }
    created = users.length;
  }

  // ثبت پرچم در تنظیمات — بدون تغییر بقیه فیلدها
  const settings = await loadPlatformSettings();
  const flagged = { ...(flagRow?.dataJson ? JSON.parse(flagRow.dataJson) : settings), [BOOTSTRAP_FLAG]: true };
  await db.platformSettings.upsert({
    where: { id: BOOTSTRAP_KEY },
    update: { dataJson: JSON.stringify(flagged) },
    create: { id: BOOTSTRAP_KEY, dataJson: JSON.stringify(flagged) },
  });

  return { bootstrapped: true, created };
}

/* ─────────── پاک‌سازی نگهداری (بخش ۸) ─────────── */

const CLEANUP_STATE_KEY = "telemetry_last_cleanup_at";

/** آخرین زمان پاک‌سازی — از فایل وضعیت حافظه‌ای (فرآیند سرور) */
let lastCleanupAt = 0;

/**
 * پاک‌سازی lazy — حداکثر هر ۲۴ ساعت یک‌بار فراخوانی می‌شود (از endpointهای ادمین).
 * AppEventهای قدیمی‌تر از analytics.retentionDays حذف می‌شوند؛ DeviceInstall می‌ماند.
 */
export async function runRetentionCleanupIfDue(): Promise<{ cleaned: boolean; deletedCount: number }> {
  const now = Date.now();
  if (now - lastCleanupAt < 24 * 3_600_000) {
    return { cleaned: false, deletedCount: 0 };
  }
  lastCleanupAt = now;

  const settings = await loadPlatformSettings();
  const cutoff = new Date(now - settings.analytics.retentionDays * 24 * 3_600_000);
  const result = await db.appEvent.deleteMany({ where: { createdAt: { lt: cutoff } } });

  // ثبت زمان آخرین پاک‌سازی در تنظیمات — برای نمایش در پنل ادمین
  const flagRow = await db.platformSettings.findUnique({ where: { id: BOOTSTRAP_KEY } });
  if (flagRow) {
    const data = JSON.parse(flagRow.dataJson) as Record<string, unknown>;
    data[CLEANUP_STATE_KEY] = new Date().toISOString();
    await db.platformSettings.update({ where: { id: BOOTSTRAP_KEY }, data: { dataJson: JSON.stringify(data) } });
  }

  return { cleaned: true, deletedCount: result.count };
}
