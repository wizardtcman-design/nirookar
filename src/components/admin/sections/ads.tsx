"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, Loader2, Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import {
  AD_PLACEMENT_FA,
  AD_STATUS_FA,
  AD_ADVERTISER_TYPE_FA,
  type AdPlacement,
} from "@shared/ads-core";
import { toPersianDigits } from "@shared/installer-catalog";
import { formatJalaliDate } from "@shared/membership";
import { PLATFORM_SETTINGS_LIMITS, clampToRange, type PlatformSettings } from "@shared/platform-settings";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

/**
 * بخش ادمین «تبلیغات» — بیلد 028 (S7 سند مادر).
 * پنج زیرزبانه: کمپین‌ها، استعلام‌ها، بسته‌ها، درآمد، تنظیمات.
 * هر عملیات با AuditLog ثبت می‌شود (سمت سرور).
 */

const PLACEMENTS: AdPlacement[] = ["HOME_SLIDER", "CATEGORY_TOP", "SEARCH_FEATURED", "PRODUCT_GRID_BOOST"];

export function AdsSection() {
  return (
    <Tabs defaultValue="campaigns" className="gap-4">
      <TabsList className="grid h-auto w-full grid-cols-3 gap-1.5 rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-sm lg:grid-cols-5">
        {[
          { id: "campaigns", label: "کمپین‌ها" },
          { id: "inquiries", label: "استعلام‌ها" },
          { id: "packages", label: "بسته‌ها" },
          { id: "revenue", label: "درآمد" },
          { id: "settings", label: "تنظیمات" },
        ].map((tab) => (
          <TabsTrigger
            key={tab.id}
            value={tab.id}
            className="h-9 rounded-xl px-2 text-[11.5px] font-extrabold text-slate-600 hover:text-brand-navy data-[state=active]:bg-brand-teal data-[state=active]:text-white"
          >
            {tab.label}
          </TabsTrigger>
        ))}
      </TabsList>

      <TabsContent value="campaigns" className="space-y-5">
        <AdminCampaignsTab />
      </TabsContent>
      <TabsContent value="inquiries" className="space-y-5">
        <AdminInquiriesTab />
      </TabsContent>
      <TabsContent value="packages" className="space-y-5">
        <AdminPackagesTab />
      </TabsContent>
      <TabsContent value="revenue" className="space-y-5">
        <AdminRevenueTab />
      </TabsContent>
      <TabsContent value="settings" className="space-y-5">
        <AdminAdsSettingsTab />
      </TabsContent>
    </Tabs>
  );
}

/* ─────────── تب کمپین‌ها ─────────── */

interface AdminCampaign {
  id: string;
  title: string;
  advertiserType: string;
  advertiserName: string | null;
  placement: string;
  position: number;
  status: string;
  source: string;
  startAt: string;
  endAt: string;
  priceTotal: number;
  discountApplied: number;
  pricePaid: number;
  impressions: number;
  clicks: number;
  ctr: number;
  rejectionReason: string | null;
}

function AdminCampaignsTab() {
  const [campaigns, setCampaigns] = useState<AdminCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  const [placementFilter, setPlacementFilter] = useState("");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<{ id: string } | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [creating, setCreating] = useState(false);
  const [newCampaign, setNewCampaign] = useState({
    title: "",
    imageUrl: "",
    placement: "HOME_SLIDER" as AdPlacement,
    position: 1,
    days: 30,
    externalName: "",
    externalPhone: "",
    externalRef: "",
    manualPaidAmount: 0,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set("status", statusFilter);
      if (placementFilter) params.set("placement", placementFilter);
      if (search.trim()) params.set("search", search.trim());
      const response = await fetch(`/api/admin/ads/campaigns?${params.toString()}`, { credentials: "same-origin" });
      const data = (await response.json()) as { ok?: boolean; campaigns?: AdminCampaign[] };
      setCampaigns(data.campaigns ?? []);
    } catch {
      toast.error("خطا در دریافت کمپین‌ها.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, placementFilter, search]);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(action: string, campaignId: string, reason?: string) {
    setBusyId(campaignId);
    try {
      const response = await fetch("/api/admin/ads/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ action, campaignId, reason }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) toast.error(data.error ?? "عملیات ناموفق بود.");
      else toast.success("انجام شد.");
      void load();
    } finally {
      setBusyId(null);
    }
  }

  async function createExternalCampaign() {
    setBusyId("create");
    try {
      const response = await fetch("/api/admin/ads/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ action: "create", ...newCampaign }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) toast.error(data.error ?? "ایجاد ناموفق بود.");
      else {
        toast.success("کمپین بیرونی ساخته شد و فعال است.");
        setCreating(false);
        void load();
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* فیلترها */}
      <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
        <div className="min-w-40 flex-1">
          <Label htmlFor="ads-search">جستجو</Label>
          <Input id="ads-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="عنوان یا تبلیغ‌دهنده" className="mt-1" />
        </div>
        <div>
          <Label htmlFor="ads-status">وضعیت</Label>
          <select
            id="ads-status"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className="mt-1 min-h-10 rounded-xl border border-slate-200 px-3 text-[13px] font-bold"
          >
            <option value="">همه</option>
            {Object.entries(AD_STATUS_FA).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor="ads-placement">جایگاه</Label>
          <select
            id="ads-placement"
            value={placementFilter}
            onChange={(event) => setPlacementFilter(event.target.value)}
            className="mt-1 min-h-10 rounded-xl border border-slate-200 px-3 text-[13px] font-bold"
          >
            <option value="">همه</option>
            {PLACEMENTS.map((placement) => (
              <option key={placement} value={placement}>
                {AD_PLACEMENT_FA[placement]}
              </option>
            ))}
          </select>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} className="min-h-10">
          <RefreshCw className="size-3.5" />
        </Button>
        <Button size="sm" onClick={() => setCreating(true)} className="min-h-10">
          <Plus className="size-3.5" />
          کمپین بیرونی
        </Button>
      </div>

      {creating ? (
        <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/50 p-4">
          <h3 className="text-[14px] font-black text-brand-navy">ساخت کمپین تبلیغ‌دهندهٔ بیرونی</h3>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div>
              <Label>عنوان</Label>
              <Input value={newCampaign.title} onChange={(event) => setNewCampaign({ ...newCampaign, title: event.target.value })} className="mt-1" />
            </div>
            <div>
              <Label>تصویر (URL یا dataURL)</Label>
              <Input dir="ltr" value={newCampaign.imageUrl} onChange={(event) => setNewCampaign({ ...newCampaign, imageUrl: event.target.value })} className="mt-1" />
            </div>
            <div>
              <Label>نام تبلیغ‌دهنده (اجباری)</Label>
              <Input value={newCampaign.externalName} onChange={(event) => setNewCampaign({ ...newCampaign, externalName: event.target.value })} className="mt-1" />
            </div>
            <div>
              <Label>شمارهٔ تبلیغ‌دهنده (اجباری)</Label>
              <Input dir="ltr" value={newCampaign.externalPhone} onChange={(event) => setNewCampaign({ ...newCampaign, externalPhone: event.target.value })} className="mt-1" />
            </div>
            <div>
              <Label>شمارهٔ پیگیری پرداخت دستی (اختیاری)</Label>
              <Input dir="ltr" value={newCampaign.externalRef} onChange={(event) => setNewCampaign({ ...newCampaign, externalRef: event.target.value })} className="mt-1" />
            </div>
            <div>
              <Label>مبلغ پرداخت‌شدهٔ دستی (تومان)</Label>
              <Input
                type="number"
                dir="ltr"
                value={newCampaign.manualPaidAmount}
                onChange={(event) => setNewCampaign({ ...newCampaign, manualPaidAmount: Number(event.target.value) })}
                className="mt-1"
              />
            </div>
            <div>
              <Label>جایگاه</Label>
              <select
                value={newCampaign.placement}
                onChange={(event) => setNewCampaign({ ...newCampaign, placement: event.target.value as AdPlacement })}
                className="mt-1 min-h-10 w-full rounded-xl border border-slate-200 px-3 text-[13px] font-bold"
              >
                {PLACEMENTS.map((placement) => (
                  <option key={placement} value={placement}>
                    {AD_PLACEMENT_FA[placement]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label>موقعیت / روزها</Label>
              <div className="mt-1 flex gap-2">
                <Input type="number" min={1} value={newCampaign.position} onChange={(event) => setNewCampaign({ ...newCampaign, position: Number(event.target.value) })} />
                <Input type="number" min={1} max={365} value={newCampaign.days} onChange={(event) => setNewCampaign({ ...newCampaign, days: Number(event.target.value) })} />
              </div>
            </div>
          </div>
          <p className="text-[11px] font-bold text-amber-800">
            کمپین بیرونی بدون عبور از درگاه فعال می‌شود و در گزارش مالی جدا از سلف‌سرویس دیده می‌شود.
          </p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setCreating(false)} className="min-h-10 flex-1">
              انصراف
            </Button>
            <Button onClick={() => void createExternalCampaign()} disabled={busyId === "create"} className="min-h-10 flex-1">
              {busyId === "create" ? "در حال ایجاد…" : "ایجاد کمپین"}
            </Button>
          </div>
        </div>
      ) : null}

      {loading ? (
        <div className="flex justify-center rounded-2xl bg-slate-50 p-8">
          <Loader2 className="size-6 animate-spin text-brand-teal" />
        </div>
      ) : campaigns.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-[13px] font-bold text-slate-500">
          کمپینی با این فیلترها یافت نشد.
        </p>
      ) : (
        <div className="space-y-3">
          {campaigns.map((campaign) => (
            <article key={campaign.id} className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-[14px] font-black text-brand-navy">{campaign.title}</h3>
                  <p className="mt-0.5 text-[11.5px] font-bold text-slate-500">
                    {AD_PLACEMENT_FA[campaign.placement as AdPlacement]} — جایگاه {toPersianDigits(campaign.position)} •{" "}
                    {AD_ADVERTISER_TYPE_FA[campaign.advertiserType as keyof typeof AD_ADVERTISER_TYPE_FA] ?? campaign.advertiserType}
                    {campaign.advertiserName ? ` (${campaign.advertiserName})` : ""} • {campaign.source}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {formatJalaliDate(campaign.startAt)} تا {formatJalaliDate(campaign.endAt)}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <Badge variant="secondary">{AD_STATUS_FA[campaign.status as keyof typeof AD_STATUS_FA] ?? campaign.status}</Badge>
                  <span className="text-[11px] font-black text-slate-600">
                    {toPersianDigits(campaign.pricePaid.toLocaleString("fa-IR"))} تومان
                  </span>
                </div>
              </div>
              <p className="mt-1 text-[11.5px] font-bold text-slate-500">
                نمایش: {toPersianDigits(campaign.impressions.toLocaleString("fa-IR"))} • کلیک:{" "}
                {toPersianDigits(campaign.clicks.toLocaleString("fa-IR"))} • CTR: {toPersianDigits(campaign.ctr)}٪
              </p>
              {campaign.rejectionReason ? (
                <p className="mt-1 rounded-lg bg-rose-50 p-2 text-[11px] font-bold text-rose-700">دلیل رد: {campaign.rejectionReason}</p>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-2">
                {campaign.status === "PENDING_APPROVAL" ? (
                  <>
                    <Button size="sm" onClick={() => void act("approve", campaign.id)} disabled={busyId === campaign.id} className="min-h-9">
                      تأیید
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => {
                        setRejecting({ id: campaign.id });
                        setRejectReason("");
                      }}
                      className="min-h-9"
                    >
                      رد با دلیل
                    </Button>
                  </>
                ) : null}
                {campaign.status === "ACTIVE" ? (
                  <Button size="sm" variant="outline" onClick={() => void act("pause", campaign.id)} disabled={busyId === campaign.id} className="min-h-9">
                    توقف
                  </Button>
                ) : null}
                {campaign.status === "PAUSED" ? (
                  <Button size="sm" variant="outline" onClick={() => void act("resume", campaign.id)} disabled={busyId === campaign.id} className="min-h-9">
                    ادامه
                  </Button>
                ) : null}
                {["ACTIVE", "PAUSED", "APPROVED_PENDING_PAYMENT", "PENDING_APPROVAL"].includes(campaign.status) ? (
                  <Button size="sm" variant="outline" onClick={() => void act("cancel", campaign.id)} disabled={busyId === campaign.id} className="min-h-9">
                    لغو
                  </Button>
                ) : null}
              </div>
              {rejecting?.id === campaign.id ? (
                <div className="mt-3 space-y-2 rounded-xl border border-rose-200 bg-rose-50/50 p-3">
                  <Label>دلیل رد (اجباری — به کاربر نمایش داده می‌شود)</Label>
                  <Input value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} />
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => setRejecting(null)} className="min-h-9">
                      انصراف
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={!rejectReason.trim()}
                      onClick={() => void (async () => {
                        await act("reject", campaign.id, rejectReason.trim());
                        setRejecting(null);
                      })()}
                      className="min-h-9"
                    >
                      رد کمپین
                    </Button>
                  </div>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

/* ─────────── تب استعلام‌ها ─────────── */

interface AdminInquiry {
  id: string;
  businessName: string;
  contactName: string;
  phone: string;
  email: string | null;
  placement: string;
  daysIntended: number;
  budget: string | null;
  message: string;
  status: string;
  createdAt: string;
}

function AdminInquiriesTab() {
  const [inquiries, setInquiries] = useState<AdminInquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/ads/inquiries", { credentials: "same-origin" });
      const data = (await response.json()) as { ok?: boolean; inquiries?: AdminInquiry[] };
      setInquiries(data.inquiries ?? []);
    } catch {
      toast.error("خطا در دریافت استعلام‌ها.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function setStatus(inquiryId: string, status: string) {
    setBusyId(inquiryId);
    try {
      const response = await fetch("/api/admin/ads/inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ inquiryId, status }),
      });
      if (!response.ok) toast.error("به‌روزرسانی ناموفق بود.");
      else toast.success("وضعیت به‌روز شد.");
      void load();
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center rounded-2xl bg-slate-50 p-8">
        <Loader2 className="size-6 animate-spin text-brand-teal" />
      </div>
    );
  }
  if (inquiries.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-[13px] font-bold text-slate-500">
        استعلامی ثبت نشده است.
      </p>
    );
  }

  const STATUS_FA: Record<string, string> = {
    NEW: "جدید",
    CONTACTED: "تماس گرفته شد",
    CONVERTED: "تبدیل به کمپین",
    REJECTED: "ردشده",
  };

  return (
    <div className="space-y-3">
      {inquiries.map((inquiry) => (
        <article key={inquiry.id} className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-[14px] font-black text-brand-navy">
                {inquiry.businessName}
                {inquiry.status === "NEW" ? <span className="mr-2 inline-block rounded-full bg-coral-100 px-2 py-0.5 text-[10px] font-black text-rose-700">جدید</span> : null}
              </h3>
              <p className="mt-0.5 text-[11.5px] font-bold text-slate-500">
                {inquiry.contactName} — <span dir="ltr">{inquiry.phone}</span>
                {inquiry.email ? ` — ${inquiry.email}` : ""}
              </p>
            </div>
            <Badge variant="secondary">{STATUS_FA[inquiry.status] ?? inquiry.status}</Badge>
          </div>
          <p className="mt-1 text-[11.5px] font-bold text-slate-600">
            {AD_PLACEMENT_FA[inquiry.placement as AdPlacement] ?? inquiry.placement} — {toPersianDigits(inquiry.daysIntended)} روز
            {inquiry.budget ? ` — بودجه: ${inquiry.budget}` : ""}
          </p>
          <p className="mt-1 text-[12px] font-bold text-slate-600">{inquiry.message}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={busyId === inquiry.id || inquiry.status !== "NEW"} onClick={() => void setStatus(inquiry.id, "CONTACTED")} className="min-h-9">
              تماس گرفته شد
            </Button>
            <Button size="sm" variant="outline" disabled={busyId === inquiry.id} onClick={() => void setStatus(inquiry.id, "REJECTED")} className="min-h-9">
              رد
            </Button>
            <span className="text-[10.5px] font-bold text-slate-400 self-center">
              تبدیل به کمپین از تب «کمپین‌ها» با دکمهٔ کمپین بیرونی
            </span>
          </div>
        </article>
      ))}
    </div>
  );
}

/* ─────────── تب بسته‌ها ─────────── */

interface AdminPackage {
  id: string;
  name: string;
  placement: string;
  position: number;
  basePriceDaily: number;
  minDays: number;
  maxDays: number;
  allowedAdvertiserTypes: string[];
  isActive: boolean;
  description: string | null;
}

function AdminPackagesTab() {
  const [packages, setPackages] = useState<AdminPackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/ads/packages", { credentials: "same-origin" });
      const data = (await response.json()) as { ok?: boolean; packages?: AdminPackage[] };
      setPackages(data.packages ?? []);
    } catch {
      toast.error("خطا در دریافت بسته‌ها.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function updatePackage(pkg: AdminPackage, patch: Partial<AdminPackage>) {
    setBusyId(pkg.id);
    try {
      const response = await fetch("/api/admin/ads/packages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ op: "update", id: pkg.id, ...patch }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) toast.error(data.error ?? "به‌روزرسانی ناموفق بود.");
      else toast.success("بسته به‌روز شد.");
      void load();
    } finally {
      setBusyId(null);
    }
  }

  async function deletePackage(pkg: AdminPackage) {
    if (!window.confirm(`بستهٔ «${pkg.name}» حذف شود؟`)) return;
    setBusyId(pkg.id);
    try {
      const response = await fetch("/api/admin/ads/packages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ op: "delete", id: pkg.id }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) toast.error(data.error ?? "حذف ناموفق بود.");
      else toast.success("بسته حذف شد.");
      void load();
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center rounded-2xl bg-slate-50 p-8">
        <Loader2 className="size-6 animate-spin text-brand-teal" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {packages.map((pkg) => (
        <article key={pkg.id} className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-[14px] font-black text-brand-navy">{pkg.name}</h3>
              <p className="mt-0.5 text-[11.5px] font-bold text-slate-500">
                {AD_PLACEMENT_FA[pkg.placement as AdPlacement] ?? pkg.placement} — جایگاه {toPersianDigits(pkg.position)} —{" "}
                {toPersianDigits(pkg.minDays)} تا {toPersianDigits(pkg.maxDays)} روز
              </p>
              <p className="mt-0.5 text-[10.5px] font-bold text-slate-400">
                نقش‌های مجاز: {pkg.allowedAdvertiserTypes.map((type) => AD_ADVERTISER_TYPE_FA[type as keyof typeof AD_ADVERTISER_TYPE_FA] ?? type).join("، ")}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[12px] font-black text-slate-700">
                {toPersianDigits(pkg.basePriceDaily.toLocaleString("fa-IR"))} تومان/روز
              </span>
              <Switch
                checked={pkg.isActive}
                onCheckedChange={(checked) => void updatePackage(pkg, { isActive: checked })}
                aria-label="فعال/غیرفعال بسته"
              />
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <div>
              <Label className="text-[11px]">قیمت روزانه (تومان)</Label>
              <Input
                type="number"
                dir="ltr"
                defaultValue={pkg.basePriceDaily}
                onBlur={(event) => {
                  const value = clampToRange(Math.round(Number(event.target.value) || 0), { min: 0, max: 1_000_000_000 });
                  if (value !== pkg.basePriceDaily) void updatePackage(pkg, { basePriceDaily: value });
                }}
                className="mt-1 w-36"
              />
            </div>
            <div>
              <Label className="text-[11px]">موقعیت</Label>
              <Input
                type="number"
                min={1}
                dir="ltr"
                defaultValue={pkg.position}
                onBlur={(event) => {
                  const value = Math.max(1, Math.round(Number(event.target.value) || 1));
                  if (value !== pkg.position) void updatePackage(pkg, { position: value });
                }}
                className="mt-1 w-20"
              />
            </div>
            <Button size="sm" variant="destructive" disabled={busyId === pkg.id} onClick={() => void deletePackage(pkg)} className="min-h-9">
              حذف
            </Button>
            <span className="self-center text-[10.5px] font-bold text-slate-400">
              بسته‌های دارای کمپین ثبت‌شده فقط غیرفعال می‌شوند.
            </span>
          </div>
        </article>
      ))}
    </div>
  );
}

/* ─────────── تب درآمد ─────────── */

interface AdsRevenue {
  today: number;
  sevenDays: number;
  thirtyDays: number;
  selfServe: number;
  manual: number;
  previousThirtyDays: number;
  activeCampaigns: number;
  averageCtr: number;
  topPlacement: string | null;
}

function AdminRevenueTab() {
  const [revenue, setRevenue] = useState<AdsRevenue | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/ads/revenue", { credentials: "same-origin" });
      const data = (await response.json()) as { ok?: boolean; revenue?: AdsRevenue };
      setRevenue(data.revenue ?? null);
    } catch {
      toast.error("خطا در دریافت درآمد.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="flex justify-center rounded-2xl bg-slate-50 p-8">
        <Loader2 className="size-6 animate-spin text-brand-teal" />
      </div>
    );
  }
  if (!revenue) {
    return <p className="rounded-2xl bg-slate-50 p-6 text-center text-[13px] font-bold text-slate-500">داده‌ای برای نمایش نیست.</p>;
  }

  const delta =
    revenue.previousThirtyDays > 0
      ? Math.round(((revenue.thirtyDays - revenue.previousThirtyDays) / revenue.previousThirtyDays) * 100)
      : null;

  const cards = [
    { label: "درآمد امروز", value: revenue.today },
    { label: "۷ روز گذشته", value: revenue.sevenDays },
    { label: "۳۰ روز گذشته", value: revenue.thirtyDays },
    { label: "۳۰ روز دورهٔ قبل", value: revenue.previousThirtyDays },
    { label: "سلف‌سرویس (۳۰ روز)", value: revenue.selfServe },
    { label: "دستی / بیرونی (۳۰ روز)", value: revenue.manual },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {cards.map((card) => (
          <div key={card.label} className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
            <p className="text-[11.5px] font-bold text-slate-500">{card.label}</p>
            <p className="mt-1 text-[16px] font-black text-brand-navy">{toPersianDigits(card.value.toLocaleString("fa-IR"))} تومان</p>
          </div>
        ))}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <p className="text-[11.5px] font-bold text-slate-500">کمپین فعال</p>
          <p className="mt-1 text-[16px] font-black text-brand-navy">{toPersianDigits(revenue.activeCampaigns)}</p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <p className="text-[11.5px] font-bold text-slate-500">CTR میانگین (۷ روز)</p>
          <p className="mt-1 text-[16px] font-black text-brand-navy">{toPersianDigits(revenue.averageCtr)}٪</p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <p className="text-[11.5px] font-bold text-slate-500">پرفروش‌ترین جایگاه</p>
          <p className="mt-1 text-[16px] font-black text-brand-navy">
            {revenue.topPlacement ? AD_PLACEMENT_FA[revenue.topPlacement as AdPlacement] ?? revenue.topPlacement : "—"}
          </p>
        </div>
      </div>
      {delta !== null ? (
        <p className={cn("rounded-2xl p-3 text-[12.5px] font-black", delta >= 0 ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800")}>
          مقایسه با دورهٔ قبل ۳۰ روزه: {delta >= 0 ? "+" : "−"}
          {toPersianDigits(Math.abs(delta))}٪
        </p>
      ) : null}
      <p className="text-[11px] font-bold text-slate-400">
        همهٔ پرداخت‌های کیف پولی تبلیغات با kind=AD_PURCHASE در WalletLedger ثبت شده‌اند — این گزارش از همان دفتر می‌خواند.
      </p>
      <a
        href="/api/admin/ads/export"
        className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-teal text-[13px] font-black text-white"
      >
        <Download className="size-4" />
        دانلود CSV آمار (BOM + سرستون فارسی)
      </a>
    </div>
  );
}

/* ─────────── تب تنظیمات ─────────── */

function AdminAdsSettingsTab() {
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [tierMinDays, setTierMinDays] = useState("");
  const [tierPercent, setTierPercent] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/settings", { credentials: "same-origin" });
      const data = (await response.json()) as { ok?: boolean; settings?: PlatformSettings };
      if (data.ok && data.settings) setSettings(data.settings);
    } catch {
      toast.error("خطا در دریافت تنظیمات.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!settings) {
    return (
      <div className="flex justify-center rounded-2xl bg-slate-50 p-8">
        <Loader2 className="size-6 animate-spin text-brand-teal" />
      </div>
    );
  }

  function patchAds(update: Partial<PlatformSettings["ads"]>) {
    setSettings((prev) => (prev ? { ...prev, ads: { ...prev.ads, ...update } } : prev));
  }
  function patchPush(update: Partial<PlatformSettings["push"]>) {
    setSettings((prev) => (prev ? { ...prev, push: { ...prev.push, ...update } } : prev));
  }

  async function save() {
    if (!settings) return;
    setSaving(true);
    try {
      /* کل شیء تنظیمات ارسال می‌شود — PUT settings کل شیء را sanitize و ذخیره می‌کند */
      const response = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(settings),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) toast.error(data.error ?? "ذخیره ناموفق بود.");
      else toast.success("تنظیمات تبلیغات و پوش ذخیره شد — روی کمپین‌های جدید فوری اثر دارد.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* تبلیغات */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <h3 className="text-[14px] font-black text-brand-navy">تبلیغات (ads.*)</h3>
        <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
          <ToggleRow
            label="فعال بودن تبلیغات"
            hint="خاموش → اسلایدر فقط بنر legacy نشان می‌دهد"
            checked={settings.ads.enabled}
            onChange={(value) => patchAds({ enabled: value })}
          />
          <ToggleRow
            label="نیاز به تأیید ادمین پیش از پرداخت"
            checked={settings.ads.requireApproval}
            onChange={(value) => patchAds({ requireApproval: value })}
          />
          <NumberRow
            label="حداکثر اسلاید اسلایدر خانه"
            value={settings.ads.sliderMaxSlides}
            range={PLATFORM_SETTINGS_LIMITS.adsSliderMaxSlides}
            onChange={(value) => patchAds({ sliderMaxSlides: value })}
          />
          <NumberRow
            label="فاصلهٔ autoplay (ثانیه)"
            value={settings.ads.sliderAutoplaySeconds}
            range={PLATFORM_SETTINGS_LIMITS.adsAutoplaySeconds}
            onChange={(value) => patchAds({ sliderAutoplaySeconds: value })}
          />
          <NumberRow
            label="حجم تصویر کمپین (KB)"
            value={settings.ads.maxImageSizeKb}
            range={PLATFORM_SETTINGS_LIMITS.adsMaxImageSizeKb}
            onChange={(value) => patchAds({ maxImageSizeKb: value })}
          />
          <NumberRow
            label="حداکثر طول عنوان"
            value={settings.ads.maxTitleLength}
            range={PLATFORM_SETTINGS_LIMITS.adsMaxTitleLength}
            onChange={(value) => patchAds({ maxTitleLength: value })}
          />
          <NumberRow
            label="حداکثر طول زیرعنوان"
            value={settings.ads.maxSubtitleLength}
            range={PLATFORM_SETTINGS_LIMITS.adsMaxSubtitleLength}
            onChange={(value) => patchAds({ maxSubtitleLength: value })}
          />
          <NumberRow
            label="سقف نمایش هر کمپین به هر کاربر در روز"
            value={settings.ads.frequencyCapPerDay}
            range={PLATFORM_SETTINGS_LIMITS.adsFrequencyCap}
            onChange={(value) => patchAds({ frequencyCapPerDay: value })}
          />
          <NumberRow
            label="حداقل ثانیهٔ در دید برای ایمپرشن"
            value={settings.ads.minVisibleSeconds}
            range={PLATFORM_SETTINGS_LIMITS.adsMinVisibleSeconds}
            onChange={(value) => patchAds({ minVisibleSeconds: value })}
          />
          <NumberRow
            label="سقف کمپین فعال هر تبلیغ‌دهنده"
            value={settings.ads.maxActiveCampaignsPerAdvertiser}
            range={PLATFORM_SETTINGS_LIMITS.adsMaxActiveCampaigns}
            onChange={(value) => patchAds({ maxActiveCampaignsPerAdvertiser: value })}
          />
          <NumberRow
            label="نگه‌داری رویدادهای تبلیغات (روز)"
            value={settings.ads.eventRetentionDays}
            range={PLATFORM_SETTINGS_LIMITS.adsEventRetentionDays}
            onChange={(value) => patchAds({ eventRetentionDays: value })}
          />
          <NumberRow
            label="سقف استعلام روزانه هر IP"
            value={settings.ads.inquiryMaxPerIpPerDay}
            range={PLATFORM_SETTINGS_LIMITS.adsInquiryPerDay}
            onChange={(value) => patchAds({ inquiryMaxPerIpPerDay: value })}
          />
          <NumberRow
            label="سقف خرید تبلیغ روزانه هر کاربر"
            value={settings.ads.purchaseMaxPerUserPerDay}
            range={PLATFORM_SETTINGS_LIMITS.adsPurchasePerDay}
            onChange={(value) => patchAds({ purchaseMaxPerUserPerDay: value })}
          />
          <NumberRow
            label="سقف انصراف روزانه هر کاربر"
            value={settings.ads.cancelMaxPerUserPerDay}
            range={PLATFORM_SETTINGS_LIMITS.adsCancelPerDay}
            onChange={(value) => patchAds({ cancelMaxPerUserPerDay: value })}
          />
          <ToggleRow label="پرداخت از کیف پول" checked={settings.ads.allowWalletPayment} onChange={(value) => patchAds({ allowWalletPayment: value })} />
          <ToggleRow label="پرداخت از درگاه (سندباکس/زرین‌پال)" checked={settings.ads.allowGatewayPayment} onChange={(value) => patchAds({ allowGatewayPayment: value })} />
          <ToggleRow label="تضمین حداقل نمایش کمپین‌های محروم‌مانده" checked={settings.ads.maintainFloorExposure} onChange={(value) => patchAds({ maintainFloorExposure: value })} />
          <ToggleRow label="اجازهٔ کمپین رایگان پلتفرمی" checked={settings.ads.platformFreeAdAllowed} onChange={(value) => patchAds({ platformFreeAdAllowed: value })} />
          <div>
            <Label>سیاست بازگشت وجه لغو پس از شروع</Label>
            <select
              value={settings.ads.refundPolicyOnCancelMidRun}
              onChange={(event) => patchAds({ refundPolicyOnCancelMidRun: event.target.value as PlatformSettings["ads"]["refundPolicyOnCancelMidRun"] })}
              className="mt-1 min-h-10 w-full rounded-xl border border-slate-200 px-3 text-[13px] font-bold"
            >
              <option value="NO_REFUND">بدون بازگشت وجه</option>
              <option value="PRORATED_REFUND">به‌تناسب روزهای باقی‌مانده</option>
              <option value="FULL_REFUND">بازگشت کامل</option>
            </select>
          </div>
        </div>

        {/* لایه‌های تخفیف */}
        <div className="mt-3 rounded-xl bg-slate-50 p-3">
          <p className="text-[12px] font-black text-brand-navy">لایه‌های تخفیف چنده‌روزه</p>
          <ul className="mt-1.5 space-y-1 text-[11.5px] font-bold text-slate-600">
            {settings.ads.durationDiscountTiers.map((tier) => (
              <li key={`${tier.minDays}-${tier.percent}`}>
                {toPersianDigits(tier.minDays)} روز یا بیشتر → {toPersianDigits(tier.percent)}٪ تخفیف
              </li>
            ))}
          </ul>
          <div className="mt-2 flex items-end gap-2">
            <div>
              <Label className="text-[11px]">حداقل روز</Label>
              <Input type="number" dir="ltr" value={tierMinDays} onChange={(event) => setTierMinDays(event.target.value)} className="mt-1 w-24" />
            </div>
            <div>
              <Label className="text-[11px]">درصد</Label>
              <Input type="number" dir="ltr" value={tierPercent} onChange={(event) => setTierPercent(event.target.value)} className="mt-1 w-20" />
            </div>
            <Button
              size="sm"
              variant="outline"
              className="min-h-9"
              onClick={() => {
                const minDays = clampToRange(Math.round(Number(tierMinDays) || 0), PLATFORM_SETTINGS_LIMITS.adsDiscountMinDays);
                const percent = clampToRange(Math.round(Number(tierPercent) || 0), PLATFORM_SETTINGS_LIMITS.adsDiscountPercent);
                if (!tierMinDays && !tierPercent) return;
                const tiers = [
                  ...settings.ads.durationDiscountTiers.filter((tier) => tier.minDays !== minDays),
                  { minDays, percent },
                ].sort((a, b) => a.minDays - b.minDays);
                patchAds({ durationDiscountTiers: tiers });
                setTierMinDays("");
                setTierPercent("");
              }}
            >
              افزودن لایه
            </Button>
          </div>
        </div>
      </section>

      {/* پوش */}
      <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <h3 className="text-[14px] font-black text-brand-navy">پوش نوتیفیکیشن (push.* + pushProvider)</h3>
        <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
          <div>
            <Label>ارائه‌دهندهٔ پوش</Label>
            <select
              value={settings.pushProvider}
              onChange={(event) => setSettings((prev) => (prev ? { ...prev, pushProvider: event.target.value as PlatformSettings["pushProvider"] } : prev))}
              className="mt-1 min-h-10 w-full rounded-xl border border-slate-200 px-3 text-[13px] font-bold"
            >
              <option value="NOOP">NOOP — غیرفعال</option>
              <option value="SANDBOX">SANDBOX — فقط لاگ</option>
              <option value="EXPO">EXPO — ارسال واقعی</option>
              <option value="CUSTOM">CUSTOM — رزرو</option>
            </select>
            <p className="mt-1 text-[10.5px] font-bold text-slate-400">
              EXPO بدون google-services.json عملاً NOOP عمل می‌کند با پیام روشن «FCM پیکربندی نشده».
            </p>
          </div>
          <ToggleRow label="کلید سراسری پوش" checked={settings.push.pushEnabled} onChange={(value) => patchPush({ pushEnabled: value })} />
          <ToggleRow label="درخواست اجازه در اولین اجرای اپ" checked={settings.push.askPermissionOnFirstLaunch} onChange={(value) => patchPush({ askPermissionOnFirstLaunch: value })} />
          <NumberRow label="پرسش دوباره پس از رد (روز)" value={settings.push.reaskAfterDays} range={PLATFORM_SETTINGS_LIMITS.pushReaskDays} onChange={(value) => patchPush({ reaskAfterDays: value })} />
          <NumberRow label="سقف پوش ادمین در روز" value={settings.push.adminBroadcastMaxPerDay} range={PLATFORM_SETTINGS_LIMITS.pushBroadcastPerDay} onChange={(value) => patchPush({ adminBroadcastMaxPerDay: value })} />
          <NumberRow label="تأیید دوم SUPER_ADMIN بالای این تعداد گیرنده" value={settings.push.requireConfirmationOver} range={PLATFORM_SETTINGS_LIMITS.pushConfirmationOver} onChange={(value) => patchPush({ requireConfirmationOver: value })} />
          <NumberRow label="سقف پیام مستقیم بازرگان در روز" value={settings.push.merchantPromoMaxPerDay} range={PLATFORM_SETTINGS_LIMITS.pushMerchantMaxPerDay} onChange={(value) => patchPush({ merchantPromoMaxPerDay: value })} />
          <NumberRow label="سقف پیام مستقیم بازرگان در هفته" value={settings.push.merchantPromoMaxPerWeek} range={PLATFORM_SETTINGS_LIMITS.pushMerchantMaxPerWeek} onChange={(value) => patchPush({ merchantPromoMaxPerWeek: value })} />
          <NumberRow label="سقف گیرندهٔ هر پیام بازرگان" value={settings.push.merchantPromoMaxRecipients} range={PLATFORM_SETTINGS_LIMITS.pushMerchantMaxRecipients} onChange={(value) => patchPush({ merchantPromoMaxRecipients: value })} />
          <NumberRow label="نیاز به تأیید ادمین بالای این تعداد گیرندهٔ بازرگان" value={settings.push.merchantPromoRequiresApprovalOver} range={PLATFORM_SETTINGS_LIMITS.pushConfirmationOver} onChange={(value) => patchPush({ merchantPromoRequiresApprovalOver: value })} />
          <ToggleRow label="ساعات آرام" checked={settings.push.quietHoursEnabled} onChange={(value) => patchPush({ quietHoursEnabled: value })} />
          <div>
            <Label>شروع ساعات آرام (HH:MM)</Label>
            <Input dir="ltr" value={settings.push.quietHoursStart} onChange={(event) => patchPush({ quietHoursStart: event.target.value })} className="mt-1" />
          </div>
          <div>
            <Label>پایان ساعات آرام (HH:MM)</Label>
            <Input dir="ltr" value={settings.push.quietHoursEnd} onChange={(event) => patchPush({ quietHoursEnd: event.target.value })} className="mt-1" />
          </div>
          <NumberRow label="TTL پوش (ثانیه)" value={settings.push.pushTtlSeconds} range={PLATFORM_SETTINGS_LIMITS.pushTtlSeconds} onChange={(value) => patchPush({ pushTtlSeconds: value })} />
          <NumberRow label="حداکثر طول عنوان پوش" value={settings.push.maxTitleLength} range={PLATFORM_SETTINGS_LIMITS.pushMaxTitleLength} onChange={(value) => patchPush({ maxTitleLength: value })} />
          <NumberRow label="حداکثر طول بدنهٔ پوش" value={settings.push.maxBodyLength} range={PLATFORM_SETTINGS_LIMITS.pushMaxBodyLength} onChange={(value) => patchPush({ maxBodyLength: value })} />
          <ToggleRow label="بررسی رسیدهای اکسپو" checked={settings.push.receiptCheckEnabled} onChange={(value) => patchPush({ receiptCheckEnabled: value })} />
          <NumberRow label="بررسی رسید پس از (دقیقه)" value={settings.push.receiptCheckAfterMinutes} range={PLATFORM_SETTINGS_LIMITS.pushReceiptAfterMinutes} onChange={(value) => patchPush({ receiptCheckAfterMinutes: value })} />
          <NumberRow label="حداکثر توکن در هر درخواست اکسپو" value={settings.push.batchSize} range={PLATFORM_SETTINGS_LIMITS.pushBatchSize} onChange={(value) => patchPush({ batchSize: value })} />
          <NumberRow label="حداکثر پوش چت در هر thread در ۱۵ دقیقه" value={settings.push.maxPerThreadPer15Min} range={PLATFORM_SETTINGS_LIMITS.pushMaxPerThread} onChange={(value) => patchPush({ maxPerThreadPer15Min: value })} />
          <NumberRow label="غیرفعال‌سازی توکن پس از (روز بی‌فعالیت)" value={settings.push.tokenIdleDeactivateDays} range={PLATFORM_SETTINGS_LIMITS.pushTokenIdleDays} onChange={(value) => patchPush({ tokenIdleDeactivateDays: value })} />
        </div>
      </section>

      <Button onClick={() => void save()} disabled={saving} className="min-h-11 w-full">
        {saving ? "در حال ذخیره…" : "ذخیره تنظیمات"}
      </Button>
      <p className="text-[11px] font-bold text-slate-400">
        تغییر قیمت‌ها و سقف‌ها روی کمپین‌های جدید فوری اثر دارد و روی کمپین‌های فعال اثر نمی‌کند (snapshot).
      </p>
    </div>
  );
}

/* ─────────── helperهای فرم ─────────── */

function ToggleRow({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2.5">
      <div className="min-w-0">
        <p className="text-[12.5px] font-bold text-slate-700">{label}</p>
        {hint ? <p className="text-[10.5px] font-bold text-slate-400">{hint}</p> : null}
      </div>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
    </div>
  );
}

function NumberRow({
  label,
  value,
  range,
  onChange,
}: {
  label: string;
  value: number;
  range: { min: number; max: number };
  onChange: (value: number) => void;
}) {
  return (
    <div>
      <Label className="text-[12px]">{label}</Label>
      <Input
        type="number"
        dir="ltr"
        value={value}
        min={range.min}
        max={range.max}
        onChange={(event) => onChange(clampToRange(Math.round(Number(event.target.value) || 0), range))}
        className="mt-1"
      />
    </div>
  );
}
