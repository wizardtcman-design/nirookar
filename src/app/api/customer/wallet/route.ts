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
  };

  return NextResponse.json({ ok: true, wallet: body });
}
