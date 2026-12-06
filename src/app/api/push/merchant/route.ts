/**
 * POST /api/push/merchant — ارسال پیام مستقیم بازرگان به مشتریان خودش — بیلد 028 (S11).
 * دو عملیات:
 *  - action=PREVIEW: شمارش گیرندگان (بدون دیدن شماره/آدرس — فقط شمارش، S11)
 *  - action=SEND: ارسال با سقف روز/هفته/گیرنده و ساعات آرام و تأیید ادمین
 * مشتری نمی‌تواند پوش بفرستد؛ فروشگاه فقط به مشتریان سفارش‌های خودش.
 */

import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ensureSeed } from "@/server/seed";
import { getSessionUser } from "@/server/session";
import { getMerchantAudience, sendMerchantPromo } from "@/server/push";
import type { MerchantAudienceInput } from "@/server/push";
import { loadPlatformSettings } from "@/server/installer-view";

interface MerchantBody {
  action?: "PREVIEW" | "SEND";
  audience?: "ALL" | "PRODUCT" | "RANGE";
  productId?: string;
  fromIso?: string;
  toIso?: string;
  title?: string;
  body?: string;
  deepLink?: string;
}

export async function POST(request: Request) {
  await ensureSeed();
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }

  let merchantRole: "SHOP" | "INSTALLER" | "VANETBAR" | null = null;
  if (sessionUser.role === "shop") merchantRole = "SHOP";
  else if (sessionUser.role === "installer") {
    const profile = await db.installerProfile.findUnique({
      where: { userId: sessionUser.id },
      select: { providerKind: true },
    });
    merchantRole = profile?.providerKind === "TRANSPORT" ? "VANETBAR" : "INSTALLER";
  }
  if (!merchantRole) {
    /* مشتری و ادمین نمی‌توانند به‌عنوان بازرگان پوش بفرستند (S15) */
    return NextResponse.json({ ok: false, error: "ارسال پیام مستقیم فقط برای کسب‌وکارها ممکن است." }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as MerchantBody | null;
  if (!body) return NextResponse.json({ ok: false, error: "بدنه نامعتبر است." }, { status: 400 });

  const audienceInput: MerchantAudienceInput = {
    merchantUserId: sessionUser.id,
    merchantRole,
    audience: body.audience === "PRODUCT" ? "PRODUCT" : body.audience === "RANGE" ? "RANGE" : "ALL",
    productId: body.productId ?? null,
    fromIso: body.fromIso ?? null,
    toIso: body.toIso ?? null,
  };

  if (body.action === "PREVIEW") {
    const audience = await getMerchantAudience(audienceInput);
    const settings = await loadPlatformSettings();
    return NextResponse.json({
      ok: true,
      recipients: audience.length,
      requiresApproval: audience.length > settings.push.merchantPromoRequiresApprovalOver,
      limits: {
        maxPerDay: settings.push.merchantPromoMaxPerDay,
        maxPerWeek: settings.push.merchantPromoMaxPerWeek,
        maxRecipients: settings.push.merchantPromoMaxRecipients,
      },
    });
  }

  if (body.action === "SEND") {
    const result = await sendMerchantPromo({
      ...audienceInput,
      title: String(body.title ?? ""),
      body: String(body.body ?? ""),
      deepLink: body.deepLink ?? null,
    });
    if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
    return NextResponse.json({
      ok: true,
      recipients: result.recipients,
      requiresApproval: result.requiresApproval,
      queued: result.queued,
      quietQueue: result.quietQueue,
      message: result.requiresApproval
        ? "به دلیل تعداد بالای گیرندگان، ارسال پس از تأیید مدیریت انجام می‌شود."
        : result.quietQueue
          ? "پیام شما در ساعات آرام در صف ماند و صبح ارسال می‌شود."
          : "پیام مستقیم برای مشتریان شما ارسال شد.",
    });
  }

  return NextResponse.json({ ok: false, error: "عملیات نامعتبر است." }, { status: 400 });
}
