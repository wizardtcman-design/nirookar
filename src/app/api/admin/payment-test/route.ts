import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { isGatewayLiveConfigured } from "@/lib/payment";
import { resolveGateway } from "@/lib/payment";
import { loadPlatformSettings } from "@/server/installer-view";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";

/**
 * POST /api/admin/payment-test — «تست درگاه» (بیلد 017 — بخش ۱).
 * فقط در سندباکس جواب موفق می‌دهد؛ در LIVE بدون Credentials پیام
 * «درگاه پیکربندی نشده» — سوییچ LIVE در پنل تا پیکربندی غیرفعال نمایش داده می‌شود.
 */
export async function POST() {
  await ensureSeed();
  const guard = await requireAdmin("settings.manage");
  if (!guard.ok) return guard.response;

  const settings = await loadPlatformSettings();
  const gateway = resolveGateway(settings);

  try {
    const request = await gateway.request(1, "https://nirookar.local/callback", { test: true });
    const verify = await gateway.verify(request.authority, 1);
    const refund = await gateway.refund(verify.refId ?? "", 1);

    await writeAudit({
      actorId: guard.user.id,
      actorName: guard.user.displayName,
      actorRole: guard.user.role,
      action: "PAYMENT_GATEWAY_TEST",
      entityType: "PaymentSettings",
      entityId: "singleton",
      details: { gateway: gateway.id, mode: settings.payment.mode, success: verify.success },
    });

    return NextResponse.json({
      ok: true,
      gateway: gateway.id,
      mode: settings.payment.mode,
      liveConfigured: isGatewayLiveConfigured(settings),
      result: {
        requestOk: Boolean(request.authority),
        verifySuccess: verify.success,
        refId: verify.refId,
        refundOk: refund,
      },
      message:
        settings.payment.mode === "SANDBOX"
          ? "تست درگاه سندباکس موفق بود — تراکنش آزمایشی ساخته و تأیید و بازگشت داده شد."
          : "درگاه LIVE پیکربندی شده؛ تست واقعی نیازمند تراکنش واقعی است.",
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, gateway: gateway.id, mode: settings.payment.mode, liveConfigured: isGatewayLiveConfigured(settings), error: error instanceof Error ? error.message : "تست درگاه ناموفق بود." },
      { status: 400 },
    );
  }
}
