import { NextResponse } from "next/server";
import { loadPlatformSettings } from "@/server/installer-view";
import { sendTestSms } from "@/lib/sms";
import { requireAdmin } from "@/server/guards";
import { writeAudit } from "@/server/audit";
import { normalizeDigits } from "@shared/validation";
import { ensureSeed } from "@/server/seed";

/**
 * بیلد 026 — POST /api/admin/settings/sms-test
 * تست ارسال پیامک به شماره خودِ ادمین (طبق دستور مالک).
 * در SANDBOX فقط لاگ کنسول؛ در LIVE با سرویس انتخابی (کلید فقط از env).
 */
export async function POST(request: Request) {
  await ensureSeed();
  const guard = await requireAdmin("settings.manage");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const phoneRaw = typeof body.phone === "string" ? body.phone : "";
  const phone = normalizeDigits(phoneRaw).replace(/[\s-]/g, "").trim();
  if (!/^09\d{9}$/.test(phone)) {
    return NextResponse.json({ ok: false, error: "شماره موبایل معتبر نیست (مثال: 09123456789)" }, { status: 400 });
  }

  const settings = await loadPlatformSettings();
  const result = await sendTestSms(settings.sms, phone, guard.user.displayName);

  await writeAudit({
    actorId: guard.user.id,
    actorName: guard.user.displayName,
    actorRole: guard.adminRole,
    action: "SMS_TEST_SENT",
    entityType: "PlatformSettings",
    entityId: "singleton",
    details: {
      phone: `${phone.slice(0, 4)}***${phone.slice(-2)}`,
      mode: settings.sms.smsMode,
      provider: settings.sms.provider,
      ok: result.ok,
    },
  });

  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error ?? "ارسال تست ناموفق بود" }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    message: settings.sms.smsMode === "SANDBOX"
      ? "تست ارسال (SANDBOX) انجام شد — کد ثابت آزمایشی در لاگ سرور چاپ شد"
      : "تست ارسال انجام شد — پیامک از سرویس انتخابی ارسال شد",
    sandbox: settings.sms.smsMode === "SANDBOX",
  });
}
