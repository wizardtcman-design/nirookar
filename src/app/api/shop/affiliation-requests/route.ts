import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";

/**
 * GET /api/shop/affiliation-requests — درخواست‌های اتصال مربوط به این فروشگاه
 * (بیلد 014 — دستور مالک: «فروشگاه هم می‌تواند علاوه بر ادمین، درخواست‌های
 * AffiliationRequest مربوط به خودش را ببیند و APPROVE/REJECT کند»).
 */
export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "shop") {
    return NextResponse.json({ ok: false, error: "این بخش فقط برای حساب فروشگاه فعال است." }, { status: 403 });
  }

  const profile = await db.shopProfile.findUnique({ where: { userId: session.id } });
  if (!profile) {
    return NextResponse.json({ ok: false, error: "پروفایل فروشگاه یافت نشد." }, { status: 404 });
  }

  const requests = await db.affiliationRequest.findMany({
    where: { shopId: profile.id },
    orderBy: { createdAt: "desc" },
    include: {
      installerProfile: {
        select: {
          id: true,
          fullName: true,
          mainTrade: true,
          status: true,
          collateralVerified: true,
          affiliatedShopName: true,
        },
      },
    },
  });

  return NextResponse.json({
    ok: true,
    shopId: profile.id,
    shopName: profile.shopName,
    requests: requests.map((request) => ({
      id: request.id,
      installerId: request.installerId,
      installerName: request.installerProfile.fullName,
      installerMainTrade: request.installerProfile.mainTrade,
      installerStatus: request.installerProfile.status,
      installerCollateralVerified: request.installerProfile.collateralVerified,
      status: request.status,
      createdAt: request.createdAt.toISOString(),
      decidedAt: request.decidedAt ? request.decidedAt.toISOString() : null,
      decidedByName: request.decidedByName,
    })),
  });
}
