import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireShopSession, shopActiveGuard, saveProductPhotoFile } from "@/server/shop-products";

/**
 * POST /api/shop/products/photo — آپلود عکس محصول (بیلد 022، بخش ۳.۲).
 *
 * دو حالت پذیرش:
 * - multipart/form-data با فیلد file (وب)
 * - JSON { dataUrl } با data:image/...؛base64 (خروجی فشرده‌ساز مشترک ۲۰۰KB)
 *
 * سقف حجم: settings.product.maxPhotoSizeKb (پیش‌فرض ۲۰۰ کیلوبایت) — پس از
 * رمزگشایی base64 اندازه واقعی چک می‌شود؛ کلاینت باید compressImageTo200KB
 * را اجرا کند و اگر عکس بزرگ‌تر رسید، سرور رد می‌کند (پیام صادقانه).
 * Rate limit: حداکثر ۲۰ آپلود در دقیقه به‌ازای هر فروشگاه (دستور مالک بخش ۱۲).
 */

/** Rate limit درون‌حافظه — پنجره ۶۰ ثانیه */
const RATE_WINDOW_MS = 60_000;
/** سقف آپلود در پنجره — طبق دستور مالک بخش ۱۲ (۲۰ در دقیقه) */
const RATE_LIMIT_UPLOADS = 20;

const uploadBuckets = new Map<string, number[]>();

function rateLimitUpload(shopId: string): boolean {
  const now = Date.now();
  const bucket = (uploadBuckets.get(shopId) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (bucket.length >= RATE_LIMIT_UPLOADS) {
    uploadBuckets.set(shopId, bucket);
    return false;
  }
  bucket.push(now);
  uploadBuckets.set(shopId, bucket);
  return true;
}

/** حجم واقعی بایت‌های dataURL پس از رمزگشایی base64 */
function dataUrlByteLength(dataUrl: string): number {
  const base64 = dataUrl.split(",")[1] ?? "";
  return Math.floor((base64.length * 3) / 4);
}

function extensionFor(mime: string): string {
  if (mime.includes("webp")) return "webp";
  if (mime.includes("png")) return "png";
  return "jpg";
}

export async function POST(request: Request) {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, profile, settings } = guard;
  const activeGuard = shopActiveGuard(profile);
  if (activeGuard) return activeGuard;

  if (!rateLimitUpload(session.id)) {
    return NextResponse.json(
      { ok: false, error: "تعداد آپلود در این دقیقه بیش از حد مجاز است — کمی بعد دوباره تلاش کنید." },
      { status: 429 },
    );
  }

  const maxBytes = settings.product.maxPhotoSizeKb * 1024;
  const contentType = request.headers.get("content-type") ?? "";

  let bytes: Uint8Array;
  let mime = "image/jpeg";

  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ ok: false, error: "فایل عکس یافت نشد." }, { status: 400 });
    }
    if (!file.type.startsWith("image/")) {
      return NextResponse.json({ ok: false, error: "فقط فایل تصویری مجاز است." }, { status: 400 });
    }
    if (file.size > maxBytes) {
      return NextResponse.json(
        {
          ok: false,
          error: `عکس باید زیر ${settings.product.maxPhotoSizeKb.toLocaleString("fa-IR")} کیلوبایت باشد — از فشرده‌ساز استفاده کنید.`,
        },
        { status: 413 },
      );
    }
    bytes = new Uint8Array(await file.arrayBuffer());
    mime = file.type;
  } else {
    let body: { dataUrl?: string };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
    }
    const dataUrl = String(body.dataUrl ?? "");
    if (!dataUrl.startsWith("data:image/")) {
      return NextResponse.json({ ok: false, error: "فرمت عکس نامعتبر است." }, { status: 400 });
    }
    if (dataUrlByteLength(dataUrl) > maxBytes) {
      return NextResponse.json(
        {
          ok: false,
          error: `عکس باید زیر ${settings.product.maxPhotoSizeKb.toLocaleString("fa-IR")} کیلوبایت باشد — از فشرده‌ساز استفاده کنید.`,
        },
        { status: 413 },
      );
    }
    const base64 = dataUrl.split(",")[1] ?? "";
    const buffer = Buffer.from(base64, "base64");
    bytes = new Uint8Array(buffer);
    mime = dataUrl.slice(5, dataUrl.indexOf(";"));
  }

  const uuid = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const fileName = `${uuid}.${extensionFor(mime)}`;
  try {
    const url = await saveProductPhotoFile(session.id, fileName, bytes);
    return NextResponse.json({ ok: true, url, sizeKb: Math.ceil(bytes.length / 1024) });
  } catch (error) {
    console.error("[product-photo] save failed:", error);
    return NextResponse.json({ ok: false, error: "ذخیره عکس ناموفق بود — دوباره تلاش کنید." }, { status: 500 });
  }
}
