import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireProviderKind } from "@/server/provider-guard";
import { loadPlatformSettings } from "@/server/installer-view";
import { expireStaleProposals } from "@/server/build016";
import { parseServiceAreas } from "@/server/vanetbar";
import { toPersianDigits } from "@shared/installer-catalog";
import { transportLoadTypeLabelFa, TRANSPORT_TIME_WINDOW_FA, type TransportOrderPayload } from "@shared/vanetbar-core";

/**
 * GET /api/vanetbar/orders — کارتابل وانت بار (S4 سند مادر).
 *
 * awaiting: سفارش‌های حمل باز (serviceKind=TRANSPORT، بدون وانت بار منتخب)
 * که فقط برای وانت بارهای واجد شرایط دیدنی‌اند:
 *  - تأیید نقلیه طبق تنظیمات (requireVehicleVerification)
 *  - بیمه/معاینهٔ منقضی طبق تنظیمات مسدود (insuranceExpiryBlocksOrders)
 *  - محلهٔ مبدأ سفارش داخل محدودهٔ کاری وانت بار
 *  - روش CALCULATOR → در کارتابل با مبلغ قطعی آمادهٔ پذیرش؛ PROPOSAL → پیشنهاد
 *
 * own: سفرهای خود وانت بار (فعال + تاریخچه) — هیچ سفارش نصاب یا فروشگاهی
 * اینجا نمی‌آید (S1 — بدون دادهٔ متقاطع).
 */

export async function GET(request: Request) {
  const guard = await requireProviderKind("TRANSPORT");
  if (!guard.ok) return guard.response;

  await expireStaleProposals();

  const settings = await loadPlatformSettings();
  const profile = await db.installerProfile.findUnique({
    where: { userId: guard.userId },
    select: {
      id: true,
      fullName: true,
      status: true,
      mainTrade: true,
      serviceAreas: true,
      vehicleVerified: true,
      insuranceExpiryDate: true,
      inspectionExpiryDate: true,
    },
  });
  if (!profile) {
    return NextResponse.json({ ok: false, error: "پروندهٔ وانت بار یافت نشد." }, { status: 404 });
  }

  const myAreas = parseServiceAreas(profile.serviceAreas);
  const now = Date.now();
  const vehicleOk = (!settings.vanetbar.requireVehicleVerification || profile.vehicleVerified) &&
    (!settings.vanetbar.insuranceExpiryBlocksOrders ||
      ((profile.insuranceExpiryDate?.getTime() ?? Infinity) >= now && (profile.inspectionExpiryDate?.getTime() ?? Infinity) >= now));
  const canWork = profile.status === "ACTIVE" && myAreas.length > 0 && vehicleOk;

  /* سفارش‌های حمل باز */
  const openTransportOrders = await db.order.findMany({
    where: {
      serviceKind: "TRANSPORT",
      status: "AWAITING_INSTALLER",
      installerId: null,
    },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      customer: { select: { displayName: true } },
      proposals: {
        where: { status: "PENDING" },
        select: { id: true, installerId: true, amount: true, status: true },
      },
    },
  });

  /* فیلتر نهایی: eligibility من + محلهٔ مبدأ در محدودهٔ کاری + سقف پیشنهاد فعال */
  const awaiting = openTransportOrders
    .filter((order) => {
      if (!canWork) return false;
      let payload: TransportOrderPayload | null = null;
      try {
        payload = JSON.parse(order.transportPayload ?? "null") as TransportOrderPayload | null;
      } catch {
        return false;
      }
      if (!payload) return false;
      return myAreas.includes(payload.originArea);
    })
    .map((order) => {
      const payload = JSON.parse(order.transportPayload ?? "{}") as TransportOrderPayload;
      const myProposal = order.proposals.find((p) => p.installerId === guard.userId) ?? null;
      const pendingCount = order.proposals.length;
      const atCapacity = pendingCount >= settings.vanetbar.maxActiveProposalsPerOrder;
      return {
        id: order.id,
        orderNumber: order.orderNumber,
        createdAt: order.createdAt.toISOString(),
        customerName: order.customer?.displayName ?? null,
        customerNameMasked: order.customer?.displayName ? `${order.customer.displayName.slice(0, 1)}***` : null,
        method: order.pricingMethod,
        estimatedAmount: order.estimatedAmount,
        escrowStatus: order.escrowStatus,
        payload: {
          originArea: payload.originArea,
          destinationArea: payload.destinationArea,
          loadType: payload.loadType,
          loadTypeLabel: transportLoadTypeLabelFa(payload.loadType, settings.vanetbar.loadTypes),
          loadDescription: payload.loadDescription,
          itemsCount: payload.itemsCount,
          itemsDimensions: payload.itemsDimensions,
          originFloor: payload.originFloor,
          destinationFloor: payload.destinationFloor,
          originElevator: payload.originElevator,
          destinationElevator: payload.destinationElevator,
          helperNeeded: payload.helperNeeded,
          transportDate: payload.transportDate,
          timeWindow: payload.timeWindow,
          timeWindowLabel: TRANSPORT_TIME_WINDOW_FA[payload.timeWindow] ?? payload.timeWindow,
          estimatedDistanceKm: payload.estimatedDistanceKm,
          photos: (payload.photos ?? []).slice(0, settings.vanetbar.maxPhotos),
        },
        myProposal: myProposal ? { id: myProposal.id, amount: myProposal.amount, status: myProposal.status } : null,
        pendingProposalCount: pendingCount,
        atCapacity,
        /** قفل ضد تبانی — شماره و نشانی پس از پرداخت امانی باز می‌شود */
        contactLocked: true,
      };
    });

  /* سفرهای خود وانت بار */
  const myOrders = await db.order.findMany({
    where: { serviceKind: "TRANSPORT", installerId: guard.userId },
    orderBy: { createdAt: "desc" },
    take: 200,
    include: {
      customer: { select: { displayName: true, phone: true, customerProfile: { select: { city: true, neighborhood: true } } } },
      escrowHold: { select: { amountCaptured: true, status: true } },
    },
  });

  const activeStatuses = ["INSTALLER_ACCEPTED", "PENDING_PAYMENT", "SCHEDULED", "IN_PROGRESS", "AWAITING_CUSTOMER_APPROVAL", "PAID"];
  const serializeTrip = (order: (typeof myOrders)[number]) => {
    let payload: Partial<TransportOrderPayload> = {};
    try {
      payload = JSON.parse(order.transportPayload ?? "{}") as Partial<TransportOrderPayload>;
    } catch {
      payload = {};
    }
    const escrowUnlocked = order.escrowStatus === "HELD" || order.escrowStatus === "RELEASED";
    return {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      pricingMethod: order.pricingMethod,
      estimatedAmount: order.estimatedAmount,
      escrowStatus: order.escrowStatus,
      escrowAmount: order.escrowHold?.amountCaptured ?? null,
      createdAt: order.createdAt.toISOString(),
      completedAt: order.completedAt?.toISOString() ?? null,
      payload: {
        originArea: payload.originArea ?? "",
        destinationArea: payload.destinationArea ?? "",
        loadTypeLabel: transportLoadTypeLabelFa(payload.loadType, settings.vanetbar.loadTypes),
        itemsCount: payload.itemsCount ?? null,
        helperNeeded: payload.helperNeeded ?? false,
        transportDate: payload.transportDate ?? null,
        timeWindowLabel: payload.timeWindow ? (TRANSPORT_TIME_WINDOW_FA[payload.timeWindow] ?? payload.timeWindow) : null,
      },
      /* شماره و نشانی فقط پس از HELD — S3/S11 سند مادر */
      customerContact: escrowUnlocked
        ? {
            name: order.customer?.displayName ?? null,
            phone: order.customer?.phone ?? null,
            area: order.customer?.customerProfile?.neighborhood ?? order.customer?.customerProfile?.city ?? null,
          }
        : null,
      contactLocked: !escrowUnlocked,
      photosBefore: order.photosBeforeJson ? JSON.parse(order.photosBeforeJson as string).length : 0,
      photosAfter: order.photosAfterJson ? JSON.parse(order.photosAfterJson as string).length : 0,
    };
  };

  const ongoing = myOrders.filter((o) => activeStatuses.includes(o.status)).map(serializeTrip);
  const history = myOrders.filter((o) => !activeStatuses.includes(o.status)).map(serializeTrip);

  return NextResponse.json({
    ok: true,
    awaiting,
    ongoing,
    history,
    canWork,
    canWorkReasonFa: canWork
      ? null
      : profile.status !== "ACTIVE"
        ? "حساب شما فعال نیست."
        : myAreas.length === 0
          ? "حداقل یک محدودهٔ کاری در پروفایل نقلیه لازم است."
          : !vehicleOk
            ? "پروفایل نقلیهٔ شما در انتظار تأیید است یا مدارک منقضی شده‌اند."
            : null,
    display: { awaitingCountFa: toPersianDigits(awaiting.length) },
  });
}

export const dynamic = "force-dynamic";
