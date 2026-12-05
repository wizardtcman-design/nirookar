"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { XCircle, RotateCcw } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

const REASON_FA: Record<string, string> = {
  missing_authority: "اطلاعات بازگشت از درگاه ناقص بود.",
  unknown_authority: "تراکنشی برای این پرداخت یافت نشد.",
  verify_error: "ارتباط با درگاه در مرحله تأیید ناموفق بود.",
  capture: "ثبت پرداخت نتیجه نگرفت — اگر مبلغ کسر شده باشد تا ۷۲ ساعت بازمی‌گردد.",
};

function FailedContent() {
  const params = useSearchParams();
  const reason = params.get("reason") ?? "";
  const orderId = params.get("orderId") ?? "";
  const reasonText = REASON_FA[reason] ?? "پرداخت ناموفق بود یا از درگاه انصراف دادید.";

  return (
    <Card className="w-full max-w-md">
      <CardContent className="p-6 text-center space-y-4">
        <XCircle className="w-16 h-16 mx-auto text-rose-600" aria-hidden />
        <h1 className="text-xl font-bold">پرداخت نتیجه نگرفت</h1>
        <p className="text-sm text-muted-foreground">{reasonText}</p>
        <div className="rounded-lg border bg-muted/40 p-4 text-sm">
          <p>مبلغی از حساب شما کسر نشده است؛ اگر از سمت بانک کسر شده باشد، به‌صورت خودکار طی چند روز بازمی‌گردد.</p>
        </div>
        <div className="flex flex-col gap-2">
          {orderId ? (
            <Link href="/panel" className="w-full">
              <Button variant="outline" className="w-full">
                <RotateCcw className="w-4 h-4 ml-2" aria-hidden />
                تلاش مجدد از پنل
              </Button>
            </Link>
          ) : null}
          <Link href="/panel" className="w-full">
            <Button variant="outline" className="w-full">
              پنل من
            </Button>
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

/** /payments/failed — صفحه بازگشت ناموفق پرداخت (بیلد 023). */
export default function PaymentFailedPage() {
  return (
    <div dir="rtl" className="min-h-screen bg-background flex items-center justify-center p-4">
      <Suspense fallback={<Card className="w-full max-w-md"><CardContent className="p-10 text-center text-muted-foreground">در حال بارگذاری…</CardContent></Card>}>
        <FailedContent />
      </Suspense>
    </div>
  );
}
