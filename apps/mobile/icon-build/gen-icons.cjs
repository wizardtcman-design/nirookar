/**
 * تولید آیکون‌های اپ نیروکار از نشان برداری — بیلد 009.
 *
 * اجرا:  node icon-build/gen-icons.cjs   (از داخل apps/mobile)
 *
 * ⚠️ این نسخه «Node خالص» است و به هیچ وابستگی خارجی (مثل sharp) نیاز ندارد
 * تا در GitHub Actions از طریق اسکریپت postinstall (بعد از npm ci) قابل اجرا باشد.
 *
 * منبع طرح: assets/icon-src/square.svg (آیکون لانچر) و glyph.svg (adaptive/splash)
 * — هندسه و رنگ‌ها عیناً از همان فایل‌ها منعکس شده‌اند (تک‌منبع نشان برند).
 *
 * خروجی (۱۰۲۴×۱۰۲۴):
 *   assets/icon.png           — مربع کامل با گرادیان سرمه‌ای (لانچر؛ ماسک را لانچر می‌زند)
 *   assets/adaptive-icon.png  — فقط نشان روی زمینه شفاف (لایه foreground ادپتیو)
 *   assets/splash-icon.png    — فقط نشان روی زمینه شفاف (اسپلش)
 */

const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const SIZE = 1024; /* خروجی نهایی */
const SUB = 4; /* ابرنمونه‌برداری ۴×۴ برای لبه‌های نرم (ضدپله) */
const STEP = 64 / SIZE; /* هر پیکسل خروجی = چند واحد سیستم مختصات ۶۴ */

const ASSETS = path.join(__dirname, "..", "assets");

/* ─────────── پالت برند (از SVG منبع) ─────────── */
const NAVY_A = [24, 58, 91]; /* #183A5B */
const NAVY_B = [15, 42, 67]; /* #0F2A43 */
const NAVY_C = [10, 28, 46]; /* #0A1C2E */
const GLOW_TEAL = [20, 184, 166]; /* #14B8A6 */
const BOLT_A = [45, 212, 191]; /* #2DD4BF */
const BOLT_B = [13, 148, 136]; /* #0D9488 */
const SPARK = [245, 158, 11]; /* #F59E0B */
const WHITE = [255, 255, 255];

/* ─────────── هندسه (مختصات ۶۴ واحدی — مطابق SVG) ─────────── */

/* ستون‌های سفید مونوگرام N — کپسول عمودی (rect با rx کامل) */
const BAR_RADIUS = 3.75;
const BAR_Y0 = 17.75; /* 14 + 3.75 */
const BAR_Y1 = 46.25; /* 50 - 3.75 */
const BAR_X1 = 17.75; /* 14 + 3.75 */
const BAR_X2 = 46.25; /* 42.5 + 3.75 */

/* صاعقه — مسیر ماتریال M13 10V3L4 14h7v7l9-11h-7z (چندضلعی بسته) */
const BOLT_PATH = [
  [13, 10],
  [13, 3],
  [4, 14],
  [11, 14],
  [11, 21],
  [20, 10],
];

/* جرقه کهربایی — M53.5 6.5 L55 9.5 L58 11 L55 12.5 L53.5 15.5 L52 12.5 L49 11 L52 9.5 Z */
const SPARK_PATH = [
  [53.5, 6.5],
  [55, 9.5],
  [58, 11],
  [55, 12.5],
  [53.5, 15.5],
  [52, 12.5],
  [49, 11],
  [52, 9.5],
];

/* transform گروه صاعقه: translate(31.75 31) rotate(-33.1) scale(1.18 2.22) translate(-12 -12) */
const ANGLE = (-33.1 * Math.PI) / 180;
const COS = Math.cos(ANGLE);
const SIN = Math.sin(ANGLE);
function fwd(px, py) {
  const x = (px - 12) * 1.18;
  const y = (py - 12) * 2.22;
  return [x * COS - y * SIN + 31.75, x * SIN + y * COS + 31];
}
const BOLT_POLY = BOLT_PATH.map(([x, y]) => fwd(x, y));
/* گرادیان صاعقه (objectBoundingBox): از گوشه (4,3) تا (20,21) در فضای مسیر */
const BOLT_G0 = fwd(4, 3);
const BOLT_G1 = fwd(20, 21);
const BOLT_GDX = BOLT_G1[0] - BOLT_G0[0];
const BOLT_GDY = BOLT_G1[1] - BOLT_G0[1];
const BOLT_GLEN2 = BOLT_GDX * BOLT_GDX + BOLT_GDY * BOLT_GDY;

/* درخشش شعاعی — cx=0.5 cy=0.42 r=0.62 روی کادر ۶۴×۶۴ */
const GLOW_CX = 32;
const GLOW_CY = 26.88;
const GLOW_R = 39.68;
const GLOW_A0 = 0.22;

function lerp(a, b, t) {
  return a + (b - a) * t;
}
function mix(c1, c2, t) {
  return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
}
function clamp01(t) {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

/* رنگ زمینه — گرادیان مورب سه‌توقفه (بردار (0,0)→(64,64)) */
function bgAt(x, y) {
  const t = clamp01((x + y) / 128);
  return t < 0.55 ? mix(NAVY_A, NAVY_B, t / 0.55) : mix(NAVY_B, NAVY_C, (t - 0.55) / 0.45);
}

/* رنگ صاعقه — گرادیان دو رنگ در فضای مسیر */
function boltAt(x, y) {
  const t = clamp01(((x - BOLT_G0[0]) * BOLT_GDX + (y - BOLT_G0[1]) * BOLT_GDY) / BOLT_GLEN2);
  return mix(BOLT_A, BOLT_B, t);
}

function inCapsule(x, y, cx) {
  const cy = y < BAR_Y0 ? BAR_Y0 : y > BAR_Y1 ? BAR_Y1 : y;
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= BAR_RADIUS * BAR_RADIUS;
}

function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/* صحنه کامل آیکون لانچر — زمینه سرمه‌ای + درخشش + مونوگرام + صاعقه + جرقه */
function sceneIcon(x, y) {
  let c = bgAt(x, y);
  const d = Math.hypot(x - GLOW_CX, y - GLOW_CY);
  if (d < GLOW_R) {
    c = mix(c, GLOW_TEAL, GLOW_A0 * (1 - d / GLOW_R));
  }
  if (inCapsule(x, y, BAR_X1) || inCapsule(x, y, BAR_X2)) {
    c = WHITE;
  }
  if (inPoly(x, y, BOLT_POLY)) {
    c = boltAt(x, y);
  }
  if (inPoly(x, y, SPARK_PATH)) {
    c = SPARK;
  }
  return [c[0], c[1], c[2], 255];
}

/* صحنه نشان شفاف (adaptive foreground / اسپلش) — فقط نشان، بدون زمینه */
function sceneGlyph(x, y) {
  if (inPoly(x, y, SPARK_PATH)) return [SPARK[0], SPARK[1], SPARK[2], 255];
  if (inPoly(x, y, BOLT_POLY)) {
    const c = boltAt(x, y);
    return [c[0], c[1], c[2], 255];
  }
  if (inCapsule(x, y, BAR_X1) || inCapsule(x, y, BAR_X2)) {
    return [255, 255, 255, 255];
  }
  return [0, 0, 0, 0];
}

/* ─────────── انکودر PNG (Node خالص — فیلتر Sub + deflate) ─────────── */
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function render(scene, outFile) {
  /* رندر با ابرنمونه‌برداری + فیلتر Sub (تفاضل پیکسل چپ) در همان حلقه */
  const raw = Buffer.alloc(SIZE * (1 + SIZE * 4));
  let pos = 0;
  const inv = 1 / (SUB * SUB);
  const sample = 1 / SUB;
  let prev = [0, 0, 0, 0]; /* پیکسل خام چپ — در ابتدای هر ردیف صفر */
  for (let py = 0; py < SIZE; py++) {
    raw[pos++] = 1; /* نوع فیلتر ردیف: Sub */
    prev = [0, 0, 0, 0];
    for (let px = 0; px < SIZE; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < SUB; sy++) {
        const y = (py + sy * sample + sample / 2) * STEP;
        for (let sx = 0; sx < SUB; sx++) {
          const x = (px + sx * sample + sample / 2) * STEP;
          const c = scene(x, y);
          r += c[0];
          g += c[1];
          b += c[2];
          a += c[3];
        }
      }
      const cur = [Math.round(r * inv), Math.round(g * inv), Math.round(b * inv), Math.round(a * inv)];
      raw[pos++] = (cur[0] - prev[0]) & 255;
      raw[pos++] = (cur[1] - prev[1]) & 255;
      raw[pos++] = (cur[2] - prev[2]) & 255;
      raw[pos++] = (cur[3] - prev[3]) & 255;
      prev = cur;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(SIZE, 0);
  ihdr.writeUInt32BE(SIZE, 4);
  ihdr[8] = 8; /* عمق بیت */
  ihdr[9] = 6; /* RGBA */
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  fs.writeFileSync(path.join(ASSETS, outFile), png);
  console.log(`${outFile} — ${(png.length / 1024).toFixed(1)} KB`);
}

(async () => {
  fs.mkdirSync(ASSETS, { recursive: true });
  render(sceneIcon, "icon.png");
  render(sceneGlyph, "adaptive-icon.png");
  render(sceneGlyph, "splash-icon.png");
  console.log("icons generated (pure node, بدون وابستگی)");
})();
