// حذف جدول‌های مجازی FTS5 پیش از هر `prisma db push` — ابزار پایدار پروژه.
//
// چرا لازم است؟ موتور schema پریسما جدول‌های مجازی FTS5 و shadow-tableهای آن‌ها
// (مثل shop_search_config) را در sqlite_master نمی‌شناسد و در مرحله تطبیق
// DropTable روی آن‌ها خطا می‌دهد. ایندکس‌های FTS5 (installer_search / shop_search /
// customer_post_search) کاملاً بازتولیدشدنی‌اند — سرور در راه‌اندازی و endpoint
// بازسازی ادمین آن‌ها را از نو می‌سازد (ensureFtsTables / rebuildSearchIndexes).
// پس حذف امنِ آن‌ها پیش از push هیچ داده‌ای از دست نمی‌دهد.
const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();

async function main() {
  const tables = await db.$queryRawUnsafe(
    "SELECT name FROM sqlite_master WHERE type='table' AND (name LIKE '%_search' OR name LIKE 'installer_search_%' OR name LIKE 'shop_search_%' OR name LIKE 'customer_post_search_%')",
  );
  for (const t of tables) {
    try {
      await db.$executeRawUnsafe(`DROP TABLE IF EXISTS "${t.name}"`);
    } catch {
      // جدول shadow نامنظم — نادیده گرفته می‌شود؛ بازسازی کامل جای آن را پر می‌کند
    }
  }
  console.log(`[drop-fts-tables] cleared ${tables.length} FTS5 table(s)`);
  await db.$disconnect();
}

main();
