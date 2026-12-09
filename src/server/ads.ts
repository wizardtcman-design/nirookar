/**
 * سرور موتور تبلیغات — بیلد 028 (S1 تا S7 سند مادر).
 *
 * قوانین حاکم:
 *  - هیچ کیف پول موازی — پرداخت فقط از کیف یکپارچهٔ بیلد 023 (WalletLedger
 *    با kind=AD_PURCHASE/AD_REFUND) یا درگاه موجود (PaymentGateway).
 *  - جایگاه HOME_SLIDER انحصاری: هر position در هر روز فقط یک کمپین فعال —
 *    بررسی تصادم داخل تراکنش (قفل منطقی روی کلید placement/position).
 *  - priceTotal/discountApplied/pricePaid snapshot لحظهٔ خرید؛ تغییر تنظیمات
 *    ادمین هیچ‌گاه روی کمپین فعال اثر ندارد.
 *  - رد کمپین → بازگشت وجه به کیف با kind=AD_REFUND.
 *  - مهاجرت بنر legacy idempotent با کلید externalAdvertiserRef یکتا.
 *  - بدون دادهٔ نمایشی — اگر کمپین فعال نیست، fallback صادقانه.
 */

import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { loadPlatformSettings } from "./installer-view";
import { writeAudit } from "./audit";
import { notify } from "./escrow";
import { getOrCreateWallet, findWallet } from "./wallet";
import { consumeRateLimit, clientIpFromHeaders } from "./rate-limit";
import {
  allowedPlacementsForAdvertiser,
  calculateAdPrice,
  ctrPercent,
  isOwnedLinkType,
  weightedShuffle,
  type AdLinkType,
  type AdPlacement,
  type AdvertiserType,
} from "@shared/ads-core";
import type { PlatformSettings } from "@shared/platform-settings";
import type { WalletRole } from "@shared/order-core";

/* اسلاید پیشنهادی جایگاه خالی روز (S2) — متن ثابت رابط، نه مقدار تنظیم‌پذیر */
const ADS_INTRODUCE_TITLE = "کسب‌وکار خود را معرفی کنید";
const ADS_INTRODUCE_SUBTITLE = "جایگاه تبلیغاتی امروز خالی است — کسب‌وکار خود را در صفحهٔ اول دیده کنید.";

/* ─────────── نوع کمپین برای کلاینت ─────────── */

export interface AdSlideView {
  kind: "CAMPAIGN" | "LEGACY" | "INTRODUCE";
  id: string;
  campaignId?: string;
  title: string;
  subtitle: string | null;
  imageUrl: string;
  linkType: string;
  linkTarget: string | null;
  /** نشانگر کوچک «تبلیغ» — برای LEGACY/INTRODUCE هم نشان داده می‌شود؟ legacy پلتفرمی است */
  isAd: boolean;
  /** شناسهٔ کمپین — فقط برای کاربران ادمین (S2) */
  campaignIdForAdmin?: string;
}

/** نقش کیف پول هر تبلیغ‌دهنده — وانت بار از کیف INSTALLER بیلد 027 استفاده می‌کند */
function walletRoleForAdvertiser(type: AdvertiserType): WalletRole {
  return type === "SHOP" ? "SHOP" : "INSTALLER";
}

/** نقش اعلان هر تبلیغ‌دهنده */
function notifyRoleForAdvertiser(type: AdvertiserType): string {
  return type === "SHOP" ? "shop" : "installer";
}

/* ─────────── بسته‌های پیش‌فرض (رجیستری ادمین — نه دادهٔ نمایشی) ─────────── */

/**
 * بسته‌های پیش‌فرض — رجیستری اولیهٔ قابل ویرایش کامل از پنل ادمین.
 * مانند رجیستری انواع بار و حرفه‌ها؛ ساخت خودکار فقط وقتی هیچ بسته‌ای نیست.
 */
const DEFAULT_AD_PACKAGES: Array<{
  name: string;
  placement: AdPlacement;
  position: number;
  basePriceDaily: number;
  minDays: number;
  maxDays: number;
  allowedAdvertiserTypes: AdvertiserType[];
  description: string;
}> = [
  {
    name: "اسلایدر خانه — جایگاه ۱",
    placement: "HOME_SLIDER",
    position: 1,
    basePriceDaily: 120_000,
    minDays: 1,
    maxDays: 30,
    allowedAdvertiserTypes: ["SHOP", "INSTALLER", "VANETBAR", "EXTERNAL"],
    description: "نخستین اسلاید اسلایدر صفحهٔ اول — بالاترین بازدید",
  },
  {
    name: "اسلایدر خانه — جایگاه ۲",
    placement: "HOME_SLIDER",
    position: 2,
    basePriceDaily: 80_000,
    minDays: 1,
    maxDays: 30,
    allowedAdvertiserTypes: ["SHOP", "INSTALLER", "VANETBAR", "EXTERNAL"],
    description: "اسلاید دوم اسلایدر صفحهٔ اول",
  },
  {
    name: "اسلایدر خانه — جایگاه ۳",
    placement: "HOME_SLIDER",
    position: 3,
    basePriceDaily: 60_000,
    minDays: 1,
    maxDays: 30,
    allowedAdvertiserTypes: ["SHOP", "INSTALLER", "VANETBAR", "EXTERNAL"],
    description: "اسلاید سوم اسلایدر صفحهٔ اول",
  },
  {
    name: "بالای صفحهٔ دسته",
    placement: "CATEGORY_TOP",
    position: 1,
    basePriceDaily: 40_000,
    minDays: 1,
    maxDays: 30,
    allowedAdvertiserTypes: ["SHOP", "EXTERNAL"],
    description: "جایگاه ویژهٔ بالای صفحهٔ دسته‌بندی فروشگاه‌ها — اشتراکی با چرخش",
  },
  {
    name: "نتایج ویژهٔ جستجو",
    placement: "SEARCH_FEATURED",
    position: 1,
    basePriceDaily: 35_000,
    minDays: 1,
    maxDays: 30,
    allowedAdvertiserTypes: ["SHOP", "INSTALLER", "VANETBAR", "EXTERNAL"],
    description: "جایگاه ویژه در نتایج جستجو — جدا از نتایج طبیعی",
  },
  {
    name: "ارتقای محصول در نتایج",
    placement: "PRODUCT_GRID_BOOST",
    position: 1,
    basePriceDaily: 25_000,
    minDays: 1,
    maxDays: 30,
    allowedAdvertiserTypes: ["SHOP"],
    description: "محصول شما با بج «پیشنهاد ویژه» بالای نتایج دسته نمایش داده می‌شود",
  },
];

/** ساخت بسته‌های پیش‌فرض فقط وقتی هیچ بسته‌ای وجود ندارد (idempotent) */
export async function ensureAdPackages(): Promise<void> {
  const count = await db.adPackage.count();
  if (count > 0) return;
  for (const pkg of DEFAULT_AD_PACKAGES) {
    await db.adPackage.create({
      data: {
        name: pkg.name,
        placement: pkg.placement,
        position: pkg.position,
        basePriceDaily: pkg.basePriceDaily,
        minDays: pkg.minDays,
        maxDays: pkg.maxDays,
        allowedAdvertiserTypes: JSON.stringify(pkg.allowedAdvertiserTypes),
        description: pkg.description,
        isActive: true,
      },
    });
  }
  await writeAudit({
    action: "AD_PACKAGE_CHANGED",
    entityType: "AdPackage",
    details: { event: "seed_default_packages", count: DEFAULT_AD_PACKAGES.length },
  });
}

/* ─────────── مهاجرت بنر legacy (S1) ─────────── */

const LEGACY_FALLBACK_DAYS = 90;

/** انتقال idempotent بنرهای PlatformSettings.banners به AdCampaign — دوباره = no-op */
export async function migrateLegacyBanners(): Promise<{ imported: number; skipped: number }> {
  const settings = await loadPlatformSettings();
  let imported = 0;
  let skipped = 0;
  for (const banner of settings.banners) {
    const legacyKey = `legacy_banner:${banner.id}`;
    const existing = await db.adCampaign.findFirst({ where: { externalAdvertiserRef: legacyKey } });
    if (existing) {
      skipped += 1;
      continue;
    }
    if (!banner.id || !banner.imageUrl || !banner.title) {
      skipped += 1;
      continue;
    }
    const now = new Date();
    const startAt = banner.startDate && Number.isFinite(Date.parse(banner.startDate)) ? new Date(banner.startDate) : now;
    const endAt =
      banner.endDate && Number.isFinite(Date.parse(banner.endDate))
        ? new Date(banner.endDate)
        : new Date(now.getTime() + LEGACY_FALLBACK_DAYS * 86_400_000);
    const daysBooked = Math.max(1, Math.round((endAt.getTime() - startAt.getTime()) / 86_400_000));
    await db.adCampaign.create({
      data: {
        advertiserType: "PLATFORM",
        externalAdvertiserRef: legacyKey,
        externalAdvertiserName: "بنر پلتفرم (legacy)",
        packageId: null,
        placement: "HOME_SLIDER",
        position: Math.min(settings.ads.sliderMaxSlides, Math.max(1, banner.sortOrder || imported + 1)),
        title: banner.title.slice(0, 120),
        subtitle: banner.subtitle,
        imageUrl: banner.imageUrl,
        linkType: String(banner.linkType ?? "NONE"),
        linkTarget: banner.linkTarget,
        startAt,
        endAt,
        daysBooked,
        priceTotal: 0,
        discountApplied: 0,
        pricePaid: 0,
        status: banner.isActive ? "ACTIVE" : "PAUSED",
        source: "LEGACY_BANNER",
        adminNote: "مهاجرت خودکار بنر بیلد 020 — بیلد 028",
      },
    });
    imported += 1;
  }
  return { imported, skipped };
}

/* ─────────── پایان خودکار کمپین‌ها (lazy sweep) ─────────── */

export async function expireCampaignsSweep(): Promise<number> {
  const result = await db.adCampaign.updateMany({
    where: { status: { in: ["ACTIVE", "APPROVED_PENDING_PAYMENT"] }, endAt: { lt: new Date() } },
    data: { status: "EXPIRED" },
  });
  return result.count;
}

/* ─────────── روزهای فروخته‌شدهٔ یک جایگاه ─────────── */

/** فهرست روزهای رزروشدهٔ یک (placement, position) در افق N روز آینده — برای تقویم خرید */
export async function getBookedDays(
  placement: AdPlacement,
  position: number,
  horizonDays: number,
): Promise<string[]> {
  const from = new Date();
  from.setUTCHours(0, 0, 0, 0);
  const to = new Date(from.getTime() + horizonDays * 86_400_000);

  const campaigns = await db.adCampaign.findMany({
    where: {
      placement,
      position,
      status: { in: ["ACTIVE", "PAUSED", "APPROVED_PENDING_PAYMENT"] },
      endAt: { gte: from },
      startAt: { lte: to },
    },
    select: { startAt: true, endAt: true, status: true },
  });

  const booked = new Set<string>();
  const now = new Date();
  for (const campaign of campaigns) {
    if (campaign.status !== "ACTIVE" && campaign.status !== "APPROVED_PENDING_PAYMENT" && campaign.status !== "PAUSED") continue;
    const start = campaign.startAt.getTime() <= now.getTime() ? from : campaign.startAt;
    const end = campaign.endAt.getTime() > to.getTime() ? to : campaign.endAt;
    const cursor = new Date(start);
    cursor.setUTCHours(0, 0, 0, 0);
    const endMid = new Date(end);
    endMid.setUTCHours(0, 0, 0, 0);
    while (cursor <= endMid && booked.size < horizonDays * 3) {
      booked.add(cursor.toISOString().slice(0, 10));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
  }
  return [...booked].sort();
}

/* ─────────── کمپین‌های فعال برای نمایش ─────────── */

interface CampaignForServing {
  id: string;
  placement: string;
  position: number;
  title: string;
  subtitle: string | null;
  imageUrl: string;
  linkType: string;
  linkTarget: string | null;
  startAt: Date;
  endAt: Date;
  packageId: string | null;
  advertiserType: string;
}

/** کمپین‌های ACTIVE در بازهٔ امروز برای یک جایگاه */
async function activeCampaignsFor(placement: AdPlacement, now: Date): Promise<CampaignForServing[]> {
  const startOfDay = new Date(now);
  startOfDay.setUTCHours(0, 0, 0, 0);
  void startOfDay;
  return db.adCampaign.findMany({
    where: {
      placement,
      status: "ACTIVE",
      startAt: { lte: now },
      endAt: { gte: now },
    },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    take: 50,
  }) as unknown as Promise<CampaignForServing[]>;
}

/** برچسب وزن بسته — برای چرخش وزن‌دار جایگاه‌های اشتراکی (S5) */
async function packageWeights(packageIds: string[]): Promise<Record<string, number>> {
  const ids = [...new Set(packageIds.filter(Boolean))];
  if (ids.length === 0) return {};
  const packages = await db.adPackage.findMany({
    where: { id: { in: ids } },
    select: { id: true, basePriceDaily: true },
  });
  const out: Record<string, number> = {};
  for (const pkg of packages) {
    out[pkg.id] = Math.max(1, Math.round(pkg.basePriceDaily / 10_000));
  }
  return out;
}

/**
 * خواندن اسلایدهای اسلایدر خانه — ابتدا AdCampaign فعالِ HOME_SLIDER؛
 * اگر جایگاهی در آن روز فروخته نشده بود: بنر legacy (فقط وقتی هیچ کمپینی نیست)؛
 * سپس اسلاید پیشنهادی «کسب‌وکار خود را معرفی کنید»؛ جایگاه خالی حذف می‌شود.
 * در هیچ شرایطی کمپین و legacy با هم قاطی نمی‌شوند (S1).
 */
export async function getHomeSliderAds(input: {
  settings: PlatformSettings;
  userId?: string | null;
  deviceIdHash?: string | null;
  isAdmin?: boolean;
}): Promise<{ slides: AdSlideView[]; source: "CAMPAIGN" | "LEGACY" }> {
  const { settings } = input;
  const now = new Date();

  await expireCampaignsSweep().catch(() => undefined);

  const maxSlides = settings.ads.sliderMaxSlides;

  if (settings.ads.enabled) {
    const campaigns = await activeCampaignsFor("HOME_SLIDER", now);
    if (campaigns.length > 0) {
      /* کپ فرکانس روزانه — هر کاربر/دستگاه در روز حداکثر ads.frequencyCapPerDay نمایش از هر کمپین */
      const eligible = await filterByFrequencyCap(
        campaigns.map((c) => c.id),
        input.userId ?? null,
        input.deviceIdHash ?? null,
        settings.ads.frequencyCapPerDay,
      );
      const eligibleSet = new Set(eligible);
      const slides: AdSlideView[] = [];
      for (const campaign of campaigns) {
        if (slides.length >= maxSlides) break;
        if (!eligibleSet.has(campaign.id)) continue;
        slides.push({
          kind: "CAMPAIGN",
          id: campaign.id,
          campaignId: campaign.id,
          title: campaign.title,
          subtitle: campaign.subtitle,
          imageUrl: campaign.imageUrl,
          linkType: campaign.linkType,
          linkTarget: campaign.linkTarget,
          isAd: campaign.advertiserType !== "PLATFORM",
          ...(input.isAdmin ? { campaignIdForAdmin: campaign.id } : {}),
        });
      }
      if (slides.length > 0) return { slides, source: "CAMPAIGN" };
    }
  }

  /* fallback بنر legacy — فقط وقتی هیچ کمپین فعالی نمایش داده نمی‌شود */
  const nowMs = Date.now();
  const legacySlides: AdSlideView[] = settings.banners
    .filter((banner) => banner.isActive)
    .filter((banner) => {
      if (banner.startDate && Number.isFinite(Date.parse(banner.startDate)) && Date.parse(banner.startDate) > nowMs) return false;
      if (banner.endDate && Number.isFinite(Date.parse(banner.endDate)) && Date.parse(banner.endDate) < nowMs) return false;
      return true;
    })
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .slice(0, maxSlides)
    .map((banner) => ({
      kind: "LEGACY" as const,
      id: banner.id,
      title: banner.title,
      subtitle: banner.subtitle,
      imageUrl: banner.imageUrl,
      linkType: banner.linkType,
      linkTarget: banner.linkTarget,
      isAd: false,
    }));

  /* جایگاه خالی امروز → اسلاید پیشنهادی داخلی «کسب‌وکار خود را معرفی کنید»
     با لینک به صفحهٔ تبلیغات (S2) — دقیقاً یک اسلاید، بعد از legacy؛ اگر جایگاهی نماند حذف می‌شود. */
  if (legacySlides.length < maxSlides) {
    legacySlides.push({
      kind: "INTRODUCE",
      id: "introduce-your-business",
      title: ADS_INTRODUCE_TITLE,
      subtitle: ADS_INTRODUCE_SUBTITLE,
      imageUrl: "",
      linkType: "INTRODUCE",
      linkTarget: null,
      isAd: false,
    });
  }

  return { slides: legacySlides, source: "LEGACY" };
}

/** کپ فرکانس — کمپین‌هایی که امروز به سقف نمایش برای این کاربر/دستگاه رسیده‌اند حذف می‌شوند */
async function filterByFrequencyCap(
  campaignIds: string[],
  userId: string | null,
  deviceIdHash: string | null,
  capPerDay: number,
): Promise<string[]> {
  if (!userId && !deviceIdHash) return campaignIds;
  const from = new Date();
  from.setUTCHours(0, 0, 0, 0);
  const identityWhere = userId ? { userId } : { deviceIdHash: deviceIdHash ?? "" };
  const counts = await db.adEvent.groupBy({
    by: ["campaignId"],
    where: {
      campaignId: { in: campaignIds },
      eventType: "IMPRESSION",
      createdAt: { gte: from },
      ...identityWhere,
    },
    _count: { campaignId: true },
  });
  const overCap = new Set(counts.filter((row) => (row._count.campaignId ?? 0) >= capPerDay).map((row) => row.campaignId));
  return campaignIds.filter((id) => !overCap.has(id));
}

/**
 * کمپین‌های جایگاه اشتراکی (CATEGORY_TOP / SEARCH_FEATURED) —
 * مرتب بر اساس position، سپس shuffle وزن‌دار برای جلوگیری از گرسنگی (S5).
 */
export async function getSharedPlacementAds(
  placement: AdPlacement,
  input: { settings: PlatformSettings; userId?: string | null; deviceIdHash?: string | null },
): Promise<AdSlideView[]> {
  const { settings } = input;
  if (!settings.ads.enabled) return [];
  const now = new Date();
  await expireCampaignsSweep().catch(() => undefined);
  const campaigns = await activeCampaignsFor(placement, now);
  if (campaigns.length === 0) return [];

  const weights = await packageWeights(campaigns.map((c) => c.packageId ?? ""));
  const eligibleIds = new Set(await filterByFrequencyCap(campaigns.map((c) => c.id), input.userId ?? null, input.deviceIdHash ?? null, settings.ads.frequencyCapPerDay));

  /* گروه‌بندی بر اساس position و shuffle وزن‌دار درون هر گروه */
  const byPosition = new Map<number, CampaignForServing[]>();
  for (const campaign of campaigns) {
    if (!eligibleIds.has(campaign.id)) continue;
    const list = byPosition.get(campaign.position) ?? [];
    list.push(campaign);
    byPosition.set(campaign.position, list);
  }
  const ordered: CampaignForServing[] = [];
  for (const position of [...byPosition.keys()].sort((a, b) => a - b)) {
    const list = byPosition.get(position) ?? [];
    ordered.push(...weightedShuffle(list, (c) => weights[c.packageId ?? ""] ?? 1));
  }

  return ordered.map((campaign) => ({
    kind: "CAMPAIGN" as const,
    id: campaign.id,
    campaignId: campaign.id,
    title: campaign.title,
    subtitle: campaign.subtitle,
    imageUrl: campaign.imageUrl,
    linkType: campaign.linkType,
    linkTarget: campaign.linkTarget,
    isAd: true,
  }));
}

/** محصول‌های ارتقایافتهٔ PRODUCT_GRID_BOOST برای یک دسته — بج «پیشنهاد ویژه» (S2) */
export async function getBoostedProductIds(categoryCode: string): Promise<{ productIds: string[]; campaignIds: string[] }> {
  const settings = await loadPlatformSettings();
  if (!settings.ads.enabled) return { productIds: [], campaignIds: [] };
  const now = new Date();
  const campaigns = await db.adCampaign.findMany({
    where: {
      placement: "PRODUCT_GRID_BOOST",
      status: "ACTIVE",
      startAt: { lte: now },
      endAt: { gte: now },
      linkType: "PRODUCT",
    },
    select: { id: true, linkTarget: true },
    take: 50,
  });
  const productIds: string[] = [];
  for (const campaign of campaigns) {
    if (!campaign.linkTarget) continue;
    const product = await db.product.findFirst({
      where: { id: campaign.linkTarget, isActive: true, categoryCode },
      select: { id: true },
    });
    if (product) productIds.push(product.id);
  }
  return { productIds, campaignIds: campaigns.map((c) => c.id) };
}

/* ─────────── خرید کمپین (S3) ─────────── */

export interface CreateCampaignInput {
  advertiserType: AdvertiserType;
  advertiserUserId: string;
  advertiserShopId?: string | null;
  packageId: string;
  /** وقتی packageId خالی است (کمپین دستی EXTERNAL) جایگاه مستقیم داده می‌شود */
  placement?: AdPlacement;
  position: number;
  title: string;
  subtitle?: string | null;
  imageUrl: string;
  linkType: AdLinkType;
  linkTarget?: string | null;
  startAt: Date;
  days: number;
  source?: "SELF_SERVE" | "ADMIN_CREATED";
  adminId?: string | null;
  adminNote?: string | null;
  manualPaidAmount?: number | null;
  externalName?: string | null;
  externalPhone?: string | null;
  externalRef?: string | null;
}

export type AdsResult<T> = { ok: true; value: T } | { ok: false; error: string; status: number };

/** مالکیت لینک — تبلیغ‌دهنده فقط به موجودیت خودش لینک می‌دهد (S3/S15) */
async function validateLinkOwnership(input: CreateCampaignInput): Promise<boolean> {
  if (!isOwnedLinkType(input.linkType)) return true;
  const target = String(input.linkTarget ?? "").trim();
  if (!target) return false;
  switch (input.linkType) {
    case "SHOP": {
      if (input.advertiserType !== "SHOP") return false;
      const shop = await db.user.findFirst({ where: { id: target, role: "shop", deletedAt: null }, select: { id: true } });
      return Boolean(shop && (shop.id === input.advertiserUserId || shop.id === input.advertiserShopId));
    }
    case "INSTALLER": {
      if (input.advertiserType !== "INSTALLER") return false;
      const profile = await db.installerProfile.findFirst({ where: { userId: target }, select: { userId: true } });
      return Boolean(profile && profile.userId === input.advertiserUserId);
    }
    case "VANETBAR": {
      if (input.advertiserType !== "VANETBAR") return false;
      const profile = await db.installerProfile.findFirst({ where: { userId: target, providerKind: "TRANSPORT" }, select: { userId: true } });
      return Boolean(profile && profile.userId === input.advertiserUserId);
    }
    case "PRODUCT": {
      const product = await db.product.findFirst({ where: { id: target }, select: { shopId: true } });
      if (!product) return false;
      if (input.advertiserType === "SHOP") return product.shopId === (input.advertiserShopId ?? input.advertiserUserId);
      return false;
    }
    default:
      return true;
  }
}

/** بررسی برخورد تاریخ با کمپین‌های موجود همان جایگاه — داخل تراکنش */
async function hasDateCollision(
  tx: Prisma.TransactionClient,
  placement: AdPlacement,
  position: number,
  startAt: Date,
  endAt: Date,
): Promise<boolean> {
  return hasDateCollisionExcluding(tx, placement, position, startAt, endAt, null);
}

/** همان بررسی برخورد با استثناکردن یک کمپین مشخص — برای تأیید ادمین (اصلاح بیلد 028) */
async function hasDateCollisionExcluding(
  tx: Prisma.TransactionClient,
  placement: AdPlacement,
  position: number,
  startAt: Date,
  endAt: Date,
  excludeCampaignId: string | null,
): Promise<boolean> {
  const conflict = await tx.adCampaign.findFirst({
    where: {
      placement,
      position,
      status: { in: ["ACTIVE", "PAUSED", "APPROVED_PENDING_PAYMENT"] },
      startAt: { lte: endAt },
      endAt: { gte: startAt },
      ...(excludeCampaignId ? { id: { not: excludeCampaignId } } : {}),
    },
    select: { id: true, status: true },
  });
  return Boolean(conflict);
}

/** تعداد کمپین فعال هم‌زمان تبلیغ‌دهنده — سقف ads.maxActiveCampaignsPerAdvertiser */
async function countActiveCampaignsOf(advertiserUserId: string): Promise<number> {
  return db.adCampaign.count({
    where: { advertiserUserId, status: { in: ["ACTIVE", "APPROVED_PENDING_PAYMENT", "PENDING_APPROVAL"] } },
  });
}

export async function createAdCampaign(input: CreateCampaignInput): Promise<AdsResult<{ campaignId: string; status: string; pricePaid: number }>> {
  const settings = await loadPlatformSettings();
  if (!settings.ads.enabled) {
    return { ok: false, error: "تبلیغات در حال حاضر غیرفعال است.", status: 400 };
  }
  await ensureAdPackages();

  const isAdminManual = input.source === "ADMIN_CREATED";
  const advertiserUserId = input.advertiserUserId || null;

  /* rate limit خرید تبلیغ — فقط سلف‌سرویس (S15) */
  if (!isAdminManual && advertiserUserId && !consumeRateLimit(`ads:create:${advertiserUserId}`, settings.ads.purchaseMaxPerUserPerDay, 86_400_000)) {
    return { ok: false, error: "سقف خرید تبلیغ در امروز پر شده است. فردا دوباره تلاش کنید.", status: 429 };
  }

  /* بسته — برای کمپین دستی EXTERNAL اختیاری است */
  const pkg = input.packageId ? await db.adPackage.findUnique({ where: { id: input.packageId } }) : null;
  if (input.packageId && (!pkg || !pkg.isActive)) {
    return { ok: false, error: "بستهٔ تبلیغ یافت نشد یا غیرفعال است.", status: 404 };
  }
  if (pkg && !isAdminManual) {
    const allowed: AdvertiserType[] = JSON.parse(pkg.allowedAdvertiserTypes) as AdvertiserType[];
    if (!allowed.includes(input.advertiserType)) {
      return { ok: false, error: "این بسته برای نقش شما قابل خرید نیست.", status: 403 };
    }
    if (!allowedPlacementsForAdvertiser(input.advertiserType).includes(pkg.placement as AdPlacement)) {
      return { ok: false, error: "این جایگاه برای نقش شما مجاز نیست.", status: 403 };
    }
  }

  const placement = (pkg?.placement ?? input.placement ?? "HOME_SLIDER") as AdPlacement;

  if (placement === "PRODUCT_GRID_BOOST" && input.linkType !== "PRODUCT") {
    return { ok: false, error: "ارتقای محصول باید به یکی از محصولات خودتان لینک شود.", status: 400 };
  }

  if (!(await validateLinkOwnership(input))) {
    return { ok: false, error: "لینک تبلیغ باید به موجودیت متعلق به خودتان اشاره کند.", status: 403 };
  }

  const days = Math.round(input.days);
  const minDays = pkg?.minDays ?? 1;
  const maxDays = pkg?.maxDays ?? 365;
  if (days < minDays || days > maxDays) {
    return {
      ok: false,
      error: `تعداد روز باید بین ${minDays} تا ${maxDays} باشد.`,
      status: 400,
    };
  }
  if (input.startAt.getTime() < Date.now() - 60_000 && !isAdminManual) {
    return { ok: false, error: "تاریخ شروع نمی‌تواند در گذشته باشد.", status: 400 };
  }
  const endAt = new Date(input.startAt.getTime() + days * 86_400_000);

  if (!isAdminManual && advertiserUserId) {
    const activeCount = await countActiveCampaignsOf(advertiserUserId);
    if (activeCount >= settings.ads.maxActiveCampaignsPerAdvertiser) {
      return {
        ok: false,
        error: `به سقف ${settings.ads.maxActiveCampaignsPerAdvertiser} کمپین فعال هم‌زمان رسیده‌اید.`,
        status: 429,
      };
    }
  }

  /* قیمت — snapshot از قیمت روزانهٔ بستهٔ لحظهٔ خرید */
  const price = calculateAdPrice(pkg?.basePriceDaily ?? 0, days, settings.ads.durationDiscountTiers);
  const isPlatformFree = input.advertiserType === "PLATFORM" || !pkg;
  const pricePaid = isPlatformFree ? 0 : input.manualPaidAmount ?? price.pricePaid;

  const status = !pkg || input.advertiserType === "PLATFORM"
    ? "ACTIVE"
    : settings.ads.requireApproval && !isAdminManual
      ? "PENDING_APPROVAL"
      : "APPROVED_PENDING_PAYMENT";

  let campaignId = "";
  try {
    await db.$transaction(async (tx) => {
      /* قفل منطقی روی (placement, position) — بررسی تصادم تاریخ داخل تراکنش (S5) */
      if (await hasDateCollision(tx, placement, input.position, input.startAt, endAt)) {
        throw new DateCollisionError();
      }
      const created = await tx.adCampaign.create({
        data: {
          advertiserType: input.advertiserType,
          advertiserUserId,
          advertiserShopId: input.advertiserShopId ?? null,
          externalAdvertiserName: input.externalName ?? null,
          externalAdvertiserPhone: input.externalPhone ?? null,
          externalAdvertiserRef: input.externalRef ?? null,
          packageId: pkg?.id ?? null,
          placement,
          position: input.position,
          title: input.title.slice(0, settings.ads.maxTitleLength),
          subtitle: input.subtitle ? input.subtitle.slice(0, settings.ads.maxSubtitleLength) : null,
          imageUrl: input.imageUrl,
          linkType: input.linkType,
          linkTarget: input.linkTarget ?? null,
          startAt: input.startAt,
          endAt,
          daysBooked: days,
          priceTotal: price.baseTotal,
          discountApplied: price.discountApplied,
          pricePaid,
          status,
          source: input.source ?? "SELF_SERVE",
          adminNote: input.adminNote ?? null,
          approvedByAdminId: input.adminId ?? null,
          approvedAt: input.adminId ? new Date() : null,
        },
      });
      campaignId = created.id;
    });
  } catch (error) {
    if (error instanceof DateCollisionError) {
      return { ok: false, error: "این جایگاه در روز انتخابی قبلاً رزرو شده است.", status: 409 };
    }
    throw error;
  }

  await writeAudit({
    actorId: input.adminId ?? advertiserUserId,
    actorRole: input.adminId ? "admin" : input.advertiserType.toLowerCase(),
    action: isAdminManual ? "AD_PLATFORM_CAMPAIGN_CREATED" : "AD_CAMPAIGN_CREATED",
    entityType: "AdCampaign",
    entityId: campaignId,
    details: {
      placement,
      position: input.position,
      days,
      pricePaid,
      advertiserType: input.advertiserType,
      status,
    },
  });

  if (status === "PENDING_APPROVAL" && advertiserUserId) {
    await notify({
      userId: advertiserUserId,
      role: notifyRoleForAdvertiser(input.advertiserType),
      type: "AD_CAMPAIGN_APPROVED",
      title: "کمپین تبلیغ در انتظار تأیید مدیریت",
      body: "پس از تأیید مدیریت، امکان پرداخت فعال می‌شود.",
      relatedOrderId: null,
    }).catch(() => undefined);
  }

  return { ok: true, value: { campaignId, status, pricePaid } };
}

class DateCollisionError extends Error {
  constructor() {
    super("AD_DATE_COLLISION");
    this.name = "DateCollisionError";
  }
}

/* ─────────── پرداخت کمپین (S3 مرحله ۵) ─────────── */

/** پرداخت از کیف پول — prisma.$transaction با Idempotency و دفتر Append-Only */
export async function payAdCampaignFromWallet(
  campaignId: string,
  advertiserUserId: string,
): Promise<AdsResult<{ status: string }>> {
  const settings = await loadPlatformSettings();
  if (!settings.ads.allowWalletPayment) {
    return { ok: false, error: "پرداخت از کیف پول در تنظیمات غیرفعال است.", status: 400 };
  }
  const campaign = await db.adCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign || campaign.advertiserUserId !== advertiserUserId) {
    return { ok: false, error: "کمپین یافت نشد.", status: 404 };
  }
  if (campaign.status === "ACTIVE") {
    return { ok: false, error: "این کمپین قبلاً پرداخت و فعال شده است.", status: 409 };
  }
  if (campaign.status !== "APPROVED_PENDING_PAYMENT") {
    return { ok: false, error: "پرداخت این کمپین تا تأیید مدیریت فعال نمی‌شود.", status: 409 };
  }

  const walletRole = walletRoleForAdvertiser(campaign.advertiserType as AdvertiserType);
  const wallet = await getOrCreateWallet(advertiserUserId, walletRole);
  const amount = campaign.pricePaid;

  if (amount > 0 && wallet.availableBalance < amount) {
    return {
      ok: false,
      error: `موجودی کیف پول کافی نیست — مبلغ ${amount.toLocaleString("fa-IR")} تومان است.`,
      status: 400,
    };
  }

  const result = await db.$transaction(async (tx) => {
    /* قفل وضعیت — فقط یک پرداخت */
    const claimed = await tx.adCampaign.updateMany({
      where: { id: campaignId, status: "APPROVED_PENDING_PAYMENT" },
      data: { status: "ACTIVE", paymentIntentRef: `wallet-ledger:${wallet.id}` },
    });
    if (claimed.count === 0) return null;

    if (amount > 0) {
      await tx.walletLedger.create({
        data: {
          userId: advertiserUserId,
          role: walletRole,
          walletId: wallet.id,
          kind: "AD_PURCHASE",
          direction: "DEBIT",
          amount,
          description: `خرید تبلیغ «${campaign.title}» — جایگاه ${campaign.position} ${campaign.placement}`,
          balanceAfter: wallet.availableBalance - amount,
        },
      });
      await tx.wallet.update({
        where: { id: wallet.id },
        data: { availableBalance: { decrement: amount } },
      });
    } else {
      /* کمپین رایگان — ledger صفر برای ردپای کامل مالی */
      await tx.walletLedger.create({
        data: {
          userId: advertiserUserId,
          role: walletRole,
          walletId: wallet.id,
          kind: "AD_PURCHASE",
          direction: "CREDIT",
          amount: 0,
          description: `کمپین تبلیغ رایگان «${campaign.title}»`,
          balanceAfter: wallet.availableBalance,
        },
      });
    }
    return { status: "ACTIVE" };
  });

  if (!result) return { ok: false, error: "این کمپین هم‌اکنون پرداخت شده است.", status: 409 };

  await notify({
    userId: advertiserUserId,
    role: notifyRoleForAdvertiser(campaign.advertiserType as AdvertiserType),
    type: "AD_CAMPAIGN_APPROVED",
    title: "کمپین تبلیغ شما فعال شد",
    body: `کمپین «${campaign.title}» پرداخت شد و از امروز فعال است.`,
  }).catch(() => undefined);

  return { ok: true, value: { status: "ACTIVE" } };
}

/* ─────────── پرداخت درگاهی کمپین (S3 مرحلهٔ ۵) ─────────── */

/**
 * شروع پرداخت کمپین با درگاه (سندباکس/زرین‌پال/...) — بیلد 028.
 *
 * وقتی کیف پول کافی نیست یا ads.allowWalletPayment خاموش است، تبلیغ‌دهنده
 * می‌تواند از طریق درگاه فعلی پرداخت کند. نیت پرداخت در مدل مستقل
 * AdPaymentIntent ثبت می‌شود تا جریان امانی PaymentIntent سفارش‌ها
 * دست‌نخورده بماند. انقضا از settings.payment.intentExpiryMinutes.
 */
export async function createAdGatewayPayment(
  campaignId: string,
  advertiserUserId: string,
  originBase: string,
): Promise<AdsResult<{ redirectUrl: string; intentId: string; gateway: string; amount: number }>> {
  const settings = await loadPlatformSettings();
  if (!settings.ads.allowGatewayPayment) {
    return { ok: false, error: "پرداخت با درگاه در تنظیمات غیرفعال است.", status: 400 };
  }
  const campaign = await db.adCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign || campaign.advertiserUserId !== advertiserUserId) {
    return { ok: false, error: "کمپین یافت نشد.", status: 404 };
  }
  if (campaign.status === "ACTIVE") {
    return { ok: false, error: "این کمپین قبلاً پرداخت و فعال شده است.", status: 409 };
  }
  if (campaign.status !== "APPROVED_PENDING_PAYMENT") {
    return { ok: false, error: "پرداخت این کمپین تا تأیید مدیریت فعال نمی‌شود.", status: 409 };
  }

  const gatewayMod = await import("@/lib/payment");
  const gateway = gatewayMod.resolveGateway(settings);
  const expiresAt = new Date(Date.now() + settings.payment.intentExpiryMinutes * 60_000);

  const intent = await db.adPaymentIntent.create({
    data: {
      campaignId,
      advertiserUserId,
      amount: campaign.pricePaid,
      gateway: gateway.id,
      status: "INITIATED",
      expiresAt,
    },
  });

  try {
    const callbackUrl = `${(settings.payment.callbackBaseUrl || originBase).replace(/\/$/, "")}/api/ads/payments/callback`;
    const result = await gateway.request(campaign.pricePaid, callbackUrl, {
      intentId: intent.id,
      campaignTitle: campaign.title,
      kind: "AD_PURCHASE",
    });
    await db.adPaymentIntent.update({ where: { id: intent.id }, data: { authority: result.authority } });
    await writeAudit({
      actorId: advertiserUserId,
      actorRole: "advertiser",
      action: "AD_GATEWAY_PAYMENT_STARTED",
      entityType: "AdPaymentIntent",
      entityId: intent.id,
      details: { campaignId, amount: campaign.pricePaid, gateway: gateway.id },
    });
    return { ok: true, value: { redirectUrl: result.redirectUrl, intentId: intent.id, gateway: gateway.id, amount: campaign.pricePaid } };
  } catch (error) {
    await db.adPaymentIntent.update({
      where: { id: intent.id },
      data: { status: "FAILED", metadata: JSON.stringify({ error: String(error instanceof Error ? error.message : error) }) },
    });
    return {
      ok: false,
      error: error instanceof Error && error.name === "GatewayNotConfiguredError"
        ? "درگاه پرداخت پیکربندی نشده است — با پشتیبانی تماس بگیرید یا از کیف پول استفاده کنید."
        : "شروع پرداخت در درگاه ناموفق بود — دوباره تلاش کنید.",
      status: 502,
    };
  }
}

/** جزئیات نیت پرداخت تبلیغ — برای صفحهٔ تأیید شبیه‌سازی درگاه (مالک یا ادمین) */
export async function getAdPaymentIntentDetail(
  intentId: string,
  viewer: { userId: string; isAdmin: boolean },
): Promise<
  | { ok: false; error: string; status: number }
  | {
      ok: true;
      value: {
        id: string;
        campaignId: string;
        campaignTitle: string;
        amount: number;
        gateway: string;
        status: string;
        refId: string | null;
        cardMask: string | null;
        createdAt: string;
      };
    }
> {
  const intent = await db.adPaymentIntent.findUnique({ where: { id: intentId }, include: { campaign: { select: { title: true } } } });
  if (!intent) return { ok: false, error: "تراکنش یافت نشد.", status: 404 };
  if (!viewer.isAdmin && intent.advertiserUserId !== viewer.userId) {
    return { ok: false, error: "این تراکنش متعلق به شما نیست.", status: 403 };
  }
  return {
    ok: true,
    value: {
      id: intent.id,
      campaignId: intent.campaignId,
      campaignTitle: intent.campaign.title,
      amount: intent.amount,
      gateway: intent.gateway,
      status: intent.status,
      refId: intent.refId,
      cardMask: intent.cardMask,
      createdAt: intent.createdAt.toISOString(),
    },
  };
}

/**
 * ثبت نتیجهٔ پرداخت درگاه — مسیر مشترک POST سندباکس و GET redirect واقعی.
 * claim وضعیت داخل تراکنش: کمپین فقط از APPROVED_PENDING_PAYMENT به ACTIVE
 * می‌رود؛ دوباره‌پرداختن ۴۰۹ می‌دهد. ردیف AD_PURCHASE با balanceAfter بدون
 * تغییر کیف (پول از درگاه آمده، نه از کیف) ثبت می‌شود تا گزارش درآمد کامل بماند.
 */
export async function captureAdGatewayPayment(
  intentId: string,
  authority: string,
  verify: { success: boolean; refId: string | null; cardMask: string | null },
): Promise<{ ok: boolean; error?: string; httpStatus?: number; campaignId?: string; refId?: string | null }> {
  const intent = await db.adPaymentIntent.findUnique({ where: { id: intentId }, include: { campaign: true } });
  if (!intent) return { ok: false, error: "تراکنش یافت نشد.", httpStatus: 404 };
  if (intent.status === "CAPTURED") {
    /* idempotent — رسید واقعی، بدون تغییر دوباره */
    return { ok: true, campaignId: intent.campaignId, refId: intent.refId };
  }
  if (intent.expiresAt.getTime() < Date.now()) {
    await db.adPaymentIntent.update({ where: { id: intentId }, data: { status: "FAILED", metadata: JSON.stringify({ error: "انقضای تراکنش" }) } });
    return { ok: false, error: "مهلت تراکنش به پایان رسیده است — دوباره تلاش کنید.", httpStatus: 410 };
  }

  if (!verify.success) {
    await db.adPaymentIntent.update({
      where: { id: intentId },
      data: { status: "FAILED", authority, metadata: JSON.stringify({ error: "تأیید درگاه ناموفق" }) },
    });
    return { ok: false, error: "پرداخت در درگاه تأیید نشد.", httpStatus: 402 };
  }

  const campaign = intent.campaign;
  /* کمپین EXTERNAL تبلیغ‌دهندهٔ حسابی ندارد و با درگاه پرداخت نمی‌شود؛
     درگاه فقط برای سلف‌سرویس (SHOP/INSTALLER/VANETBAR) باز است. */
  const advertiserUserId = campaign.advertiserUserId;
  if (!advertiserUserId) {
    return { ok: false, error: "این کمپین تبلیغ‌دهندهٔ حسابی ندارد.", httpStatus: 400 };
  }
  const walletRole = walletRoleForAdvertiser(campaign.advertiserType as AdvertiserType);
  const wallet = await getOrCreateWallet(advertiserUserId, walletRole);

  const claimed = await db.$transaction(async (tx) => {
    const claimedIntent = await tx.adPaymentIntent.updateMany({
      where: { id: intentId, status: "INITIATED" },
      data: { status: "CAPTURED", authority, refId: verify.refId, cardMask: verify.cardMask, capturedAt: new Date() },
    });
    if (claimedIntent.count === 0) return null;
    const claimedCampaign = await tx.adCampaign.updateMany({
      where: { id: intent.campaignId, status: "APPROVED_PENDING_PAYMENT" },
      data: { status: "ACTIVE", paymentIntentRef: `ad-gateway:${intentId}` },
    });
    if (claimedCampaign.count === 0) return null;
    await tx.walletLedger.create({
      data: {
        userId: advertiserUserId,
        role: walletRole,
        walletId: wallet.id,
        kind: "AD_PURCHASE",
        direction: "DEBIT",
        amount: intent.amount,
        description: `خرید تبلیغ «${campaign.title}» با درگاه ${intent.gateway} (خارج از کیف پول)`,
        balanceAfter: wallet.availableBalance,
      },
    });
    return true;
  });

  if (!claimed) return { ok: false, error: "این تراکنش قبلاً نهایی شده است.", httpStatus: 409 };

  await writeAudit({
    actorId: advertiserUserId,
    actorRole: "advertiser",
    action: "AD_GATEWAY_PAYMENT_CAPTURED",
    entityType: "AdPaymentIntent",
    entityId: intentId,
    details: { campaignId: intent.campaignId, amount: intent.amount, refId: verify.refId, gateway: intent.gateway },
  });

  await notify({
    userId: advertiserUserId,
    role: notifyRoleForAdvertiser(campaign.advertiserType as AdvertiserType),
    type: "AD_CAMPAIGN_APPROVED",
    title: "کمپین تبلیغ شما فعال شد",
    body: `کمپین «${campaign.title}» با پرداخت درگاه فعال شد.`,
  }).catch(() => undefined);

  return { ok: true, campaignId: intent.campaignId, refId: verify.refId };
}

/** ثبت شکست پرداخت درگاه — از هر دو مسیر POST/GET */
export async function failAdGatewayPayment(intentId: string, authority: string, reason: string): Promise<void> {
  await db.adPaymentIntent.updateMany({
    where: { id: intentId, status: "INITIATED" },
    data: { status: "FAILED", authority, metadata: JSON.stringify({ error: reason.slice(0, 200) }) },
  });
}

/* ─────────── بازگشت وجه کمپین — رد ادمین / لغو ─────────── */

/** لغو کمپین توسط تبلیغ‌دهنده — قبل از شروع بازگشت کامل؛ بعد از شروع طبق تنظیمات (S3) */
export async function cancelAdCampaign(
  campaignId: string,
  actor: { userId: string; isAdmin: boolean; adminId?: string },
): Promise<AdsResult<{ refund: number }>> {
  const settings = await loadPlatformSettings();
  const campaign = await db.adCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign) return { ok: false, error: "کمپین یافت نشد.", status: 404 };
  if (!actor.isAdmin && campaign.advertiserUserId !== actor.userId) {
    return { ok: false, error: "این کمپین متعلق به شما نیست.", status: 403 };
  }
  if (["EXPIRED", "CANCELLED", "REJECTED"].includes(campaign.status)) {
    return { ok: false, error: "این کمپین قبلاً پایان یافته است.", status: 409 };
  }
  if (!consumeRateLimit(`ads:cancel:${actor.userId}`, settings.ads.cancelMaxPerUserPerDay, 86_400_000)) {
    return { ok: false, error: "سقف انصراف در امروز پر شده است.", status: 429 };
  }

  const started = campaign.startAt.getTime() <= Date.now();
  const policy = !started
    ? "FULL"
    : settings.ads.refundPolicyOnCancelMidRun === "FULL_REFUND"
      ? "FULL"
      : settings.ads.refundPolicyOnCancelMidRun === "PRORATED_REFUND"
        ? "PRORATED"
        : "NONE";

  let refundedAmount = 0;
  await db.$transaction(async (tx) => {
    await tx.adCampaign.update({ where: { id: campaignId }, data: { status: "CANCELLED" } });
    if (campaign.advertiserUserId) {
      const walletRole = walletRoleForAdvertiser(campaign.advertiserType as AdvertiserType);
      const wallet = await findWallet(campaign.advertiserUserId, walletRole);
      if (wallet && campaign.pricePaid > 0 && campaign.paymentIntentRef) {
        /* اصلاح بیلد 028 — بازگشت وجه فقط برای کمپین واقعاً پرداخت‌شده */
        let refund = 0;
        if (policy === "FULL") refund = campaign.pricePaid;
        else if (policy === "PRORATED") {
          const totalMs = campaign.endAt.getTime() - campaign.startAt.getTime();
          const elapsedMs = Math.max(0, Date.now() - campaign.startAt.getTime());
          refund = Math.round(campaign.pricePaid * Math.max(0, 1 - elapsedMs / Math.max(1, totalMs)));
        }
        refundedAmount = refund;
        if (refund > 0) {
          await tx.wallet.update({
            where: { id: wallet.id },
            data: { availableBalance: { increment: refund } },
          });
          await tx.walletLedger.create({
            data: {
              userId: campaign.advertiserUserId,
              role: walletRole,
              walletId: wallet.id,
              kind: "AD_REFUND",
              direction: "CREDIT",
              amount: refund,
              description: `بازگشت وجه لغو کمپین «${campaign.title}»`,
              balanceAfter: wallet.availableBalance + refund,
            },
          });
        }
      }
    }
  });

  await writeAudit({
    actorId: actor.adminId ?? actor.userId,
    actorRole: actor.isAdmin ? "admin" : "advertiser",
    action: "AD_CAMPAIGN_CANCELLED",
    entityType: "AdCampaign",
    entityId: campaignId,
    details: { policy, started },
  });

  if (campaign.advertiserUserId) {
    await notify({
      userId: campaign.advertiserUserId,
      role: notifyRoleForAdvertiser(campaign.advertiserType as AdvertiserType),
      type: "AD_CAMPAIGN_REJECTED",
      title: "کمپین تبلیغ لغو شد",
      body:
        policy === "FULL"
          ? "مبلغ پرداختی به‌طور کامل به کیف پول شما بازگشت داده شد."
          : policy === "PRORATED"
            ? "بازگشت وجه به‌تناسب روزهای باقی‌مانده به کیف پول شما واریز شد."
            : "طبق سیاست لغو پس از شروع، بازگشت وجه انجام نمی‌شود.",
    }).catch(() => undefined);
  }

  return { ok: true, value: { refund: refundedAmount } };
}

/* ─────────── اقدام‌های ادمین (S7) ─────────── */

export async function adminApproveCampaign(
  campaignId: string,
  admin: { id: string; displayName: string },
): Promise<AdsResult<{ status: string }>> {
  const campaign = await db.adCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign) return { ok: false, error: "کمپین یافت نشد.", status: 404 };
  if (campaign.status !== "PENDING_APPROVAL") {
    return { ok: false, error: "فقط کمپین در انتظار تأیید قابل پذیرش است.", status: 409 };
  }

  /* اصلاح بیلد 028 — تأیید همیشه به «APPROVED_PENDING_PAYMENT» می‌رود؛
     فعال‌سازی فقط پس از پرداخت (کیف پول یا درگاه) رخ می‌دهد تا هیچ کمپینی
     بدون پرداخت فعال نشود. بررسی برخورد تاریخ هم داخل تراکنش انجام می‌شود
     تا دو کمپین PENDING_APPROVAL برای همان جایگاه هرگز هم‌زمان فعال نشوند. */
  const nextStatus = "APPROVED_PENDING_PAYMENT";
  try {
    await db.$transaction(async (tx) => {
      if (
        await hasDateCollisionExcluding(tx, campaign.placement as AdPlacement, campaign.position, campaign.startAt, campaign.endAt, campaignId)
      ) {
        throw new DateCollisionError();
      }
      const claimed = await tx.adCampaign.updateMany({
        where: { id: campaignId, status: "PENDING_APPROVAL" },
        data: { status: nextStatus, approvedByAdminId: admin.id, approvedAt: new Date() },
      });
      if (claimed.count === 0) throw new DateCollisionError();
    });
  } catch (error) {
    if (error instanceof DateCollisionError) {
      return {
        ok: false,
        error: "این جایگاه در این تاریخ‌ها پیش‌تر به کمپین دیگری اختصاص یافته است — تأیید این کمپین ممکن نیست.",
        status: 409,
      };
    }
    throw error;
  }
  await writeAudit({
    actorId: admin.id,
    actorName: admin.displayName,
    actorRole: "admin",
    action: "AD_CAMPAIGN_APPROVED",
    entityType: "AdCampaign",
    entityId: campaignId,
    details: { nextStatus },
  });
  if (campaign.advertiserUserId) {
    await notify({
      userId: campaign.advertiserUserId,
      role: notifyRoleForAdvertiser(campaign.advertiserType as AdvertiserType),
      type: "AD_CAMPAIGN_APPROVED",
      title: "کمپین تبلیغ شما تأیید شد",
      body: `کمپین «${campaign.title}» تأیید شد — اکنون می‌توانید پرداخت را انجام دهید.`,
    }).catch(() => undefined);
  }
  return { ok: true, value: { status: nextStatus } };
}

export async function adminRejectCampaign(
  campaignId: string,
  admin: { id: string; displayName: string },
  reason: string,
): Promise<AdsResult<{ refunded: boolean }>> {
  const campaign = await db.adCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign) return { ok: false, error: "کمپین یافت نشد.", status: 404 };
  if (["REJECTED", "CANCELLED", "EXPIRED"].includes(campaign.status)) {
    return { ok: false, error: "وضعیت فعلی کمپین قابل رد شدن نیست.", status: 409 };
  }
  if (!reason.trim()) return { ok: false, error: "دلیل رد الزامی است.", status: 400 };

  await db.$transaction(async (tx) => {
    await tx.adCampaign.update({
      where: { id: campaignId },
      data: { status: "REJECTED", rejectionReason: reason.slice(0, 300) },
    });
    if (campaign.advertiserUserId && campaign.pricePaid > 0 && campaign.paymentIntentRef) {
      /* اصلاح بیلد 028 — بازگشت وجه فقط برای کمپین واقعاً پرداخت‌شده
         (paymentIntentRef پس از پرداخت کیف/درگاه ست می‌شود) */
      const walletRole = walletRoleForAdvertiser(campaign.advertiserType as AdvertiserType);
      const wallet = await findWallet(campaign.advertiserUserId, walletRole);
      if (wallet) {
        await tx.wallet.update({
          where: { id: wallet.id },
          data: { availableBalance: { increment: campaign.pricePaid } },
        });
        await tx.walletLedger.create({
          data: {
            userId: campaign.advertiserUserId,
            role: walletRole,
            walletId: wallet.id,
            kind: "AD_REFUND",
            direction: "CREDIT",
            amount: campaign.pricePaid,
            description: `بازگشت وجه کمپین ردشده «${campaign.title}» — دلیل: ${reason.slice(0, 80)}`,
            balanceAfter: wallet.availableBalance + campaign.pricePaid,
          },
        });
      }
    }
  });

  await writeAudit({
    actorId: admin.id,
    actorName: admin.displayName,
    actorRole: "admin",
    action: "AD_CAMPAIGN_REJECTED",
    entityType: "AdCampaign",
    entityId: campaignId,
    details: { reason, refundedAmount: campaign.pricePaid },
  });

  if (campaign.advertiserUserId) {
    await notify({
      userId: campaign.advertiserUserId,
      role: notifyRoleForAdvertiser(campaign.advertiserType as AdvertiserType),
      type: "AD_CAMPAIGN_REJECTED",
      title: "کمپین تبلیغ شما رد شد",
      body: `دلیل: ${reason}`,
    }).catch(() => undefined);
  }
  return { ok: true, value: { refunded: campaign.pricePaid > 0 } };
}

export async function adminSetCampaignStatus(
  campaignId: string,
  admin: { id: string; displayName: string },
  action: "PAUSE" | "RESUME",
): Promise<AdsResult<{ status: string }>> {
  const campaign = await db.adCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign) return { ok: false, error: "کمپین یافت نشد.", status: 404 };
  const nextStatus = action === "PAUSE" ? "PAUSED" : "ACTIVE";
  const allowedFrom = action === "PAUSE" ? "ACTIVE" : "PAUSED";
  if (campaign.status !== allowedFrom) {
    return { ok: false, error: action === "PAUSE" ? "فقط کمپین فعال قابل توقف است." : "فقط کمپین متوقف‌شده قابل ادامه است.", status: 409 };
  }
  await db.adCampaign.update({ where: { id: campaignId }, data: { status: nextStatus } });
  await writeAudit({
    actorId: admin.id,
    actorName: admin.displayName,
    actorRole: "admin",
    action: action === "PAUSE" ? "AD_CAMPAIGN_PAUSED" : "AD_CAMPAIGN_RESUMED",
    entityType: "AdCampaign",
    entityId: campaignId,
    details: {},
  });
  return { ok: true, value: { status: nextStatus } };
}

/* ─────────── رویدادها (S6) ─────────── */

/** دیسک بدون IP/User-Agent — فقط هش یک‌طرفهٔ deviceId (S15) */
export function hashDeviceId(deviceId: string): string {
  return createHash("sha256").update(String(deviceId ?? "")).digest("hex").slice(0, 32);
}

/** حافظهٔ سشن سرور برای جلوگیری از تکرار رویداد در ۶۰ ثانیه (S2) */
const recentEventKeys = new Map<string, number>();
const EVENT_DEDUPE_MS = 60_000;

function consumeEventDedupe(key: string): boolean {
  const now = Date.now();
  const last = recentEventKeys.get(key);
  if (last && now - last < EVENT_DEDUPE_MS) return false;
  recentEventKeys.set(key, now);
  /* پاک‌سازی دوره‌ای حافظه */
  if (recentEventKeys.size > 20_000) {
    for (const [k, t] of recentEventKeys) {
      if (now - t > EVENT_DEDUPE_MS) recentEventKeys.delete(k);
    }
  }
  return true;
}

export interface AdEventInput {
  campaignId: string;
  eventType: "IMPRESSION" | "CLICK";
}

export async function ingestAdEvents(
  events: AdEventInput[],
  context: { userId?: string | null; deviceId?: string | null; platform: "WEB" | "ANDROID"; ip: string },
): Promise<AdsResult<{ accepted: number; rejected: number }>> {
  const settings = await loadPlatformSettings();
  if (!settings.ads.enabled) return { ok: false, error: "تبلیغات غیرفعال است.", status: 400 };
  if (events.length > 150) {
    return { ok: false, error: "حداکثر ۱۵۰ رویداد در هر درخواست مجاز است.", status: 400 };
  }
  if (!consumeRateLimit(`ads:events:${context.ip}`, 60, 60_000)) {
    return { ok: false, error: "درخواست‌های بیش از حد مجاز — کمی بعد تلاش کنید.", status: 429 };
  }

  const deviceIdHash = hashDeviceId(context.deviceId ?? context.ip);
  const from = new Date();
  from.setUTCHours(0, 0, 0, 0);

  const validCampaignIds = new Set(
    (await db.adCampaign.findMany({ where: { id: { in: events.map((e) => e.campaignId) } }, select: { id: true } })).map((c) => c.id),
  );

  /* شمارش روزانهٔ ایمپرشن برای کپ فرکانس */
  const impressionCounts = new Map<string, number>();
  if (context.userId || deviceIdHash) {
    const grouped = await db.adEvent.groupBy({
      by: ["campaignId"],
      where: {
        campaignId: { in: events.map((e) => e.campaignId) },
        eventType: "IMPRESSION",
        createdAt: { gte: from },
        ...(context.userId ? { userId: context.userId } : { deviceIdHash }),
      },
      _count: { id: true },
    });
    for (const row of grouped) impressionCounts.set(row.campaignId, row._count.id);
  }

  const rows: Array<{ campaignId: string; eventType: "IMPRESSION" | "CLICK" }> = [];
  let rejected = 0;

  for (const event of events) {
    if (!validCampaignIds.has(event.campaignId)) {
      rejected += 1;
      continue;
    }
    const dedupeKey = `${event.campaignId}:${event.eventType}:${context.userId ?? deviceIdHash}`;
    if (!consumeEventDedupe(dedupeKey)) {
      rejected += 1;
      continue;
    }
    if (event.eventType === "IMPRESSION" && (impressionCounts.get(event.campaignId) ?? 0) >= settings.ads.frequencyCapPerDay) {
      rejected += 1;
      continue;
    }
    rows.push(event);
    if (event.eventType === "IMPRESSION") {
      impressionCounts.set(event.campaignId, (impressionCounts.get(event.campaignId) ?? 0) + 1);
    }
  }

  if (rows.length > 0) {
    /* unique روزانه — برای هر (کمپین، نوع رویداد، کاربر|دستگاه) فقط اولین رویداد روز unique است */
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const identityFilter = context.userId ? { userId: context.userId } : { deviceIdHash };
    const uniquenessChecks = new Map<string, boolean>();
    const uniqueIdentityGroups = [...new Set(rows.map((row) => `${row.campaignId}:${row.eventType}`))];
    for (const key of uniqueIdentityGroups) {
      const [campaignId, eventType] = key.split(":");
      const existing = await db.adEvent.findFirst({
        where: {
          campaignId,
          eventType,
          createdAt: { gte: today },
          ...identityFilter,
        },
        select: { id: true },
      });
      uniquenessChecks.set(key, existing === null);
    }

    await db.adEvent.createMany({
      data: rows.map((row) => ({
        campaignId: row.campaignId,
        eventType: row.eventType,
        userId: context.userId ?? null,
        deviceIdHash,
        platform: context.platform,
      })),
    });

    /* upsert آمار روزانه */
    for (const row of rows) {
      const uniqueForToday = uniquenessChecks.get(`${row.campaignId}:${row.eventType}`) ?? false;
      await db.adImpression.upsert({
        where: { campaignId_date: { campaignId: row.campaignId, date: today } },
        create: {
          campaignId: row.campaignId,
          date: today,
          impressions: row.eventType === "IMPRESSION" ? 1 : 0,
          uniqueImpressions: row.eventType === "IMPRESSION" && uniqueForToday ? 1 : 0,
          clicks: row.eventType === "CLICK" ? 1 : 0,
          uniqueClicks: row.eventType === "CLICK" && uniqueForToday ? 1 : 0,
        },
        update:
          row.eventType === "IMPRESSION"
            ? {
                impressions: { increment: 1 },
                ...(uniqueForToday ? { uniqueImpressions: { increment: 1 } } : {}),
              }
            : {
                clicks: { increment: 1 },
                ...(uniqueForToday ? { uniqueClicks: { increment: 1 } } : {}),
              },
      });
    }
  }

  return { ok: true, value: { accepted: rows.length, rejected } };
}

/* ─────────── آمار تبلیغ‌دهنده (S6) ─────────── */

export interface AdvertiserCampaignStats {
  id: string;
  title: string;
  placement: string;
  position: number;
  status: string;
  startAt: string;
  endAt: string;
  daysBooked: number;
  priceTotal: number;
  discountApplied: number;
  pricePaid: number;
  impressions: number;
  uniqueImpressions: number;
  clicks: number;
  uniqueClicks: number;
  ctr: number;
  costPerClick: number;
  remainingDays: number;
  rejectionReason: string | null;
}

/** تایپ جمع آمار برای خواندن امن مقدارهای nullable */
interface AdImpressionSum {
  impressions?: number | null;
  uniqueImpressions?: number | null;
  clicks?: number | null;
  uniqueClicks?: number | null;
}

export async function getAdvertiserStats(advertiserUserId: string): Promise<AdvertiserCampaignStats[]> {
  const campaigns = await db.adCampaign.findMany({
    where: { advertiserUserId },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  const stats = await db.adImpression.groupBy({
    by: ["campaignId"],
    where: { campaignId: { in: campaigns.map((c) => c.id) } },
    _sum: { impressions: true, uniqueImpressions: true, clicks: true, uniqueClicks: true },
  });
  const statMap = new Map<string, AdImpressionSum>(stats.map((row) => [row.campaignId, row._sum]));

  return campaigns.map((campaign) => {
    const sums = statMap.get(campaign.id) ?? {};
    const impressions = sums.impressions ?? 0;
    const uniqueImpressions = sums.uniqueImpressions ?? 0;
    const clicks = sums.clicks ?? 0;
    const uniqueClicks = sums.uniqueClicks ?? 0;
    return {
      id: campaign.id,
      title: campaign.title,
      placement: campaign.placement,
      position: campaign.position,
      status: campaign.status,
      startAt: campaign.startAt.toISOString(),
      endAt: campaign.endAt.toISOString(),
      daysBooked: campaign.daysBooked,
      priceTotal: campaign.priceTotal,
      discountApplied: campaign.discountApplied,
      pricePaid: campaign.pricePaid,
      impressions,
      uniqueImpressions,
      clicks,
      uniqueClicks,
      ctr: ctrPercent(uniqueClicks, uniqueImpressions),
      costPerClick: uniqueClicks > 0 ? Math.round(campaign.pricePaid / uniqueClicks) : 0,
      remainingDays: Math.max(0, Math.ceil((campaign.endAt.getTime() - Date.now()) / 86_400_000)),
      rejectionReason: campaign.rejectionReason,
    };
  });
}

/* ─────────── درآمد ادمین (S7) ─────────── */

export interface AdsRevenueView {
  today: number;
  sevenDays: number;
  thirtyDays: number;
  selfServe: number;
  manual: number;
  previousThirtyDays: number;
  activeCampaigns: number;
  averageCtr: number;
  topPlacement: string | null;
}

export async function getAdsRevenue(): Promise<AdsRevenueView> {
  const now = Date.now();
  const fromToday = new Date();
  fromToday.setUTCHours(0, 0, 0, 0);
  const fromSeven = new Date(now - 7 * 86_400_000);
  const fromThirty = new Date(now - 30 * 86_400_000);
  const fromPrevThirty = new Date(now - 60 * 86_400_000);

  /* درآمد کیف پولی — دفتر Append-Only (منبع حقیقت پول واقعی) */
  const sumLedger = async (from: Date, to?: Date): Promise<number> => {
    const rows = await db.walletLedger.aggregate({
      where: {
        kind: "AD_PURCHASE",
        direction: "DEBIT",
        createdAt: { gte: from, ...(to ? { lte: to } : {}) },
      },
      _sum: { amount: true },
    });
    return rows._sum.amount ?? 0;
  };

  /* تفکیک سلف‌سرویس / دستی — از snapshot مبلغ کمپین‌های پرداخت‌شده */
  const sumCampaignsBySource = async (from: Date, to?: Date, source?: string): Promise<number> => {
    const rows = await db.adCampaign.aggregate({
      where: {
        pricePaid: { gt: 0 },
        status: { in: ["ACTIVE", "PAUSED", "EXPIRED"] },
        createdAt: { gte: from, ...(to ? { lte: to } : {}) },
        ...(source ? { source } : {}),
      },
      _sum: { pricePaid: true },
    });
    return rows._sum.pricePaid ?? 0;
  };

  const [today, sevenDays, thirtyDays, prevThirty, selfServe, manual] = await Promise.all([
    sumLedger(fromToday),
    sumLedger(fromSeven),
    sumLedger(fromThirty),
    sumLedger(fromPrevThirty, fromThirty),
    sumCampaignsBySource(fromThirty, undefined, "SELF_SERVE"),
    sumCampaignsBySource(fromThirty, undefined, "ADMIN_CREATED"),
  ]);

  const activeCampaigns = await db.adCampaign.count({ where: { status: "ACTIVE" } });

  const impressionAgg = await db.adImpression.aggregate({
    where: { date: { gte: fromSeven } },
    _sum: { impressions: true, uniqueImpressions: true, clicks: true, uniqueClicks: true },
  });
  const averageCtr = ctrPercent(impressionAgg._sum.uniqueClicks ?? 0, impressionAgg._sum.uniqueImpressions ?? 0);

  const placementGroups = await db.adCampaign.groupBy({
    by: ["placement"],
    where: { source: "SELF_SERVE", pricePaid: { gt: 0 }, createdAt: { gte: fromThirty } },
    _sum: { pricePaid: true },
  });
  const top = placementGroups.sort((a, b) => (b._sum.pricePaid ?? 0) - (a._sum.pricePaid ?? 0))[0];

  return {
    today,
    sevenDays,
    thirtyDays,
    selfServe,
    manual,
    previousThirtyDays: prevThirty,
    activeCampaigns,
    averageCtr,
    topPlacement: top?.placement ?? null,
  };
}

/* ─────────── استعلام (S4) ─────────── */

export interface AdInquiryInput {
  businessName: string;
  contactName: string;
  phone: string;
  email?: string | null;
  placement: string;
  daysIntended: number;
  budget?: string | null;
  message: string;
}

export async function submitAdInquiry(
  input: AdInquiryInput,
  ip: string,
): Promise<AdsResult<{ id: string }>> {
  const settings = await loadPlatformSettings();
  if (!consumeRateLimit(`ads:inquiry:${ip}`, settings.ads.inquiryMaxPerIpPerDay, 86_400_000)) {
    return { ok: false, error: "سقف استعلام در امروز پر شده است. فردا دوباره تلاش کنید.", status: 429 };
  }
  if (!input.businessName.trim() || !input.contactName.trim() || !/^0\d{10}$/.test(input.phone.replace(/\D/g, ""))) {
    return { ok: false, error: "نام کسب‌وکار، نام رابط و شماره تماس معتبر الزامی است.", status: 400 };
  }
  if (!input.message.trim()) return { ok: false, error: "متن توضیحات الزامی است.", status: 400 };
  const inquiry = await db.adInquiry.create({
    data: {
      businessName: input.businessName.trim().slice(0, 120),
      contactName: input.contactName.trim().slice(0, 120),
      phone: input.phone.trim().slice(0, 20),
      email: input.email?.trim().slice(0, 160) || null,
      placement: input.placement,
      daysIntended: Math.max(1, Math.min(365, Math.round(input.daysIntended))),
      budget: input.budget?.trim().slice(0, 120) || null,
      message: input.message.trim().slice(0, 2000),
    },
  });
  await writeAudit({
    action: "AD_INQUIRY_HANDLED",
    entityType: "AdInquiry",
    entityId: inquiry.id,
    details: { event: "submitted", ip },
  });
  return { ok: true, value: { id: inquiry.id } };
}
