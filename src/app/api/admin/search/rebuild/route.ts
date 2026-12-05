import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";
import { rebuildSearchIndexesForWeb } from "@/server/search-indexer";

/**
 * POST /api/admin/search/rebuild — بازسازی کامل ایندکس جستجوی FTS5 — بیلد ۰۱۹.
 *
 * فقط ادمین با مجوز settings.manage. همه رکوردهای installer_search و
 * shop_search پاک و از پرونده‌های ACTIVE دوباره درج می‌شوند؛ زمان بازسازی در
 * settings.search.lastIndexRebuildAt ثبت می‌شود تا در پنل ادمین نمایش داده شود.
 * هر اجرا در Audit Log ثبت می‌شود.
 */
export async function POST() {
  await ensureSeed();
  const guard = await requireAdmin("settings.manage");
  if (!guard.ok) return guard.response;

  const result = await rebuildSearchIndexesForWeb();

  await writeAudit({
    actorId: guard.user.id,
    actorName: guard.user.displayName,
    actorRole: guard.user.role,
    action: "SEARCH_INDEX_REBUILT",
    entityType: "SearchIndex",
    entityId: "fts5",
    details: { installers: result.installers, shops: result.shops, rebuiltAt: result.rebuiltAt },
  });

  // ردیف تنظیمات پس از بازسازی — برای نمایش «آخرین بازسازی» و شمارنده‌ها در UI
  const settingsRow = await db.platformSettings.findUnique({ where: { id: "singleton" } });

  return NextResponse.json({
    ok: true,
    installers: result.installers,
    shops: result.shops,
    posts: result.posts,
    rebuiltAt: result.rebuiltAt,
    lastIndexRebuildAt:
      (settingsRow ? (JSON.parse(settingsRow.dataJson) as { search?: { lastIndexRebuildAt?: string | null } }) : null)
        ?.search?.lastIndexRebuildAt ?? result.rebuiltAt,
    message: `ایندکس جستجو با موفقیت بازسازی شد — ${result.installers} نصاب، ${result.shops} فروشگاه و ${result.posts} آگهی فعال`,
  });
}
