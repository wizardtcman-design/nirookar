/**
 * تولید آیکون‌های اپ نیروکار از منبع برداری — بیلد 009.
 * اجرا:  node icon-build/gen-icons.cjs   (از داخل apps/mobile؛ به sharp نیاز دارد)
 * منبع:  assets/icon-src/square.svg  → assets/icon.png          (۱۰۲۴×۱۰۲۴ مربع کامل — لانچر خودش ماسک می‌زند)
 *        assets/icon-src/glyph.svg   → assets/adaptive-icon.png (۱۰۲۴×۱۰۲۴ زمینه شفاف — ناحیه امن)
 *                                    → assets/splash-icon.png   (۱۰۲۴×۱۰۲۴ زمینه شفاف — اسپلش)
 * این اسکریپت هم محلی و هم در CI (قبل از expo prebuild) اجرا می‌شود.
 */
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const ASSETS = path.join(__dirname, "..", "assets");
const SRC = path.join(ASSETS, "icon-src");
const SIZE = 1024;

const JOBS = [
  { src: "square.svg", out: "icon.png" },
  { src: "glyph.svg", out: "adaptive-icon.png" },
  { src: "glyph.svg", out: "splash-icon.png" },
];

(async () => {
  fs.mkdirSync(ASSETS, { recursive: true });
  for (const job of JOBS) {
    const svg = fs.readFileSync(path.join(SRC, job.src), "utf8");
    await sharp(Buffer.from(svg), { density: Math.round(72 * (SIZE / 64)) })
      .resize(SIZE, SIZE)
      .png({ compressionLevel: 9 })
      .toFile(path.join(ASSETS, job.out));
    const kb = (fs.statSync(path.join(ASSETS, job.out)).size / 1024).toFixed(1);
    console.log(`${job.out} — ${kb} KB`);
  }
  console.log("icons generated");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
