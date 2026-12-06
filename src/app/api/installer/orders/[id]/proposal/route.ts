import { NextResponse } from "next/server";
import { PRICE_PROPOSAL_STATUS_FA } from "@shared/order-core";
import { PLATFORM_SETTINGS_LIMITS } from "@shared/platform-settings";
import { checkContactInfo, sanitizeIntroMessage } from "@shared/contact-guard";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import {
  bookSlotForOrder,
  canInstallerSeeOrder,
  expireStaleProposals,
  loadInstallerAffiliatedShop,
  loadPlatformSettings,
} from "@/server/build016";
import { appendOrderEvent, installerTrades } from "@/server/orders";
import { getSessionUser } from "@/server/session";
import { forbidTransportOnInstallerRoutes } from "@/server/provider-guard";

/**
 * POST /api/installer/orders/[id]/proposal — ارسال پیشنهاد قیمت (بیلد 016).
 *
 * فقط سفارش‌های AWAITING_INSTALLER روش بازدید تصویری (PHOTO_VISIT):
 *  - مبلغ + مدت تخمینی (اختیاری) + شیفت آزاد از تقویم (الزامی) + پیام معرفی؛
 *  - پیام معرفی با پلیس ضد تبانی فیلتر می‌شود (شماره تلفن/آیدی شبکه اجتماعی ممنوع)؛
 *  - هر نصاب فقط «یک پیشنهاد فعال» روی هر سفارش دارد؛
 *  - سقف proposal.maxActivePerOrder و ضد قیمت‌شکنی minAmountSpreadPercent از تنظیمات؛
 *  - شیفت در لحظه ارسال رزرو (hold) می‌شود و در پذیرش/رد/پس‌گیری/انقضا آزاد می‌شود.
 */

const METHOD_TO_SETTINGS_KEY = { PHOTO_VISIT: "PHOTO_VIDEO_VISIT" } as const;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "installer") {
    return NextResponse.json({ ok: false, error: "ارسال پیشنهاد فقط با حساب نصاب ممکن است." }, { status: 403 });
  }
  /* بیلد 026 — وانت بار پنل مستقل خودش را دارد (بیلد 027) */
  const transportBlock = await forbidTransportOnInstallerRoutes(session);
  if (transportBlock) return transportBlock;


  const { id } = await context.params;

  const profile = await db.installerProfile.findUnique({
    where: { userId: session.id },
    select: { id: true, fullName: true, mainTrade: true, secondaryTrades: true, status: true, city: true, affiliatedShopName: true },
  });
  if (!profile) {
    return NextResponse.json({ ok: false, error: "پروفایل نصاب یافت نشد." }, { status: 404 });
  }

  const settings = await loadPlatformSettings();
  if (!settings.proposal.enabled) {
    return NextResponse.json({ ok: false, error: "موتور پیشنهاد قیمت در حال حاضر توسط مدیریت پلتفرم غیرفعال شده است." }, { status: 400 });
  }

  let body: {
    amount?: number;
    estimatedDurationMinutes?: number;
    slotId?: string;
    introMessage?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  await expireStaleProposals();

  const order = await db.order.findUnique({
    where: { id },
    include: { customer: { select: { displayName: true, customerProfile: { select: { city: true } } } } },
  });
  if (!order) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد." }, { status: 404 });
  }

  if (order.status !== "AWAITING_INSTALLER") {
    return NextResponse.json({ ok: false, error: "این سفارش دیگر در مرحله پیشنهاد قیمت نیست." }, { status: 400 });
  }
  if (order.pricingMethod !== "PHOTO_VISIT") {
    return NextResponse.json({ ok: false, error: "پیشنهاد قیمت فقط برای سفارش‌های بازدید تصویری است — سفارش‌های ماشین‌حساب و بازدید حضوری مستقیم قبول می‌شوند." }, { status: 400 });
  }

  /* دید سفارش بر اساس قانون ۲ ساعته + شغل + شهر */
  const affiliatedShop = await loadInstallerAffiliatedShop(session.id);
  const myTrades = installerTrades(profile.mainTrade, profile.secondaryTrades);
  const visible = canInstallerSeeOrder(
    {
      installerId: order.installerId,
      tradeCode: order.tradeCode,
      priorityStatus: order.priorityStatus,
      referringShopId: order.referringShopId,
      shopPriorityUntil: order.shopPriorityUntil,
      customerCity: order.customer.customerProfile?.city ?? null,
    },
    {
      installerUserId: session.id,
      affiliatedShopUserId: affiliatedShop?.shopUserId ?? null,
      installerCity: profile.city,
      myTrades,
    },
  );
  if (!visible) {
    return NextResponse.json({ ok: false, error: "این سفارش در کارتابل شما نیست (اولویت فروشگاه یا شغل نامنطبق)." }, { status: 403 });
  }

  /* سقف پیشنهاد فعال روی سفارش */
  const activeCount = await db.priceProposal.count({ where: { orderId: order.id, status: "PENDING" } });
  if (activeCount >= settings.proposal.maxActivePerOrder) {
    return NextResponse.json({
      ok: false,
      error: `ظرفیت پیشنهاد این سفارش پر است (حداکثر ${settings.proposal.maxActivePerOrder.toLocaleString("fa-IR")} پیشنهاد فعال).`,
    }, { status: 400 });
  }

  /* یک پیشنهاد فعال از هر نصاب روی هر سفارش */
  const myActive = await db.priceProposal.findFirst({
    where: { orderId: order.id, installerId: session.id, status: "PENDING" },
    select: { id: true },
  });
  if (myActive) {
    return NextResponse.json({ ok: false, error: "شما یک پیشنهاد فعال روی این سفارش دارید — ابتدا آن را پس بگیرید یا ویرایش کنید." }, { status: 400 });
  }

  /* مبلغ و مدت */
  const amount = Math.floor(Number(body.amount ?? 0));
  if (!Number.isFinite(amount) || amount <= 0 || amount > PLATFORM_SETTINGS_LIMITS.proposalAmount.max) {
    return NextResponse.json({ ok: false, error: "مبلغ پیشنهاد باید عددی بزرگ‌تر از صفر باشد." }, { status: 400 });
  }

  /* ضد قیمت‌شکنی — نسبت به پایین‌ترین پیشنهاد فعال (تنظیم ادمین) */
  if (settings.proposal.minAmountSpreadPercent > 0) {
    const lowestPending = await db.priceProposal.findFirst({
      where: { orderId: order.id, status: "PENDING" },
      orderBy: { amount: "asc" },
      select: { amount: true },
    });
    if (lowestPending) {
      const floor = Math.floor(lowestPending.amount * (1 - settings.proposal.minAmountSpreadPercent / 100));
      if (amount < floor) {
        return NextResponse.json({
          ok: false,
          error: `برای جلوگیری از قیمت‌شکنی، کمترین پیشنهاد مجاز این سفارش ${floor.toLocaleString("fa-IR")} تومان است (${settings.proposal.minAmountSpreadPercent.toLocaleString("fa-IR")}٪ زیر پایین‌ترین پیشنهاد فعال).`,
        }, { status: 400 });
      }
    }
  }

  let estimatedDurationMinutes: number | null = null;
  if (body.estimatedDurationMinutes != null) {
    const duration = Math.floor(Number(body.estimatedDurationMinutes));
    if (!Number.isFinite(duration) || duration <= 0) {
      return NextResponse.json({ ok: false, error: "مدت تخمینی نامعتبر است." }, { status: 400 });
    }
    estimatedDurationMinutes = Math.min(duration, PLATFORM_SETTINGS_LIMITS.proposalDurationMinutes.max);
  }

  /* شیفت آزاد الزامی — hold می‌شود */
  const slotId = String(body.slotId ?? "").trim();
  if (!slotId) {
    return NextResponse.json({ ok: false, error: "انتخاب شیفت آزاد از تقویم ظرفیت برای ارسال پیشنهاد الزامی است." }, { status: 400 });
  }
  const booked = await bookSlotForOrder(slotId, session.id, order.id);
  if (!booked.ok) {
    return NextResponse.json({ ok: false, error: booked.error }, { status: 400 });
  }

  /* پیام معرفی — فیلتر شماره تلفن و آیدی شبکه اجتماعی (پلیس ضد تبانی بیلد 016) */
  let introMessage: string | null = null;
  if (body.introMessage && String(body.introMessage).trim().length > 0) {
    const raw = String(body.introMessage);
    const guard = checkContactInfo(raw);
    if (!guard.ok) {
      await releaseHold(slotId);
      return NextResponse.json({ ok: false, error: guard.message }, { status: 400 });
    }
    introMessage = sanitizeIntroMessage(raw, PLATFORM_SETTINGS_LIMITS.proposalIntroLength.max);
  }

  const expiresAt = new Date(Date.now() + settings.proposal.validityHours * 3_600_000);

  const proposal = await db.priceProposal.create({
    data: {
      orderId: order.id,
      installerId: session.id,
      shopId: affiliatedShop?.shopUserId ?? null,
      amount,
      estimatedDurationMinutes,
      slotId,
      introMessage,
      status: "PENDING",
      expiresAt,
    },
  });

  await appendOrderEvent({
    orderId: order.id,
    fromStatus: "AWAITING_INSTALLER",
    toStatus: "AWAITING_INSTALLER",
    eventType: "PROPOSAL_SUBMITTED",
    actorId: session.id,
    actorName: profile.fullName || session.displayName,
    actorRole: session.role,
    note: `پیشنهاد قیمت ${amount.toLocaleString("fa-IR")} تومان ثبت شد`,
    metadata: JSON.stringify({ proposalId: proposal.id, amount }),
  });

  await writeAudit({
    actorId: session.id,
    actorName: profile.fullName || session.displayName,
    actorRole: session.role,
    action: "PROPOSAL_SUBMITTED",
    entityType: "PriceProposal",
    entityId: proposal.id,
    details: { orderNumber: order.orderNumber, amount, slotId },
  });

  return NextResponse.json({
    ok: true,
    proposal: {
      id: proposal.id,
      amount: proposal.amount,
      estimatedDurationMinutes: proposal.estimatedDurationMinutes,
      slotId: proposal.slotId,
      introMessage: proposal.introMessage,
      status: PRICE_PROPOSAL_STATUS_FA[proposal.status as keyof typeof PRICE_PROPOSAL_STATUS_FA] ?? proposal.status,
      expiresAt: proposal.expiresAt.toISOString(),
    },
  });
}

/** آزادسازی hold شیفت در خطاهای بعد از رزرو — بهترین تلاش */
async function releaseHold(slotId: string): Promise<void> {
  try {
    const slot = await db.availabilitySlot.findUnique({ where: { id: slotId } });
    if (slot && slot.status === "BOOKED") {
      await db.availabilitySlot.update({
        where: { id: slotId },
        data: { status: "AVAILABLE", orderId: null },
      });
    }
  } catch {
    /* بی‌اهمیت — hold در انقضا آزاد می‌شود */
  }
}
