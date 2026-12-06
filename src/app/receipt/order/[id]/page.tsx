import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSessionUser, isAdminRole } from "@/server/session";
import { formatJalaliDate } from "@shared/membership";
import { ORDER_STATUS_FA } from "@shared/order-core";

/**
 * بیلد 027 — رسید سفارش قابل چاپ (S8 سند مادر).
 * صفحهٔ عمومی مستقل از پنل (بدون App Shell) با RTL و UTF-8؛ دسترسی فقط برای
 * صاحب رکورد یا ادمین — برای دیگران 403. نمایش شمارهٔ سند، تاریخ شمسی، مبلغ،
 * وضعیت، نام طرفین با شمارهٔ ماسک‌شده. بدون کتابخانهٔ PDF — چاپ با مرورگر.
 */

export const dynamic = "force-dynamic";

const STATUS_FA: Record<string, string> = {
  ...ORDER_STATUS_FA,
  PAID: "پرداخت‌شده",
  PENDING_PAYMENT: "در انتظار پرداخت",
  NONE: "پرداخت نشده",
  HELD: "در حساب امانی",
  RELEASED: "آزادشده به ارائه‌دهنده",
  REFUNDED: "برگشت‌شده به مشتری",
  PARTIALLY_FORFEITED: "بازگشت جزئی (بیعانه سوخته)",
};

function money(n: number | null | undefined): string {
  if (n == null) return "—";
  return `${n.toLocaleString("fa-IR")} تومان`;
}

/** ماسک شماره — نمایش ۴ رقم آخر (S8: شمارهٔ ماسک‌شده) */
function maskPhone(phone: string | null | undefined): string {
  if (!phone) return "—";
  const tail = phone.slice(-4);
  return `•••••${tail}`;
}

export default async function OrderReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSessionUser();
  if (!session) redirect(`/#/login/customer`);

  const order = await db.order.findUnique({
    where: { id },
    include: {
      customer: { select: { displayName: true, phone: true } },
      installer: { select: { displayName: true, phone: true, installerProfile: { select: { fullName: true } } } },
      shop: { select: { displayName: true, shopProfile: { select: { shopName: true } } } },
      escrowHold: { select: { amountCaptured: true, status: true, releasedAt: true } },
    },
  });
  if (!order) {
    return <ReceiptError message="رسید سفارش یافت نشد." />;
  }
  /* دسترسی فقط صاحب رکورد یا ادمین (S8) */
  const isOwner = order.customerId === session.id || order.installerId === session.id || order.shopId === session.id;
  if (!isOwner && !isAdminRole(session.role)) {
    return <ReceiptError message="دسترسی به این رسید مجاز نیست." />;
  }

  const amount = order.escrowHold?.amountCaptured ?? order.estimatedAmount ?? order.productTotal ?? null;
  const status = order.escrowHold?.status ?? order.escrowStatus;

  return (
    <html lang="fa" dir="rtl">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>رسید سفارش {order.orderNumber}</title>
        <style>{receiptCss}</style>
      </head>
      <body>
        <main className="sheet">
          <header className="head">
            <h1>نیروکار — رسید سفارش</h1>
            <p className="muted">سند صادره توسط سامانهٔ نیروکار · چاپ با دکمهٔ مرورگر</p>
          </header>
          <table className="kv">
            <tbody>
              <tr><th>شمارهٔ سند</th><td>{order.orderNumber}</td></tr>
              <tr><th>نوع سند</th><td>{order.serviceKind === "TRANSPORT" ? "سفر حمل وانت بار" : (order.orderType === "PRODUCT" ? "سفارش محصول" : "سفارش خدمت")}</td></tr>
              <tr><th>تاریخ صدور</th><td>{formatJalaliDate(order.createdAt)}</td></tr>
              <tr><th>تاریخ تکمیل</th><td>{order.completedAt ? formatJalaliDate(order.completedAt) : "—"}</td></tr>
              <tr><th>مبلغ</th><td className="amount">{money(amount)}</td></tr>
              <tr><th>وضعیت</th><td>{STATUS_FA[status] ?? status}</td></tr>
              <tr><th>مشتری</th><td>{order.customer.displayName} — {maskPhone(order.customer.phone)}</td></tr>
              {order.installerId ? (
                <tr><th>ارائه‌دهنده</th><td>{order.installer?.installerProfile?.fullName ?? order.installer?.displayName} — {maskPhone(order.installer?.phone)}</td></tr>
              ) : null}
              {order.shopId ? (
                <tr><th>فروشگاه</th><td>{order.shop?.shopProfile?.shopName ?? order.shop?.displayName}</td></tr>
              ) : null}
            </tbody>
          </table>
          <footer className="foot muted">
            این رسید به‌صورت الکترونیکی تولید شده است — تاریخ چاپ: {formatJalaliDate(new Date())}
          </footer>
        </main>
      </body>
    </html>
  );
}

function ReceiptError({ message }: { message: string }) {
  return (
    <html lang="fa" dir="rtl">
      <head>
        <meta charSet="utf-8" />
        <title>خطای رسید</title>
        <style>{receiptCss}</style>
      </head>
      <body>
        <main className="sheet">
          <h1>خطا</h1>
          <p className="muted">{message}</p>
        </main>
      </body>
    </html>
  );
}

const receiptCss = `
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { font-family: Tahoma, "Segoe UI", sans-serif; background: #eef1f5; color: #1f2937; margin: 0; padding: 24px; }
  .sheet { max-width: 640px; margin: 0 auto; background: #fff; border: 1px solid #d7dde5; border-radius: 12px; padding: 28px 32px; }
  .head h1 { font-size: 20px; margin: 0 0 4px; }
  .muted { color: #6b7280; font-size: 12px; }
  table.kv { width: 100%; border-collapse: collapse; margin: 18px 0; }
  table.kv th { text-align: right; width: 40%; padding: 10px 8px; border-bottom: 1px solid #e5e7eb; font-weight: 700; font-size: 13px; color: #374151; }
  table.kv td { text-align: left; padding: 10px 8px; border-bottom: 1px solid #e5e7eb; font-size: 14px; }
  .amount { font-weight: 800; }
  .foot { margin-top: 20px; border-top: 1px dashed #d1d5db; padding-top: 10px; }
  @media print { body { background: #fff; padding: 0; } .sheet { border: none; } }
`;
