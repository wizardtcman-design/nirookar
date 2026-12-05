import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { expireStaleProposals } from "@/server/build016";
import { serializeOrderDetail, serializeProposalForCustomer } from "@/server/orders";
import { getSessionUser } from "@/server/session";

/**
 * GET /api/customer/orders/[id] — جزئیات سفارش مشتری (بیلد 015 + بیلد 016).
 * شامل payload متناسب با روش قیمت‌گذاری، تایم‌لاین Append-Only، فلگ لغو و
 * «📬 پیشنهادهای دریافتی» با اطلاعات اعتبار نصاب (ستاره/روزشمار/شاخص‌ها) بدون
 * هیچ داده تماسی.
 * مشتری فقط سفارش خودش را می‌بیند.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "این بخش فقط برای حساب مشتری فعال است." }, { status: 403 });
  }

  const { id } = await context.params;

  await expireStaleProposals();

  const order = await db.order.findUnique({
    where: { id },
    include: {
      customer: { select: { displayName: true, phone: true } },
      installer: {
        select: { displayName: true, installerProfile: { select: { fullName: true } } },
      },
      events: true,
      referringShop: { select: { shopProfile: { select: { shopName: true } } } },
      scheduledSlot: { select: { date: true, startTime: true, endTime: true } },
    },
  });

  if (!order || order.customerId !== session.id) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد." }, { status: 404 });
  }

  const proposals = await db.priceProposal.findMany({
    where: { orderId: order.id },
    orderBy: { createdAt: "desc" },
    include: {
      installer: {
        select: {
          displayName: true,
          installerProfile: {
            select: {
              id: true,
              fullName: true,
              rating: true,
              ratingCount: true,
              createdAt: true,
              affiliatedShopName: true,
              completedJobs: true,
              punctualityScore: true,
              satisfactionScore: true,
              qualityScore: true,
            },
          },
        },
      },
      slot: { select: { date: true, startTime: true, endTime: true } },
    },
  });

  return NextResponse.json({
    ok: true,
    order: serializeOrderDetail(
      {
        ...order,
        installer: {
          displayName: order.installer?.displayName ?? null,
          fullName: order.installer?.installerProfile?.fullName ?? null,
        },
      },
      "customer",
    ),
    proposals: proposals.map((proposal) => serializeProposalForCustomer(proposal)),
    /** ظرفیت فعال — برای خط راهنمای مشتری */
    proposalsActiveCount: proposals.filter((proposal) => proposal.status === "PENDING").length,
  });
}
