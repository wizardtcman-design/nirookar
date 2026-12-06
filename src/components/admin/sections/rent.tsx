"use client";

/**
 * تب اجارهٔ غرفه — بیلد 027 (S7/S9 سند مادر).
 * پلن‌ها (ساخت فعال/غیرفعال)، اشتراک‌ها (تمدید دورهٔ آزمایشی، تغییر پلن،
 * رایگان دائمی)، فاکتورها (معافیت با دلیل اجباری، ثبت پرداخت دستی).
 * همهٔ اقدام‌ها در AuditLog ثبت می‌شوند.
 */

import { Loader2, Plus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { toPersianDigits } from "@shared/installer-catalog";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

interface RentPlanRow {
  id: string;
  name: string;
  monthlyAmount: number;
  freeTrialMonths: number;
  billingDay: number;
  graceDays: number;
  autoSuspend: boolean;
  isActive: boolean;
}

interface RentSubscriptionRow {
  id: string;
  shopId: string;
  shopName: string;
  planName: string | null;
  monthlyAmount: number;
  status: string;
  statusLabel: string;
  trialEndsAt: string | null;
  nextDueAt: string | null;
  notes: string | null;
}

interface RentInvoiceRow {
  id: string;
  shopId: string;
  shopName: string;
  total: number;
  status: string;
  statusLabel: string;
  dueAt: string | null;
  paidAt: string | null;
  waiverReason: string | null;
}

const fmt = (iso: string | null) => {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("fa-IR", { dateStyle: "short" }).format(new Date(iso));
};

export function RentTab({ canManage }: { canManage: boolean }) {
  const [plans, setPlans] = useState<RentPlanRow[]>([]);
  const [subscriptions, setSubscriptions] = useState<RentSubscriptionRow[]>([]);
  const [invoices, setInvoices] = useState<RentInvoiceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [newPlan, setNewPlan] = useState({ name: "", monthlyAmount: "", freeTrialMonths: "3", billingDay: "1", graceDays: "7" });
  const [waiveReason, setWaiveReason] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [plansRes, subsRes, invoicesRes] = await Promise.all([
        fetch("/api/admin/rent/plans", { credentials: "same-origin" }),
        fetch("/api/admin/rent/subscriptions", { credentials: "same-origin" }),
        fetch("/api/admin/rent/invoices", { credentials: "same-origin" }),
      ]);
      const [plansJson, subsJson, invoicesJson] = await Promise.all([plansRes.json(), subsRes.json(), invoicesRes.json()]);
      if (plansJson?.ok) setPlans(plansJson.plans ?? []);
      if (subsJson?.ok) setSubscriptions(subsJson.subscriptions ?? []);
      if (invoicesJson?.ok) setInvoices(invoicesJson.invoices ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const post = async (url: string, body: Record<string, unknown>) => {
    setBusy(true);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(body),
      });
      const json = await response.json();
      if (json?.ok) {
        toast.success(json.message ?? "انجام شد");
        await load();
        return true;
      }
      toast.error(json?.error ?? "عملیات ناموفق بود");
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-10 text-slate-400">
        <Loader2 className="size-6 animate-spin" aria-hidden="true" />
      </div>
    );
  }

  return (
    <Tabs defaultValue="plans" className="gap-4">
      <TabsList className="grid h-auto w-full grid-cols-3 gap-1.5 rounded-2xl border border-slate-200/80 bg-white p-1.5">
        <TabsTrigger value="plans" className="h-9 rounded-xl text-[12px] font-extrabold data-[state=active]:bg-brand-teal data-[state=active]:text-white">پلن‌ها</TabsTrigger>
        <TabsTrigger value="subscriptions" className="h-9 rounded-xl text-[12px] font-extrabold data-[state=active]:bg-brand-teal data-[state=active]:text-white">اشتراک‌ها ({toPersianDigits(subscriptions.length)})</TabsTrigger>
        <TabsTrigger value="invoices" className="h-9 rounded-xl text-[12px] font-extrabold data-[state=active]:bg-brand-teal data-[state=active]:text-white">فاکتورها ({toPersianDigits(invoices.length)})</TabsTrigger>
      </TabsList>

      <TabsContent value="plans" className="space-y-4">
        {canManage ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <h3 className="text-[13px] font-extrabold text-brand-navy">پلن جدید</h3>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
              <Input placeholder="نام پلن" value={newPlan.name} onChange={(e) => setNewPlan({ ...newPlan, name: e.target.value })} />
              <Input placeholder="مبلغ ماهانه" value={newPlan.monthlyAmount} onChange={(e) => setNewPlan({ ...newPlan, monthlyAmount: e.target.value.replace(/[^\d]/g, "") })} />
              <Input placeholder="ماه رایگان" value={newPlan.freeTrialMonths} onChange={(e) => setNewPlan({ ...newPlan, freeTrialMonths: e.target.value.replace(/[^\d]/g, "") })} />
              <Input placeholder="روز صورتحساب (۱-۲۸)" value={newPlan.billingDay} onChange={(e) => setNewPlan({ ...newPlan, billingDay: e.target.value.replace(/[^\d]/g, "") })} />
              <Input placeholder="مهلت (روز)" value={newPlan.graceDays} onChange={(e) => setNewPlan({ ...newPlan, graceDays: e.target.value.replace(/[^\d]/g, "") })} />
            </div>
            <Button
              type="button"
              size="sm"
              className="mt-3"
              disabled={busy || !newPlan.name}
              onClick={() =>
                void post("/api/admin/rent/plans", {
                  name: newPlan.name,
                  monthlyAmount: Number(newPlan.monthlyAmount) || 0,
                  freeTrialMonths: Number(newPlan.freeTrialMonths) || 0,
                  billingDay: Number(newPlan.billingDay) || 1,
                  graceDays: Number(newPlan.graceDays) || 0,
                  autoSuspend: true,
                  isActive: true,
                })
              }
            >
              <Plus className="ml-1 size-4" aria-hidden="true" />
              افزودن پلن
            </Button>
          </div>
        ) : null}
        <div className="rounded-2xl border border-slate-200 bg-white">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>نام</TableHead>
                <TableHead>مبلغ ماهانه</TableHead>
                <TableHead>ماه رایگان</TableHead>
                <TableHead>روز صورتحساب</TableHead>
                <TableHead>مهلت</TableHead>
                <TableHead>وضعیت</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {plans.map((plan) => (
                <TableRow key={plan.id}>
                  <TableCell className="font-bold">{plan.name}</TableCell>
                  <TableCell>{plan.monthlyAmount.toLocaleString("fa-IR")}</TableCell>
                  <TableCell>{toPersianDigits(plan.freeTrialMonths)}</TableCell>
                  <TableCell>{toPersianDigits(plan.billingDay)}</TableCell>
                  <TableCell>{toPersianDigits(plan.graceDays)}</TableCell>
                  <TableCell>{plan.isActive ? "فعال" : "غیرفعال"}</TableCell>
                </TableRow>
              ))}
              {plans.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-slate-400">پلنی تعریف نشده — فروشگاه‌ها با مبلغ پیش‌فرض تنظیمات حساب می‌شوند.</TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
      </TabsContent>

      <TabsContent value="subscriptions" className="space-y-4">
        <div className="rounded-2xl border border-slate-200 bg-white">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>فروشگاه</TableHead>
                <TableHead>پلن</TableHead>
                <TableHead>مبلغ</TableHead>
                <TableHead>وضعیت</TableHead>
                <TableHead>پایان دورهٔ رایگان</TableHead>
                <TableHead>سررسید بعدی</TableHead>
                {canManage ? <TableHead>اقدام‌ها</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {subscriptions.map((subscription) => (
                <TableRow key={subscription.id}>
                  <TableCell className="font-bold">{subscription.shopName}</TableCell>
                  <TableCell>{subscription.planName ?? "پیش‌فرض"}</TableCell>
                  <TableCell>{subscription.monthlyAmount.toLocaleString("fa-IR")}</TableCell>
                  <TableCell>{subscription.statusLabel}</TableCell>
                  <TableCell>{fmt(subscription.trialEndsAt)}</TableCell>
                  <TableCell>{fmt(subscription.nextDueAt)}</TableCell>
                  {canManage ? (
                    <TableCell>
                      <div className="flex flex-wrap gap-1.5">
                        {subscription.status === "TRIAL" ? (
                          <Button type="button" size="sm" variant="outline" disabled={busy}
                            onClick={() => void post(`/api/admin/rent/subscriptions/${subscription.id}`, { action: "extendTrial", months: 1 })}>
                            تمدید ۱ ماه
                          </Button>
                        ) : null}
                        {subscription.status !== "FREE" ? (
                          <Button type="button" size="sm" variant="outline" disabled={busy}
                            onClick={() => void post(`/api/admin/rent/subscriptions/${subscription.id}`, { action: "freeForever" })}>
                            رایگان دائمی
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
              {subscriptions.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-slate-400">اشتراکی ثبت نشده — با تأیید فروشگاه جدید ساخته می‌شود.</TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
      </TabsContent>

      <TabsContent value="invoices" className="space-y-4">
        <div className="rounded-2xl border border-slate-200 bg-white">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>فروشگاه</TableHead>
                <TableHead>مبلغ</TableHead>
                <TableHead>وضعیت</TableHead>
                <TableHead>سررسید</TableHead>
                <TableHead>پرداخت</TableHead>
                {canManage ? <TableHead>اقدام‌ها</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoices.map((invoice) => (
                <TableRow key={invoice.id}>
                  <TableCell className="font-bold">{invoice.shopName}</TableCell>
                  <TableCell>{invoice.total.toLocaleString("fa-IR")}</TableCell>
                  <TableCell>{invoice.statusLabel}</TableCell>
                  <TableCell>{fmt(invoice.dueAt)}</TableCell>
                  <TableCell>{fmt(invoice.paidAt)}</TableCell>
                  {canManage ? (
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {invoice.status !== "PAID" && invoice.status !== "WAIVED" ? (
                          <>
                            <Input
                              placeholder="دلیل معافیت"
                              value={waiveReason[invoice.id] ?? ""}
                              onChange={(e) => setWaiveReason((prev) => ({ ...prev, [invoice.id]: e.target.value }))}
                              className="h-8 w-32"
                            />
                            <Button type="button" size="sm" variant="outline" disabled={busy || !(waiveReason[invoice.id] ?? "").trim()}
                              onClick={() => void post(`/api/admin/rent/invoices/${invoice.id}`, { action: "waive", reason: waiveReason[invoice.id] })}>
                              معافیت
                            </Button>
                            <Button type="button" size="sm" variant="outline" disabled={busy}
                              onClick={() => void post(`/api/admin/rent/invoices/${invoice.id}`, { action: "manualPay" })}>
                              ثبت پرداخت دستی
                            </Button>
                          </>
                        ) : null}
                        <a href={`/receipt/rent/${invoice.id}`} target="_blank" rel="noreferrer" className="text-[11.5px] font-bold text-brand-teal-dark underline underline-offset-4">
                          رسید
                        </a>
                      </div>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
              {invoices.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-slate-400">فاکتوری صادر نشده — پایان دورهٔ رایگان نخستین فاکتور را می‌سازد.</TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
      </TabsContent>
    </Tabs>
  );
}
