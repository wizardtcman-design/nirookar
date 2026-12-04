#!/bin/sh
# ──────────────────────────────────────────────────────────────────────
# ورودی تصویر Docker نیروکار — بیلد 014
#
# مسئولیت: آماده‌سازی دیتابیس SQLite روی Volume پایدار و اجرای سرور.
#   ۱) اگر فایل دیتابیس (DATABASE_URL) وجود نداشت، با prisma db push
#      ساخته و Seed اولیه اجرا می‌شود (Seed در اولین درخواست هم خودکار
#      اجرا می‌شود — ensureSeed).
#   ۲) سرور Next.js standalone روی PORT (پیش‌فرض 3000) اجرا می‌شود.
# ──────────────────────────────────────────────────────────────────────
set -e

DB_FILE="${DATABASE_URL#file:}"

echo "▶ نیروکار — راه‌اندازی Production"
echo "   DATABASE_URL = ${DATABASE_URL}"

# اطمینان از وجود پوشه دیتابیس روی Volume
DB_DIR="$(dirname "$DB_FILE")"
if [ "$DB_DIR" != "." ] && [ "$DB_DIR" != "/" ]; then
  mkdir -p "$DB_DIR" 2>/dev/null || true
fi

# ساخت اسکیمای دیتابیس (اگر دیتابیس تازه است) — idempotent است
if [ ! -f "$DB_FILE" ]; then
  echo "▶ دیتابیس تازه است — اجرای prisma db push"
  ./node_modules/prisma/build/index.js db push --skip-generate || npx prisma db push --skip-generate
fi

echo "▶ اجرای سرور Next.js روی پورت ${PORT}"
exec node server.js
