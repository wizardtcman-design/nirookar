import { NextResponse } from "next/server";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";
import { writeAudit } from "@/server/audit";
import { loadPlatformSettings } from "@/server/installer-view";
import { zarinpalTestConnection } from "@/lib/payment/zarinpal";

/**
 * POST /api/admin/payment-zarinpal-test — «تست اتصال» زرین‌پال (بیلد 023 — ۳.۴).
 * یک درخواست ۱۰٬۰۰۰ تومانی dummy به زرین‌پال باز می‌کند؛ پرداخت نهایی نمی‌شود.
 * sandbox از env ZARINPAL_SANDBOX (پیش‌فرض true) — production هنگام پیکربندی واقعی.
 */
export async function POST() {
  await ensureSeed();
  const guard = await requireAdmin("settings.manage");
  if (!guard.ok) return guard.response;

  const settings = await loadPlatformSettings();
  const merchantId = settings.payment.merchantId;
  const sandbox = process.env.ZARINPAL_SANDBOX !== "false";

  if (!merchantId) {
    return NextResponse.json(
      { ok: false, error: "شناسه پذیرندگی (Merchant ID) ذخیره نشده است — ابتدا آن را ذخیره کنید." },
      { status: 422 },
    );
  }

  const base = (settings.payment.callbackBaseUrl || process.env.NEXT_PUBLIC_APP_URL || "https://app.nirookar.ir").replace(/\/$/, "");
  const result = await zarinpalTestConnection(merchantId, sandbox, `${base}/api/payments/callback`);

  await writeAudit({
    actorId: guard.user.id,
    actorName: guard.user.displayName,
    actorRole: guard.user.role,
    action: "ZARINPAL_CONNECTION_TEST",
    entityType: "PaymentSettings",
    entityId: "singleton",
    details: { sandbox, success: result.ok, message: result.message },
  });

  return NextResponse.json({
    ok: result.ok,
    message: result.message,
    sandbox,
    mode: settings.payment.mode,
  });
}
