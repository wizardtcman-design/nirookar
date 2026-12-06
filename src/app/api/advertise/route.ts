/**
 * POST /api/advertise — استعلام تبلیغ‌دهندهٔ بیرونی — بیلد 028 (S4).
 * نرخ: ۳ استعلام در روز به ازای هر IP از تنظیمات (ads.inquiryMaxPerIpPerDay).
 * تبلیغ‌دهندهٔ بیرونی حساب کاربری نمی‌گیرد و در دیتابیس User ساخته نمی‌شود.
 */

import { NextResponse } from "next/server";
import { ensureSeed } from "@/server/seed";
import { submitAdInquiry } from "@/server/ads";
import { clientIpFromHeaders } from "@/server/rate-limit";

interface InquiryBody {
  businessName?: string;
  contactName?: string;
  phone?: string;
  email?: string;
  placement?: string;
  daysIntended?: number;
  budget?: string;
  message?: string;
}

export async function POST(request: Request) {
  await ensureSeed();
  const body = (await request.json().catch(() => null)) as InquiryBody | null;
  if (!body) return NextResponse.json({ ok: false, error: "بدنه نامعتبر است." }, { status: 400 });

  const result = await submitAdInquiry(
    {
      businessName: String(body.businessName ?? ""),
      contactName: String(body.contactName ?? ""),
      phone: String(body.phone ?? ""),
      email: body.email ? String(body.email) : null,
      placement: String(body.placement ?? "HOME_SLIDER"),
      daysIntended: Math.round(Number(body.daysIntended ?? 7) || 7),
      budget: body.budget ? String(body.budget) : null,
      message: String(body.message ?? ""),
    },
    clientIpFromHeaders(request.headers),
  );

  if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  return NextResponse.json({
    ok: true,
    id: result.value.id,
    message: "استعلام شما ثبت شد. کارشناسان ما با شما تماس می‌گیرند.",
  });
}
