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
import { computeBestDiscount, filterValidDiscounts, type EngineDiscount } from "@shared/discount-engine";
import { PRODUCT_PRICING_METHOD, PRODUCT_ORDER_STATUS_FA, type ProductOrderStatus } from "@shared/shop-products";
import { isAvailableTradeKey } from "@shared/trades";
import { sanitizeTransportPayload, computeTransportFare } from "@shared/vanetbar-core";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { appendOrderEvent, createUniqueOrderNumber, installerTrades, loadPlatformSettings } from "@/server/orders";
import { getSessionUser } from "@/server/session";
import { orderCommissionPercent, commissionProviderKind } from "@/server/commission";
import { notifyEligibleVanetbarsOfNewOrder } from "@/server/vanetbar";
import { consumeRateLimit } from "@/server/rate-limit";
import {
  availabilityFor,
  createReservationsForOrderItems,
  reserveStockForCheckout,
  sweepExpiredReservations,
  InsufficientStockError,
} from "@/server/inventory";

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
  /** بیلد 022 — PRODUCT = سفارش محصول فروشگاه (چک‌اوت سبد) */
  type?: "SERVICE" | "PRODUCT";
  shopId?: string;
  shippingAddress?: string;
  shippingPhone?: string;
  shippingNotes?: string;
  couponCode?: string;
  items?: { productId: string; quantity: number }[];
  useBnpl?: boolean;
  installerId?: string | null;
  tradeCode?: string;
  pricingMethod?: string;
  calculator?: { quantity?: number; extras?: string[] };
  photoVisit?: { description?: string; photos?: string[]; videoUrl?: string | null };
  inPersonVisit?: { address?: string; timeWindow?: string; description?: string };
  bnplRequested?: boolean;
  /** بیلد 016 — سفارش از طریق لینک/پروفایل فروشگاه خاص (اولویت ۲ ساعته) */
  referringShopId?: string | null;
  /** ── بیلد 027 — سفارش حمل وانت بار (serviceKind=TRANSPORT) ── */
  serviceKind?: "SERVICE" | "TRANSPORT";
  transport?: {
    originArea?: string;
    destinationArea?: string;
    loadType?: string;
    loadDescription?: string;
    itemsCount?: number;
    itemsDimensions?: string;
    originFloor?: number;
    destinationFloor?: number;
    originElevator?: boolean;
    destinationElevator?: boolean;
    helperNeeded?: boolean;
    transportDate?: string;
    timeWindow?: string;
    estimatedDistanceKm?: number;
    photos?: string[];
    method?: "PROPOSAL" | "CALCULATOR";
  };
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

  /* ═══ بیلد 022 — سفارش محصول (چک‌اوت بازار باسلامی) ═══ */
  if (body.type === "PRODUCT") {
    return createProductOrder(body, session);
  }

  /* ═══ بیلد 027 — سفارش حمل وانت بار (S3 سند مادر) ═══ */
  if (body.serviceKind === "TRANSPORT") {
    return createTransportOrder(body, session);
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

  /* ── snapshot کمیسیون لحظهٔ ثبت (سند مادر — بیلد 027 با موتور جدید S6) ── */
  const commissionContext = {
    tradeCode,
    providerKind: commissionProviderKind("SERVICE", tradeCode),
    hasReferringShop: Boolean(referringShopId),
  };
  const commissionPercent = orderCommissionPercent(commissionContext, settings);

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
      commissionModeSnapshot: settings.revenueInstaller.mode,
      commissionFixedSnapshot:
        settings.revenueInstaller.mode === "FIXED"
          ? (settings.revenueInstaller.fixedByTrade[tradeCode] ?? settings.revenueInstaller.fixedDefault)
          : 0,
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

/**
 * چک‌اوت سفارش محصول — بیلد 022 (دستور مالک بخش ۴.۳).
 *
 * همه در یک $transaction (قانون Race Condition بخش ۲.۳):
 *  ۱) اعتبارسنجی دوباره محصولات (isActive، فروشگاه ACTIVE، موجودی کافی)
 *  ۲) محاسبه تخفیف‌ها با موتور مشترک (بهترین تخفیف — بدون جمع)
 *  ۳) کاهش stock + افزایش usedCount تخفیف‌ها
 *  ۴) ساخت Order (PRODUCT / PENDING_PAYMENT) + OrderItemهای اسنپ‌شات
 *  ۵) پاک‌سازی CartItemهای همین فروشگاه
 *  ۶) OrderEvent CREATED
 * سپس: نیت پرداخت PRODUCT_PAYMENT ساخته و redirectUrl درگاه برگردانده می‌شود.
 */
async function createProductOrder(
  body: CreateOrderBody,
  session: { id: string; role: string; displayName: string },
): Promise<NextResponse> {
  const settings = await loadPlatformSettings();

  const shopId = String(body.shopId ?? "").trim();
  if (!shopId) {
    return NextResponse.json({ ok: false, error: "شناسه فروشگاه الزامی است." }, { status: 400 });
  }

  const shippingAddress = String(body.shippingAddress ?? "").trim();
  if (shippingAddress.length < 10) {
    return NextResponse.json({ ok: false, error: "آدرس دقیق گیرنده الزامی است (حداقل ۱۰ کاراکتر)." }, { status: 400 });
  }
  const shippingPhoneRaw = String(body.shippingPhone ?? "").replace(/[\u06F0-\u06F9\u0660-\u0669]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d) >= 0 ? "۰۱۲۳۴۵۶۷۸۹".indexOf(d) : d)).replace(/\D/g, "");
  if (!/^09\d{9}$/.test(shippingPhoneRaw)) {
    return NextResponse.json({ ok: false, error: "شماره تماس گیرنده معتبر نیست (۰۹xxxxxxxxx)." }, { status: 400 });
  }
  const shippingNotes = String(body.shippingNotes ?? "").trim().slice(0, 500) || null;

  const rawItems = Array.isArray(body.items) ? body.items : [];
  /* ادغام تکراری‌ها */
  const quantityByProduct = new Map<string, number>();
  for (const item of rawItems) {
    const productId = String(item?.productId ?? "").trim();
    const quantity = Math.floor(Number(item?.quantity ?? 1) || 1);
    if (!productId || quantity < 1) continue;
    quantityByProduct.set(productId, (quantityByProduct.get(productId) ?? 0) + quantity);
  }
  if (quantityByProduct.size === 0) {
    return NextResponse.json({ ok: false, error: "حداقل یک محصول برای سفارش الزامی است." }, { status: 400 });
  }

  const shopUser = await db.user.findFirst({
    where: { id: shopId, role: "shop", deletedAt: null, shopProfile: { status: "ACTIVE" } },
    include: { shopProfile: { select: { shopName: true } } },
  });
  if (!shopUser) {
    return NextResponse.json({ ok: false, error: "فروشگاه یافت نشد یا فعال نیست." }, { status: 404 });
  }

  const productIds = [...quantityByProduct.keys()];
  const products = await db.product.findMany({
    where: { id: { in: productIds }, shopId, isActive: true, deletedAt: null },
    include: {
      shop: { select: { shopProfile: { select: { inventoryEnabled: true } } } },
      inventoryItem: { select: { onHand: true, reserved: true, lowStockThreshold: true } },
    },
  });
  if (products.length !== productIds.length) {
    return NextResponse.json({ ok: false, error: "برخی محصولات در دسترس نیستند — سبد را به‌روزرسانی کنید." }, { status: 400 });
  }

  /* بیلد 024 — lazy sweep انقضای رزروها در ابتدای چک‌اوت (بدون cron) */
  await sweepExpiredReservations();

  for (const product of products) {
    const wanted = quantityByProduct.get(product.id) ?? 0;
    if (wanted > settings.cart.maxQuantityPerItem) {
      return NextResponse.json(
        { ok: false, error: `حداکثر ${settings.cart.maxQuantityPerItem.toLocaleString("fa-IR")} عدد از هر محصول مجاز است.` },
        { status: 409 },
      );
    }
    /* بیلد 024 — قانون طلایی: فقط کالای انباردار سقف دارد؛ بقیه نامحدود */
    const availability = availabilityFor(
      {
        trackStock: product.trackStock,
        shopInventoryEnabled: product.shop?.shopProfile?.inventoryEnabled ?? false,
        onHand: product.inventoryItem?.onHand,
        reserved: product.inventoryItem?.reserved,
        lowStockThreshold: product.inventoryItem?.lowStockThreshold,
      },
      settings,
    );
    if (availability.status === "OUT_OF_STOCK") {
      return NextResponse.json(
        {
          ok: false,
          code: "INSUFFICIENT_STOCK",
          items: [{ productId: product.id, title: product.title, requested: wanted, available: 0 }],
          error: `«${product.title}» فعلاً موجود نیست — این کالا را از سبد حذف کنید.`,
        },
        { status: 409 },
      );
    }
    if (availability.available !== undefined && wanted > availability.available) {
      return NextResponse.json(
        {
          ok: false,
          code: "INSUFFICIENT_STOCK",
          items: [{ productId: product.id, title: product.title, requested: wanted, available: availability.available }],
          error: `موجودی «${product.title}» کافی نیست — تنها ${availability.available.toLocaleString("fa-IR")} عدد قابل فروش است.`,
        },
        { status: 409 },
      );
    }
  }

  /* تخفیف‌های فروشگاه + کوپن — موتور مشترک */
  const shopDiscounts = await db.discount.findMany({ where: { shopId, isActive: true } });
  const engineDiscounts: EngineDiscount[] = shopDiscounts.map((d) => {
    let productIdsJson: string[] = [];
    try {
      const parsed = JSON.parse(d.productIds ?? "[]") as unknown;
      if (Array.isArray(parsed)) productIdsJson = parsed.map(String).filter(Boolean);
    } catch {
      productIdsJson = [];
    }
    return {
      id: d.id,
      title: d.title,
      type: d.type as "PERCENTAGE" | "FIXED",
      value: d.value,
      code: d.code,
      isCoupon: d.isCoupon,
      appliesTo: d.appliesTo as "ALL" | "SELECTED",
      productIds: productIdsJson,
      minSpend: d.minSpend,
      maxUses: d.maxUses,
      usedCount: d.usedCount,
      validFrom: d.validFrom,
      validTo: d.validTo,
      isActive: d.isActive,
    };
  });
  const validDiscounts = filterValidDiscounts(engineDiscounts);
  const couponCode = String(body.couponCode ?? "").trim().toUpperCase() || null;

  const engineItems = products.map((product) => ({
    productId: product.id,
    quantity: quantityByProduct.get(product.id) ?? 0,
    price: product.price,
  }));
  const engine = computeBestDiscount(engineItems, validDiscounts, { couponCode });

  /* اگر کوپن وارد شده ولی هیچ صرفه‌جویی نداشت → خطای شفاف */
  if (couponCode && !engine.appliedCoupon) {
    const couponExists = shopDiscounts.some((d) => (d.code ?? "").toUpperCase() === couponCode);
    if (!couponExists) {
      return NextResponse.json({ ok: false, error: "کد تخفیف معتبر نیست یا به این فروشگاه تعلق ندارد." }, { status: 400 });
    }
  }

  const productSubtotal = engine.subtotal;
  const productDiscount = engine.discountTotal;
  const productShipping =
    engine.finalSubtotal >= settings.shipping.freeMinSpend ? 0 : settings.shipping.defaultCost;
  const productTotal = engine.finalSubtotal + productShipping;

  const bnplRequested = Boolean(body.useBnpl) && settings.bnpl.enabled && productTotal >= settings.bnpl.minAmount && productTotal <= settings.bnpl.maxAmount;

  const orderNumber = await createUniqueOrderNumber();

  /* تراکنش اتمی — Race Condition: رزرو موجودی داخل تراکنش */
  let order!: { id: string; orderNumber: string };
  try {
    order = await db.$transaction(async (tx) => {
      const createdItemIds: { id: string; productId: string; quantity: number; productTitle: string }[] = [];
      /* بیلد 024 — بازچک داخل تراکنش: فقط اعتبار تخفیف؛ موجودی با رزرو قفل می‌شود */
      await reserveStockForCheckout(
        tx,
        [...quantityByProduct.entries()].map(([productId, quantity]) => ({
          productId,
          quantity,
          title: products.find((p) => p.id === productId)?.title ?? "کالا",
        })),
        settings,
      );
      for (const applied of engine.appliedDiscounts) {
        const fresh = await tx.discount.findUnique({ where: { id: applied.discountId }, select: { isActive: true, validTo: true, usedCount: true, maxUses: true } });
        if (
          !fresh ||
          !fresh.isActive ||
          (fresh.validTo && fresh.validTo.getTime() < Date.now()) ||
          (fresh.maxUses !== null && fresh.usedCount >= fresh.maxUses)
        ) {
          throw new CheckoutError(`تخفیف «${applied.discountTitle}» منقضی شده — مبلغ به‌روزرسانی شد.`);
        }
      }

      const created = await tx.order.create({
        data: {
          orderNumber,
          customerId: session.id,
          shopId,
          orderType: "PRODUCT",
          tradeCode: null,
          pricingMethod: PRODUCT_PRICING_METHOD,
          pricingPayload: JSON.stringify({
            method: "DIRECT_PURCHASE",
            subtotal: productSubtotal,
            discount: productDiscount,
            shipping: productShipping,
            total: productTotal,
            appliedDiscounts: engine.appliedDiscounts,
            appliedCoupon: engine.appliedCoupon,
          }),
          status: "PENDING_PAYMENT",
          escrowStatus: "NONE",
          commissionPercent: settings.shopRevenueModel.mode === "PRODUCT_COMMISSION" ? settings.shopRevenueModel.percent : 0,
          shippingAddress,
          shippingPhone: shippingPhoneRaw,
          shippingNotes,
          productSubtotal,
          productShipping,
          productDiscount,
          productTotal,
          bnplRequested,
        },
      });

      for (const product of products) {
        const wanted = quantityByProduct.get(product.id) ?? 0;
        const amountOff = engine.appliedDiscounts
          .filter((a) => a.productId === product.id)
          .reduce((sum, a) => sum + a.amountOff, 0);
        let photos: string[] = [];
        try {
          const parsed = JSON.parse(product.photos) as unknown;
          if (Array.isArray(parsed)) photos = parsed.map(String).filter(Boolean);
        } catch {
          photos = [];
        }
        const createdItem = await tx.orderItem.create({
          data: {
            orderId: created.id,
            productId: product.id,
            productTitle: product.title,
            productPhoto: photos[0] ?? "",
            unitPrice: product.price,
            unitPriceAfterDiscount: Math.max(0, product.price - Math.floor(amountOff / Math.max(1, wanted))),
            quantity: wanted,
            lineTotal: product.price * wanted - amountOff,
            discountId: engine.appliedDiscounts.find((a) => a.productId === product.id)?.discountId ?? null,
          },
        });
        /* بیلد 024 — فیلد قدیمی stock دیگر نوشته نمی‌شود (مهاجرت فقط) */
        createdItemIds.push({
          id: createdItem.id,
          productId: product.id,
          quantity: wanted,
          productTitle: product.title,
        });
      }
      /* بیلد 024 — رزرو موجودی کالاهای انباردار (قفل واقعی داخل تراکنش) */
      await createReservationsForOrderItems(
        tx,
        { id: created.id, shopId: created.shopId },
        createdItemIds.map((item) => ({
          id: item.id,
          productId: item.productId,
          quantity: item.quantity,
          productTitle: item.productTitle,
        })),
        settings,
      );

      /* افزایش شمارنده استفاده تخفیف‌ها (فقط سهمیه‌دار) */
      const usedDiscountIds = [...new Set(engine.appliedDiscounts.map((a) => a.discountId))];
      for (const discountId of usedDiscountIds) {
        const target = shopDiscounts.find((d) => d.id === discountId);
        if (target?.maxUses !== null && target?.maxUses !== undefined) {
          await tx.discount.update({ where: { id: discountId }, data: { usedCount: { increment: 1 } } });
        }
      }

      /* پاک‌سازی اقلام سبد همین فروشگاه */
      await tx.cartItem.deleteMany({
        where: { customerId: session.id, product: { shopId } },
      });

      await tx.orderEvent.create({
        data: {
          orderId: created.id,
          eventType: "CREATED",
          fromStatus: null,
          toStatus: "PENDING_PAYMENT",
          actorId: session.id,
          actorName: session.displayName,
          actorRole: session.role,
          note: `سفارش محصول ثبت شد — ${quantityByProduct.size.toLocaleString("fa-IR")} نوع کالا، مبلغ ${productTotal.toLocaleString("fa-IR")} تومان`,
          metadata: JSON.stringify({ items: [...quantityByProduct.entries()] }),
        },
      });

      return { id: created.id, orderNumber: created.orderNumber };
    });
  } catch (error) {
    if (error instanceof CheckoutError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 409 });
    }
    if (error instanceof InsufficientStockError) {
      /* بیلد 024 — 409 با بدنهٔ استاندارد INSUFFICIENT_STOCK */
      return NextResponse.json(
        {
          ok: false,
          code: "INSUFFICIENT_STOCK",
          items: error.items,
          error: "موجودی برخی کالاها تغییر کرد — سبد خرید را به‌روزرسانی کنید.",
        },
        { status: 409 },
      );
    }
    console.error("[orders] product checkout failed:", error);
    return NextResponse.json({ ok: false, error: "ثبت سفارش ناموفق بود — دوباره تلاش کنید." }, { status: 500 });
  }

  /* نیت پرداخت امانی محصول — همان چرخه بیلد 017 */
  const gatewayMod = await import("@/lib/payment");
  const gateway = gatewayMod.resolveGateway(settings);
  const expiresAt = new Date(Date.now() + settings.payment.intentExpiryMinutes * 60_000);

  const intent = await db.paymentIntent.create({
    data: {
      orderId: order.id,
      customerId: session.id,
      amount: productTotal,
      kind: "PRODUCT_PAYMENT",
      status: "INITIATED",
      gateway: settings.payment.mode === "SANDBOX" ? "SANDBOX" : settings.payment.gateway,
      expiresAt,
    },
  });

  let redirectUrl = "";
  try {
    const baseUrl = settings.payment.callbackBaseUrl || process.env.NEXT_PUBLIC_APP_URL || "";
    const callbackUrl = `${baseUrl.replace(/\/$/, "")}/api/payments/callback`;
    const result = await gateway.request(productTotal, callbackUrl, {
      intentId: intent.id,
      orderNumber: order.orderNumber,
      kind: "PRODUCT_PAYMENT",
    });
    await db.paymentIntent.update({ where: { id: intent.id }, data: { authority: result.authority } });
    redirectUrl = result.redirectUrl;
  } catch (error) {
    console.error("[orders] product payment intent failed:", error);
    await db.paymentIntent.update({
      where: { id: intent.id },
      data: { status: "FAILED", metadata: JSON.stringify({ error: String(error instanceof Error ? error.message : error) }) },
    });
    redirectUrl = `/sandbox-payment?intent=${intent.id}`;
  }

  await writeAudit({
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    action: "PRODUCT_ORDER_CREATED",
    entityType: "Order",
    entityId: order.id,
    details: { orderNumber: order.orderNumber, shopId, productTotal, productDiscount, productShipping, items: [...quantityByProduct.entries()] },
  });

  return NextResponse.json({
    ok: true,
    order: { id: order.id, orderNumber: order.orderNumber, orderType: "PRODUCT", status: "PENDING_PAYMENT", statusLabel: PRODUCT_ORDER_STATUS_FA.PENDING_PAYMENT },
    paymentIntent: {
      id: intent.id,
      amount: productTotal,
      kind: "PRODUCT_PAYMENT",
      status: "INITIATED",
      redirectUrl,
      expiresAt: expiresAt.toISOString(),
    },
  });
}

/** خطای معنادار چک‌اوت — پیام فارسی مستقیم به مشتری */
class CheckoutError extends Error {}

/* ═══ بیلد 027 — سفارش حمل وانت بار (S3 سند مادر) ═══ */

type TransportSession = { id: string; role: string; displayName: string };

/**
 * createTransportOrder — ثبت سفارش حمل با serviceKind=TRANSPORT.
 * دو روش قیمت: PROPOSAL (پیش‌فرض) و CALCULATOR (اگر از تنظیمات فعال باشد).
 * محاسبهٔ کرایه فقط روی سرور با فرمول مشترک vanetbar-core — بدون نقشه و
 * بدون API خارجی؛ همهٔ اعداد از PlatformSettings.vanetbar.calculator.
 * پس از ثبت فقط برای وانت بارهای تأییدشدهٔ همان محلهٔ مبدأ اعلان می‌رود
 * (notifyEligibleVanetbarsOfNewOrder). commission snapshot با موتور S6.
 */
async function createTransportOrder(body: CreateOrderBody, session: TransportSession) {
  const settings = await loadPlatformSettings();

  if (!settings.vanetbar.enabled) {
    return NextResponse.json({ ok: false, error: "خدمت حمل وانت بار در حال حاضر فعال نیست." }, { status: 400 });
  }

  /* rate limit — ثبت سفارش حمل ۱۰ در روز از تنظیمات (S11) */
  if (!consumeRateLimit(`transport-order:${session.id}`, settings.vanetbar.maxOrdersPerCustomerPerDay, 86_400_000)) {
    return NextResponse.json(
      { ok: false, error: `سقف ثبت سفارش حمل روزانه (${settings.vanetbar.maxOrdersPerCustomerPerDay} سفارش) پر شده است — فردا دوباره تلاش کنید.` },
      { status: 429 },
    );
  }

  const activeLoadTypes = settings.vanetbar.loadTypes.filter((t) => t.isActive).map((t) => t.key);
  const sanitized = sanitizeTransportPayload(
    body.transport,
    {
      maxPhotos: settings.vanetbar.maxPhotos,
      maxDescriptionLength: 500,
      maxDimensionsLength: 200,
      maxDistanceKm: 999,
      maxFloors: 50,
      maxItemsCount: 500,
    },
    settings.vanetbar.serviceAreas,
    activeLoadTypes,
  );
  if (!sanitized.ok) {
    return NextResponse.json({ ok: false, error: sanitized.error }, { status: 400 });
  }

  /* روش قیمت‌گذاری — پیش‌فرض از تنظیمات؛ CALCULATOR فقط با اجازهٔ تنظیمات */
  const requestedMethod = body.transport?.method;
  let method: "PROPOSAL" | "CALCULATOR" = settings.vanetbar.defaultPricingMethod;
  if (requestedMethod === "PROPOSAL" || requestedMethod === "CALCULATOR") {
    method = requestedMethod;
  }
  if (method === "CALCULATOR" && !settings.vanetbar.allowCalculator) {
    method = "PROPOSAL";
  }

  /* مبلغ محاسبه‌گر فقط روی سرور */
  let estimatedAmount: number | null = null;
  if (method === "CALCULATOR") {
    const fare = computeTransportFare(sanitized.payload, settings.vanetbar.calculator, settings.vanetbar.bulkyLoadTypes);
    estimatedAmount = fare.total;
    sanitized.payload.calculatorEstimate = fare.total;
  }

  /* commission snapshot با موتور S6 — providerKind=TRANSPORT */
  const commissionContext = {
    tradeCode: "pickup_truck_driver",
    providerKind: "TRANSPORT" as const,
    hasReferringShop: false,
  };
  const commissionPercent = orderCommissionPercent(commissionContext, settings);

  const orderNumber = await createUniqueOrderNumber();
  const order = await db.order.create({
    data: {
      orderNumber,
      customerId: session.id,
      tradeCode: "pickup_truck_driver",
      serviceKind: "TRANSPORT",
      transportPayload: JSON.stringify(sanitized.payload),
      pricingMethod: method,
      pricingPayload: JSON.stringify({
        method,
        originArea: sanitized.payload.originArea,
        destinationArea: sanitized.payload.destinationArea,
        timeWindow: sanitized.payload.timeWindow,
      }),
      status: "AWAITING_INSTALLER",
      estimatedAmount,
      commissionPercent,
      commissionModeSnapshot: settings.revenueInstaller.mode,
      commissionFixedSnapshot:
        settings.revenueInstaller.mode === "FIXED"
          ? (settings.revenueInstaller.fixedByTrade["pickup_truck_driver"] ?? settings.revenueInstaller.fixedDefault)
          : 0,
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
    note: `سفارش حمل ثبت شد — از ${sanitized.payload.originArea} به ${sanitized.payload.destinationArea} (${method === "CALCULATOR" ? "کرایهٔ محاسبه‌شده" : "در انتظار پیشنهاد وانت بار"})`,
    metadata: JSON.stringify({ method, loadType: sanitized.payload.loadType, timeWindow: sanitized.payload.timeWindow }),
  });

  /* اعلان فقط برای وانت بارهای تأییدشدهٔ همان محلهٔ مبدأ */
  const notified = await notifyEligibleVanetbarsOfNewOrder(
    { id: order.id, orderNumber, serviceKind: "TRANSPORT", transportPayload: JSON.stringify(sanitized.payload) },
    settings,
  );

  await writeAudit({
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    action: "TRANSPORT_ORDER_CREATED",
    entityType: "Order",
    entityId: order.id,
    details: { orderNumber, method, estimatedAmount, originArea: sanitized.payload.originArea, destinationArea: sanitized.payload.destinationArea, notifiedVanetbars: notified },
  });

  return NextResponse.json({
    ok: true,
    order: {
      id: order.id,
      orderNumber: order.orderNumber,
      serviceKind: "TRANSPORT",
      status: "AWAITING_INSTALLER",
      statusLabel: "در انتظار پیشنهاد وانت بار",
    },
    estimatedAmount,
    method,
    notifiedVanetbars: notified,
  });
}
