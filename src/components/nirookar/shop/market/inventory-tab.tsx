"use client";

import {
  Boxes,
  ClipboardList,
  Download,
  Loader2,
  PackageMinus,
  PackageOpen,
  PackagePlus,
  SlidersHorizontal,
  Warehouse,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { formatAvailabilityLabel, INVENTORY_MOVEMENT_FA, type InventoryMovementType } from "@shared/inventory-core";
import { toPersianDigits } from "@shared/installer-catalog";

import { HonestNotice } from "@/components/nirookar/honest-notice";
import { PrimaryButton } from "@/components/nirookar/primary-button";
import { AppTextField } from "@/components/nirookar/app-text-field";
import { Textarea } from "@/components/ui/textarea";
import { countFa, faDateTime } from "@/components/nirookar/shop/market/market-format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  bulkInventoryAdjust,
  createInventoryMovement,
  fetchInventoryMovements,
  fetchShopInventory,
  fetchShopInventorySettings,
  inventoryExportUrl,
  updateShopInventorySettings,
  type InventoryListItem,
  type InventoryMovementRow,
} from "@/services/shop-market-api";

/** انواع حرکتی که فروشگاه می‌تواند دستی ثبت کند (OUT_SALE/IN_RETURN/MIGRATION فقط سیستم) */
const MANUAL_MOVEMENT_TYPES: readonly { key: InventoryMovementType; icon: "in" | "out" | "set" }[] = [
  { key: "IN_PURCHASE", icon: "in" },
  { key: "OUT_DAMAGE", icon: "out" },
  { key: "ADJUST_SET", icon: "set" },
  { key: "ADJUST_DELTA", icon: "set" },
];

const MOVEMENT_ICON_CLASS: Record<"in" | "out" | "set", string> = {
  in: "border-emerald-200 bg-emerald-50 text-emerald-700",
  out: "border-rose-200 bg-rose-50 text-rose-700",
  set: "border-violet-200 bg-violet-50 text-violet-700",
};

const STATUS_CHIP_CLASS: Record<string, string> = {
  UNLIMITED: "border-slate-200 bg-slate-100 text-slate-600",
  IN_STOCK: "border-emerald-200 bg-emerald-50 text-emerald-700",
  LOW_STOCK: "border-amber-200 bg-amber-50 text-amber-700",
  OUT_OF_STOCK: "border-rose-200 bg-rose-50 text-rose-700",
};

interface InventoryTabProps {
  /** «items» = انبار، «kardex» = کاردکس — از segmented control بالای بخش محصولات */
  mode: "items" | "kardex";
  /** برای رفرش لیست محصولات بعد از تغییرات انبار */
  onProductsChanged?: () => void;
}

/**
 * تب انبار اختیاری فروشگاه — بیلد 024.
 *
 * قانون طلایی: این ابزار اختیاری پشت‌صحنه است. وقتی انبار خاموش است فقط یک کارت
 * آرام فعال‌سازی دیده می‌شود — بدون هشدار قرمز، بدون اجبار؛ فروشگاه بدون انبار
 * کامل و بدون محدودیت کار می‌کند.
 */
export function InventoryTab({ mode, onProductsChanged }: InventoryTabProps) {
  const [settings, setSettings] = useState<Awaited<ReturnType<typeof fetchShopInventorySettings>> | null>(null);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [thresholdInput, setThresholdInput] = useState("");

  const [list, setList] = useState<Awaited<ReturnType<typeof fetchShopInventory>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  // مودال حرکت تک‌کالا
  const [movementTarget, setMovementTarget] = useState<InventoryListItem | null>(null);
  const [movementType, setMovementType] = useState<InventoryMovementType>("IN_PURCHASE");
  const [movementQty, setMovementQty] = useState("");
  const [movementReason, setMovementReason] = useState("");
  const [movementBusy, setMovementBusy] = useState(false);

  // مودال ورود گروهی
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [bulkType, setBulkType] = useState<"IN_PURCHASE" | "ADJUST_SET">("IN_PURCHASE");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkResult, setBulkResult] = useState<{ okCount: number; failed: { message: string }[] } | null>(null);

  // کاردکس
  const [kardexProduct, setKardexProduct] = useState<InventoryListItem | null>(null);
  const [kardexRows, setKardexRows] = useState<InventoryMovementRow[] | null>(null);
  const [kardexLoading, setKardexLoading] = useState(false);

  const loadSettings = useCallback(async () => {
    try {
      const result = await fetchShopInventorySettings();
      setSettings(result);
      setThresholdInput(result.shopLowStockThresholdDefault != null ? String(result.shopLowStockThresholdDefault) : "");
    } catch {
      setSettings(null);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await fetchShopInventory({
        q: searchInput.trim() || undefined,
        status: statusFilter !== "all" ? statusFilter : undefined,
      });
      setList(result);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "خطا در خواندن انبار");
    } finally {
      setLoading(false);
    }
  }, [searchInput, statusFilter]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    void load();
  }, [load]);

  /* debounce جستجو */
  useEffect(() => {
    const timer = setTimeout(() => void load(), 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const inventoryActive = Boolean(settings?.globalEnabled && settings.shopInventoryEnabled);

  /* ── حالت خاموش: کارت آرام فعال‌سازی — بدون هشدار قرمز ── */
  if (!inventoryActive) {
    return (
      <section className="space-y-4" aria-label="مدیریت موجودی (اختیاری)">
        <div className="flex flex-col items-center gap-3 rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400" aria-hidden="true">
            <Warehouse className="size-7" />
          </span>
          <p className="text-[15px] font-black text-brand-navy">مدیریت موجودی (اختیاری)</p>
          <p className="max-w-sm text-[12px] leading-6 text-slate-500">
            فروشگاه شما بدون محدودیت موجودی کار می‌کند — همهٔ کالاها قابل خرید آنلاین هستند و هیچ بج موجودی در ویترین دیده نمی‌شود.
            اگر مایلید موجودی کالاها را ردیابی کنید (کاردکس، رزرو خودکار و هشدار کم‌موجودی)، فعال کنید.
          </p>
          {settings?.globalEnabled === false ? (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-bold text-amber-700">
              انبار فروشگاه‌ها در سطح پلتفرم موقتاً خاموش است.
            </p>
          ) : (
            <PrimaryButton
              type="button"
              disabled={settingsBusy}
              onClick={async () => {
                setSettingsBusy(true);
                try {
                  await updateShopInventorySettings({ inventoryEnabled: true });
                  await loadSettings();
                  toast.success("مدیریت موجودی فعال شد ✅ — کالاها همچنان نامحدود هستند تا ردیابی هر کالا را خودتان روشن کنید");
                  onProductsChanged?.();
                } catch (error) {
                  toast.error(error instanceof Error ? error.message : "فعال‌سازی ناموفق بود");
                } finally {
                  setSettingsBusy(false);
                }
              }}
            >
              {settingsBusy ? "در حال فعال‌سازی..." : "فعال‌سازی مدیریت موجودی"}
            </PrimaryButton>
          )}
        </div>
        <HonestNotice
          title="چرا اختیاری است؟"
          body="ویترین، سبد خرید، تخفیف و پرداخت امانی برای همهٔ فروشگاه‌ها یکسان است — انبار فقط ابزار پشت‌صحنه است و هیچ فروشگاهی به‌خاطر خاموش بودن آن محروم نمی‌شود."
        />
      </section>
    );
  }

  /* ── حالت روشن: KPI + تنظیمات + جدول اقلام یا کاردکس ── */
  const kpi = list?.kpi ?? { tracked: 0, low: 0, out: 0 };

  async function openKardex(item: InventoryListItem): Promise<void> {
    setKardexProduct(item);
    setKardexRows(null);
    setKardexLoading(true);
    try {
      const result = await fetchInventoryMovements({ productId: item.productId, pageSize: 100 });
      setKardexRows(result.movements);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در خواندن کاردکس");
      setKardexProduct(null);
    } finally {
      setKardexLoading(false);
    }
  }

  async function submitMovement(): Promise<void> {
    if (!movementTarget) return;
    const qty = Math.round(Number(movementQty));
    const reason = movementReason.trim();
    setMovementBusy(true);
    try {
      const result = await createInventoryMovement({
        productId: movementTarget.productId,
        type: movementType,
        quantity: qty,
        reason,
      });
      toast.success(
        `${INVENTORY_MOVEMENT_FA[movementType]} ثبت شد — موجودی جدید: ${countFa(result.onHandAfter)} عدد`,
      );
      setMovementTarget(null);
      setMovementQty("");
      setMovementReason("");
      await load();
      onProductsChanged?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "ثبت حرکت ناموفق بود");
    } finally {
      setMovementBusy(false);
    }
  }

  async function submitBulk(): Promise<void> {
    const lines = bulkText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      toast.error("فهرست خالی است — هر خط: شناسه یا کد کالا، ویرگول، مقدار");
      return;
    }
    const maxAllowed = list?.bulkAdjustMaxItems ?? 500;
    if (lines.length > maxAllowed) {
      toast.error(`سقف ورود گروهی ${countFa(maxAllowed)} قلم است`);
      return;
    }
    setBulkBusy(true);
    try {
      /* هر خط: productId یا SKU ، مقدار — تطبیق با لیست انبار فعلی */
      const bySku = new Map(
        (list?.items ?? []).filter((i) => i.sku).map((i) => [String(i.sku).toUpperCase(), i.productId] as const),
      );
      const byTitle = new Map((list?.items ?? []).map((i) => [i.title, i.productId] as const));
      const items: { productId: string; type: "IN_PURCHASE" | "ADJUST_SET"; quantity: number; reason?: string }[] = [];
      const parseErrors: string[] = [];
      lines.forEach((line, index) => {
        const [keyRaw, qtyRaw] = line.split(/[,،;]/).map((part) => part.trim());
        const qty = Math.round(Number((qtyRaw ?? "").replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))));
        if (!Number.isFinite(qty) || qty < 0 || (bulkType === "IN_PURCHASE" && qty <= 0)) {
          parseErrors.push(`خط ${countFa(index + 1)}: مقدار نامعتبر`);
          return;
        }
        const key = (keyRaw ?? "").trim();
        const productId = bySku.get(key.toUpperCase()) ?? byTitle.get(key);
        if (!productId) {
          parseErrors.push(`خط ${countFa(index + 1)}: «${key}» در انبار یافت نشد`);
          return;
        }
        items.push({ productId, type: bulkType, quantity: qty, reason: bulkType === "IN_PURCHASE" ? "ورود گروهی انبار" : "تنظیم گروهی انبار" });
      });
      if (items.length > 0) {
        const result = await bulkInventoryAdjust(items);
        setBulkResult({ okCount: result.okItems.length, failed: [...result.failed.map((f) => ({ message: f.message })), ...parseErrors.map((message) => ({ message }))] });
        await load();
        onProductsChanged?.();
      } else {
        setBulkResult({ okCount: 0, failed: parseErrors.map((message) => ({ message })) });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "ورود گروهی ناموفق بود");
    } finally {
      setBulkBusy(false);
    }
  }

  return (
    <section className="space-y-4" aria-label={mode === "items" ? "انبار" : "کاردکس"}>
      {/* KPI بالای صفحه */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-3 text-center shadow-sm">
          <p className="text-[10px] font-bold text-slate-500">کالای انباردار</p>
          <p className="text-[18px] font-black text-brand-navy">{countFa(kpi.tracked)}</p>
        </div>
        <div className="rounded-2xl border border-amber-200/70 bg-amber-50/50 p-3 text-center shadow-sm">
          <p className="text-[10px] font-bold text-amber-600">کم‌موجود</p>
          <p className="text-[18px] font-black text-amber-700">{countFa(kpi.low)}</p>
        </div>
        <div className="rounded-2xl border border-rose-200/70 bg-rose-50/50 p-3 text-center shadow-sm">
          <p className="text-[10px] font-bold text-rose-600">ناموجود</p>
          <p className="text-[18px] font-black text-rose-700">{countFa(kpi.out)}</p>
        </div>
      </div>

      {/* نوار تنظیمات انبار فروشگاه */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500" aria-hidden="true">
            <SlidersHorizontal className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="text-[12px] font-black text-brand-navy">آستانه پیش‌فرض هشدار فروشگاه</p>
            <p className="truncate text-[10px] text-slate-500">خالی = آستانه جهانی تنظیمات ادمین</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Input
            value={thresholdInput}
            onChange={(event) => setThresholdInput(event.target.value.replace(/\D/g, ""))}
            inputMode="numeric"
            aria-label="آستانه پیش‌فرض هشدار"
            className="h-10 w-20 rounded-xl border-slate-200 text-center text-[13px]"
            placeholder="—"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={settingsBusy}
            onClick={async () => {
              setSettingsBusy(true);
              try {
                await updateShopInventorySettings({
                  lowStockThresholdDefault: thresholdInput ? Math.max(1, Number(thresholdInput)) : null,
                });
                await loadSettings();
                toast.success("آستانه پیش‌فرض ذخیره شد ✅");
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "ذخیره ناموفق بود");
              } finally {
                setSettingsBusy(false);
              }
            }}
            className="min-h-[40px] rounded-xl border-slate-200 text-[12px]"
          >
            ذخیره
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              window.location.href = inventoryExportUrl();
            }}
            className="min-h-[40px] rounded-xl border-slate-200 text-[12px]"
            aria-label="خروجی CSV انبار"
          >
            <Download className="size-4" aria-hidden="true" />
            CSV
          </Button>
        </div>
      </div>

      {/* نوار ابزار لیست */}
      {mode === "items" ? (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="جستجوی عنوان یا کد کالا..."
            aria-label="جستجوی انبار"
            className="h-11 min-w-[140px] flex-1 rounded-xl border-slate-200 text-[13px]"
          />
          <Select
            value={statusFilter}
            onValueChange={(value) => setStatusFilter(value)}
          >
            <SelectTrigger aria-label="فیلتر وضعیت انبار" className="h-11 rounded-xl border-slate-200 text-[12px]">
              <SelectValue placeholder="وضعیت" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه</SelectItem>
              <SelectItem value="tracked">انباردار</SelectItem>
              <SelectItem value="low">کم‌موجود</SelectItem>
              <SelectItem value="out">ناموجود</SelectItem>
              <SelectItem value="untracked">نامحدود</SelectItem>
            </SelectContent>
          </Select>
          <Button
            type="button"
            onClick={() => {
              setBulkResult(null);
              setBulkOpen(true);
            }}
            className="min-h-[44px] rounded-xl bg-brand-teal text-[12px] font-black text-white hover:bg-brand-teal-dark"
            aria-label="ورود گروهی موجودی"
          >
            <Boxes className="size-4" aria-hidden="true" />
            ورود گروهی
          </Button>
        </div>
      ) : null}

      {/* محتوا */}
      {loading ? (
        <div aria-busy="true" aria-label="در حال بارگذاری انبار" className="flex h-32 items-center justify-center rounded-2xl border border-slate-200/80 bg-white">
          <Loader2 className="size-6 animate-spin text-brand-coral" aria-hidden="true" />
        </div>
      ) : loadError ? (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-800">
          {loadError}
        </div>
      ) : mode === "items" ? (
        /* ── جدول اقلام انبار ── */
        (list?.items.length ?? 0) === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <PackageOpen className="size-10 text-slate-300" aria-hidden="true" />
            <p className="text-[14px] font-black text-brand-navy">قلمی برای نمایش نیست</p>
            <p className="max-w-xs text-[12px] leading-6 text-slate-500">
              ردیابی هر کالا از فرم محصول یا فیلتر «نامحدود» روشن می‌شود؛ سپس از همین‌جا موجودی ثبت کنید.
            </p>
          </div>
        ) : (
          <ul className="space-y-2" aria-label="اقلام انبار">
            {list?.items.map((item) => (
              <li key={item.productId} className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-1 text-[13px] font-black text-brand-navy">{item.title}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                      {item.sku ? <span dir="ltr">SKU: {item.sku}</span> : null}
                      <span>
                        موجودی: <b className="text-slate-700">{item.onHand != null ? countFa(item.onHand) : "—"}</b>
                      </span>
                      <span>
                        رزروشده: <b className="text-slate-700">{item.reserved != null ? countFa(item.reserved) : "—"}</b>
                      </span>
                      <span>
                        قابل فروش: <b className="text-brand-teal-dark">{item.available != null ? countFa(item.available) : "—"}</b>
                      </span>
                      <span>آستانه: {item.threshold != null ? countFa(item.threshold) : "پیش‌فرض"}</span>
                      {item.lastMovementAt ? <span>آخرین تغییر: {faDateTime(item.lastMovementAt)}</span> : null}
                    </div>
                  </div>
                  <Badge variant="outline" className={cn("shrink-0 text-[10px] font-black", STATUS_CHIP_CLASS[item.status])}>
                    {item.label}
                  </Badge>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-[38px] rounded-lg border-emerald-200 text-[11px] text-emerald-700 hover:bg-emerald-50"
                    onClick={() => {
                      setMovementTarget(item);
                      setMovementType("IN_PURCHASE");
                      setMovementQty("");
                      setMovementReason("");
                    }}
                    aria-label={`افزودن موجودی ${item.title}`}
                  >
                    <PackagePlus className="size-4" aria-hidden="true" />
                    افزودن
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-[38px] rounded-lg border-violet-200 text-[11px] text-violet-700 hover:bg-violet-50"
                    onClick={() => {
                      setMovementTarget(item);
                      setMovementType("ADJUST_SET");
                      setMovementQty(item.onHand != null ? String(item.onHand) : "");
                      setMovementReason("");
                    }}
                    aria-label={`اصلاح موجودی ${item.title}`}
                  >
                    <SlidersHorizontal className="size-4" aria-hidden="true" />
                    اصلاح
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-[38px] rounded-lg border-slate-200 text-[11px] text-slate-600 hover:bg-slate-50"
                    onClick={() => void openKardex(item)}
                    aria-label={`کاردکس ${item.title}`}
                  >
                    <ClipboardList className="size-4" aria-hidden="true" />
                    کاردکس
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )
      ) : (
        /* ── کاردکس کل فروشگاه (فقط-خواندنی) ── */
        <KardexList />
      )}

      {/* مودال حرکت تک‌کالا */}
      <Dialog open={movementTarget !== null} onOpenChange={(open) => !open && setMovementTarget(null)}>
        <DialogContent className="rounded-3xl sm:max-w-md">
          <DialogHeader className="text-right">
            <DialogTitle className="text-brand-navy">
              {movementTarget ? INVENTORY_MOVEMENT_FA[movementType] : ""} — {movementTarget?.title}
            </DialogTitle>
            <DialogDescription>
              موجودی فعلی: {movementTarget?.onHand != null ? countFa(movementTarget.onHand) : "—"} — قابل فروش:{" "}
              {movementTarget?.available != null ? countFa(movementTarget.available) : "—"}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-[12px] font-bold text-brand-navy">نوع حرکت</Label>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                {MANUAL_MOVEMENT_TYPES.map((option) => (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => setMovementType(option.key)}
                    aria-pressed={movementType === option.key}
                    className={cn(
                      "flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-[12px] font-bold transition-colors",
                      movementType === option.key
                        ? MOVEMENT_ICON_CLASS[option.icon]
                        : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50",
                    )}
                  >
                    {option.icon === "in" ? <PackagePlus className="size-4" aria-hidden="true" /> : null}
                    {option.icon === "out" ? <PackageMinus className="size-4" aria-hidden="true" /> : null}
                    {INVENTORY_MOVEMENT_FA[option.key]}
                  </button>
                ))}
              </div>
            </div>
            <AppTextField
              id="movement-qty"
              name="movement-qty"
              label={movementType === "ADJUST_SET" ? "مقدار جدید موجودی" : "مقدار"}
              value={movementQty}
              onChange={(value) => setMovementQty(value.replace(/[^\d]/g, ""))}
              inputMode="numeric"
              placeholder="مثال: 10"
              dir="ltr"
            />
            {/* پیش‌نمایش مقدار جدید */}
            {movementType === "ADJUST_SET" && movementQty ? (
              <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                پیش‌نمایش: موجودی از {movementTarget?.onHand != null ? countFa(movementTarget.onHand) : "—"} به{" "}
                <b>{countFa(Math.round(Number(movementQty) || 0))}</b> تغییر می‌کند.
              </p>
            ) : null}
            <AppTextField
              id="movement-reason"
              name="movement-reason"
              label={
                movementType === "OUT_DAMAGE" || movementType === "ADJUST_SET" || movementType === "ADJUST_DELTA"
                  ? "دلیل * (اجباری)"
                  : "دلیل (اختیاری)"
              }
              value={movementReason}
              onChange={(value) => setMovementReason(value)}
              placeholder={movementType === "OUT_DAMAGE" ? "مثال: آسیب حین جابه‌جایی" : "مثال: خرید از عمده‌فروش"}
            />
            <PrimaryButton
              type="button"
              disabled={movementBusy || !movementQty}
              onClick={() => void submitMovement()}
            >
              {movementBusy ? "در حال ثبت..." : "ثبت حرکت در کاردکس"}
            </PrimaryButton>
            <p className="text-[10px] leading-5 text-slate-400">
              کاردکس فقط-افزودنی است — حرکت‌ها هیچ‌وقت ویرایش یا حذف نمی‌شوند؛ اصلاح فقط با حرکت جدید.
            </p>
          </div>
        </DialogContent>
      </Dialog>

      {/* مودال ورود گروهی */}
      <Dialog open={bulkOpen} onOpenChange={(open) => !open && setBulkOpen(false)}>
        <DialogContent className="rounded-3xl sm:max-w-lg">
          <DialogHeader className="text-right">
            <DialogTitle className="text-brand-navy">ورود گروهی موجودی</DialogTitle>
            <DialogDescription>
              هر خط: کد کالا (SKU) یا عنوان دقیق، ویرگول، مقدار — سقف{" "}
              {countFa(list?.bulkAdjustMaxItems ?? 500)} قلم
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="flex gap-2">
              <Button
                type="button"
                variant={bulkType === "IN_PURCHASE" ? "default" : "outline"}
                size="sm"
                onClick={() => setBulkType("IN_PURCHASE")}
                className="min-h-[40px] flex-1 rounded-xl text-[12px]"
              >
                افزودن به موجودی
              </Button>
              <Button
                type="button"
                variant={bulkType === "ADJUST_SET" ? "default" : "outline"}
                size="sm"
                onClick={() => setBulkType("ADJUST_SET")}
                className="min-h-[40px] flex-1 rounded-xl text-[12px]"
              >
                تنظیم مقدار
              </Button>
            </div>
            <Textarea
              value={bulkText}
              onChange={(event) => setBulkText(event.target.value)}
              rows={6}
              dir="ltr"
              placeholder={"SKU-001, 10\nمحصول نمونه, 25"}
              aria-label="فهرست ورود گروهی"
              className="rounded-xl border-slate-200 text-[13px]"
            />
            {bulkResult ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] leading-6">
                <p className="font-black text-emerald-700">{countFa(bulkResult.okCount)} قلم موفق ثبت شد</p>
                {bulkResult.failed.length > 0 ? (
                  <ul className="mt-1 list-inside list-disc text-rose-700">
                    {bulkResult.failed.slice(0, 6).map((failure, index) => (
                      <li key={index}>{failure.message}</li>
                    ))}
                    {bulkResult.failed.length > 6 ? <li>و {countFa(bulkResult.failed.length - 6)} خطای دیگر...</li> : null}
                  </ul>
                ) : null}
              </div>
            ) : null}
            <PrimaryButton type="button" disabled={bulkBusy} onClick={() => void submitBulk()}>
              {bulkBusy ? "در حال ثبت گروهی..." : "ثبت گروهی"}
            </PrimaryButton>
          </div>
        </DialogContent>
      </Dialog>

      {/* مودال کاردکس یک محصول */}
      <Dialog open={kardexProduct !== null} onOpenChange={(open) => !open && setKardexProduct(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto rounded-3xl sm:max-w-lg">
          <DialogHeader className="text-right">
            <DialogTitle className="text-brand-navy">کاردکس — {kardexProduct?.title}</DialogTitle>
            <DialogDescription>
              تاریخ‌ها شمسی (Asia/Tehran) — جمع حرکات = موجودی فعلی
            </DialogDescription>
          </DialogHeader>
          {kardexLoading ? (
            <div className="flex h-24 items-center justify-center">
              <Loader2 className="size-5 animate-spin text-brand-coral" aria-hidden="true" />
            </div>
          ) : (kardexRows?.length ?? 0) === 0 ? (
            <p className="rounded-xl bg-slate-50 p-4 text-center text-[12px] text-slate-500">
              هنوز حرکتی برای این کالا ثبت نشده است.
            </p>
          ) : (
            <ol className="space-y-2" aria-label="کاردکس کالا">
              {kardexRows?.map((row) => (
                <li key={row.id} className="rounded-xl border border-slate-200 bg-white p-3 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="outline" className={cn("text-[10px] font-black", STATUS_CHIP_CLASS[row.quantity > 0 ? "IN_STOCK" : row.quantity < 0 ? "OUT_OF_STOCK" : "UNLIMITED"])}>
                      {INVENTORY_MOVEMENT_FA[row.type as InventoryMovementType] ?? row.type}
                    </Badge>
                    <span className={cn("font-black", row.quantity > 0 ? "text-emerald-700" : row.quantity < 0 ? "text-rose-700" : "text-slate-500")} dir="ltr">
                      {row.quantity > 0 ? "+" : ""}
                      {countFa(row.quantity)}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-slate-500">
                    <span>پس از حرکت: {countFa(row.onHandAfter)}</span>
                    <span>{faDateTime(row.createdAt)}</span>
                  </div>
                  {row.reason ? <p className="mt-1 text-slate-600">دلیل: {row.reason}</p> : null}
                </li>
              ))}
            </ol>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}

/** کاردکس کل فروشگاه — فهرست زمان‌دار حرکات (فقط-خواندنی) */
function KardexList() {
  const [rows, setRows] = useState<InventoryMovementRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchInventoryMovements({ pageSize: 100 })
      .then((result) => {
        if (!cancelled) setRows(result.movements);
      })
      .catch((loadError: unknown) => {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : "خطا در خواندن کاردکس");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div aria-busy="true" aria-label="در حال بارگذاری کاردکس" className="flex h-32 items-center justify-center rounded-2xl border border-slate-200/80 bg-white">
        <Loader2 className="size-6 animate-spin text-brand-coral" aria-hidden="true" />
      </div>
    );
  }
  if (error) {
    return (
      <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-800">
        {error}
      </div>
    );
  }
  if ((rows?.length ?? 0) === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
        <ClipboardList className="size-10 text-slate-300" aria-hidden="true" />
        <p className="text-[14px] font-black text-brand-navy">کاردکس خالی است</p>
        <p className="max-w-xs text-[12px] leading-6 text-slate-500">
          با اولین فروش یا ثبت موجودی، حرکات اینجا زمان‌دار نمایش داده می‌شوند.
        </p>
      </div>
    );
  }
  return (
    <ol className="space-y-2" aria-label="کاردکس فروشگاه">
      {rows?.map((row) => (
        <li key={row.id} className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm text-[12px]">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="line-clamp-1 font-black text-brand-navy">{row.productTitle}</p>
              <p className="mt-0.5 text-[10px] text-slate-500">{INVENTORY_MOVEMENT_FA[row.type as InventoryMovementType] ?? row.type}</p>
            </div>
            <span className={cn("shrink-0 text-[14px] font-black", row.quantity > 0 ? "text-emerald-700" : row.quantity < 0 ? "text-rose-700" : "text-slate-500")} dir="ltr">
              {row.quantity > 0 ? "+" : ""}
              {countFa(row.quantity)}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[10px] text-slate-500">
            <span>پس از حرکت: {countFa(row.onHandAfter)}</span>
            {row.reason ? <span className="line-clamp-1">دلیل: {row.reason}</span> : null}
            <span>{faDateTime(row.createdAt)}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}
