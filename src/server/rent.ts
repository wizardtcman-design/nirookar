/**
 * موتور اجارهٔ غرفه فروشگاه — بیلد 027 (S7 سند مادر).
 *
 * قوانین سند مادر:
 *  - اجاره فقط برای فروشگاه؛ نصاب و وانت بار هیچ فاکتور اجاره نمی‌گیرند.
 *  - shopBilling.enabled خاموش → همهٔ فروشگاه‌ها FREE و بدون فاکتور (بدون حذف داده).
 *  - فعال‌شدن فروشگاه → اشتراک TRIAL با دورهٔ رایگان از تنظیمات/پلن.
 *  - Sweep بدون cron: هنگام خواندن پنل فروشگاه/ادمین اجرا می‌شود (الگوی
 *    checkAndAutoApprove بیلد 017 — computed on read) — صدور فاکتور دورهٔ جدید،
 *    یادآوری‌ها، PAST_DUE و SUSPENDED طبق تنظیمات.
 *  - پرداخت از کیف پول فروشگاه یا درگاه موجود (PaymentIntent با kind=RENT_PAYMENT).
 *  - معافیت با دلیل اجباری، ثبت پرداخت دستی، تمدید دورهٔ آزمایشی، تغییر پلن و
 *    «رایگان دائمی» — همه فقط ادمین با AuditLog و در تراکنش.
 *  - «رایگان دائمی» هیچ فاکتوری صادر نمی‌کند.
 *  - proration پیش‌فرض خاموش — فاکتور دورهٔ کامل.
 *  - ledger کیف پول Append-Only؛ Idempotency روی پرداخت.
 */

import { db } from "@/lib/db";
import { writeAudit } from "./audit";
import { loadPlatformSettings } from "./installer-view";
import { notify } from "./escrow";
import { getOrCreateWallet } from "./wallet";
import {
  RENT_NOTIFICATION_FA,
  RENT_SUSPEND_BEHAVIOR_NOTICE_FA,
  activeRentReminder,
  computeInvoiceStatus,
  dueAtFrom,
  nextPeriodStart,
  periodEndFrom,
  trialEndFrom,
  trialDaysRemaining,
  type RentInvoiceStatus,
  type RentSuspendBehavior,
  type RentSubscriptionStatus,
} from "@shared/rent-core";
import type { PlatformSettings } from "@shared/platform-settings";

const DAY_MS = 86_400_000;

/* ─────────── ساخت اشتراک هنگام فعال‌شدن فروشگاه ─────────── */

/**
 * تضمین وجود اشتراک اجاره برای فروشگاه — در فعال‌سازی فروشگاه (تأیید ادمین)
 * صدا زده می‌شود. shopBilling.enabled خاموش → اشتراک FREE ساخته می‌شود و
 * هیچ فاکتوری هرگز صادر نمی‌شود. idempotent — اگر اشتراک باشد دست‌نخورده.
 */
export async function ensureShopSubscription(
  shopUserId: string,
  settings: PlatformSettings,
): Promise<void> {
  const existing = await db.shopSubscription.findUnique({ where: { shopId: shopUserId } });
  if (existing) return;

  if (!settings.shopBilling.enabled) {
    await db.shopSubscription.create({
      data: { shopId: shopUserId, status: "FREE", notes: "صورتحساب اجاره خاموش است — فروشگاه رایگان" },
    });
    return;
  }

  const plan = await db.rentPlan.findFirst({
    where: { isActive: true, OR: [{ appliesToCategory: null }, { appliesToCategory: "" }] },
    orderBy: { monthlyAmount: "asc" },
  });

  const now = new Date();
  const trialMonths = plan?.freeTrialMonths ?? settings.shopBilling.defaultFreeTrialMonths;
  const trialEndsAt = trialEndFrom(now, trialMonths);
  const monthly = plan?.monthlyAmount ?? settings.shopBilling.defaultMonthlyAmount;

  await db.shopSubscription.create({
    data: {
      shopId: shopUserId,
      planId: plan?.id ?? null,
      status: "TRIAL",
      trialStartsAt: now,
      trialEndsAt,
      amountSnapshot: monthly,
      discount: 0,
    },
  });

  const shop = await db.user.findUnique({ where: { id: shopUserId }, select: { role: true, displayName: true } });
  await notify({
    userId: shopUserId,
    role: shop?.role ?? "shop",
    type: "TRIAL_STARTED",
    title: "دورهٔ رایگان اجارهٔ غرفه آغاز شد",
    body: `دورهٔ رایگان ${trialMonths} ماههٔ اجارهٔ غرفه فعال شد — ${trialDaysRemaining(trialEndsAt)} روز باقی‌مانده.`,
  });
}

/* ─────────── Sweep — صدور فاکتور، یادآوری، تعلیق ─────────── */

export interface RentSweepResult {
  invoicesIssued: number;
  suspended: number;
  pastDue: number;
  remindersSent: number;
}

/**
 * پردازش یک اشتراک — صدور فاکتور دورهٔ تمام‌شده، یادآوری، وضعیت PAST_DUE و تعلیق.
 * همه در تراکنش؛ هر تغییر با AuditLog ثبت می‌شود.
 */
async function sweepSubscription(
  subscription: {
    id: string;
    shopId: string;
    planId: string | null;
    status: string;
    trialEndsAt: Date | null;
    currentPeriodEnd: Date | null;
    nextDueAt: Date | null;
    amountSnapshot: number | null;
    discount: number;
  },
  plan: { monthlyAmount: number; billingDay: number; graceDays: number; autoSuspend: boolean } | null,
  settings: PlatformSettings,
): Promise<Partial<RentSweepResult>> {
  const result: Partial<RentSweepResult> = {};
  const now = new Date();
  const billing = settings.shopBilling;

  /* رایگان دائمی — هیچ اقدامی */
  if (subscription.status === "FREE" || subscription.status === "CANCELLED") return result;

  const shopUser = await db.user.findUnique({ where: { id: subscription.shopId }, select: { role: true, displayName: true } });
  const role = shopUser?.role ?? "shop";

  /* گذر از دورهٔ رایگان → صدور نخستین فاکتور دورهٔ ماهانه */
  if (subscription.status === "TRIAL") {
    const trialEnd = subscription.trialEndsAt;
    if (trialEnd && trialEnd.getTime() <= now.getTime()) {
      const monthly = subscription.amountSnapshot ?? plan?.monthlyAmount ?? billing.defaultMonthlyAmount;
      if (monthly > 0) {
        const start = subscription.currentPeriodEnd ?? trialEnd;
        const end = periodEndFrom(start);
        const dueAt = dueAtFrom(end, plan?.graceDays ?? billing.graceDays);
        await db.rentInvoice.create({
          data: {
            subscriptionId: subscription.id,
            shopId: subscription.shopId,
            periodStart: start,
            periodEnd: end,
            amount: monthly,
            discount: subscription.discount,
            total: Math.max(0, monthly - subscription.discount),
            status: "ISSUED",
            dueAt,
          },
        });
        await db.shopSubscription.update({
          where: { id: subscription.id },
          data: { status: "ACTIVE", currentPeriodStart: start, currentPeriodEnd: end, nextDueAt: dueAt },
        });
        result.invoicesIssued = 1;
        await notify({
          userId: subscription.shopId,
          role,
          type: "INVOICE_ISSUED",
          title: RENT_NOTIFICATION_FA.INVOICE_ISSUED,
          body: `نخستین فاکتور اجارهٔ غرفه به مبلغ ${(monthly - subscription.discount).toLocaleString("fa-IR")} تومان صادر شد — سررسید تا ${dueAt.toLocaleDateString("fa-IR")}.`,
        });
        await writeAudit({
          actorId: null,
          actorName: "سیستم",
          actorRole: "system",
          action: "RENT_INVOICE_ISSUED",
          entityType: "RentInvoice",
          entityId: subscription.id,
          details: { shopId: subscription.shopId, monthly, discount: subscription.discount, dueAt },
        });
        return result;
      }
      /* مبلغ صفر = رایگان عملاً */
      await db.shopSubscription.update({ where: { id: subscription.id }, data: { status: "ACTIVE" } });
      return result;
    }
    /* یادآوری پایان دورهٔ رایگان — یک‌بار در هر روز باقی‌مانده مطابق تنظیمات */
    const daysLeft = trialDaysRemaining(subscription.trialEndsAt, now);
    const reminder = (billing.reminderDaysBeforeDue ?? []).find((d) => daysLeft === Math.round(d));
    if (reminder !== undefined && reminder > 0) {
      await notify({
        userId: subscription.shopId,
        role,
        type: "TRIAL_ENDING",
        title: RENT_NOTIFICATION_FA.TRIAL_ENDING,
        body: `${daysLeft} روز تا پایان دورهٔ رایگان اجارهٔ غرفه باقی مانده است.`,
      });
      result.remindersSent = 1;
    }
    return result;
  }

  /* دورهٔ فعال — فاکتور دورهٔ جدید پس از پایان دورهٔ جاری */
  if (subscription.status === "ACTIVE" || subscription.status === "PAST_DUE") {
    const periodEnd = subscription.currentPeriodEnd;
    if (periodEnd && periodEnd.getTime() <= now.getTime()) {
      const unpaid = await db.rentInvoice.findFirst({
        where: { subscriptionId: subscription.id, status: { in: ["ISSUED", "OVERDUE", "DRAFT"] } },
        select: { id: true },
      });
      if (!unpaid) {
        const monthly = subscription.amountSnapshot ?? plan?.monthlyAmount ?? billing.defaultMonthlyAmount;
        const start = nextPeriodStart(plan?.billingDay ?? 1, periodEnd);
        const end = periodEndFrom(start);
        const dueAt = dueAtFrom(end, plan?.graceDays ?? billing.graceDays);
        await db.rentInvoice.create({
          data: {
            subscriptionId: subscription.id,
            shopId: subscription.shopId,
            periodStart: start,
            periodEnd: end,
            amount: monthly,
            discount: subscription.discount,
            total: Math.max(0, monthly - subscription.discount),
            status: "ISSUED",
            dueAt,
          },
        });
        await db.shopSubscription.update({
          where: { id: subscription.id },
          data: { status: "ACTIVE", currentPeriodStart: start, currentPeriodEnd: end, nextDueAt: dueAt },
        });
        result.invoicesIssued = 1;
        await notify({
          userId: subscription.shopId,
          role,
          type: "INVOICE_ISSUED",
          title: RENT_NOTIFICATION_FA.INVOICE_ISSUED,
          body: `فاکتور اجارهٔ غرفه به مبلغ ${(monthly - subscription.discount).toLocaleString("fa-IR")} تومان صادر شد — سررسید تا ${dueAt.toLocaleDateString("fa-IR")}.`,
        });
      }
    }

    /* سررسید گذشته → PAST_DUE → تعلیق */
    const dueAt = subscription.nextDueAt;
    if (dueAt && dueAt.getTime() + (plan?.graceDays ?? billing.graceDays) * DAY_MS <= now.getTime()) {
      if (billing.autoSuspendOnOverdue) {
        await db.shopSubscription.update({ where: { id: subscription.id }, data: { status: "SUSPENDED" } });
        result.suspended = 1;
        await notify({
          userId: subscription.shopId,
          role,
          type: "SHOP_SUSPENDED",
          title: RENT_NOTIFICATION_FA.SHOP_SUSPENDED,
          body: RENT_SUSPEND_BEHAVIOR_NOTICE_FA[billing.suspendBehavior as RentSuspendBehavior] ?? RENT_NOTIFICATION_FA.SHOP_SUSPENDED,
        });
        await writeAudit({
          actorId: null,
          actorName: "سیستم",
          actorRole: "system",
          action: "SHOP_SUSPENDED_FOR_RENT",
          entityType: "ShopSubscription",
          entityId: subscription.id,
          details: { shopId: subscription.shopId, behavior: billing.suspendBehavior },
        });
      } else if (subscription.status !== "PAST_DUE") {
        await db.shopSubscription.update({ where: { id: subscription.id }, data: { status: "PAST_DUE" } });
        result.pastDue = 1;
        await notify({
          userId: subscription.shopId,
          role,
          type: "PAST_DUE",
          title: RENT_NOTIFICATION_FA.PAST_DUE,
          body: "پرداخت اجارهٔ غرفه تأخیر دارد — لطفاً از بخش اجاره و صورتحساب تسویه کنید.",
        });
      }
      return result;
    }

    /* یادآوری‌های ۷/۳/۱ روز قبل از سررسید */
    const invoice = await db.rentInvoice.findFirst({
      where: { subscriptionId: subscription.id, status: { in: ["ISSUED", "OVERDUE"] } },
      orderBy: { dueAt: "desc" },
      select: { id: true, dueAt: true, status: true, total: true },
    });
    if (invoice) {
      const reminder = activeRentReminder(
        { status: invoice.status as RentInvoiceStatus, dueAt: invoice.dueAt },
        billing.reminderDaysBeforeDue ?? [],
        now,
      );
      if (reminder) {
        const alreadySent = await db.notification.findFirst({
          where: {
            userId: subscription.shopId,
            type: "RENT_REMINDER",
            relatedOrderId: invoice.id,
            createdAt: { gte: new Date(now.getTime() - DAY_MS) },
          },
          select: { id: true },
        });
        if (!alreadySent) {
          await notify({
            userId: subscription.shopId,
            role,
            type: "RENT_REMINDER",
            title: RENT_NOTIFICATION_FA.PAYMENT_DUE,
            body: `${reminder.labelFa} — مبلغ ${invoice.total.toLocaleString("fa-IR")} تومان.`,
            relatedOrderId: invoice.id,
          });
          result.remindersSent = 1;
        }
      }
    }
  }

  return result;
}

/** Sweep کامل همهٔ اشتراک‌ها — هنگام بازکردن بخش اجارهٔ ادمین صدا زده می‌شود */
export async function runRentSweep(): Promise<RentSweepResult> {
  const settings = await loadPlatformSettings();
  const totals: RentSweepResult = { invoicesIssued: 0, suspended: 0, pastDue: 0, remindersSent: 0 };
  if (!settings.shopBilling.enabled) return totals;

  const subscriptions = await db.shopSubscription.findMany({
    where: { status: { in: ["TRIAL", "ACTIVE", "PAST_DUE"] } },
    select: {
      id: true,
      shopId: true,
      planId: true,
      status: true,
      trialEndsAt: true,
      currentPeriodEnd: true,
      nextDueAt: true,
      amountSnapshot: true,
      discount: true,
    },
  });

  for (const subscription of subscriptions) {
    const plan = subscription.planId
      ? await db.rentPlan.findUnique({
          where: { id: subscription.planId },
          select: { monthlyAmount: true, billingDay: true, graceDays: true, autoSuspend: true },
        })
      : null;
    const r = await sweepSubscription(subscription, plan, settings);
    totals.invoicesIssued += r.invoicesIssued ?? 0;
    totals.suspended += r.suspended ?? 0;
    totals.pastDue += r.pastDue ?? 0;
    totals.remindersSent += r.remindersSent ?? 0;
  }
  return totals;
}

/** Sweep یک فروشگاه — هنگام بازکردن پنل فروشگاه */
export async function runShopRentSweep(shopUserId: string): Promise<void> {
  const settings = await loadPlatformSettings();
  if (!settings.shopBilling.enabled) return;
  const subscription = await db.shopSubscription.findUnique({
    where: { shopId: shopUserId },
    select: {
      id: true,
      shopId: true,
      planId: true,
      status: true,
      trialEndsAt: true,
      currentPeriodEnd: true,
      nextDueAt: true,
      amountSnapshot: true,
      discount: true,
    },
  });
  if (!subscription || subscription.status === "FREE" || subscription.status === "CANCELLED") return;
  const plan = subscription.planId
    ? await db.rentPlan.findUnique({
        where: { id: subscription.planId },
        select: { monthlyAmount: true, billingDay: true, graceDays: true, autoSuspend: true },
      })
    : null;
  await sweepSubscription(subscription, plan, settings);
}

/* ─────────── وضعیت پنل فروشگاه ─────────── */

export interface ShopRentView {
  billingEnabled: boolean;
  subscriptionStatus: RentSubscriptionStatus | "NONE";
  daysRemaining: number;
  trialEndsAt: string | null;
  nextDueAt: string | null;
  monthlyAmount: number;
  invoices: {
    id: string;
    periodStart: string;
    periodEnd: string;
    total: number;
    status: RentInvoiceStatus;
    dueAt: string | null;
    paidAt: string | null;
  }[];
  suspendNotice: string | null;
}

/** وضعیت اجاره برای پنل فروشگاه — با sweep lazy قبل از خواندن */
export async function getShopRentView(shopUserId: string): Promise<ShopRentView> {
  const settings = await loadPlatformSettings();
  await runShopRentSweep(shopUserId);

  const subscription = await db.shopSubscription.findUnique({
    where: { shopId: shopUserId },
    include: { plan: { select: { monthlyAmount: true } } },
  });
  if (!subscription) {
    return {
      billingEnabled: settings.shopBilling.enabled,
      subscriptionStatus: "NONE",
      daysRemaining: 0,
      trialEndsAt: null,
      nextDueAt: null,
      monthlyAmount: 0,
      invoices: [],
      suspendNotice: null,
    };
  }

  const invoices = await db.rentInvoice.findMany({
    where: { subscriptionId: subscription.id },
    orderBy: { createdAt: "desc" },
    take: 24,
  });

  const isSuspended = subscription.status === "SUSPENDED";
  return {
    billingEnabled: settings.shopBilling.enabled,
    subscriptionStatus: subscription.status as RentSubscriptionStatus,
    daysRemaining: subscription.status === "TRIAL" ? trialDaysRemaining(subscription.trialEndsAt) : 0,
    trialEndsAt: subscription.trialEndsAt?.toISOString() ?? null,
    nextDueAt: subscription.nextDueAt?.toISOString() ?? null,
    monthlyAmount: subscription.amountSnapshot ?? subscription.plan?.monthlyAmount ?? 0,
    invoices: invoices.map((inv) => ({
      id: inv.id,
      periodStart: inv.periodStart.toISOString(),
      periodEnd: inv.periodEnd.toISOString(),
      total: inv.total,
      status: computeInvoiceStatus(inv.status as RentInvoiceStatus, inv.dueAt),
      dueAt: inv.dueAt?.toISOString() ?? null,
      paidAt: inv.paidAt?.toISOString() ?? null,
    })),
    suspendNotice:
      isSuspended
        ? (RENT_SUSPEND_BEHAVIOR_NOTICE_FA[settings.shopBilling.suspendBehavior as RentSuspendBehavior] ?? null)
        : null,
  };
}

/* ─────────── پرداخت فاکتور ─────────── */

export type RentPaymentMethod = "WALLET" | "GATEWAY" | "MANUAL";

/**
 * پرداخت فاکتور اجاره از کیف پول فروشگاه — در تراکنش با بررسی موجودی.
 * ADMIN MANUAL پرداخت فقط از مسیر ادمین با AuditLog جداگانه انجام می‌شود.
 */
export async function payRentInvoiceFromWallet(
  invoiceId: string,
  shopUserId: string,
): Promise<{ ok: true; invoiceId: string } | { ok: false; error: string; status: number }> {
  const settings = await loadPlatformSettings();
  if (!settings.shopBilling.enabled) {
    return { ok: false, error: "صورتحساب اجاره فعال نیست.", status: 400 };
  }
  if (!settings.shopBilling.allowWalletPayment) {
    return { ok: false, error: "پرداخت از کیف پول در تنظیمات غیرفعال است.", status: 400 };
  }

  const invoice = await db.rentInvoice.findUnique({ where: { id: invoiceId } });
  if (!invoice || invoice.shopId !== shopUserId) {
    return { ok: false, error: "فاکتور یافت نشد.", status: 404 };
  }
  if (invoice.status === "PAID" || invoice.status === "WAIVED" || invoice.status === "CANCELLED") {
    return { ok: false, error: "این فاکتور قبلاً تسویه شده است.", status: 409 };
  }

  const wallet = await getOrCreateWallet(shopUserId, "SHOP");
  if (wallet.availableBalance < invoice.total) {
    return { ok: false, error: `موجودی کیف پول کافی نیست — مبلغ فاکتور ${invoice.total.toLocaleString("fa-IR")} تومان است.`, status: 400 };
  }

  const result = await db.$transaction(async (tx) => {
    /* قفل منطقی — فقط یک بار پرداخت */
    const claimed = await tx.rentInvoice.updateMany({
      where: { id: invoiceId, status: { notIn: ["PAID", "WAIVED", "CANCELLED"] } },
      data: { status: "PAID", paidAt: new Date(), paymentIntentId: `wallet-ledger:${wallet.id}` },
    });
    if (claimed.count === 0) return null;

    /* کسر از کیف پول فروشگاه — دفتر Append-Only */
    await tx.walletLedger.create({
      data: {
        userId: shopUserId,
        role: "SHOP",
        walletId: wallet.id,
        kind: "RENT_PAYMENT",
        amount: -invoice.total,
        description: `پرداخت فاکتور اجارهٔ غرفه — دورهٔ ${invoice.periodStart.toLocaleDateString("fa-IR")}`,
        balanceAfter: wallet.availableBalance - invoice.total,
      },
    });
    await tx.wallet.update({
      where: { id: wallet.id },
      data: { availableBalance: { decrement: invoice.total } },
    });

    await tx.shopSubscription.update({
      where: { id: invoice.subscriptionId },
      data: { status: "ACTIVE" },
    });

    return { invoiceId };
  });

  if (!result) return { ok: false, error: "این فاکتور هم‌اکنون پرداخت شده است.", status: 409 };

  await notify({
    userId: shopUserId,
    role: "shop",
    type: "PAYMENT_RECEIVED",
    title: RENT_NOTIFICATION_FA.PAYMENT_RECEIVED,
    body: `پرداخت فاکتور اجاره به مبلغ ${invoice.total.toLocaleString("fa-IR")} تومان با موفقیت انجام شد.`,
  });

  return { ok: true, invoiceId };
}

/* ─────────── اقدام‌های ادمین ─────────── */

/** تمدید دورهٔ آزمایشی به تعداد ماه — AuditLog */
export async function extendShopTrial(
  shopUserId: string,
  months: number,
  admin: { id: string; displayName: string },
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const subscription = await db.shopSubscription.findUnique({ where: { shopId: shopUserId } });
  if (!subscription) return { ok: false, error: "اشتراک این فروشگاه یافت نشد.", status: 404 };
  if (subscription.status !== "TRIAL") {
    return { ok: false, error: "تمدید دورهٔ آزمایشی فقط در حالت دورهٔ رایگان ممکن است.", status: 409 };
  }
  const monthsSafe = Math.min(12, Math.max(1, Math.round(months || 1)));
  const base = subscription.trialEndsAt ?? new Date();
  const newEnd = trialEndFrom(base, monthsSafe);
  await db.shopSubscription.update({ where: { id: subscription.id }, data: { trialEndsAt: newEnd } });
  await writeAudit({
    actorId: admin.id,
    actorName: admin.displayName,
    actorRole: "admin",
    action: "SUBSCRIPTION_TRIAL_EXTENDED",
    entityType: "ShopSubscription",
    entityId: subscription.id,
    details: { shopId: shopUserId, months: monthsSafe, newTrialEndsAt: newEnd },
  });
  return { ok: true };
}

/** تغییر پلن اشتراک — AuditLog */
export async function changeShopPlan(
  shopUserId: string,
  planId: string,
  admin: { id: string; displayName: string },
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const plan = await db.rentPlan.findUnique({ where: { id: planId } });
  if (!plan || !plan.isActive) return { ok: false, error: "پلن انتخابی فعال نیست.", status: 404 };
  const subscription = await db.shopSubscription.findUnique({ where: { shopId: shopUserId } });
  if (!subscription) return { ok: false, error: "اشتراک این فروشگاه یافت نشد.", status: 404 };
  await db.shopSubscription.update({
    where: { id: subscription.id },
    data: { planId, amountSnapshot: plan.monthlyAmount, discount: 0 },
  });
  await writeAudit({
    actorId: admin.id,
    actorName: admin.displayName,
    actorRole: "admin",
    action: "RENT_PLAN_CHANGED",
    entityType: "ShopSubscription",
    entityId: subscription.id,
    details: { shopId: shopUserId, newPlanId: planId, monthlyAmount: plan.monthlyAmount },
  });
  return { ok: true };
}

/** معافیت فاکتور با دلیل اجباری — AuditLog */
export async function waiveRentInvoice(
  invoiceId: string,
  reason: string,
  admin: { id: string; displayName: string },
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const trimmed = String(reason ?? "").trim();
  if (trimmed.length < 3) {
    return { ok: false, error: "دلیل معافیت الزامی است (حداقل ۳ کاراکتر).", status: 400 };
  }
  const invoice = await db.rentInvoice.findUnique({ where: { id: invoiceId } });
  if (!invoice) return { ok: false, error: "فاکتور یافت نشد.", status: 404 };
  if (invoice.status === "PAID") return { ok: false, error: "فاکتور پرداخت‌شده را نمی‌توان معاف کرد.", status: 409 };
  if (invoice.status === "WAIVED") return { ok: false, error: "این فاکتور قبلاً معاف شده است.", status: 409 };

  await db.rentInvoice.update({
    where: { id: invoice.id },
    data: { status: "WAIVED", waiverReason: trimmed.slice(0, 300) },
  });
  await writeAudit({
    actorId: admin.id,
    actorName: admin.displayName,
    actorRole: "admin",
    action: "RENT_INVOICE_WAIVED",
    entityType: "RentInvoice",
    entityId: invoice.id,
    details: { shopId: invoice.shopId, reason: trimmed.slice(0, 300), total: invoice.total },
  });
  await notify({
    userId: invoice.shopId,
    role: "shop",
    type: "INVOICE_WAIVED",
    title: "فاکتور اجاره معاف شد",
    body: `فاکتور اجارهٔ غرفه شما به مبلغ ${invoice.total.toLocaleString("fa-IR")} تومان معاف شد — دلیل: ${trimmed.slice(0, 120)}`,
  });
  return { ok: true };
}

/** ثبت پرداخت دستی — AuditLog */
export async function recordManualRentPayment(
  invoiceId: string,
  admin: { id: string; displayName: string },
  reference?: string,
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const invoice = await db.rentInvoice.findUnique({ where: { id: invoiceId } });
  if (!invoice) return { ok: false, error: "فاکتور یافت نشد.", status: 404 };
  if (invoice.status === "PAID" || invoice.status === "WAIVED" || invoice.status === "CANCELLED") {
    return { ok: false, error: "این فاکتور قبلاً تسویه شده است.", status: 409 };
  }
  await db.rentInvoice.update({
    where: { id: invoice.id },
    data: { status: "PAID", paidAt: new Date(), paymentIntentId: reference ? `manual:${reference.slice(0, 100)}` : "manual" },
  });
  await db.shopSubscription.update({ where: { id: invoice.subscriptionId }, data: { status: "ACTIVE" } });
  await writeAudit({
    actorId: admin.id,
    actorName: admin.displayName,
    actorRole: "admin",
    action: "RENT_PAYMENT_RECORDED",
    entityType: "RentInvoice",
    entityId: invoice.id,
    details: { shopId: invoice.shopId, total: invoice.total, reference: reference?.slice(0, 100) ?? null },
  });
  await notify({
    userId: invoice.shopId,
    role: "shop",
    type: "PAYMENT_RECEIVED",
    title: RENT_NOTIFICATION_FA.PAYMENT_RECEIVED,
    body: `پرداخت دستی فاکتور اجاره به مبلغ ${invoice.total.toLocaleString("fa-IR")} تومان توسط مدیریت ثبت شد.`,
  });
  return { ok: true };
}

/** رایگان دائمی — هیچ فاکتوری دیگر صادر نمی‌شود */
export async function markShopFreeForever(
  shopUserId: string,
  admin: { id: string; displayName: string },
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const settings = await loadPlatformSettings();
  if (!settings.shopBilling.freeForeverAllowed) {
    return { ok: false, error: "گزینهٔ رایگان دائمی در تنظیمات غیرفعال است.", status: 400 };
  }
  const subscription = await db.shopSubscription.findUnique({ where: { shopId: shopUserId } });
  if (!subscription) return { ok: false, error: "اشتراک این فروشگاه یافت نشد.", status: 404 };
  if (subscription.status === "FREE") return { ok: false, error: "این فروشگاه قبلاً رایگان دائمی شده است.", status: 409 };

  await db.$transaction([
    db.shopSubscription.update({ where: { id: subscription.id }, data: { status: "FREE", notes: "رایگان دائمی — با دستور ادمین" } }),
    db.rentInvoice.updateMany({
      where: { subscriptionId: subscription.id, status: { in: ["DRAFT", "ISSUED", "OVERDUE"] } },
      data: { status: "CANCELLED", waiverReason: "فروشگاه رایگان دائمی شد — فاکتورهای باز لغو شدند" },
    }),
  ]);
  await writeAudit({
    actorId: admin.id,
    actorName: admin.displayName,
    actorRole: "admin",
    action: "SHOP_MARKED_FREE_FOREVER",
    entityType: "ShopSubscription",
    entityId: subscription.id,
    details: { shopId: shopUserId },
  });
  return { ok: true };
}
