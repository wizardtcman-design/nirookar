/** مقایسه سه کاندید طراحی نشان نیروکار — محلی */
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const OUT = __dirname;

function defs() {
  return `
  <defs>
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

const bg = `<rect width="64" height="64" rx="16" fill="url(#nkBg)"/>
<rect width="64" height="64" rx="16" fill="url(#nkGlow)"/>`;

const bars = `
  <rect x="14" y="14" width="7.5" height="36" rx="3.75" fill="#FFFFFF"/>
  <rect x="42.5" y="14" width="7.5" height="36" rx="3.75" fill="#FFFFFF"/>`;

/* صاعقه ماتریال — M13 10V3L4 14h7v7l9-11h-7z */
const boltPath = "M13 10V3L4 14h7v7l9-11h-7z";

/* کاندید A: مورب (صاعقه = خط مورب N) */
const candA = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${defs()}${bg}${bars}
<g transform="translate(31.75 31) rotate(-33.1) scale(1.05 2.22) translate(-12 -12)">
  <path d="${boltPath}" fill="url(#nkBolt)"/>
</g>
<path d="M53.5 6.5 L55 9.5 L58 11 L55 12.5 L53.5 15.5 L52 12.5 L49 11 L52 9.5 Z" fill="#F59E0B"/>
</svg>`;

/* کاندید B: صاعقه عمودی وسط شکاف دو ستون */
const candB = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${defs()}${bg}${bars}
<g transform="translate(32 32) rotate(-6) scale(0.78 2.22) translate(-12 -12)">
  <path d="${boltPath}" fill="url(#nkBolt)"/>
</g>
<path d="M53.5 6.5 L55 9.5 L58 11 L55 12.5 L53.5 15.5 L52 12.5 L49 11 L52 9.5 Z" fill="#F59E0B"/>
</svg>`;

/* کاندید C: صاعقه تنهای بزرگ با سایه عمقی + ستون‌های کوتاه‌تر پایین */
const candC = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${defs()}${bg}
<g transform="translate(33.5 33.5) rotate(-8) scale(1.02 2.44) translate(-12 -12)">
  <path d="${boltPath}" fill="#08302E" opacity="0.55"/>
</g>
<g transform="translate(31.5 31) rotate(-8) scale(1.02 2.44) translate(-12 -12)">
  <path d="${boltPath}" fill="url(#nkBolt)"/>
</g>
<path d="M53.5 6.5 L55 9.5 L58 11 L55 12.5 L53.5 15.5 L52 12.5 L49 11 L52 9.5 Z" fill="#F59E0B"/>
</svg>`;

(async () => {
  const names = ["cand-a", "cand-b", "cand-c"];
  const svgs = [candA, candB, candC];
  for (let i = 0; i < 3; i++) {
    await sharp(Buffer.from(svgs[i]), { density: 72 * 4 })
      .png({ compressionLevel: 9 })
      .toFile(path.join(OUT, names[i] + ".png"));
  }
  console.log("rendered");
})();
