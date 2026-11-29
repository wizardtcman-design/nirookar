/**
 * ابزار محلی تولید آیکون‌های اپ نیروکار از نشان برداری (SVG) — اجرا: node apps/mobile/icon-build/gen.cjs
 * خروجی: assets/icon.png (۱۰۲۴ مربع کامل)، assets/adaptive-icon.png (زمینه شفاف + حاشیه امن)، assets/splash-icon.png
 * این اسکریپت فقط محلی است؛ در CI همان PNGها از فایل‌های .b64 بازسازی می‌شوند.
 */
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const ASSETS = path.join(__dirname, "..", "assets");

function defs() {
  return `<defs>
    <linearGradient id="nkBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#183A5B"/>
      <stop offset="0.55" stop-color="#0F2A43"/>
      <stop offset="1" stop-color="#0A1C2E"/>
    </linearGradient>
    <linearGradient id="nkBolt" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#2DD4BF"/>
      <stop offset="1" stop-color="#0D9488"/>
    </linearGradient>
    <radialGradient id="nkGlow" cx="0.5" cy="0.42" r="0.62">
      <stop offset="0" stop-color="#14B8A6" stop-opacity="0.22"/>
      <stop offset="1" stop-color="#14B8A6" stop-opacity="0"/>
    </radialGradient>
  </defs>`;
}

const bars = `
  <rect x="14" y="14" width="7.5" height="36" rx="3.75" fill="#FFFFFF"/>
  <rect x="42.5" y="14" width="7.5" height="36" rx="3.75" fill="#FFFFFF"/>
  <g transform="translate(31.75 31) rotate(-33.1) scale(1.18 2.22) translate(-12 -12)">
    <path d="M13 10V3L4 14h7v7l9-11h-7z" fill="url(#nkBolt)"/>
  </g>
  <path d="M53.5 6.5 L55 9.5 L58 11 L55 12.5 L53.5 15.5 L52 12.5 L49 11 L52 9.5 Z" fill="#F59E0B"/>`;

/** مربع کامل — آیکون لانچر (لانچر خودش ماسک می‌زند؛ گوشه گرد نباید داشته باشد) */
const square = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${defs()}
  <rect width="64" height="64" fill="url(#nkBg)"/>
  <rect width="64" height="64" fill="url(#nkGlow)"/>${bars}
</svg>`;

/** نسخه گرد — نشان وب و مرجع برند */
const rounded = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${defs()}
  <rect width="64" height="64" rx="16" fill="url(#nkBg)"/>
  <rect width="64" height="64" rx="16" fill="url(#nkGlow)"/>${bars}
</svg>`;

/** زمینه شفاف — adaptive foreground و اسپلش (نشان در ناحیه امن مرکزی ~۵۶٪) */
const transparent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${defs()}${bars}
</svg>`;

async function render(svg, out, size) {
  await sharp(Buffer.from(svg), { density: Math.round(72 * (size / 64)) })
    .png({ compressionLevel: 9 })
    .toFile(out);
  const kb = (fs.statSync(out).size / 1024).toFixed(1);
  console.log(`${path.basename(out)} — ${kb} KB`);
}

(async () => {
  fs.mkdirSync(ASSETS, { recursive: true });
  await render(square, path.join(ASSETS, "icon.png"), 1024);
  await render(transparent, path.join(ASSETS, "adaptive-icon.png"), 1024);
  await render(transparent, path.join(ASSETS, "splash-icon.png"), 1024);
  await render(rounded, path.join(ASSETS, "icon-rounded.png"), 512);
  fs.writeFileSync(path.join(ASSETS, "icon.svg"), rounded.replace(/ {2}/g, "") + "\n");
  console.log("done");
})();
