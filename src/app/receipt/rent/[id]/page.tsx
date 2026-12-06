import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSessionUser, isAdminRole } from "@/server/session";
import { formatJalaliDate } from "@shared/membership";
import { RENT_INVOICE_STATUS_FA, type RentInvoiceStatus } from "@shared/rent-core";

/**
 * بیلد 027 — رسید اجارهٔ غرفه قابل چاپ (S8 سند مادر).
 * صفحهٔ عمومی مستقل از پنل با RTL و UTF-8؛ دسترسی فقط صاحب رکورد یا ادمین.
 */

export const dynamic = "force-dynamic";

function money(n: number | null | undefined): string {
  if (n == null) return "—";
  return `${n.toLocaleString("fa-IR")} تومان`;
}

export default async function RentReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSessionUser();
  if (!session) redirect(`/#/login/customer`);

  const invoice = await db.rentInvoice.findUnique({
    where: { id },
    include: { shop: { select: { displayName: true, shopProfile: { select: { shopName: true } } } } },
  });
  if (!invoice) {
    return <RentReceiptError message="رسید اجاره یافت نشد." />;
  }
  if (invoice.shopId !== session.id && !isAdminRole(session.role)) {
    return <RentReceiptError message="دسترسی به این رسید مجاز نیست." />;
  }

  return (
    <html lang="fa" dir="rtl">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>رسید اجارهٔ غرفه — {invoice.id.slice(-8)}</title>
        <style>{receiptCss}</style>
      </head>
      <body>
        <main className="sheet">
          <header className="head">
            <h1>نیروکار — رسید اجارهٔ غرفه</h1>
            <p className="muted">سند صادره توسط سامانهٔ نیروکار · چاپ با دکمهٔ مرورگر</p>
          </header>
          <table className="kv">
            <tbody>
              <tr><th>شمارهٔ سند</th><td>RNT-{invoice.id.slice(-10).toUpperCase()}</td></tr>
              <tr><th>فروشگاه</th><td>{invoice.shop.shopProfile?.shopName ?? invoice.shop.displayName}</td></tr>
              <tr><th>دورهٔ صورتحساب</th><td>{formatJalaliDate(invoice.periodStart)} تا {formatJalaliDate(invoice.periodEnd)}</td></tr>
              <tr><th>مبلغ پایه</th><td>{money(invoice.amount)}</td></tr>
              <tr><th>تخفیف</th><td>{money(invoice.discount)}</td></tr>
              <tr><th>مبلغ نهایی</th><td className="amount">{money(invoice.total)}</td></tr>
              <tr><th>وضعیت</th><td>{RENT_INVOICE_STATUS_FA[invoice.status as RentInvoiceStatus] ?? invoice.status}</td></tr>
              <tr><th>سررسید</th><td>{invoice.dueAt ? formatJalaliDate(invoice.dueAt) : "—"}</td></tr>
              <tr><th>تاریخ پرداخت</th><td>{invoice.paidAt ? formatJalaliDate(invoice.paidAt) : "—"}</td></tr>
              {invoice.waiverReason ? <tr><th>دلیل معافیت</th><td>{invoice.waiverReason}</td></tr> : null}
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

function RentReceiptError({ message }: { message: string }) {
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
