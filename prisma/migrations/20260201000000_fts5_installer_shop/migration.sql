-- بیلد ۰۱۹ — جستجوی هوشمند FTS5 (دستور مالک، بخش ۱.۱)
--
-- دو جدول مجازی SQLite Full-Text Search برای جستجوی یکپارچه نصاب‌ها و
-- فروشگاه‌ها. Prisma مدل native برای FTS5 ندارد؛ این جدول‌ها فقط با raw SQL
-- مدیریت می‌شوند ($executeRawUnsafe) و در prisma/schema.prisma مدل ندارند.
--
-- نکته عملیاتی: پروژه با «db push» مدیریت می‌شود (بدون migrations رسمی)؛
-- همین DDL به‌صورت idempotent (IF NOT EXISTS) در راه‌اندازی سرور توسط
-- ensureFtsTables() (packages/shared/src/search-indexer.ts) اجرا می‌شود تا
-- پس از هر db:push یا ساخت دیتابیس جدید، جدول‌ها خودکار موجود باشند.
--
-- نرمال‌سازی متن فارسی (packages/shared/src/persian-normalize.ts) پیش از درج
-- و پیش از MATCH اعمال می‌شود؛ tokenizer زیر فقط لایه دوم است.

CREATE VIRTUAL TABLE IF NOT EXISTS installer_search USING fts5(
  installerId UNINDEXED,
  name,
  tradeTitles,
  bio,
  affiliatedShopName,
  tokenize = 'unicode61 remove_diacritics 2'
);

CREATE VIRTUAL TABLE IF NOT EXISTS shop_search USING fts5(
  shopId UNINDEXED,
  name,
  categoryTitle,
  description,
  tokenize = 'unicode61 remove_diacritics 2'
);
