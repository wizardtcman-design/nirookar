import { NextResponse } from "next/server";
import type { PlatformSettings } from "@shared/platform-settings";
import { db } from "@/lib/db";
import { ensureSeed } from "@/server/seed";
import { getSessionUser } from "@/server/session";
import type { CustomerWalletData } from "@/types/showcase";

/**
 * GET /api/customer/wallet — کیف پول و اعتبار اقساطی مشتری.
 *
 * وضعیت BNPL صددرصد پویا از تنظیمات ادمین خوانده می‌شود (فعال/غیرفعال، تعداد
 * اقساط و برچسب). کیف پول اگر وجود نداشت با موجودی صفر ساخته می‌شود.
 */
export async function GET() {
  await ensureSeed();

  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "کیف پول فقط برای حساب‌های مشتری فعال است." }, { status: 403 });
  }

  let wallet = await db.customerWallet.findUnique({ where: { userId: session.id } });
  if (!wallet) {
    wallet = await db.customerWallet.create({ data: { userId: session.id } });
  }

  /* ── بیلد 017 — تاریخچه پرداخت‌های (سندباکس) مشتری + مبلغ بازگشتی ── */
  const paymentIntents = await db.paymentIntent.findMany({
    where: { customerId: session.id, status: { in: ["CAPTURED", "REFUNDED"] } },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { order: { select: { orderNumber: true } } },
  });
  const totalPaid = paymentIntents
    .filter((intent) => intent.status === "CAPTURED")
    .reduce((sum, intent) => sum + intent.amount, 0);
  const totalRefunded = paymentIntents
    .filter((intent) => intent.status === "REFUNDED")
    .reduce((sum, intent) => sum + intent.amount, 0);

  const settingsRow = await db.platformSettings.findUnique({ where: { id: "singleton" } });
  let bnplEnabled = false;
  let bnplInstallments = 0;
  let bnplLabel = "";
  if (settingsRow) {
    const { sanitizePlatformSettings } = await import("@shared/platform-settings");
    const settings = sanitizePlatformSettings(JSON.parse(settingsRow.dataJson) as Partial<PlatformSettings>);
    bnplEnabled = settings.bnplEnabled;
    bnplInstallments = settings.bnplInstallments;
    bnplLabel = settings.bnplLabel;
  }

  const body: CustomerWalletData = {
    balance: wallet.balance,
    bnpl: {
      enabled: bnplEnabled,
      installments: bnplInstallments,
      label: bnplLabel,
      approved: wallet.bnplApproved,
    },
    payments: paymentIntents.map((intent) => ({
      id: intent.id,
      orderNumber: intent.order.orderNumber,
      amount: intent.amount,
      kind: intent.kind,
      status: intent.status,
      gateway: intent.gateway,
      refId: intent.refId,
      cardMask: intent.cardMask,
      createdAt: intent.createdAt.toISOString(),
      capturedAt: intent.capturedAt?.toISOString() ?? null,
    })),
    totalPaid,
    totalRefunded,
  };

  return NextResponse.json({ ok: true, wallet: body });
}
