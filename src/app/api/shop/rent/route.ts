import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import { getShopRentView, payRentInvoiceFromWallet } from "@/server/rent";
import { toPersianDigits } from "@shared/installer-catalog";

/**
 * GET /api/shop/rent — بخش «اجاره و صورتحساب» پنل فروشگاه (S7 سند مادر).
 * وضعیت اشتراک، روزهای باقی‌ماندهٔ رایگان، فاکتورها، اعلان تعلیق.
 * نصاب و وانت بار اجاره نمی‌گیرند — فقط role=shop.
 */
export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "shop") {
    return NextResponse.json({ ok: false, error: "اجارهٔ غرفه فقط برای حساب فروشگاه است." }, { status: 403 });
  }

  const view = await getShopRentView(session.id);
  return NextResponse.json({
    ok: true,
    rent: view,
    display: { daysRemainingFa: toPersianDigits(view.daysRemaining) },
  });
}

/**
 * POST /api/shop/rent — پرداخت فاکتور اجاره از کیف پول فروشگاه (S7).
 * درگاه زرین‌پال موجود هم از مسیر PaymentIntent در دسترس است؛ این مسیر
 * پرداخت داخلی کیف پول با بررسی موجودی در تراکنش است.
 */
export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "shop") {
    return NextResponse.json({ ok: false, error: "پرداخت اجاره فقط با حساب فروشگاه ممکن است." }, { status: 403 });
  }

  let body: { invoiceId?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }
  if (!body.invoiceId) {
    return NextResponse.json({ ok: false, error: "شناسه فاکتور الزامی است." }, { status: 400 });
  }

  const result = await payRentInvoiceFromWallet(body.invoiceId, session.id);
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }
  return NextResponse.json({ ok: true, message: "پرداخت فاکتور با موفقیت انجام شد." });
}
