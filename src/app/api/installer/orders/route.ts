import { NextResponse } from "next/server";
import { isOrderActiveStatus } from "@shared/order-core";
import { db } from "@/lib/db";
import {
  canInstallerSeeOrder,
  expireShopPriorities,
  expireStaleProposals,
  loadInstallerAffiliatedShop,
} from "@/server/build016";
import { installerTrades, serializeOrderCard } from "@/server/orders";
import { runAutoApprovalSweep } from "@/server/escrow";
import { getSessionUser } from "@/server/session";
import { forbidTransportOnInstallerRoutes } from "@/server/provider-guard";

/**
 * GET /api/installer/orders — کارتابل نصاب (بیلد 016 — گام ۶).
 *
 * awaiting: سفارش‌های AWAITING_INSTALLER — اختصاصی خودش + سفارش عمومی شغل‌های
 * فعال او با اعمال «قانون ۲ ساعته اولویت فروشگاه» (سفارش داخل پنجره فقط برای
 * نصاب وابسته همان فروشگاه می‌آید؛ سفارش آزادشده برای نصاب‌های همان شهر مشتری).
 *
 * فیلترها (?filter=): all همه | shop مخصوص فروشگاه من | photo با عکس بازدید تصویری.
 *
 * پاسخ هر کارت شامل: وضعیت اولویت لحظه‌ای + نام فروشگاه معرف + پیشنهاد فعال
 * خود نصاب (برای PHOTO_VISIT) + شمار پیشنهادهای فعال سفارش.
 *
 * ⚠️ قفل ضد تبانی: آدرس و شماره تماس مشتری در هیچ‌کدام از این کارت‌ها نیست —
 * «🔒 پس از پرداخت امانی باز می‌شود» (بیلد 017).
 */

export type InstallerCartableFilter = "all" | "shop" | "photo";

export async function GET(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "installer") {
    return NextResponse.json({ ok: false, error: "کارتابل سفارش‌ها فقط برای حساب نصاب فعال است." }, { status: 403 });
  }
  /* بیلد 026 — وانت بار پنل مستقل خودش را دارد (بیلد 027) */
  const transportBlock = await forbidTransportOnInstallerRoutes(session);
  if (transportBlock) return transportBlock;


  /* قانون ۲ ساعته + انقضای پیشنهادها — computed at read (بدون cron) */
  await expireShopPriorities();
  await runAutoApprovalSweep();
  await expireStaleProposals();
  await runAutoApprovalSweep();

  const url = new URL(request.url);
  const filter = (url.searchParams.get("filter") ?? "all") as InstallerCartableFilter;

  const profile = await db.installerProfile.findUnique({
    where: { userId: session.id },
    select: { id: true, fullName: true, mainTrade: true, secondaryTrades: true, status: true, city: true },
  });
  if (!profile) {
    return NextResponse.json({ ok: false, error: "پروفایل نصاب یافت نشد." }, { status: 404 });
  }

  const myTrades = installerTrades(profile.mainTrade, profile.secondaryTrades);
  const affiliatedShop = await loadInstallerAffiliatedShop(session.id);

  /* کاندیدهای کارتابل — عمومی بدون نصاب در شغل‌های نصاب + اختصاصی خودش */
  const candidates = await db.order.findMany({
    where: {
      status: "AWAITING_INSTALLER",
      OR: [
        { installerId: session.id },
        { installerId: null, tradeCode: { in: myTrades } },
      ],
    },
    orderBy: { createdAt: "desc" },
    take: 120,
    include: {
      customer: { select: { displayName: true, customerProfile: { select: { city: true } } } },
      referringShop: { select: { shopProfile: { select: { shopName: true } } } },
      scheduledSlot: { select: { date: true, startTime: true, endTime: true } },
    },
  });

  /* فیلتر نهایی در حافظه — قانون ۲ ساعته + شهر + فیلتر کارتابل */
  const ctx = {
    installerUserId: session.id,
    affiliatedShopUserId: affiliatedShop?.shopUserId ?? null,
    installerCity: profile.city,
    myTrades,
  };
  const awaitingRows = candidates.filter((order) => {
    if (!canInstallerSeeOrder({ ...order, customerCity: order.customer.customerProfile?.city ?? null }, ctx)) return false;
    if (filter === "shop") return Boolean(affiliatedShop && order.referringShopId === affiliatedShop.shopUserId);
    if (filter === "photo") return order.pricingMethod === "PHOTO_VISIT";
    return true;
  });

  const myRows = await db.order.findMany({
    where: { installerId: session.id, status: { not: "AWAITING_INSTALLER" } },
    orderBy: { createdAt: "desc" },
    take: 200,
    include: {
      customer: { select: { displayName: true, customerProfile: { select: { city: true } } } },
      referringShop: { select: { shopProfile: { select: { shopName: true } } } },
      scheduledSlot: { select: { date: true, startTime: true, endTime: true } },
    },
  });

  /* پیشنهاد فعال خود نصاب + شمار پیشنهادهای فعال هر سفارش (برای دکمه کارت) */
  const awaitingIds = awaitingRows.map((order) => order.id);
  const [myProposals, proposalCounts] = await Promise.all([
    awaitingIds.length
      ? db.priceProposal.findMany({
          where: { orderId: { in: awaitingIds }, installerId: session.id, status: "PENDING" },
          select: { id: true, orderId: true, amount: true, status: true, slotId: true },
        })
      : Promise.resolve([]),
    awaitingIds.length
      ? db.priceProposal.groupBy({
          by: ["orderId"],
          where: { orderId: { in: awaitingIds }, status: "PENDING" },
          _count: { _all: true },
        })
      : Promise.resolve([]),
  ]);

  const myProposalByOrder = new Map(myProposals.map((proposal) => [proposal.orderId, proposal] as const));
  const countByOrder = new Map(proposalCounts.map((row) => [row.orderId, row._count._all] as const));

  const serializeAwaiting = (rows: typeof awaitingRows) =>
    rows.map((order) => ({
      ...serializeOrderCard({ ...order }, "installer"),
      /** پیشنهاد فعال خود نصاب روی این سفارش — null یعنی هنوز پیشنهاد نداده */
      myProposal: myProposalByOrder.has(order.id)
        ? {
            id: myProposalByOrder.get(order.id)!.id,
            amount: myProposalByOrder.get(order.id)!.amount,
            status: myProposalByOrder.get(order.id)!.status,
          }
        : null,
      /** تعداد پیشنهادهای فعال این سفارش (شفاف برای نصاب) */
      pendingProposalCount: countByOrder.get(order.id) ?? 0,
      /** پیشنهاد از نصاب وابسته به فروشگاه معرف — Badge «🏪 نصاب منتخب» */
      isFromMyShop: Boolean(affiliatedShop && order.referringShopId === affiliatedShop.shopUserId),
      hasPhotos: order.pricingMethod === "PHOTO_VISIT",
    }));

  const serializeAll = (rows: typeof myRows) =>
    rows.map((order) => serializeOrderCard({ ...order }, "installer"));

  const ongoing = serializeAll(myRows.filter((order) => isOrderActiveStatus(order.status)));
  const history = serializeAll(myRows.filter((order) => !isOrderActiveStatus(order.status)));

  return NextResponse.json({
    ok: true,
    awaiting: serializeAwaiting(awaitingRows),
    ongoing,
    history,
    myTrades,
    /** فروشگاه وابسته نصاب — برای فیلتر «مخصوص فروشگاه من» و Badge */
    myShop: affiliatedShop ? { shopName: affiliatedShop.shopName, shopUserId: affiliatedShop.shopUserId } : null,
    filter,
  });
}
