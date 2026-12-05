"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, PackageSearch } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

function SuccessContent() {
  const params = useSearchParams();
  const orderId = params.get("orderId") ?? "";
  const orderNumber = params.get("orderNumber") ?? "";
  const refId = params.get("refId") ?? "";
  const isDuplicate = params.get("dup") === "1";

  return (
    <Card className="w-full max-w-md">
      <CardContent className="p-6 text-center space-y-4">
        <CheckCircle2 className="w-16 h-16 mx-auto text-emerald-600" aria-hidden />
        <h1 className="text-xl font-bold">پرداخت موفق</h1>
        {isDuplicate ? (
          <p className="text-sm text-muted-foreground">
            این پرداخت قبلاً ثبت شده بود — نتیجه همان تراکنش قبلی معتبر است.
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            پرداخت شما با موفقیت انجام شد و مبلغ در حساب امانی نیروکار نگهداری می‌شود.
          </p>
        )}
        <div className="rounded-lg border bg-muted/40 p-4 text-sm space-y-2">
          {orderNumber ? (
            <div className="flex justify-between">
              <span className="text-muted-foreground">شماره سفارش</span>
              <span className="font-medium">{orderNumber}</span>
            </div>
          ) : null}
          {refId ? (
            <div className="flex justify-between">
              <span className="text-muted-foreground">شماره پیگیری</span>
              <span className="font-medium font-mono">{refId}</span>
            </div>
          ) : null}
          <div className="flex justify-between">
            <span className="text-muted-foreground">وضعیت</span>
            <span className="font-medium text-emerald-700">در حساب امانی</span>
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <Link href="/panel" className="w-full">
            <Button className="w-full">رفتن به پنل</Button>
          </Link>
          <Link href="/" className="w-full">
            <Button variant="outline" className="w-full">
              صفحه اصلی
            </Button>
          </Link>
        </div>
        <p className="text-xs text-muted-foreground flex items-center justify-center gap-1">
          <PackageSearch className="w-3 h-3" aria-hidden />
          وضعیت پرداخت در پنل مشتری قابل پیگیری است.
        </p>
      </CardContent>
    </Card>
  );
}

/** /payments/success — صفحه بازگشت موفق پرداخت درگاه واقعی (بیلد 023). */
export default function PaymentSuccessPage() {
  return (
    <div dir="rtl" className="min-h-screen bg-background flex items-center justify-center p-4">
      <Suspense fallback={<Card className="w-full max-w-md"><CardContent className="p-10 text-center text-muted-foreground">در حال بارگذاری…</CardContent></Card>}>
        <SuccessContent />
      </Suspense>
    </div>
  );
}
