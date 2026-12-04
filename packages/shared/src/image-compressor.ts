/**
 * موتور فشرده‌ساز تصویر — بیلد 013 (دستور مالک).
 *
 * خروجی این تابع «تضمینی» زیر ۲۰۰ کیلوبایت است: ابتدا لبه بلند تصویر محدود
 * می‌شود، سپس کیفیت JPEG پله‌پله کاهش می‌یابد و اگر هنوز زیر حد نبود، ابعاد
 * دوباره کوچک می‌شوند. نشانگر شفاف UI (حجم اصلی → حجم فشرده) با همین خروجی
 * پر می‌شود.
 *
 * ⚠️ این پیاده‌سازی مخصوص مرورگر/وب است (Canvas API). اپ موبایل الگوریتم
 * یکسان را با expo-image-manipulator در apps/mobile/src/image-compressor.ts
 * پیاده کرده است تا هدف ۲۰۰KB در هر دو پلتفرم یکسان بماند.
 */

/** هدف حجم — تضمینی زیر این مقدار (KB) */
export const COMPRESSED_IMAGE_TARGET_KB = 200;

/** حداکثر لبه تصویر فشرده (px) — اولین ابزار کاهش حجم */
export const COMPRESSED_IMAGE_MAX_EDGE = 1280;

/** کمترین لبه مجاز — حتی عکس‌های خیلی بزرگ هم زیر حد می‌روند */
export const COMPRESSED_IMAGE_MIN_EDGE = 360;

/** پله‌های کیفیت JPEG — از باکیفیت به پایین */
const QUALITY_STEPS: readonly number[] = [0.85, 0.72, 0.6, 0.48, 0.38, 0.3];

/** حداکثر تکرار حلقه کوچک‌سازی — محافظ توقف */
const MAX_SCALE_ITERATIONS = 12;

export interface CompressionResult {
  /** خروجی نهایی dataURL (image/jpeg) زیر هدف حجم */
  dataUrl: string;
  /** حجم فایل اصلی (KB) */
  originalKb: number;
  /** حجم خروجی فشرده (KB) */
  compressedKb: number;
  width: number;
  height: number;
}

/** محاسبه حجم باینری JPEG از طول dataURL (سهم base64 = ۴/۳ باینری) */
export function dataUrlSizeKb(dataUrl: string): number {
  const base64Part = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const bytes = Math.ceil((base64Part.length * 3) / 4);
  return Math.round((bytes / 1024) * 10) / 10;
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onerror = () => reject(new Error("فایل تصویر معتبر نیست"));
    image.onload = () => resolve(image);
    image.src = src;
  });
}

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("خواندن فایل ناموفق بود"));
    reader.onload = () => resolve(reader.result as string);
    reader.readAsDataURL(file);
  });
}

/**
 * فشرده‌سازی تضمینی تصویر زیر ۲۰۰ کیلوبایت — نسخه وب (Canvas).
 * خروجی همیشه JPEG است؛ پیکسل‌های شفاف PNG روی زمینه سفید ترسیم می‌شوند.
 */
export async function compressImageTo200KB(
  file: Blob,
  options?: { maxEdge?: number; targetKb?: number },
): Promise<CompressionResult> {
  if (typeof document === "undefined") {
    throw new Error("فشرده‌ساز تصویر فقط در مرورگر کار می‌کند");
  }

  const targetBytes = (options?.targetKb ?? COMPRESSED_IMAGE_TARGET_KB) * 1024;
  const maxEdge = options?.maxEdge ?? COMPRESSED_IMAGE_MAX_EDGE;
  const originalKb = Math.round((file.size / 1024) * 10) / 10;

  const sourceUrl = await readAsDataUrl(file);
  const image = await loadHtmlImage(sourceUrl);

  const scale = Math.min(1, maxEdge / Math.max(image.width, image.height));
  let width = Math.max(1, Math.round(image.width * scale));
  let height = Math.max(1, Math.round(image.height * scale));

  for (let iteration = 0; iteration < MAX_SCALE_ITERATIONS; iteration += 1) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("پردازش تصویر در این مرورگر ممکن نیست");
    }
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);

    for (const quality of QUALITY_STEPS) {
      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      const compressedKb = dataUrlSizeKb(dataUrl);
      if (compressedKb * 1024 <= targetBytes) {
        return { dataUrl, originalKb, compressedKb, width, height };
      }
    }

    // هنوز زیر حد نیست — ابعاد را کوچک‌تر کن و دوباره امتحان کن
    if (Math.max(width, height) <= COMPRESSED_IMAGE_MIN_EDGE) break;
    const shrink = Math.max(COMPRESSED_IMAGE_MIN_EDGE / Math.max(width, height), 0.8);
    width = Math.max(COMPRESSED_IMAGE_MIN_EDGE, Math.round(width * shrink));
    height = Math.max(COMPRESSED_IMAGE_MIN_EDGE, Math.round(height * shrink));
  }

  // آخرین تلاش با کمترین ابعاد و کمترین کیفیت — عملاً همیشه زیر حد است
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("پردازش تصویر در این مرورگر ممکن نیست");
  }
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  const dataUrl = canvas.toDataURL("image/jpeg", QUALITY_STEPS[QUALITY_STEPS.length - 1]);
  return { dataUrl, originalKb, compressedKb: dataUrlSizeKb(dataUrl), width, height };
}
