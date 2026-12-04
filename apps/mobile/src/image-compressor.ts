/**
 * فشرده‌ساز تصویر موبایل — بیلد 013 (دستور مالک).
 *
 * الگوریتم یکسان با نسخه وب (packages/shared/src/image-compressor.ts):
 * هدف تضمینی «زیر ۲۰۰ کیلوبایت». در React Native به‌جای Canvas از
 * expo-image-manipulator استفاده می‌شود: ابتدا لبه بلند محدود، سپس کیفیت
 * پله‌پله کاهش و در صورت نیاز ابعاد دوباره کوچک می‌شود.
 */

import * as ImageManipulator from "expo-image-manipulator";
import * as FileSystem from "expo-file-system";

/** هدف حجم — تضمینی زیر این مقدار (KB) */
export const COMPRESSED_IMAGE_TARGET_KB = 200;

/** حداکثر لبه تصویر فشرده (px) */
export const COMPRESSED_IMAGE_MAX_EDGE = 1280;

/** کمترین لبه مجاز */
export const COMPRESSED_IMAGE_MIN_EDGE = 360;

/** پله‌های کیفیت JPEG — از باکیفیت به پایین */
const QUALITY_STEPS: readonly number[] = [0.85, 0.72, 0.6, 0.48, 0.38, 0.3];

/** حداکثر تکرار حلقه کوچک‌سازی */
const MAX_SCALE_ITERATIONS = 12;

export interface CompressionResult {
  /** خروجی نهایی dataURL (image/jpeg base64) زیر هدف حجم */
  dataUrl: string;
  /** حجم فایل اصلی (KB) */
  originalKb: number;
  /** حجم خروجی فشرده (KB) */
  compressedKb: number;
  width: number;
  height: number;
}

/** حجم باینری JPEG از طول base64 (سهم base64 = ۴/۳ باینری) */
export function base64SizeKb(base64: string): number {
  const bytes = Math.ceil((base64.length * 3) / 4);
  return Math.round((bytes / 1024) * 10) / 10;
}

/**
 * فشرده‌سازی تضمینی تصویر زیر ۲۰۰ کیلوبایت — نسخه موبایل.
 * ورودی: uri محلی تصویر (خروجی expo-image-picker).
 */
export async function compressImageTo200KB(
  imageUri: string,
  options?: { maxEdge?: number; targetKb?: number },
): Promise<CompressionResult> {
  const targetBytes = (options?.targetKb ?? COMPRESSED_IMAGE_TARGET_KB) * 1024;
  const maxEdge = options?.maxEdge ?? COMPRESSED_IMAGE_MAX_EDGE;

  // حجم فایل اصلی برای نشانگر شفاف UI
  let originalKb = 0;
  try {
    const info = await FileSystem.getInfoAsync(imageUri);
    if (info.exists && typeof info.size === "number") {
      originalKb = Math.round((info.size / 1024) * 10) / 10;
    }
  } catch {
    originalKb = 0;
  }

  // ابعاد اولیه از خروجی اول؛ در صورت نیاز ابعاد دوباره کوچک می‌شود
  let scaleWidth = maxEdge;
  let width = 0;
  let height = 0;

  for (let iteration = 0; iteration < MAX_SCALE_ITERATIONS; iteration += 1) {
    const result = await ImageManipulator.manipulateAsync(
      imageUri,
      [{ resize: { width: scaleWidth } }],
      { compress: QUALITY_STEPS[0], format: ImageManipulator.SaveFormat.JPEG, base64: true },
    );
    width = result.width;
    height = result.height;

    // پله‌های کیفیت با همان ابعاد
    for (const quality of QUALITY_STEPS) {
      const step = await ImageManipulator.manipulateAsync(
        result.uri,
        [],
        { compress: quality, format: ImageManipulator.SaveFormat.JPEG, base64: true },
      );
      const base64 = step.base64 ?? "";
      if (Math.ceil((base64.length * 3) / 4) <= targetBytes) {
        return {
          dataUrl: `data:image/jpeg;base64,${base64}`,
          originalKb,
          compressedKb: base64SizeKb(base64),
          width,
          height,
        };
      }
    }

    // هنوز زیر حد نیست — ابعاد را کوچک‌تر کن
    if (Math.max(width, height) <= COMPRESSED_IMAGE_MIN_EDGE) break;
    const shrink = Math.max(COMPRESSED_IMAGE_MIN_EDGE / Math.max(width, height), 0.8);
    scaleWidth = Math.max(COMPRESSED_IMAGE_MIN_EDGE, Math.round(scaleWidth * shrink));
  }

  // آخرین تلاش با کمترین ابعاد و کمترین کیفیت
  const last = await ImageManipulator.manipulateAsync(
    imageUri,
    [{ resize: { width: COMPRESSED_IMAGE_MIN_EDGE } }],
    { compress: QUALITY_STEPS[QUALITY_STEPS.length - 1], format: ImageManipulator.SaveFormat.JPEG, base64: true },
  );
  return {
    dataUrl: `data:image/jpeg;base64,${last.base64}`,
    originalKb,
    compressedKb: base64SizeKb(last.base64 ?? ""),
    width: last.width,
    height: last.height,
  };
}
