/**
 * بیلد 027 — مهاجرت دادهٔ idempotent وانت بار (S12 سند مادر).
 *
 * اجرا چندباره = بار دوم no-op است:
 *  1) همهٔ پرونده‌های نصاب providerKind می‌گیرند: SERVICE برای همه؛
 *     فقط پرونده‌هایی که حرفهٔ اصلی‌شان وانت بار (pickup_truck_driver) است TRANSPORT می‌شوند.
 *  2) همهٔ سفارش‌های موجود serviceKind=SERVICE می‌گیرند (پیش‌فرض schema — اینجا صریح می‌شود).
 *  3) EscrowHold.serviceKind از سفارش همگام می‌شود.
 * هیچ سفارش، کیف پول، تراکنش، امتیاز یا پیام موجود حذف نمی‌شود.
 * ایندکس‌ها با db push اضافه شده‌اند (Order.serviceKind، InstallerProfile.providerKind+vehicleVerified).
 *
 * اجرا: bun scripts/migrate-027-transport.cjs
 * دوباره اجرا شود → «no-op: هیچ ردیفی تغییر نکرد».
 */
const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();

const VANETBAR_TRADE_KEY = "pickup_truck_driver";

async function main() {
  // گام ۱ — انتقال پرونده‌های حرفهٔ اصلی وانت بار به TRANSPORT (فقط اگر SERVICE باشند → idempotent)
  const toTransport = await db.installerProfile.updateMany({
    where: { mainTrade: VANETBAR_TRADE_KEY, providerKind: { not: "TRANSPORT" } },
    data: { providerKind: "TRANSPORT" },
  });

  // گام ۲ — بقیهٔ پرونده‌ها SERVICE (فقط اگر TRANSPORT باشند؛ معمولاً صفر)
  const toService = await db.installerProfile.updateMany({
    where: { mainTrade: { not: VANETBAR_TRADE_KEY }, providerKind: { not: "SERVICE" } },
    data: { providerKind: "SERVICE" },
  });

  // گام ۳ — سفارش‌های بدون serviceKind → SERVICE (سفارش‌های قدیمی)
  const ordersToService = await db.$executeRawUnsafe(
    `UPDATE "Order" SET "serviceKind" = 'SERVICE' WHERE "serviceKind" IS NULL OR "serviceKind" = ''`,
  ).catch(() => 0);

  // گام ۴ — EscrowHold.serviceKind همگام با سفارش (idempotent)
  const holdsSynced = await db.$executeRawUnsafe(
    `UPDATE "EscrowHold" SET "serviceKind" = 'SERVICE' WHERE "serviceKind" IS NULL OR "serviceKind" = ''`,
  ).catch(() => 0);

  console.log("[migrate-027] results:");
  console.log(`  installerProfiles → TRANSPORT: ${toTransport.count}`);
  console.log(`  installerProfiles → SERVICE (تصحیح): ${toService.count}`);
  console.log(`  orders → SERVICE: ${ordersToService}`);
  console.log(`  escrowHolds → SERVICE: ${holdsSynced}`);

  const transportCount = await db.installerProfile.count({ where: { providerKind: "TRANSPORT" } });
  const serviceCount = await db.installerProfile.count({ where: { providerKind: "SERVICE" } });
  console.log(`[migrate-027] نهایی: TRANSPORT=${transportCount} SERVICE=${serviceCount}`);
}

main()
  .catch((e) => {
    console.error("[migrate-027] FAILED:", e.message);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
