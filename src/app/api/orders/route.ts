import { NextResponse } from "next/server";
import {
  calculateOrderEstimate,
  isBnplEligible,
  type CalculatorOrderPayload,
  type InPersonVisitOrderPayload,
  type OrderPricingMethod,
  type PhotoVisitOrderPayload,
} from "@shared/order-core";
import { PLATFORM_SETTINGS_LIMITS } from "@shared/platform-settings";
import { isAvailableTradeKey } from "@shared/trades";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { appendOrderEvent, createUniqueOrderNumber, installerTrades, loadPlatformSettings } from "@/server/orders";
import { getSessionUser } from "@/server/session";

/**
 * POST /api/orders — ثبت سفارش جدید توسط مشتری (بیلد 015 — گام ۵).
 *
 * سه روش قیمت‌گذاری (پیکربندی ۱۰۰٪ از تنظیمات ادمین):
 *  - CALCULATOR: { quantity, extras[] } → estimatedAmount روی سرور محاسبه و
 *    snapshot می‌شود (کلاینت فقط پیش‌نمایش می‌بیند؛ مبلغ رسمی همین‌جا ساخته می‌شود).
 *  - PHOTO_VISIT: { description, photos[] (dataURL فشرده ≤۲۰۰KB), videoUrl? } →
 *    estimatedAmount خالی تا قیمت‌دهی نصاب.
 *  - IN_PERSON_VISIT: { address, timeWindow, description } → depositAmount از
 *    تنظیمات؛ آدرس در پنل نصاب تا پرداخت امانی (بیلد 016) قفل است.
 *
 * commissionPercent «snapshot لحظه ثبت» است — تغییر تنظیمات سفارش قبلی را
 * عوض نمی‌کند (سند مادر). bnplRequested فقط وقتی BNPL فعال و مبلغ در بازه است.
 */

/** نگاشت روش سفارش به کلید pricingMethodsEnabled تنظیمات */
const METHOD_TO_SETTINGS_KEY = {
  CALCULATOR: "SMART_CALCULATOR",
  PHOTO_VISIT: "PHOTO_VIDEO_VISIT",
  IN_PERSON_VISIT: "ON_SITE_DEPOSIT",
} as const satisfies Record<OrderPricingMethod, string>;

/** سقف حجم هر عکس dataURL — فشرده ۲۰۰KB → base64 حدود ۲۷۳هزار کاراکتر */
const MAX_PHOTO_DATAURL_CHARS = 420_000;
/** سقف حجم ویدئو dataURL — حدود ۶ مگابایت؛ پیام صادقانه در صورت عبور */
const MAX_VIDEO_DATAURL_CHARS = 8_000_000;

interface CreateOrderBody {
  installerId?: string | null;
  tradeCode?: string;
  pricingMethod?: string;
  calculator?: { quantity?: number; extras?: string[] };
  photoVisit?: { description?: string; photos?: string[]; videoUrl?: string | null };
  inPersonVisit?: { address?: string; timeWindow?: string; description?: string };
  bnplRequested?: boolean;
  /** بیلد 016 — سفارش از طریق لینک/پروفایل فروشگاه خاص (اولویت ۲ ساعته) */
  referringShopId?: string | null;
}

export async function POST(request: Request) {
  const { ensureSeed } = await import("@/server/seed");
  await ensureSeed();

  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای ثبت سفارش باید با حساب مشتری وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "ثبت سفارش فقط با حساب «مشتری» ممکن است." }, { status: 403 });
  }

  let body: CreateOrderBody;
  try {
    body = (await request.json()) as CreateOrderBody;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  /* ── شغل ── */
  const tradeCode = String(body.tradeCode ?? "").trim();
  if (!isAvailableTradeKey(tradeCode)) {
    return NextResponse.json({ ok: false, error: "شغل انتخاب‌شده فعال نیست؛ از شغل‌های فعال ویترین انتخاب کنید." }, { status: 400 });
  }

  /* ── روش قیمت‌گذاری ── */
  const method = String(body.pricingMethod ?? "") as OrderPricingMethod;
  if (!(method in METHOD_TO_SETTINGS_KEY)) {
    return NextResponse.json({ ok: false, error: "روش قیمت‌گذاری نامعتبر است." }, { status: 400 });
  }

  const settings = await loadPlatformSettings();
  const methodEnabled = settings.pricingMethodsEnabled[METHOD_TO_SETTINGS_KEY[method]];
  if (!methodEnabled) {
    return NextResponse.json({ ok: false, error: "این روش قیمت‌گذاری در حال حاضر توسط مدیریت پلتفرم غیرفعال شده است." }, { status: 400 });
  }

  /* ── نصاب (اختیاری برای PHOTO_VISIT / IN_PERSON_VISIT، الزامی برای CALCULATOR) ── */
  let installerId: string | null = null;
  if (body.installerId) {
    const installerProfile = await db.installerProfile.findUnique({
      where: { id: body.installerId },
      select: { id: true, userId: true, status: true, mainTrade: true, secondaryTrades: true },
    });
    if (!installerProfile || installerProfile.status !== "ACTIVE") {
      return NextResponse.json({ ok: false, error: "نصاب انتخاب‌شده در حال حاضر فعال نیست." }, { status: 400 });
    }
    const trades = installerTrades(installerProfile.mainTrade, installerProfile.secondaryTrades);
    if (!trades.includes(tradeCode)) {
      return NextResponse.json({ ok: false, error: "این نصاب شغل انتخابی شما را ارائه نمی‌دهد." }, { status: 400 });
    }
    // ⚠️ Order.installerId به User ارجاع دارد — شناسه پرونده نباید ذخیره شود
    installerId = installerProfile.userId;
  }
  if (method === "CALCULATOR" && !installerId) {
    return NextResponse.json({ ok: false, error: "برای ثبت سفارش با ماشین‌حساب، ابتدا نصاب را از ویترین انتخاب کنید." }, { status: 400 });
  }

  /* ── بیلد 016 — قانون ۲ ساعته اولویت فروشگاه ──
     منبع فروشگاه معرف: صریح از بدنه (لینک فروشگاه) یا خودکار از اتصال APPROVED
     نصاب منتخب. اگر پنجره اولویت فعال باشد، سفارش SHOP_EXCLUSIVE می‌شود و تا
     پایان پنجره فقط نصاب‌های منتخب همان فروشگاه می‌بینند/قبول می‌کنند. */
  let referringShopId: string | null = null;
  const explicitShopId = String(body.referringShopId ?? "").trim();
  if (explicitShopId) {
    const shopProfile = await db.shopProfile.findUnique({
      where: { userId: explicitShopId },
      select: { userId: true, shopName: true, status: true },
    });
    if (!shopProfile || shopProfile.status !== "ACTIVE") {
      return NextResponse.json({ ok: false, error: "فروشگاه معرف یافت نشد یا فعال نیست." }, { status: 400 });
    }
    referringShopId = shopProfile.userId;
  } else if (installerId) {
    const affiliated = await db.affiliationRequest.findFirst({
      where: { installerId, status: "APPROVED" },
      select: { shopProfile: { select: { userId: true } } },
      orderBy: { createdAt: "desc" },
    });
    referringShopId = affiliated?.shopProfile.userId ?? null;
  }
  const priorityMinutes = settings.orderPriority.shopPriorityMinutes;
  const priorityStatus = referringShopId ? "SHOP_EXCLUSIVE" : "ALL";
  const shopPriorityUntil = referringShopId
    ? new Date(Date.now() + priorityMinutes * 60_000)
    : null;

  /* ── ساخت payload و مبالغ به‌ازای هر روش — فقط روی سرور ── */
  let pricingPayloadJson: string;
  let estimatedAmount: number | null = null;
  let depositAmount: number | null = null;

  if (method === "CALCULATOR") {
    const config = settings.pricing.calculator[tradeCode];
    if (!config) {
      return NextResponse.json({ ok: false, error: "قیمت‌گذاری این شغل هنوز در تنظیمات پلتفرم ثبت نشده است." }, { status: 400 });
    }
    const quantity = Math.floor(Number(body.calculator?.quantity ?? 0));
    if (
      !Number.isFinite(quantity) ||
      quantity < PLATFORM_SETTINGS_LIMITS.calculatorQuantity.min ||
      quantity > PLATFORM_SETTINGS_LIMITS.calculatorQuantity.max
    ) {
      return NextResponse.json({ ok: false, error: "متراژ/تعداد باید عددی بین ۱ تا ۱۰۰٬۰۰۰ باشد." }, { status: 400 });
    }
    const validLabels = new Set(config.extras.map((extra) => extra.label));
    const selectedLabels = [...new Set((body.calculator?.extras ?? []).map(String))].filter((label) => validLabels.has(label));
    const estimate = calculateOrderEstimate(config, quantity, selectedLabels);
    if (estimate.total <= 0) {
      return NextResponse.json({ ok: false, error: "مبلغ تخمین باید بزرگ‌تر از صفر باشد." }, { status: 400 });
    }
    estimatedAmount = estimate.total;
    const payload: CalculatorOrderPayload = { method: "CALCULATOR", ...estimate };
    pricingPayloadJson = JSON.stringify(payload);
  } else if (method === "PHOTO_VISIT") {
    const config = settings.pricing.photoVisit;
    const description = String(body.photoVisit?.description ?? "").trim();
    if (description.length < 10 || description.length > 500) {
      return NextResponse.json({ ok: false, error: "توضیح باید بین ۱۰ تا ۵۰۰ کاراکتر باشد." }, { status: 400 });
    }
    const photos = (body.photoVisit?.photos ?? []).filter(
      (photo) => typeof photo === "string" && photo.startsWith("data:image/"),
    );
    if (photos.length === 0) {
      return NextResponse.json({ ok: false, error: "برای بازدید تصویری، ارسال حداقل یک عکس الزامی است." }, { status: 400 });
    }
    if (photos.length > config.maxPhotos) {
      return NextResponse.json({ ok: false, error: `حداکثر ${config.maxPhotos.toLocaleString("fa-IR")} عکس مجاز است.` }, { status: 400 });
    }
    if (photos.some((photo) => photo.length > MAX_PHOTO_DATAURL_CHARS)) {
      return NextResponse.json(
        { ok: false, error: "حجم عکس بیش از حد مجاز است — عکس‌ها باید با فشرده‌ساز پلتفرم ارسال شوند." },
        { status: 400 },
      );
    }
    const videoUrl =
      typeof body.photoVisit?.videoUrl === "string" && body.photoVisit.videoUrl.startsWith("data:video/")
        ? body.photoVisit.videoUrl
        : null;
    if (videoUrl && videoUrl.length > MAX_VIDEO_DATAURL_CHARS) {
      return NextResponse.json(
        { ok: false, error: `حجم ویدئو بیش از حد مجاز است (حداکثر ویدئوی کوتاه ${config.maxVideoSeconds.toLocaleString("fa-IR")} ثانیه‌ای).` },
        { status: 400 },
      );
    }
    const payload: PhotoVisitOrderPayload = { method: "PHOTO_VISIT", description, photos, videoUrl };
    pricingPayloadJson = JSON.stringify(payload);
  } else {
    const config = settings.pricing.inPersonVisit;
    const address = String(body.inPersonVisit?.address ?? "").trim();
    const timeWindow = String(body.inPersonVisit?.timeWindow ?? "").trim();
    const description = String(body.inPersonVisit?.description ?? "").trim();
    if (address.length < 10) {
      return NextResponse.json({ ok: false, error: "آدرس دقیق محل کار الزامی است (حداقل ۱۰ کاراکتر)." }, { status: 400 });
    }
    if (!timeWindow) {
      return NextResponse.json({ ok: false, error: "بازه زمانی پیشنهادی بازدید الزامی است." }, { status: 400 });
    }
    // مبلغ بیعانه از تنظیمات — snapshot لحظه ثبت (پرداخت واقعی در بیلد 016)
    depositAmount = Math.min(Math.max(settings.visitDepositDefault, config.depositMin), config.depositMax);
    const payload: InPersonVisitOrderPayload = {
      method: "IN_PERSON_VISIT",
      address,
      timeWindow: timeWindow.slice(0, 200),
      description: description.slice(0, 500),
      depositAmount,
    };
    pricingPayloadJson = JSON.stringify(payload);
  }

  /* ── BNPL — فقط وقتی فعال و مبلغ تخمینی در بازه تنظیمات است ── */
  const bnplRequested = Boolean(body.bnplRequested) && isBnplEligible(estimatedAmount, settings.bnpl);

  /* ── snapshot کمیسیون لحظه ثبت (سند مادر) ── */
  const commissionPercent =
    settings.installerRevenueModel === "PERCENTAGE" ? settings.installerRevenuePercentage : 0;

  const orderNumber = await createUniqueOrderNumber();

  const order = await db.order.create({
    data: {
      orderNumber,
      customerId: session.id,
      installerId,
      referringShopId,
      shopPriorityUntil,
      priorityStatus,
      tradeCode,
      pricingMethod: method,
      pricingPayload: pricingPayloadJson,
      status: "AWAITING_INSTALLER",
      estimatedAmount,
      depositAmount,
      commissionPercent,
      bnplRequested,
    },
  });

  await appendOrderEvent({
    orderId: order.id,
    fromStatus: null,
    toStatus: "AWAITING_INSTALLER",
    eventType: "CREATED",
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    note: referringShopId
      ? `سفارش ثبت شد — ${priorityMinutes.toLocaleString("fa-IR")} دقیقه اول فقط برای نصاب‌های منتخب فروشگاه معرف`
      : "سفارش ثبت شد و در کارتابل نصاب قرار گرفت",
    metadata: JSON.stringify({ referringShopId, priorityStatus, priorityMinutes }),
  });

  await writeAudit({
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    action: "ORDER_CREATED",
    entityType: "Order",
    entityId: order.id,
    details: {
      orderNumber,
      tradeCode,
      pricingMethod: method,
      estimatedAmount,
      depositAmount,
      bnplRequested,
      installerId,
    },
  });

  return NextResponse.json({ ok: true, order: { id: order.id, orderNumber: order.orderNumber } });
}
