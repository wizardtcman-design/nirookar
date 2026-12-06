"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Ban,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eraser,
  Eye,
  Filter,
  KeyRound,
  MoreHorizontal,
  ShieldCheck,
  Trash2,
  UserCog,
  UsersRound,
} from "lucide-react";
import { toast } from "sonner";
import { toPersianDigits } from "@shared/installer-catalog";
import type { AdminRole } from "@shared/admin-rbac";

import { LiveBadge, StatusChip } from "@/components/admin/parts";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { blockAdminUser, deleteAdminUser, fetchAdminUserDetail, fetchAdminUsersPage, fetchPlatformCities, patchAdminUser, resetAdminUserPassword, unblockAdminUser, type AdminUserDetail, type AdminUserManagedRow, type AdminUsersQuery } from "@/services/admin-api";
import { AdminRatingsSection } from "@/components/admin/sections/admin-ratings";
import { cn } from "@/lib/utils";

/**
 * مدیریت متمرکز کاربران — بازسازی کامل بیلد 021 (بخش ۳.۲ دستور مالک).
 *
 *  - فیلترهای sticky: جستجو debounce، نقش، وضعیت، شهر، سفته، حساب تست
 *  - جدول با انتخاب گروهی + Bulk Actions (اعلان گروهی → بخش ارسال اعلان، مسدود گروهی، CSV)
 *  - Actions منو: پروفایل / رمز جدید / مسدود / حذف نرم
 *  - Drawer پروفایل کاربر: Tabs اطلاعات پایه / سفارش‌ها / کیف پول / فعالیت‌ها / Audit
 *  - CSV خروجی از endpoint سرور
 */

const ROLE_FA: Record<string, string> = {
  customer: "مشتری",
  installer: "نصاب",
  shop: "فروشگاه",
};

const ROLE_TONE: Record<string, "green" | "amber" | "red" | "slate" | "teal"> = {
  customer: "teal",
  installer: "amber",
  shop: "green",
};

const STATUS_FA: Record<string, { label: string; tone: "green" | "amber" | "red" | "slate" }> = {
  ACTIVE: { label: "فعال", tone: "green" },
  PENDING_VERIFICATION: { label: "در انتظار تأیید", tone: "amber" },
  INCOMPLETE: { label: "ناقص (بدون مدارک)", tone: "slate" },
  BLOCKED: { label: "مسدود", tone: "red" },
};

const SORT_OPTIONS = [
  { id: "newest", label: "جدیدترین" },
  { id: "oldest", label: "قدیمی‌ترین" },
  { id: "mostActive", label: "فعال‌ترین (آخرین فعالیت)" },
];

function formatJoined(iso: string): string {
  try {
    return new Intl.DateTimeFormat("fa-IR", { dateStyle: "short" }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function membershipLabel(days: number): string {
  return `${toPersianDigits(days)} روز`;
}

function lastActiveLabel(iso: string | null): string {
  if (!iso) return "بدون فعالیت ثبت‌شده";
  try {
    return new Intl.DateTimeFormat("fa-IR", { dateStyle: "short", timeStyle: "short" }).format(new Date(iso));
  } catch {
    return iso;
  }
}

interface UsersSectionProps {
  role: AdminRole;
}

export function UsersSection({ role }: UsersSectionProps) {
  const isSuperAdmin = role === "super_admin";
  const canManage = role === "super_admin" || role === "ops_manager";

  /* بیلد 025 — «کاربران → امتیازها»: نمای دوم بخش کاربران */
  const [view, setView] = useState<"users" | "ratings">("users");

  const [rows, setRows] = useState<AdminUserManagedRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // فیلترها
  const [query, setQuery] = useState("");
  const [queryDebounced, setQueryDebounced] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [cityFilter, setCityFilter] = useState("all");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [testOnly, setTestOnly] = useState(false);
  const [sort, setSort] = useState("newest");
  const [cities, setCities] = useState<string[]>([]);

  // انتخاب گروهی
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // پروفایل
  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailTab, setDetailTab] = useState<"base" | "orders" | "wallet" | "activity" | "audit">("base");

  // مودال‌های عملیاتی
  const [actionTarget, setActionTarget] = useState<AdminUserManagedRow | null>(null);
  const [blockReason, setBlockReason] = useState("");
  const [deleteReason, setDeleteReason] = useState("");
  const [actionMode, setActionMode] = useState<"block" | "delete" | null>(null);
  const [bulkBlockMode, setBulkBlockMode] = useState(false);
  const [busy, setBusy] = useState(false);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // debounce جستجو ۳۰۰ms
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setQueryDebounced(query.trim());
      setPage(1);
    }, 300);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query]);

  useEffect(() => {
    fetchPlatformCities()
      .then((result) => setCities(result.cities ?? []))
      .catch(() => setCities([]));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params: AdminUsersQuery = {
      q: queryDebounced || undefined,
      role: roleFilter,
      status: statusFilter,
      city: cityFilter,
      verified: verifiedOnly,
      isTest: testOnly,
      sort,
      page,
      pageSize,
    };
    try {
      const result = await fetchAdminUsersPage(params);
      setRows(result.users);
      setTotal(result.total);
      setTotalPages(result.totalPages);
      setSelectedIds(new Set());
    } catch (loadError) {
      setError((loadError as Error).message);
    } finally {
      setLoading(false);
    }
  }, [queryDebounced, roleFilter, statusFilter, cityFilter, verifiedOnly, testOnly, sort, page, pageSize]);

  useEffect(() => {
    void load();
  }, [load]);

  function clearFilters(): void {
    setQuery("");
    setRoleFilter("all");
    setStatusFilter("all");
    setCityFilter("all");
    setVerifiedOnly(false);
    setTestOnly(false);
    setSort("newest");
    setPage(1);
  }

  async function openDetail(id: string): Promise<void> {
    setDetailLoading(true);
    setDetailTab("base");
    try {
      const result = await fetchAdminUserDetail(id);
      setDetail(result);
    } catch (detailError) {
      toast.error((detailError as Error).message);
    } finally {
      setDetailLoading(false);
    }
  }

  async function doResetPassword(target: AdminUserManagedRow): Promise<void> {
    setBusy(true);
    try {
      const result = await resetAdminUserPassword(target.id);
      toast.success(result.message);
    } catch (resetError) {
      toast.error((resetError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function doToggleStatus(target: AdminUserManagedRow): Promise<void> {
    setBusy(true);
    try {
      if (target.status === "BLOCKED") {
        const result = await unblockAdminUser(target.id);
        toast.success(result.message);
      } else {
        const result = await patchAdminUser(target.id, { status: "BLOCKED" });
        toast.success("کاربر مسدود شد.");
        void result;
      }
      await load();
    } catch (statusError) {
      toast.error((statusError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmBlock(): Promise<void> {
    if (!actionTarget || !blockReason.trim()) return;
    setBusy(true);
    try {
      const result = await blockAdminUser(actionTarget.id, blockReason.trim());
      toast.success(result.message);
      closeAction();
      await load();
    } catch (blockError) {
      toast.error((blockError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete(): Promise<void> {
    if (!actionTarget || !deleteReason.trim()) return;
    setBusy(true);
    try {
      const result = await deleteAdminUser(actionTarget.id, deleteReason.trim());
      toast.success(result.message);
      closeAction();
      await load();
    } catch (deleteError) {
      toast.error((deleteError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmBulkBlock(): Promise<void> {
    if (!blockReason.trim() || selectedIds.size === 0) return;
    setBusy(true);
    try {
      let success = 0;
      for (const id of selectedIds) {
        try {
          await blockAdminUser(id, blockReason.trim());
          success += 1;
        } catch {
          /* ادامه با بقیه */
        }
      }
      toast.success(`${toPersianDigits(success)} کاربر مسدود شد.`);
      setBulkBlockMode(false);
      setBlockReason("");
      await load();
    } finally {
      setBusy(false);
    }
  }

  function closeAction(): void {
    setActionTarget(null);
    setActionMode(null);
    setBlockReason("");
    setDeleteReason("");
  }

  function toggleSelect(id: string): void {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll(): void {
    if (!rows) return;
    if (selectedIds.size === rows.length) setSelectedIds(new Set());
    else setSelectedIds(new Set(rows.map((row) => row.id)));
  }

  function exportCsv(): void {
    window.open("/api/admin/users/export", "_blank");
  }

  const hasFilters = Boolean(queryDebounced || roleFilter !== "all" || statusFilter !== "all" || cityFilter !== "all" || verifiedOnly || testOnly);

  /* بیلد 025 — نمای «امتیازها» در بخش کاربران */
  if (view === "ratings") {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setView("users")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50"
            >
              → بازگشت به کاربران
            </button>
          </div>
        </div>
        <AdminRatingsSection />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h2 className="text-sm font-extrabold text-brand-navy">مدیریت متمرکز کاربران</h2>
          <LiveBadge />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setView("ratings")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-700 transition-colors hover:bg-amber-100"
          >
            ⭐ امتیازها
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50"
          >
            <Download className="size-3.5" aria-hidden="true" />
            دانلود CSV
          </button>
        </div>
      </div>

      {/* فیلترها — sticky */}
      <div className="sticky top-0 z-10 space-y-3 rounded-2xl border border-slate-200/80 bg-white/95 p-4 shadow-sm backdrop-blur">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="جستجوی نام / موبایل / کدملی..."
            aria-label="جستجوی کاربر"
            className="col-span-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none transition-colors focus:border-brand-teal sm:col-span-3 lg:col-span-2"
          />
          <select
            value={roleFilter}
            onChange={(event) => {
              setRoleFilter(event.target.value);
              setPage(1);
            }}
            aria-label="فیلتر نقش"
            className="rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs outline-none focus:border-brand-teal"
          >
            <option value="all">همه نقش‌ها</option>
            <option value="customer">مشتری</option>
            <option value="installer">نصاب</option>
            <option value="shop">فروشگاه</option>
          </select>
          <select
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value);
              setPage(1);
            }}
            aria-label="فیلتر وضعیت"
            className="rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs outline-none focus:border-brand-teal"
          >
            <option value="all">همه وضعیت‌ها</option>
            <option value="INCOMPLETE">ناقص</option>
            <option value="PENDING_VERIFICATION">در انتظار تأیید</option>
            <option value="ACTIVE">فعال</option>
            <option value="BLOCKED">مسدود</option>
          </select>
          <select
            value={cityFilter}
            onChange={(event) => {
              setCityFilter(event.target.value);
              setPage(1);
            }}
            aria-label="فیلتر شهر"
            className="rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs outline-none focus:border-brand-teal"
          >
            <option value="all">همه شهرها</option>
            {cities.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </select>
          <select
            value={sort}
            onChange={(event) => {
              setSort(event.target.value);
              setPage(1);
            }}
            aria-label="ترتیب"
            className="rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs outline-none focus:border-brand-teal"
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-bold text-slate-600">
            <input type="checkbox" checked={verifiedOnly} onChange={(event) => setVerifiedOnly(event.target.checked)} className="size-3.5 accent-teal-600" />
            فقط تأییدشده (سفته)
          </label>
          <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-bold text-slate-600">
            <input type="checkbox" checked={testOnly} onChange={(event) => setTestOnly(event.target.checked)} className="size-3.5 accent-teal-600" />
            فقط حساب‌های تست
          </label>
          {hasFilters ? (
            <button type="button" onClick={clearFilters} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-50">
              <Eraser className="size-3" aria-hidden="true" />
              پاک کردن فیلترها
            </button>
          ) : null}
          <span className="ms-auto text-[11px] font-bold text-slate-500">
            نمایش {toPersianDigits((page - 1) * pageSize + 1)} از {toPersianDigits(total)} کاربر
          </span>
        </div>
      </div>

      {/* Bulk Actions */}
      {selectedIds.size > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-teal-200 bg-teal-50 p-3">
          <span className="text-xs font-extrabold text-teal-800">{toPersianDigits(selectedIds.size)} کاربر انتخاب شده</span>
          {canManage ? (
            <>
              <a
                href="#/admin/broadcasts"
                className="rounded-lg bg-white px-3 py-1.5 text-[11px] font-bold text-teal-700 shadow-sm hover:bg-teal-25"
              >
                ارسال اعلان به این‌ها →
              </a>
              <button
                type="button"
                onClick={() => {
                  setBulkBlockMode(true);
                  setBlockReason("");
                }}
                className="rounded-lg bg-white px-3 py-1.5 text-[11px] font-bold text-rose-700 shadow-sm hover:bg-rose-50"
              >
                مسدود کردن گروهی
              </button>
            </>
          ) : null}
          <button type="button" onClick={exportCsv} className="rounded-lg bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 shadow-sm hover:bg-slate-50">
            صادر کردن CSV
          </button>
          <button type="button" onClick={() => setSelectedIds(new Set())} className="ms-auto text-[11px] font-bold text-slate-500 hover:text-slate-700">
            لغو انتخاب
          </button>
        </div>
      ) : null}

      {error ? (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm font-bold text-rose-800">
          {error}
        </div>
      ) : !rows ? (
        <div aria-busy="true" aria-label="در حال بارگذاری کاربران" className="h-48 animate-pulse rounded-2xl border border-slate-200/80 bg-white" />
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-10 text-center">
          <UsersRound className="size-10 text-slate-300" aria-hidden="true" />
          <p className="text-sm font-bold text-slate-500">کاربری با این فیلترها پیدا نشد</p>
          {hasFilters ? (
            <button type="button" onClick={clearFilters} className="text-xs font-bold text-teal-700 hover:underline">
              پاک کردن فیلترها
            </button>
          ) : null}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white shadow-sm">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <input
                    type="checkbox"
                    checked={selectedIds.size === rows.length && rows.length > 0}
                    onChange={toggleSelectAll}
                    aria-label="انتخاب همه"
                    className="size-3.5 accent-teal-600"
                  />
                </TableHead>
                <TableHead>کاربر</TableHead>
                <TableHead>موبایل</TableHead>
                <TableHead>نقش</TableHead>
                <TableHead>شهر</TableHead>
                <TableHead>وضعیت</TableHead>
                <TableHead>عضویت</TableHead>
                <TableHead>آخرین فعالیت</TableHead>
                <TableHead className="w-12">⋯</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id} className={cn(selectedIds.has(row.id) && "bg-teal-50/50")}>
                  <TableCell>
                    <input
                      type="checkbox"
                      checked={selectedIds.has(row.id)}
                      onChange={() => toggleSelect(row.id)}
                      aria-label={`انتخاب ${row.displayName}`}
                      className="size-3.5 accent-teal-600"
                    />
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <span className="flex size-8 items-center justify-center rounded-full bg-slate-100 text-[11px] font-black text-brand-navy">
                        {row.displayName.slice(0, 2)}
                      </span>
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 truncate text-xs font-extrabold text-brand-navy">
                          {row.displayName}
                          {row.isTest ? (
                            <span className="rounded-full border border-amber-300 bg-amber-100 px-1.5 text-[9px] font-black text-amber-700">تست</span>
                          ) : null}
                        </p>
                        {row.extra ? <p className="truncate text-[10px] text-slate-400">{row.extra}</p> : null}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-xs font-bold text-slate-600" dir="ltr">
                    {row.phoneMasked}
                  </TableCell>
                  <TableCell>
                    <StatusChip tone={ROLE_TONE[row.role] ?? "slate"}>{ROLE_FA[row.role] ?? row.role}</StatusChip>
                  </TableCell>
                  <TableCell className="text-xs text-slate-600">{row.city ?? "—"}</TableCell>
                  <TableCell>
                    <StatusChip tone={STATUS_FA[row.status]?.tone ?? "slate"}>{STATUS_FA[row.status]?.label ?? row.status}</StatusChip>
                  </TableCell>
                  <TableCell className="text-xs text-slate-600">{membershipLabel(row.membershipDays)}</TableCell>
                  <TableCell className="text-[10px] text-slate-500">{lastActiveLabel(row.lastActiveAt)}</TableCell>
                  <TableCell>
                    {canManage ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void openDetail(row.id)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-brand-navy"
                          title="مشاهده پروفایل"
                          aria-label={`پروفایل ${row.displayName}`}
                        >
                          <Eye className="size-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void doResetPassword(row)}
                          disabled={busy}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-teal-700"
                          title="ارسال رمز جدید (پیش‌فرض 123456)"
                          aria-label={`رمز جدید ${row.displayName}`}
                        >
                          <KeyRound className="size-4" aria-hidden="true" />
                        </button>
                        {row.status === "BLOCKED" ? (
                          <button
                            type="button"
                            onClick={() => void doToggleStatus(row)}
                            disabled={busy}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-emerald-50 hover:text-emerald-700"
                            title="آزادسازی"
                            aria-label={`آزادسازی ${row.displayName}`}
                          >
                            <CheckCircle2 className="size-4" aria-hidden="true" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setActionTarget(row);
                              setActionMode("block");
                              setBlockReason("");
                            }}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                            title="مسدود کردن"
                            aria-label={`مسدود ${row.displayName}`}
                          >
                            <Ban className="size-4" aria-hidden="true" />
                          </button>
                        )}
                        {isSuperAdmin ? (
                          <button
                            type="button"
                            onClick={() => {
                              setActionTarget(row);
                              setActionMode("delete");
                              setDeleteReason("");
                            }}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                            title="حذف نرم (فقط مدیر ارشد)"
                            aria-label={`حذف ${row.displayName}`}
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                    ) : (
                      <span className="text-[10px] text-slate-400">فقط-خواندن</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* صفحه‌بندی */}
      {rows && totalPages > 1 ? (
        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 disabled:opacity-40"
          >
            <ChevronRight className="size-3.5" aria-hidden="true" />
            قبلی
          </button>
          <span className="text-xs font-bold text-slate-600">
            صفحه {toPersianDigits(page)} از {toPersianDigits(totalPages)}
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 disabled:opacity-40"
          >
            بعدی
            <ChevronLeft className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* Drawer پروفایل کاربر */}
      <Dialog open={detailLoading || Boolean(detail)} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent className="max-h-[85dvh] max-w-2xl overflow-y-auto" dir="rtl">
          {detailLoading || !detail ? (
            <div className="flex flex-col items-center gap-3 py-10">
              <span className="size-8 animate-spin rounded-full border-2 border-brand-teal border-t-transparent" aria-hidden="true" />
              <p className="text-xs font-bold text-slate-500">در حال بارگذاری پروفایل...</p>
            </div>
          ) : (
            <UserProfilePanel detail={detail} tab={detailTab} onTabChange={setDetailTab} canManage={canManage} onClose={() => setDetail(null)} onChanged={() => void load()} />
          )}
        </DialogContent>
      </Dialog>

      {/* مودال مسدود با دلیل اجباری */}
      <Dialog open={actionMode === "block" && Boolean(actionTarget)} onOpenChange={(open) => !open && closeAction()}>
        <DialogContent className="max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-sm font-black text-brand-navy">
              <Ban className="size-4 text-rose-600" aria-hidden="true" />
              مسدود کردن «{actionTarget?.displayName}»
            </DialogTitle>
            <DialogDescription className="text-xs">
              همه نشست‌های فعال کاربر بسته می‌شود و از ورود جلوگیری می‌شود. ثبت دلیل در Audit Log اجباری است.
            </DialogDescription>
          </DialogHeader>
          <textarea
            value={blockReason}
            onChange={(event) => setBlockReason(event.target.value)}
            placeholder="دلیل مسدود کردن (الزامی)..."
            rows={3}
            aria-label="دلیل مسدود کردن"
            className="w-full rounded-xl border border-slate-200 p-3 text-xs outline-none focus:border-brand-teal"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={closeAction} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600">
              انصراف
            </button>
            <button
              type="button"
              onClick={() => void confirmBlock()}
              disabled={busy || !blockReason.trim()}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-black text-white disabled:opacity-40"
            >
              مسدود کن
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* مودال حذف نرم با دلیل — فقط مدیر ارشد */}
      <Dialog open={actionMode === "delete" && Boolean(actionTarget)} onOpenChange={(open) => !open && closeAction()}>
        <DialogContent className="max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-sm font-black text-brand-navy">
              <Trash2 className="size-4 text-rose-600" aria-hidden="true" />
              حذف کاربر «{actionTarget?.displayName}»
            </DialogTitle>
            <DialogDescription className="text-xs">
              حذف نرم — رکورد و داده‌های مرجع برای گزارش تاریخی باقی می‌ماند؛ همه نشست‌ها بسته می‌شود. فقط مدیر ارشد.
            </DialogDescription>
          </DialogHeader>
          <textarea
            value={deleteReason}
            onChange={(event) => setDeleteReason(event.target.value)}
            placeholder="دلیل حذف (الزامی)..."
            rows={3}
            aria-label="دلیل حذف"
            className="w-full rounded-xl border border-slate-200 p-3 text-xs outline-none focus:border-brand-teal"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={closeAction} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600">
              انصراف
            </button>
            <button
              type="button"
              onClick={() => void confirmDelete()}
              disabled={busy || !deleteReason.trim()}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-black text-white disabled:opacity-40"
            >
              حذف کاربر
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* مودال مسدود گروهی */}
      <Dialog open={bulkBlockMode} onOpenChange={(open) => !open && setBulkBlockMode(false)}>
        <DialogContent className="max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-sm font-black text-brand-navy">
              <Ban className="size-4 text-rose-600" aria-hidden="true" />
              مسدود کردن گروهی {toPersianDigits(selectedIds.size)} کاربر
            </DialogTitle>
            <DialogDescription className="text-xs">دلیل برای همه اجباری است و در Audit Log ثبت می‌شود.</DialogDescription>
          </DialogHeader>
          <textarea
            value={blockReason}
            onChange={(event) => setBlockReason(event.target.value)}
            placeholder="دلیل مسدود کردن گروهی (الزامی)..."
            rows={3}
            aria-label="دلیل مسدود کردن گروهی"
            className="w-full rounded-xl border border-slate-200 p-3 text-xs outline-none focus:border-brand-teal"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setBulkBlockMode(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600">
              انصراف
            </button>
            <button
              type="button"
              onClick={() => void confirmBulkBlock()}
              disabled={busy || !blockReason.trim()}
              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-black text-white disabled:opacity-40"
            >
              مسدود کن ({toPersianDigits(selectedIds.size)})
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ─────────── پنل پروفایل کاربر داخل Dialog ─────────── */

const DETAIL_TABS: { id: "base" | "orders" | "wallet" | "activity" | "audit"; label: string }[] = [
  { id: "base", label: "اطلاعات پایه" },
  { id: "orders", label: "سفارش‌ها" },
  { id: "wallet", label: "کیف پول" },
  { id: "activity", label: "فعالیت‌ها" },
  { id: "audit", label: "Audit" },
];

function UserProfilePanel({
  detail,
  tab,
  onTabChange,
  canManage,
  onClose,
  onChanged,
}: {
  detail: AdminUserDetail;
  tab: "base" | "orders" | "wallet" | "activity" | "audit";
  onTabChange: (tab: "base" | "orders" | "wallet" | "activity" | "audit") => void;
  canManage: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { user, activity } = detail;
  const [busy, setBusy] = useState(false);
  const [displayName, setDisplayName] = useState(user.displayName);
  const [statusValue, setStatusValue] = useState(user.status);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);

  async function saveBase(): Promise<void> {
    setBusy(true);
    try {
      await patchAdminUser(user.id, { displayName: displayName.trim(), status: statusValue });
      toast.success("تغییرات ذخیره شد.");
      onChanged();
      onClose();
    } catch (saveError) {
      toast.error((saveError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(): Promise<void> {
    setBusy(true);
    try {
      const result = await resetAdminUserPassword(user.id);
      setPasswordMessage(result.message);
      toast.success(result.message);
    } catch (resetError) {
      toast.error((resetError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2.5 text-sm font-black text-brand-navy">
          <span className="flex size-10 items-center justify-center rounded-full bg-slate-100 text-sm font-black text-brand-navy">
            {user.displayName.slice(0, 2)}
          </span>
          <span className="min-w-0">
            <span className="block truncate">{user.displayName}</span>
            <span className="flex flex-wrap items-center gap-1.5 pt-1 text-[10px] font-bold text-slate-500">
              <StatusChip tone={ROLE_TONE[user.role] ?? "slate"}>{ROLE_FA[user.role] ?? user.role}</StatusChip>
              <StatusChip tone={STATUS_FA[user.status]?.tone ?? "slate"}>{STATUS_FA[user.status]?.label ?? user.status}</StatusChip>
              {user.isTest ? <span className="rounded-full border border-amber-300 bg-amber-100 px-1.5 text-[9px] font-black text-amber-700">حساب تست</span> : null}
            </span>
          </span>
        </DialogTitle>
      </DialogHeader>

      <div className="mt-4 flex flex-wrap gap-1.5" role="tablist" aria-label="بخش‌های پروفایل کاربر">
        {DETAIL_TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => onTabChange(item.id)}
            className={cn(
              "rounded-full px-3 py-1.5 text-[11px] font-bold transition-colors",
              tab === item.id ? "bg-brand-navy text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="mt-4 max-h-[45dvh] overflow-y-auto rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
        {tab === "base" ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <p className="font-bold text-slate-500">موبایل:</p>
              <p className="font-black text-brand-navy" dir="ltr">
                {user.phone}
              </p>
              <p className="font-bold text-slate-500">کد ملی:</p>
              <p className="font-black text-brand-navy" dir="ltr">
                {user.nationalId ?? "—"}
              </p>
              <p className="font-bold text-slate-500">تاریخ عضویت:</p>
              <p className="text-slate-700">{formatJoined(user.createdAt)}</p>
              <p className="font-bold text-slate-500">آخرین فعالیت:</p>
              <p className="text-slate-700">{lastActiveLabel(user.lastActiveAt)}</p>
              {user.profiles.installer ? (
                <>
                  <p className="font-bold text-slate-500">شغل اصلی:</p>
                  <p className="text-slate-700">{user.profiles.installer.mainTrade ?? "—"}</p>
                  <p className="font-bold text-slate-500">آدرس محل سکونت (محرمانه):</p>
                  <p className="text-slate-700">{user.profiles.installer.residenceAddress ?? "—"}</p>
                </>
              ) : null}
              {user.profiles.shop ? (
                <>
                  <p className="font-bold text-slate-500">نام فروشگاه:</p>
                  <p className="text-slate-700">{user.profiles.shop.shopName}</p>
                  <p className="font-bold text-slate-500">دسته:</p>
                  <p className="text-slate-700">{user.profiles.shop.categoryCode}</p>
                </>
              ) : null}
              {user.profiles.customer ? (
                <>
                  <p className="font-bold text-slate-500">شهر مشتری:</p>
                  <p className="text-slate-700">{user.profiles.customer.city}</p>
                </>
              ) : null}
            </div>

            {canManage ? (
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5">
                <p className="text-xs font-extrabold text-brand-navy">ویرایش</p>
                <input
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  aria-label="نام نمایشی"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-brand-teal"
                />
                <select
                  value={statusValue}
                  onChange={(event) => setStatusValue(event.target.value)}
                  aria-label="وضعیت"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-brand-teal"
                >
                  <option value="ACTIVE">فعال</option>
                  <option value="PENDING_VERIFICATION">در انتظار تأیید</option>
                  <option value="INCOMPLETE">ناقص</option>
                  <option value="BLOCKED">مسدود</option>
                </select>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => void saveBase()} disabled={busy} className="rounded-xl bg-brand-teal px-4 py-2 text-xs font-black text-white disabled:opacity-40">
                    ذخیره تغییرات
                  </button>
                  <button type="button" onClick={() => void resetPassword()} disabled={busy} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700">
                    <KeyRound className="size-3.5" aria-hidden="true" />
                    رمز جدید (123456)
                  </button>
                </div>
                {passwordMessage ? <p className="text-[11px] font-bold text-emerald-700">{passwordMessage}</p> : null}
              </div>
            ) : (
              <p className="text-[11px] font-bold text-slate-400">نقش شما فقط-خواندن است — ویرایش با مجوز «مدیریت کاربران».</p>
            )}
          </div>
        ) : null}

        {tab === "orders" ? (
          activity.orders.length === 0 ? (
            <p className="py-6 text-center text-xs font-bold text-slate-400">سفارشی ثبت نشده</p>
          ) : (
            <ul className="space-y-2">
              {activity.orders.map((order) => (
                <li key={order.id} className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-black text-brand-navy">{order.orderNumber}</span>
                    <StatusChip tone={order.status === "COMPLETED" ? "green" : order.status === "CANCELLED" ? "red" : "amber"}>{order.status}</StatusChip>
                  </div>
                  <p className="mt-1 text-[10px] text-slate-500">
                    شغل: {order.tradeCode ?? "—"} — امانی: {order.escrowStatus} — مبلغ تخمینی: {order.estimatedAmount ? `${toPersianDigits(order.estimatedAmount.toLocaleString("fa-IR"))} تومان` : "—"} — {formatJoined(order.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          )
        ) : null}

        {tab === "wallet" ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-teal-200/70 bg-teal-50/60 p-4">
              <p className="text-xs font-bold text-slate-500">موجودی کیف پول مشتری</p>
              <p className="mt-1 text-xl font-black text-brand-navy">
                {activity.wallet ? `${toPersianDigits(activity.wallet.balance.toLocaleString("fa-IR"))} تومان` : "کیف پول ساخته نشده"}
              </p>
            </div>
            {activity.escrows.length > 0 ? (
              <ul className="space-y-2">
                {activity.escrows.map((escrow) => (
                  <li key={escrow.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3 text-xs">
                    <span className="font-bold text-slate-700">{escrow.status}</span>
                    <span className="text-slate-600">
                      بلوکه: {toPersianDigits(escrow.amountCaptured.toLocaleString("fa-IR"))} — تسویه: {toPersianDigits(escrow.amountReleased.toLocaleString("fa-IR"))} تومان
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-center text-xs font-bold text-slate-400">هیچ حساب امانی‌ای ثبت نشده</p>
            )}
          </div>
        ) : null}

        {tab === "activity" ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs">
              <CalendarDays className="size-4 text-slate-400" aria-hidden="true" />
              <span className="font-bold text-slate-600">نشست‌های فعال: {toPersianDigits(activity.sessions)}</span>
            </div>
            {activity.posts.length > 0 ? (
              <div>
                <p className="mb-2 text-xs font-extrabold text-brand-navy">آگهی‌های مشتری</p>
                <ul className="space-y-2">
                  {activity.posts.map((post) => (
                    <li key={post.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3 text-xs">
                      <span className="truncate font-bold text-slate-700">{post.title}</span>
                      <StatusChip tone={post.status === "OPEN" ? "green" : "slate"}>{post.status}</StatusChip>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {activity.portfolios.length > 0 ? (
              <div>
                <p className="mb-2 text-xs font-extrabold text-brand-navy">نمونه‌کارها</p>
                <ul className="space-y-2">
                  {activity.portfolios.map((item) => (
                    <li key={item.id} className="rounded-xl border border-slate-200 bg-white p-3 text-xs font-bold text-slate-700">
                      {item.title}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {activity.chats.length > 0 ? (
              <div>
                <p className="mb-2 text-xs font-extrabold text-brand-navy">گفتگوها ({toPersianDigits(activity.chats.length)})</p>
                <p className="text-[11px] text-slate-500">آخرین گفتگو: {formatJoined(activity.chats[0].createdAt)}</p>
              </div>
            ) : null}
            {activity.posts.length === 0 && activity.portfolios.length === 0 && activity.chats.length === 0 ? (
              <p className="py-6 text-center text-xs font-bold text-slate-400">فعالیتی ثبت نشده</p>
            ) : null}
          </div>
        ) : null}

        {tab === "audit" ? (
          activity.audits.length === 0 ? (
            <p className="py-6 text-center text-xs font-bold text-slate-400">رکورد Audit مرتبطی یافت نشد</p>
          ) : (
            <ul className="space-y-2">
              {activity.audits.map((entry) => (
                <li key={entry.id} className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-black text-brand-navy">{entry.action}</span>
                    <span className="text-[10px] text-slate-400">{formatJoined(entry.createdAt)}</span>
                  </div>
                  <p className="mt-1 text-[10px] text-slate-500">
                    {entry.entityType} — توسط: {entry.actorName ?? "سیستم"}
                  </p>
                </li>
              ))}
            </ul>
          )
        ) : null}
      </div>

      <p className="mt-3 flex items-center gap-1.5 text-[10px] text-slate-400">
        <UserCog className="size-3" aria-hidden="true" />
        همه تغییرات این پنل در Audit Log ثبت می‌شود — حذف نرم و تغییر نقش فقط با مدیر ارشد.
        <ShieldCheck className="size-3" aria-hidden="true" />
      </p>
    </div>
  );
}
