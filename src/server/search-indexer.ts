import { db } from "@/lib/db";
import {
  ensureFtsTables,
  rebuildSearchIndexes,
  refreshSearchRowForUser,
  refreshCustomerPostRow,
  type RebuildSearchIndexesResult,
} from "@shared/search-indexer";
import { loadPlatformSettings } from "./installer-view";

/**
 * لایه سرور جستجوی FTS5 — بیلد 019.
 *
 * هسته منطق در packages/shared/src/search-indexer.ts است (مشترک وب/موبایل)؛
 * این ماژول فقط executor کلاینت Prisma وب را به آن می‌دهد و زمان آخرین
 * بازسازی را در تنظیمات پویا ثبت می‌کند (صفر هاردکد — همه اعداد از تنظیمات).
 */

/** تضمین وجود جدول‌های مجازی FTS5 — امن برای اجرای مکرر (IF NOT EXISTS) */
export async function ensureSearchTablesReady(): Promise<void> {
  await ensureFtsTables(db);
}

/** بازسازی کامل ایندکس‌ها + ثبت زمان بازسازی در تنظیمات پویا */
export async function rebuildSearchIndexesForWeb(): Promise<RebuildSearchIndexesResult & { rebuiltAt: string }> {
  const result = await rebuildSearchIndexes(db);
  const rebuiltAt = new Date().toISOString();

  // ثبت زمان آخرین بازسازی در تنظیمات — بدون بازنویسی بقیه فیلدها
  const settings = await loadPlatformSettings();
  await db.platformSettings.upsert({
    where: { id: "singleton" },
    update: {
      dataJson: JSON.stringify({ ...settings, search: { ...settings.search, lastIndexRebuildAt: rebuiltAt } }),
    },
    create: {
      id: "singleton",
      dataJson: JSON.stringify({ ...settings, search: { ...settings.search, lastIndexRebuildAt: rebuiltAt } }),
    },
  });

  return { ...result, rebuiltAt };
}

/**
 * تازه‌سازی ردیف جستجوی یک کاربر — پس از هر تغییر پروفایل نصاب/فروشگاه
 * (PATCH /api/installer/me، PATCH /api/shop/me و ثبت‌نام) صدا زده می‌شود.
 * خطا هرگز جریان اصلی را نمی‌شکند؛ فقط لاگ سرور (سازگاری با db قدیمی).
 */
export async function refreshSearchRowSafely(userId: string): Promise<void> {
  try {
    await refreshSearchRowForUser(db, userId);
  } catch (error) {
    console.error("[search-indexer] refresh failed:", error);
  }
}

/**
 * تازه‌سازی ردیف FTS یک آگهی مشتری — بیلد 020 — پس از CREATE/UPDATE/DELETE/
 * تغییر status در endpointهای /api/customer-posts صدا زده می‌شود.
 * خطا هرگز جریان اصلی را نمی‌شکند؛ فقط لاگ سرور.
 */
export async function refreshCustomerPostRowSafely(postId: string): Promise<void> {
  try {
    await refreshCustomerPostRow(db, postId);
  } catch (error) {
    console.error("[search-indexer] post refresh failed:", error);
  }
}

/* ─────────── لاگ جستجو و آمار ادمین ─────────── */

export type SearchLogRole = "CUSTOMER" | "SHOP" | "INSTALLER" | "ADMIN" | "GUEST";

/** ثبت یک جستجو در SearchLog — بدون شکستن پاسخ جستجو */
export async function logSearchQuery(input: {
  userId: string | null;
  role: SearchLogRole | null;
  query: string;
  type: string;
  resultCount: number;
}): Promise<void> {
  try {
    await db.searchLog.create({
      data: {
        userId: input.userId,
        role: input.role,
        query: input.query.slice(0, 200),
        type: input.type,
        resultCount: input.resultCount,
      },
    });
    // پاک‌سازی خودکار رکوردهای قدیمی‌تر از logRetentionDays (پیش‌فرض ۹۰)
    const settings = await loadPlatformSettings();
    const retentionDays = settings.search.logRetentionDays;
    const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
    await db.searchLog.deleteMany({ where: { createdAt: { lt: cutoff } } });
  } catch (error) {
    console.error("[search-indexer] log failed:", error);
  }
}

export interface SearchStatsResult {
  /** تعداد کل جستجوهای ۲۴ ساعت گذشته */
  last24hCount: number;
  /** ۵ عبارت پرجستجو ۲۴ ساعت گذشته */
  topQueries: { query: string; count: number }[];
  /** تعداد کل رکوردهای لاگ فعلی */
  totalLogs: number;
}

/** آمار جستجوی ادمین — دو کارت جدید داشبورد (دستور مالک، بخش ۷) */
export async function getSearchStatsForAdmin(): Promise<SearchStatsResult> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const last24hCount = await db.searchLog.count({ where: { createdAt: { gte: since } } });
  const totalLogs = await db.searchLog.count();

  const grouped = await db.searchLog.groupBy({
    by: ["query"],
    where: { createdAt: { gte: since } },
    _count: { query: true },
    orderBy: { _count: { query: "desc" } },
    take: 5,
  });

  return {
    last24hCount,
    totalLogs,
    topQueries: grouped.map((row) => ({ query: row.query, count: row._count.query })),
  };
}

/**
 * تازه‌سازی ردیف FTS یک محصول — بیلد 022 — پس از CREATE/UPDATE/DELETE-soft/
 * toggle در endpointهای /api/shop/products صدا زده می‌شود.
 * خطا هرگز جریان اصلی را نمی‌شکند؛ فقط لاگ سرور.
 */
export async function refreshProductRowSafely(productId: string): Promise<void> {
  try {
    const { refreshProductRow } = await import("@shared/search-indexer");
    await refreshProductRow(db, productId);
  } catch (error) {
    console.error("[search-indexer] product refresh failed:", error);
  }
}
