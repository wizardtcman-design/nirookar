/**
 * GET /api/ads/packages — بسته‌های فعال تبلیغ برای فرم خرید — بیلد 028 (S3).
 * عمومی؛ فرم خرید سلف‌سرویس با این فهرست رندر می‌شود (قیمت روزانه، محدودهٔ
 * روزها، انواع تبلیغ‌دهندهٔ مجاز).
 */

import { NextResponse } from "next/server";
import { ensureSeed } from "@/server/seed";
import { ensureAdPackages } from "@/server/ads";
import { db } from "@/lib/db";

export async function GET() {
  await ensureSeed();
  await ensureAdPackages().catch(() => undefined);

  const packages = await db.adPackage.findMany({
    where: { isActive: true },
    orderBy: [{ placement: "asc" }, { position: "asc" }],
  });

  return NextResponse.json({
    ok: true,
    packages: packages.map((pkg) => ({
      id: pkg.id,
      name: pkg.name,
      placement: pkg.placement,
      position: pkg.position,
      basePriceDaily: pkg.basePriceDaily,
      minDays: pkg.minDays,
      maxDays: pkg.maxDays,
      allowedAdvertiserTypes: JSON.parse(pkg.allowedAdvertiserTypes) as string[],
      description: pkg.description,
    })),
  });
}
