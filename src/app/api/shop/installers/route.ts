import { NextResponse } from "next/server";
import { getTradeLabel } from "@shared/trades";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import { membershipFromCreatedAt, ratingForProfile, loadPlatformSettings } from "@/server/installer-view";

/**
 * GET /api/shop/installers — نصاب‌های وابسته به فروشگاه لاگین‌شده (بیلد 014).
 *
 * لیست نصاب‌هایی که با تأیید ادمین یا خود فروشگاه به این فروشگاه متصل شده‌اند
 * (InstallerProfile.affiliatedShopName = نام همین فروشگاه): نام، شغل اصلی،
 * ستاره و شاخص‌های اعتبار، وضعیت سفته و روزشمار عضویت.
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

  const settings = await loadPlatformSettings();
  const installers = await db.installerProfile.findMany({
    where: { affiliatedShopName: profile.shopName },
    orderBy: { rating: "desc" },
    include: { user: { select: { createdAt: true } } },
  });

  return NextResponse.json({
    ok: true,
    installers: installers.map((installer) => {
      const rating = ratingForProfile(installer, settings);
      const membership = membershipFromCreatedAt(installer.user.createdAt);
      return {
        id: installer.id,
        fullName: installer.fullName,
        mainTrade: installer.mainTrade,
        mainTradeLabel: installer.mainTrade ? getTradeLabel(installer.mainTrade) : null,
        secondaryTrades: installer.secondaryTrades ? (JSON.parse(installer.secondaryTrades) as string[]) : [],
        trustScore: rating.score,
        trustLabel: rating.label,
        rating: rating.stars,
        ratingCount: installer.ratingCount ?? 0,
        completedJobs: installer.completedJobs ?? 0,
        collateralVerified: installer.collateralVerified,
        status: installer.status,
        memberSinceText: membership.durationText,
        memberSinceJalali: membership.jalaliDate,
      };
    }),
  });
}
