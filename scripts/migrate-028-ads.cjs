/**
 * بیلد 028 — مهاجرت دادهٔ idempotent تبلیغات (S1 سند مادر).
 *
 * بنرهای فعلی PlatformSettings.banners (از بیلد 020) به AdCampaign با
 * source=LEGACY_BANNER و advertiserType=PLATFORM و pricePaid=0 منتقل می‌شوند.
 * بازهٔ شروع/پایان همان بازهٔ بنر است؛ اگر بازه ست نشده باشد بازهٔ پیش‌فرض
 * ۹۰ روز از الان گرفته می‌شود.
 *
 * اسلایدر خانه ابتدا AdCampaign فعالِ HOME_SLIDER را می‌خواند و اگر خالی بود
 * به بنر legacy برمی‌گردد — در هیچ شرایطی هر دو با هم قاطی نمی‌شوند.
 *
 * اجرا چندباره = بار دوم no-op است (کلید یکتای externalAdvertiserRef با
 * پیشوند legacy_banner:<id> — هر بنر فقط یک‌بار وارد می‌شود).
 *
 * اجرا: bun scripts/migrate-028-ads.cjs
 */
const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();

const LEGACY_DAYS = 90;
const SLIDER_MAX_SLIDES = 6;

async function main() {
  await db.$ensureSeedDefaultsIfMissing?.().catch?.(() => undefined);

  const settingsRow = await db.platformSettings.findUnique({ where: { id: "singleton" } });
  if (!settingsRow) {
    console.log("migrate-028] PlatformSettings یافت نشد — اجرای seed لازم است. پایان بدون تغییر.");
    return;
  }
  let settings;
  try {
    settings = JSON.parse(settingsRow.dataJson);
  } catch {
    console.log("migrate-028] JSON تنظیمات نامعتبر است — پایان بدون تغییر.");
    return;
  }

  const banners = Array.isArray(settings.banners) ? settings.banners : [];
  let imported = 0;
  let skipped = 0;

  for (const banner of banners) {
    if (!banner || !banner.id || !banner.imageUrl || !banner.title) {
      skipped += 1;
      continue;
    }
    const legacyKey = `legacy_banner:${banner.id}`;
    const existing = await db.adCampaign.findFirst({ where: { externalAdvertiserRef: legacyKey } });
    if (existing) {
      skipped += 1;
      continue;
    }

    const now = new Date();
    const startAt = banner.startDate && Number.isFinite(Date.parse(banner.startDate))
      ? new Date(banner.startDate)
      : now;
    const endAt = banner.endDate && Number.isFinite(Date.parse(banner.endDate))
      ? new Date(banner.endDate)
      : new Date(now.getTime() + LEGACY_DAYS * 24 * 60 * 60 * 1000);

    const daysBooked = Math.max(1, Math.round((endAt.getTime() - startAt.getTime()) / 86_400_000));

    await db.adCampaign.create({
      data: {
        advertiserType: "PLATFORM",
        advertiserUserId: null,
        advertiserShopId: null,
        externalAdvertiserName: "بنر پلتفرم (legacy)",
        externalAdvertiserRef: legacyKey,
        packageId: null,
        placement: "HOME_SLIDER",
        position: Math.min(SLIDER_MAX_SLIDES, Math.max(1, Math.round(Number(banner.sortOrder) || imported + 1))),
        title: String(banner.title).slice(0, 120),
        subtitle: banner.subtitle ? String(banner.subtitle).slice(0, 200) : null,
        imageUrl: String(banner.imageUrl),
        linkType: String(banner.linkType ?? "NONE"),
        linkTarget: banner.linkTarget ? String(banner.linkTarget) : null,
        startAt,
        endAt,
        daysBooked,
        priceTotal: 0,
        discountApplied: 0,
        pricePaid: 0,
        status: banner.isActive ? "ACTIVE" : "PAUSED",
        source: "LEGACY_BANNER",
        adminNote: "مهاجرت خودکار بنر بیلد 020 به کمپین تبلیغات — بیلد 028",
      },
    });
    imported += 1;
  }

  const totalLegacy = await db.adCampaign.count({ where: { source: "LEGACY_BANNER" } });
  console.log("migrate-028] results:");
  console.log(`  بنرهای موجود در تنظیمات: ${banners.length}`);
  console.log(`  تازه وارد‌شده: ${imported}`);
  console.log(`  رد‌شده (تکرار/ناقص): ${skipped}`);
  console.log(`  کل کمپین‌های legacy در دیتابیس: ${totalLegacy}`);
  if (imported === 0 && banners.length > 0) {
    console.log("  → no-op: همهٔ بنرها قبلاً منتقل شده‌اند.");
  }
}

main()
  .catch((error) => {
    console.error("migrate-028] خطا:", error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
