import { db } from "@/lib/db";
import { ADMIN_ROLE_FA, type AdminRole } from "@shared/admin-rbac";
import { DEFAULT_PLATFORM_SETTINGS } from "@shared/platform-settings";
import {
  SEED_SHOWCASE_INSTALLERS,
  SEED_SHOWCASE_SHOPS,
  type ShowcaseInstaller,
} from "@shared/installer-catalog";
import { MAX_SECONDARY_TRADES } from "@shared/trades";
import { hashPassword } from "@/server/password";
import { rebuildSearchIndexesForWeb, ensureSearchTablesReady } from "@/server/search-indexer";

/**
 * Seed غیرتکراری سیستم — فقط بار اول اجرا:
 * ۱) ردیف Singleton تنظیمات پویا با مقادیر پیش‌فرض
 * ۲) پنج حساب مدیریتی با شماره‌های Sandbox
 *
 * فاز ۲ گام ۳ (0.1.3) — دستور مالک:
 * - همه حساب‌های پیش‌فرض/آزمایشی (۵ مدیر Sandbox و هر حساب قدیمی بدون رمز)
 *   رمز پیش‌فرض «123456» می‌گیرند تا حتی وقتی otpEnabled خاموش است، بدون
 *   تغییر تنظیمات مستقیماً با موبایل + رمز 123456 قابل ورود و تست باشند.
 * - شماره‌های مدیریتی فقط برای محیط آزمایشی این فاز هستند؛ در استقرار عملیاتی
 *   باید سرویس پیامک واقعی و رمزهای اختصاصی جایگزین شود (ثبت‌شده در ROADMAP).
 *
 * گام ۴ بخش اول (0.1.4): ویترین نصاب‌های نمونه + فروشگاه‌های دکوراسیون +
 * حساب مشتری Sandbox (همگام با اپ موبایل) با کیف پول نمایشی.
 */

/** رمز پیش‌فرض حساب‌های آزمایشی/Seed (دستور مالک — نسخه 0.1.3) */
export const SEED_DEFAULT_PASSWORD = "123456";

const ADMIN_SEED: readonly { phone: string; role: AdminRole }[] = [
  { phone: "09120000001", role: "super_admin" },
  { phone: "09120000002", role: "ops_manager" },
  { phone: "09120000003", role: "finance_manager" },
  { phone: "09120000004", role: "support_specialist" },
  { phone: "09120000005", role: "auditor" },
];

export const ADMIN_SEED_ACCOUNTS = ADMIN_SEED.map(({ phone, role }) => ({
  phone,
  role,
  title: ADMIN_ROLE_FA[role].title,
  description: ADMIN_ROLE_FA[role].description,
}));

/** حالت نمایشی (Demo Mode) — برای سوییچر سریع مالک؛ با env قابل خاموش شدن است */
export function isDemoModeEnabled(): boolean {
  return process.env.NIROOKAR_DEMO_MODE !== "false";
}

let seedPromise: Promise<void> | null = null;

async function runSeed(): Promise<void> {
  // ۱) تنظیمات پویا — اگر وجود نداشت با پیش‌فرض ساخته می‌شود
  let settingsRow = await db.platformSettings.findUnique({ where: { id: "singleton" } });
  if (!settingsRow) {
    settingsRow = await db.platformSettings.create({
      data: { id: "singleton", dataJson: JSON.stringify(DEFAULT_PLATFORM_SETTINGS) },
    });
  }

  // ۱-ب) بیلد 010 (دستور مالک): مهاجرت یک‌باره شهر پیش‌فرض — اگر مقدار ذخیره‌شده
  // هنوز همان مقدار اولیه قدیمی [تهران] باشد به [بم] ارتقا می‌یابد؛ هر تنظیم
  // شخصی‌سازی‌شده ادمین (هر آرایه دیگری) دست‌نخورده می‌ماند.
  try {
    const parsed = JSON.parse(settingsRow.dataJson) as { cities?: unknown };
    const legacyCities = ["تهران"];
    if (
      Array.isArray(parsed.cities) &&
      parsed.cities.length === legacyCities.length &&
      parsed.cities.every((city, index) => city === legacyCities[index])
    ) {
      await db.platformSettings.update({
        where: { id: "singleton" },
        data: { dataJson: JSON.stringify({ ...parsed, cities: DEFAULT_PLATFORM_SETTINGS.cities }) },
      });
    }
  } catch {
    // داده خراب — دست نمی‌زنیم؛ ادمین از پنل اصلاح می‌کند
  }

  // ── بیلد 026 — صفحات قانونی: پیش‌نویس پیش‌فرض منتشرشده تا لینک منوها همیشه کار کند ──
  try {
    const { LEGAL_PAGE_SLUGS, LEGAL_PAGE_TITLE_FA, LEGAL_DRAFT_BODY, CURRENT_TERMS_VERSION } =
      await import("@shared/auth-core");
    for (const slug of LEGAL_PAGE_SLUGS) {
      const existing = await db.legalPage.findUnique({ where: { slug } });
      if (!existing) {
        await db.legalPage.create({
          data: {
            slug,
            title: LEGAL_PAGE_TITLE_FA[slug] ?? slug,
            body: LEGAL_DRAFT_BODY,
            version: CURRENT_TERMS_VERSION,
            isPublished: true,
            updatedByName: "سیستم (پیش‌نویس اولیه)",
          },
        });
      }
    }
  } catch {
    // seed قانونی هرگز استارت را نمی‌شکند
  }

  // ── بیلد 026 — مهاجرت idempotent providerKind برای پرونده‌های نصاب موجود ──
  try {
    const { deriveProviderKind } = await import("@shared/trades");
    const stale = await db.installerProfile.findMany({
      where: { providerKind: "SERVICE" },
      select: { id: true, mainTrade: true, providerKind: true },
    });
    for (const profile of stale) {
      const derived = deriveProviderKind(profile.mainTrade);
      if (derived !== profile.providerKind) {
        await db.installerProfile.update({ where: { id: profile.id }, data: { providerKind: derived } });
      }
    }
  } catch {
    // مهاجرت هرگز استارت را نمی‌شکند
  }

  const seedPasswordHash = hashPassword(SEED_DEFAULT_PASSWORD);

  // ۲) حساب‌های مدیریتی Sandbox — upsert تا تغییر نقش بعدی هم اعمال شود + رمز پیش‌فرض 123456
  for (const admin of ADMIN_SEED) {
    // یکتایی به‌ازای هر نقش: جستجو با ترکیب (phone, role)
    const existing = await db.user.findFirst({ where: { phone: admin.phone, role: admin.role } });
    if (!existing) {
      await db.user.create({
        data: {
          phone: admin.phone,
          role: admin.role,
          displayName: ADMIN_ROLE_FA[admin.role].title,
          passwordHash: seedPasswordHash,
        },
      });
    } else if (existing.passwordHash === null) {
      await db.user.update({
        where: { id: existing.id },
        data: { passwordHash: seedPasswordHash },
      });
    }
  }

  // ۳) هر حساب آزمایشی قدیمی بدون رمز (مثلاً ساخته‌شده با جریان OTP فاز قبل)
  //    هم رمز پیش‌فرض 123456 می‌گیرد تا با خاموش بودن OTP قابل ورود باشد.
  await db.user.updateMany({
    where: { passwordHash: null },
    data: { passwordHash: seedPasswordHash },
  });

  // ۴) ویترین نصاب‌های نمونه + فروشگاه‌های دکوراسیون (گام ۴ بخش اول — 0.1.4)
  //    غیرتکراری: با شماره موبایل اختصاصی Seed چک می‌شود.
  //    ⚠️ شهر هیچ‌گاه روی شهر خاصی هاردکد نمی‌شود — برچسب پویا «شهر شما».
  await seedShowcaseShowshops(seedPasswordHash);
  await seedShowcaseInstallers(seedPasswordHash);
  await seedAffiliationApprovals();

  // ۵) حساب مشتری Sandbox همگام با اپ موبایل + کیف پول نمایشی
  //    (شماره/رمز همان حساب آزمایشی موبایل — برای تست یکپارچه وب و اپ)
  const sandboxCustomer = await db.user.findFirst({
    where: { phone: "09120000010", role: "customer" },
  });
  let sandboxCustomerId: string | null = sandboxCustomer?.id ?? null;
  if (!sandboxCustomer) {
    try {
      const created = await db.user.create({
        data: {
          phone: "09120000010",
          role: "customer",
          displayName: "سارا محمدی",
          nationalId: "0012345679",
          passwordHash: seedPasswordHash,
        },
      });
      sandboxCustomerId = created.id;
      await db.customerProfile.create({
        data: { userId: created.id, city: "شهر شما" },
      });
    } catch {
      // تداخل احتمالی کد ملی با حساب واقعی مالک — seed نباید کل سیستم را بشکند
      const fallback = await db.user.findFirst({ where: { phone: "09120000010", role: "customer" } });
      sandboxCustomerId = fallback?.id ?? null;
    }
  } else if (sandboxCustomer.passwordHash === null) {
    await db.user.update({
      where: { id: sandboxCustomer.id },
      data: { passwordHash: seedPasswordHash },
    });
  }

  const existingCustomerProfile = sandboxCustomerId
    ? await db.customerProfile.findUnique({ where: { userId: sandboxCustomerId } })
    : null;
  if (sandboxCustomerId && !existingCustomerProfile) {
    await db.customerProfile.create({ data: { userId: sandboxCustomerId, city: "شهر شما" } });
  }

  // ۶) کیف پول نمونه مشتری Sandbox — موجودی نمایشی برای پیش‌نمایش پنل مشتری
  if (sandboxCustomerId) {
    const existingWallet = await db.customerWallet.findUnique({ where: { userId: sandboxCustomerId } });
    if (!existingWallet) {
      await db.customerWallet.create({
        data: { userId: sandboxCustomerId, balance: 2_500_000, bnplApproved: true },
      });
    }
  }
}

/** شماره موبایل ثابت حساب‌های Seed ویترین نصاب — هرگز در ویترین عمومی نمایش داده نمی‌شود */
const SHOWCASE_INSTALLER_PHONE_START = 9120000101;
const SHOWCASE_SHOP_PHONE_START = 9120000201;

/** کد ملی‌های نمونه Seed — یونیک در جدول؛ فقط برای داده نمایشی ویترین */
const SHOWCASE_NATIONAL_IDS = [
  "1010000011", "1010000012", "1010000013", "1010000014", "1010000015",
  "1010000016", "1010000017", "1010000018", "1010000019", "1010000020",
];

async function seedShowcaseShowshops(seedPasswordHash: string): Promise<void> {
  for (let index = 0; index < SEED_SHOWCASE_SHOPS.length; index += 1) {
    const shop = SEED_SHOWCASE_SHOPS[index];
    const phone = `0${SHOWCASE_SHOP_PHONE_START + index}`;
    const nationalId = `20100000${index + 1}`;
    const displayName = shop.shopName;

    let user = await db.user.findFirst({ where: { phone, role: "shop" } });
    if (!user) {
      try {
        user = await db.user.create({
          data: { phone, role: "shop", displayName, nationalId, passwordHash: seedPasswordHash },
        });
      } catch {
        // تداخل احتمالی کد ملی — این ردیف نمایشی رد می‌شود، بقیه seed ادامه می‌یابد
        continue;
      }
    }

    const existingProfile = await db.shopProfile.findUnique({ where: { userId: user.id } });
    if (!existingProfile) {
      await db.shopProfile.create({
        data: {
          userId: user.id,
          shopName: shop.shopName,
          ownerName: "مدیر فروشگاه (نمونه)",
          nationalId,
          contactPhone: phone,
          status: "ACTIVE",
          contractSignedAt: new Date(),
          verifiedByName: "مدیریت نیروکار",
          /* بیلد ۰۱۸ — دسته فروشگاه از رجیستری «فروشگاه مکمل هر شغل» */
          categoryCode: shopCategoryForSeed(shop.shopName),
        },
      });
    } else if (!existingProfile.categoryCode || existingProfile.categoryCode === "general_tools") {
      /* فروشگاه‌های Seed قدیمی — پر کردن دسته (فروشگاه‌های واقعی دست نمی‌خورند) */
      await db.shopProfile.update({
        where: { id: existingProfile.id },
        data: { categoryCode: shopCategoryForSeed(shop.shopName) },
      });
    }
  }
}

/**
 * بیلد ۰۱۸ — نگاشت دسته فروشگاه‌های Seed از رجیستری SHOP_CATEGORIES_REGISTRY.
 * دسته‌های تخصصی بر اساس شرح هر فروشگاه نمونه؛ پیش‌فرض general_tools.
 */
function shopCategoryForSeed(shopName: string): string {
  if (shopName.includes("انبار مرکزی دکوراسیون")) return "marble_sheet_supplier";
  if (shopName.includes("پرده")) return "curtain_fabric";
  if (shopName.includes("آریا دکور")) return "wood_shop";
  return "general_tools";
}

async function seedShowcaseInstallers(seedPasswordHash: string): Promise<void> {
  for (let index = 0; index < SEED_SHOWCASE_INSTALLERS.length; index += 1) {
    const installer: ShowcaseInstaller = SEED_SHOWCASE_INSTALLERS[index];
    const phone = `0${SHOWCASE_INSTALLER_PHONE_START + index}`;
    const nationalId = SHOWCASE_NATIONAL_IDS[index] ?? `10100001${index}`;
    const joinedAt = new Date(installer.joinedAt);

    let user = await db.user.findFirst({ where: { phone, role: "installer" } });
    if (!user) {
      try {
        user = await db.user.create({
          data: {
            phone,
            role: "installer",
            displayName: installer.fullName,
            nationalId,
            passwordHash: seedPasswordHash,
            // بیلد 013: تاریخ عضویت واقعیِ داده نمایشی برای روزشمار معنادار
            createdAt: joinedAt,
          },
        });
      } catch {
        // تداخل احتمالی کد ملی — این ردیف نمایشی رد می‌شود، بقیه seed ادامه می‌یابد
        continue;
      }
    } else if (user.createdAt.getTime() > Date.now() - 86_400_000) {
      // حساب تازه ساخته‌شده — تاریخ عضویت نمایشی برای روزشمار معنادار تنظیم می‌شود
      await db.user.update({ where: { id: user.id }, data: { createdAt: joinedAt } });
    }

    let profile = await db.installerProfile.findUnique({ where: { userId: user.id } });
    if (!profile) {
      profile = await db.installerProfile.create({
        data: {
          userId: user.id,
          fullName: installer.fullName,
          nationalId,
          city: "شهر شما",
          workHistory: installer.bio,
          specialties: JSON.stringify(installer.specialties),
          status: "ACTIVE",
          contractSignedAt: installer.collateralVerified ? new Date() : null,
          verifiedByName: installer.collateralVerified ? "مدیریت نیروکار" : null,
          bio: installer.bio,
          experienceYears: installer.experienceYears,
          rating: installer.rating,
          ratingCount: installer.ratingCount,
          completedJobs: installer.completedJobs,
          collateralVerified: installer.collateralVerified,
          affiliatedShopName: installer.affiliatedShopName,
          isShowcase: true,
          // بیلد 013 — مشاغل ساختمانی + شاخص‌های اعتبار
          mainTrade: installer.mainTrade,
          secondaryTrades: JSON.stringify(installer.secondaryTrades.slice(0, MAX_SECONDARY_TRADES)),
          punctualityScore: installer.punctualityScore,
          satisfactionScore: installer.satisfactionScore,
          qualityScore: installer.qualityScore,
        },
      });
    } else {
      // مهاجرت خودکار بیلد 013: پرونده‌های قدیمی Seed بدون شغل/شاخص از کاتالوگ پر می‌شوند
      const needsUpgrade =
        profile.mainTrade === null ||
        profile.punctualityScore === null ||
        profile.satisfactionScore === null ||
        profile.qualityScore === null;
      if (needsUpgrade) {
        await db.installerProfile.update({
          where: { id: profile.id },
          data: {
            mainTrade: installer.mainTrade,
            secondaryTrades: JSON.stringify(installer.secondaryTrades.slice(0, MAX_SECONDARY_TRADES)),
            punctualityScore: installer.punctualityScore,
            satisfactionScore: installer.satisfactionScore,
            qualityScore: installer.qualityScore,
          },
        });
      }
      profile = await db.installerProfile.findUnique({ where: { userId: user.id } });
      if (!profile) continue; // محافظ تایپ — عملاً هرگز رخ نمی‌دهد
    }

    // نمونه‌کارها و نظرات — فقط بار اول (غیرتکراری)
    const itemCount = await db.portfolioItem.count({ where: { installerProfileId: profile.id } });
    if (itemCount === 0) {
      for (let itemIndex = 0; itemIndex < installer.portfolio.length; itemIndex += 1) {
        const item = installer.portfolio[itemIndex];
        await db.portfolioItem.create({
          data: {
            installerProfileId: profile.id,
            title: item.title,
            description: item.description,
            tradeId: item.tradeId ?? installer.mainTrade,
            sortOrder: itemIndex,
          },
        });
      }
    }

    const reviewCount = await db.installerReview.count({ where: { installerProfileId: profile.id } });
    if (reviewCount === 0) {
      for (const review of installer.reviews) {
        await db.installerReview.create({
          data: {
            installerProfileId: profile.id,
            authorName: review.authorName,
            rating: review.rating,
            text: review.text,
          },
        });
      }
    }
  }
}

/**
 * بیلد 013 — Seed درخواست‌های اتصال نصاب‌های وابسته:
 * هر نصاب Seed که affiliatedShopName دارد، یک درخواست APPROVED به فروشگاه
 * مربوط می‌گیرد تا برچسب «نصاب منتخب فروشگاه» با داده واقعی جدول پشتیبانی شود.
 */
async function seedAffiliationApprovals(): Promise<void> {
  const shops = await db.shopProfile.findMany();
  const shopByName = new Map(shops.map((shop) => [shop.shopName, shop] as const));

  for (const installer of SEED_SHOWCASE_INSTALLERS) {
    if (!installer.affiliatedShopName) continue;
    const shop = shopByName.get(installer.affiliatedShopName);
    if (!shop) continue;

    let profile = await db.installerProfile.findFirst({
      where: { fullName: installer.fullName },
    });
    if (!profile) continue;

    const existing = await db.affiliationRequest.findFirst({
      where: { installerId: profile.id, shopId: shop.id, status: "APPROVED" },
    });
    if (existing) continue;

    await db.affiliationRequest.create({
      data: {
        installerId: profile.id,
        shopId: shop.id,
        status: "APPROVED",
        decidedAt: new Date(),
        decidedByName: "مدیریت نیروکار (Seed)",
      },
    });
  }
  // ── بیلد ۰۱۹ — جستجوی هوشمند FTS5 ──
  // تضمین جدول‌های مجازی (پس از هر db:push) + ایندکس‌سازی اولیه کامل.
  // خطا هرگز seed را نمی‌شکند؛ جستجو با فهرست خالی هم پاسخ می‌دهد.
  try {
    await ensureSearchTablesReady();
    await rebuildSearchIndexesForWeb();
  } catch (error) {
    console.error("[seed] FTS5 search index init failed:", error);
  }

  // ── بیلد 023 — پاک‌سازی خودکار مالی (بخش ۹ دستور مالک) ──
  // ۱) مهاجرت یک‌بارمصرف کیف‌های قدیمی به Wallet یکپارچه (idempotent)؛
  // ۲) auto-approve سفارش‌های HELD که deadlineشان گذشته — هیچ پولی گیر نمی‌کند؛
  // ۳) ReferralAttributionهای منقضی برای تاریخچه نگه داشته می‌شوند — بدون حذف.
  try {
    const { migrateLegacyWallets } = await import("./wallet");
    const migration = await migrateLegacyWallets();
    if (migration.customer + migration.installer > 0) {
      console.log(
        `[seed] wallet migration: ${migration.customer} customer + ${migration.installer} installer wallets migrated to unified Wallet`,
      );
    }
  } catch (error) {
    console.error("[seed] wallet migration failed:", error);
  }
  try {
    const { runAutoApprovalSweep } = await import("./escrow");
    const swept = await runAutoApprovalSweep();
    if (swept > 0) {
      console.log(`[seed] auto-approval sweep at startup: ${swept} orders processed`);
    }
  } catch (error) {
    console.error("[seed] auto-approval sweep failed:", error);
  }
}

/** تضمین یک‌باره seed در طول عمر فرآیند — همه مسیرهای API آن را فراخوانی می‌کنند */
export function ensureSeed(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((error) => {
      seedPromise = null;
      throw error;
    });
  }
  return seedPromise;
}
