/**
 * بیلد 024 — اسکریپت مهاجرت idempotent انبار از Build 022.
 * اجرا: bunx tsx scripts/inventory-migration-024.ts  (یا دوباره — بی‌اثر است)
 *
 * - اگر تنظیمات inventoryMigrationDone=true → no-op
 * - محصولات با stock > 0 → InventoryItem + MIGRATION_BASELINE + trackStock=true
 * - فروشگاه با حداقل یک محصول مهاجرت‌شده → inventoryEnabled=true
 * - محصولات با stock=0 (پیش‌فرض بیلد 022) نامحدود می‌مانند — قانون طلایی
 */
import { ensureInventoryMigration } from "../src/server/inventory";
import { db } from "../src/lib/db";

async function main() {
  const result = await ensureInventoryMigration();
  console.log("مهاجرت انبار بیلد 024:", JSON.stringify(result, null, 2));
  await db.$disconnect();
}

main().catch((error) => {
  console.error("خطای مهاجرت:", error);
  process.exit(1);
});
