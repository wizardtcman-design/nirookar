import { db } from "@/lib/db";
import { generateReferralCode } from "@shared/wallet-core";
import { loadPlatformSettings } from "./installer-view";
import { writeAudit } from "./audit";

/**
 * موتور لینک معرف ۳۰ روزه فروشگاه — بیلد 023 (بخش ۴ دستور مالک).
 *
 * جریان: کلیک /r/{code} → ReferralClick + کوکی nr_ref → ثبت‌نام مشتری با
 * refCode → ReferralAttribution (attributedAt + expiresAt) → هر سفارش محصول
 * که escrow آن RELEASED شد → ReferralEarning + واریز سهم به Wallet فروشگاه.
 * همه درصد‌ها و پنجره‌ها از PlatformSettings.referral خوانده می‌شوند.
 */

/** یافتن یا ساخت کد معرف فروشگاه — یونیک روی shopId */
export async function ensureReferralCode(shopUserId: string): Promise<{ code: string; createdAt: Date }> {
  const existing = await db.referralCode.findUnique({ where: { shopId: shopUserId } });
  if (existing) return { code: existing.code, createdAt: existing.createdAt };

  /* تولید کد یکتا — حداکثر ۸ تلاش؛ برخورد نادر با unique به fallback می‌رود */
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = generateReferralCode();
    try {
      const created = await db.referralCode.create({ data: { shopId: shopUserId, code } });
      return { code: created.code, createdAt: created.createdAt };
    } catch {
      /* کد تکراری — تلاش بعدی */
    }
  }
  throw new Error("تولید کد معرف ناموفق بود — دوباره تلاش کنید.");
}

/** یافتن کد معرف معتبر فروشگاه از روی کد */
export async function findReferralCode(code: string) {
  const clean = code.trim().toUpperCase();
  if (!clean) return null;
  return db.referralCode.findUnique({ where: { code: clean } });
}

/** ثبت کلیک روی لینک معرف — ضد اسپم با rate limit بیرونی مدیریت می‌شود */
export async function trackReferralClick(input: {
  code: string;
  deviceId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  attributedUserId?: string | null;
}): Promise<boolean> {
  const referral = await findReferralCode(input.code);
  if (!referral) return false;
  await db.referralClick.create({
    data: {
      code: referral.code,
      shopId: referral.shopId,
      deviceId: input.deviceId ?? null,
      ip: input.ip ?? null,
      userAgent: input.userAgent?.slice(0, 400) ?? null,
      attributedUserId: input.attributedUserId ?? null,
    },
  });
  return true;
}

/**
 * انتساب مشتری به فروشگاه معرف هنگام ثبت‌نام — بیلد 023 بخش ۴.۲.
 * اگر کاربر از قبل انتساب فعال دارد، جدیدی ثبت نمی‌شود (اولین فروشگاه می‌ماند).
 */
export async function attributeCustomerOnRegister(input: {
  customerId: string;
  refCode?: string | null;
}): Promise<{ shopId: string | null; expiresAt: Date | null }> {
  if (!input.refCode) return { shopId: null, expiresAt: null };

  const referral = await findReferralCode(input.refCode);
  if (!referral) return { shopId: null, expiresAt: null };

  const settings = await loadPlatformSettings();
  if (!settings.referral.enabled) return { shopId: null, expiresAt: null };

  const active = await db.referralAttribution.findFirst({
    where: { customerId: input.customerId, expiresAt: { gt: new Date() } },
    select: { id: true, shopId: true, expiresAt: true },
  });
  if (active) return { shopId: active.shopId, expiresAt: active.expiresAt };

  const now = new Date();
  const expiresAt = new Date(now.getTime() + settings.referral.windowDays * 86_400_000);
  await db.referralAttribution.create({
    data: { customerId: input.customerId, shopId: referral.shopId, attributedAt: now, expiresAt },
  });

  /* پر کردن attributedUserId آخرین کلیک‌های این کاربر روی همین کد */
  await db.referralClick.updateMany({
    where: { code: referral.code, attributedUserId: null, createdAt: { gte: new Date(now.getTime() - 7 * 86_400_000) } },
    data: { attributedUserId: input.customerId },
  });

  await writeAudit({
    actorId: input.customerId,
    actorName: null,
    actorRole: "customer",
    action: "REFERRAL_ATTRIBUTED",
    entityType: "ReferralAttribution",
    entityId: `${referral.shopId}:${input.customerId}`,
    details: { code: referral.code, windowDays: settings.referral.windowDays, expiresAt: expiresAt.toISOString() },
  });

  return { shopId: referral.shopId, expiresAt };
}

/**
 * صدور درآمد معرف هنگام آزادسازی escrow سفارش — بیلد 023 بخش ۴.۲.
 * commissionBaseAmount = کمیسیون پلتفرم از این سفارش (Snapshot EscrowHold)؛
 * shopShareAmount = base × referral.shopCommissionSharePercent / 100.
 * برای سفارش محصول: فروشگاه معرف باید با فروشگاهِ سفارش یکی نباشد.
 */
export async function issueReferralEarning(orderId: string): Promise<void> {
  const settings = await loadPlatformSettings();
  if (!settings.referral.enabled) return;

  const order = await db.order.findUnique({
    where: { id: orderId },
    select: { id: true, orderNumber: true, customerId: true, shopId: true, referringShopId: true, orderType: true, status: true },
  });
  if (!order || order.status !== "COMPLETED") return;

  const hold = await db.escrowHold.findUnique({ where: { orderId } });
  if (!hold || hold.status !== "RELEASED") return;

  /* فروشگاه معرف — از انتساب فعال مشتری یا referringShopId سفارش */
  const attribution = await db.referralAttribution.findFirst({
    where: { customerId: order.customerId, expiresAt: { gt: new Date() } },
  });
  const shopId = attribution?.shopId ?? order.referringShopId ?? null;
  if (!shopId) return;

  /* فروشگاه معرف نباید همان فروشگاهِ فروش باشد (سفارش محصول) */
  if (order.orderType === "PRODUCT" && order.shopId === shopId) return;
  if (attribution && order.orderType === "PRODUCT" && order.shopId === attribution.shopId) return;

  /* جلوگیری از دوباره‌صدوری — یونیک باقی می‌ماند */
  const already = await db.referralEarning.findFirst({ where: { orderId, shopId }, select: { id: true } });
  if (already) return;

  const commissionBaseAmount = hold.platformShareAmount;
  if (commissionBaseAmount <= 0) return;
  const shopShareAmount = Math.floor((commissionBaseAmount * settings.referral.shopCommissionSharePercent) / 100);
  if (shopShareAmount <= 0) return;

  const earning = await db.referralEarning.create({
    data: {
      orderId,
      customerId: order.customerId,
      shopId,
      commissionBaseAmount,
      shopSharePercent: settings.referral.shopCommissionSharePercent,
      shopShareAmount,
      status: "RELEASED",
      releasedAt: new Date(),
    },
  });

  /* واریز مستقیم به کیف یکپارچه فروشگاه + دفتر */
  const { creditAvailable } = await import("./wallet");
  await creditAvailable(shopId, "SHOP", "REFERRAL_BONUS_SHOP_SHARE", shopShareAmount, {
    orderId,
    description: `${earning.shopSharePercent}٪ از کمیسیون پلتفرم سفارش ${order.orderNumber} — درآمد از معرفی`,
  });

  if (attribution) {
    await db.referralAttribution.update({
      where: { id: attribution.id },
      data: {
        totalOrdersFromReferral: { increment: 1 },
        totalCommissionShared: { increment: shopShareAmount },
      },
    });
  }

  const shopUser = await db.user.findUnique({ where: { id: shopId }, select: { role: true } });
  const { notify } = await import("./escrow");
  await notify({
    userId: shopId,
    role: shopUser?.role ?? "shop",
    type: "REFERRAL_EARNING_ADDED",
    title: "درآمد جدید از معرفی",
    body: `سفارش ${order.orderNumber} تسویه شد؛ سهم معرفی شما (${shopShareAmount.toLocaleString("fa-IR")} تومان) به کیف پول فروشگاه اضافه شد.`,
    relatedOrderId: orderId,
  });
}

/** آمار لینک معرف فروشگاه — ۲۴ ساعت / ۷ روز / کل */
export async function getReferralStats(shopUserId: string) {
  const now = Date.now();
  const [clicks24h, clicks7d, clicksTotal, attributions, earnings] = await Promise.all([
    db.referralClick.count({ where: { shopId: shopUserId, createdAt: { gte: new Date(now - 86_400_000) } } }),
    db.referralClick.count({ where: { shopId: shopUserId, createdAt: { gte: new Date(now - 7 * 86_400_000) } } }),
    db.referralClick.count({ where: { shopId: shopUserId } }),
    db.referralAttribution.count({ where: { shopId: shopUserId } }),
    db.referralEarning.findMany({
      where: { shopId: shopUserId },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
  ]);

  const totalEarned = earnings.reduce((sum, e) => sum + e.shopShareAmount, 0);
  const totalShared = await db.referralEarning.aggregate({
    where: { shopId: shopUserId },
    _sum: { shopShareAmount: true },
  });

  return {
    clicks24h,
    clicks7d,
    clicksTotal,
    registrations: attributions,
    totalEarned: totalShared._sum.shopShareAmount ?? 0,
    earnings: earnings.map((e) => ({
      id: e.id,
      orderId: e.orderId,
      commissionBaseAmount: e.commissionBaseAmount,
      shopSharePercent: e.shopSharePercent,
      shopShareAmount: e.shopShareAmount,
      createdAt: e.createdAt.toISOString(),
    })),
  };
}
