#!/usr/bin/env node
/**
 * بیلد 031 — مادی‌سازی symlinkهای خروجی استندالون Next.js (Turbopack).
 *
 * چرا لازم است؟ توربوپک برای بسته‌های «external» سرور (از جمله @prisma/client)
 * در مسیرهای node_modules داخل خروجی استندالون میان‌برهای symlink می‌سازد (مثل
 * client-<hash> → ../../../node_modules/@prisma/client). ابزار بسته‌بندی
 * استقرار هنگام پیمایش، از طریق stat وارد هدف symlink می‌شود و چون realpath
 * هدف در مجموعهٔ «بازدیدشده‌ها» ثبت می‌شود، فایل‌های مسیر واقعی
 * node_modules/@prisma/client در بستهٔ نهایی نایستند → در سرور
 * «Cannot find module @prisma/client/runtime/library.js» و خطای ۵۰۰ در همهٔ
 * مسیرهای دیتابیس‌دار.
 *
 * راه‌حل: هر symlink داخل خروجی استندالون با یک کپی واقعی از محتوای هدفش
 * جایگزین می‌شود تا هم مسیر میان‌بر و هم مسیر واقعی، فایل واقعی داشته باشند.
 * این اسکریپت بخشی از `bun run build` است تا همهٔ بیلدهای آینده سالم بمانند.
 */

const fs = require("node:fs");
const path = require("node:path");

const STANDALONE = path.join(__dirname, "..", ".next", "standalone");

let replaced = 0;

function materialize(dir) {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) {
      const target = fs.realpathSync(abs);
      const stat = fs.statSync(target);
      fs.rmSync(abs, { force: true });
      if (stat.isDirectory()) {
        fs.cpSync(target, abs, { recursive: true });
      } else {
        fs.copyFileSync(target, abs);
      }
      replaced += 1;
      const rel = path.relative(STANDALONE, abs);
      console.log(`materialized symlink: ${rel} -> ${path.relative(path.dirname(abs), target)}`);
    } else if (entry.isDirectory()) {
      materialize(abs);
    }
  }
}

materialize(STANDALONE);
console.log(`done — ${replaced} symlink(s) materialized`);
