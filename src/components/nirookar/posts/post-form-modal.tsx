"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Plus, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";

import { AVAILABLE_TRADES } from "@shared/trades";
import { AVAILABLE_SHOP_CATEGORIES } from "@shared/shop-categories";
import { compressImageTo200KB, dataUrlSizeKb } from "@shared/image-compressor";
import { toPersianDigits } from "@shared/installer-catalog";
import type { CustomerPostCard, CustomerPostFormPayload } from "@/types/customer-posts";
import { cn } from "@/lib/utils";

/**
 * فرم ثبت/ویرایش آگهی مشتری — بیلد 020 (دستور مالک، بخش ۷.۱).
 *
 * - عنوان (الزامی ۱۴۰) + توضیحات (الزامی ۱۰۰۰ با شمارنده) + تگ‌ها (حداقل ۱،
 *   حداکثر ۵) با دو گروه «خدمات» و «فروشگاه» + جستجوی داخل مودال
 * - بودجه اختیاری با جداکننده هزارگان + شهر از شهرهای فعال + محله
 * - عکس‌ها (حداکثر ۵ — از تنظیمات ادمین) با فشرده‌ساز مشترک ۲۰۰KB
 * - پیش‌نمایش کامل قبل از ثبت
 * سقف‌ها از /api/platform/config خوانده می‌شوند (صفر هاردکد).
 */

interface PostFormModalProps {
  open: boolean;
  /** آگهی موجود برای ویرایش — null یعنی ثبت جدید */
  editing: CustomerPostCard | null;
  /** توضیحات و عکس‌های کامل آگهی ویرایشی (از endpoint جزئیات) */
  editingDescription?: string;
  editingPhotos?: string[];
  defaultCity: string;
  cities: string[];
  maxPhotos: number;
  requireBudget: boolean;
  onClose: () => void;
  onSaved: () => void;
}

export function PostFormModal({
  open,
  editing,
  editingDescription,
  editingPhotos,
  defaultCity,
  cities,
  maxPhotos,
  requireBudget,
  onClose,
  onSaved,
}: PostFormModalProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [selectedTags, setSelectedTags] = useState<{ type: "trade" | "shopCategory"; code: string }[]>([]);
  const [budgetInput, setBudgetInput] = useState("");
  const [city, setCity] = useState(defaultCity);
  const [neighborhood, setNeighborhood] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [tagSearch, setTagSearch] = useState("");
  const [showPreview, setShowPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  /* پر کردن فرم در حالت ویرایش */
  useEffect(() => {
    if (!open) return;
    setTitle(editing?.title ?? "");
    setDescription(editingDescription ?? editing?.excerpt ?? "");
    setSelectedTags(editing ? editing.tags.map((tag) => ({ type: tag.type, code: tag.code })) : []);
    setBudgetInput(editing?.budget ? formatGrouped(editing.budget) : "");
    setCity(editing?.city ?? defaultCity);
    setNeighborhood(editing?.neighborhood ?? "");
    setPhotos(editingPhotos ?? []);
    setTagSearch("");
    setShowPreview(false);
  }, [open, editing, editingDescription, editingPhotos, defaultCity]);

  const tradeOptions = useMemo(() => {
    const query = tagSearch.trim();
    return AVAILABLE_TRADES.filter((trade) => !query || trade.label.includes(query));
  }, [tagSearch]);

  const shopOptions = useMemo(() => {
    const query = tagSearch.trim();
    return AVAILABLE_SHOP_CATEGORIES.filter((category) => !query || category.title.includes(query));
  }, [tagSearch]);

  const budgetValue = useMemo(() => {
    const digits = budgetInput.replace(/[^\d]/g, "");
    if (!digits) return null;
    const value = Math.round(Number(digits));
    return Number.isFinite(value) && value > 0 ? value : null;
  }, [budgetInput]);

  function toggleTag(type: "trade" | "shopCategory", code: string) {
    setSelectedTags((current) => {
      const exists = current.some((tag) => tag.type === type && tag.code === code);
      if (exists) return current.filter((tag) => !(tag.type === type && tag.code === code));
      if (current.length >= 5) {
        toast.error("حداکثر ۵ تگ مجاز است.");
        return current;
      }
      return [...current, { type, code }];
    });
  }

  function handleBudgetChange(value: string) {
    const digits = value.replace(/[^\d]/g, "").slice(0, 12);
    setBudgetInput(digits ? formatGrouped(Number(digits)) : "");
  }

  async function handlePhotoFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    const remaining = maxPhotos - photos.length;
    if (remaining <= 0) {
      toast.error(`حداکثر ${toPersianDigits(String(maxPhotos))} عکس مجاز است.`);
      return;
    }
    setCompressing(true);
    try {
      const compressed: string[] = [];
      for (const file of Array.from(files).slice(0, remaining)) {
        if (!file.type.startsWith("image/")) continue;
        const result = await compressImageTo200KB(file);
        compressed.push(result.dataUrl);
      }
      if (compressed.length > 0) {
        setPhotos((current) => [...current, ...compressed].slice(0, maxPhotos));
        toast.success(`${toPersianDigits(String(compressed.length))} عکس فشرده و اضافه شد (هرکدام زیر ۲۰۰ کیلوبایت).`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در فشرده‌سازی عکس");
    } finally {
      setCompressing(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleSave() {
    if (showPreview) {
      /* ثبت واقعی */
      setSaving(true);
      try {
        const payload: CustomerPostFormPayload = {
          title: title.trim(),
          description: description.trim(),
          tags: selectedTags,
          budget: budgetValue,
          city,
          neighborhood: neighborhood.trim() || null,
          photos,
        };
        const response = await fetch(editing ? `/api/customer-posts/${editing.id}` : "/api/customer-posts", {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify(payload),
        });
        const data = (await response.json()) as { ok?: boolean; error?: string };
        if (!response.ok || !data.ok) throw new Error(data.error ?? "خطا در ثبت آگهی");
        toast.success(editing ? "آگهی ویرایش شد" : "آگهی با موفقیت ثبت شد و به نصاب‌ها و فروشگاه‌های مرتبط اطلاع رسید");
        onSaved();
        onClose();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "خطا در ثبت آگهی");
      } finally {
        setSaving(false);
      }
      return;
    }

    /* اعتبارسنجی سمت کلاینت — پیام‌ها هم‌متن سرور */
    if (!title.trim()) {
      toast.error("عنوان آگهی الزامی است.");
      return;
    }
    if (title.trim().length > 140) {
      toast.error("عنوان حداکثر ۱۴۰ کاراکتر است.");
      return;
    }
    if (!description.trim()) {
      toast.error("توضیحات آگهی الزامی است.");
      return;
    }
    if (description.trim().length > 1000) {
      toast.error("توضیحات حداکثر ۱۰۰۰ کاراکتر است.");
      return;
    }
    if (selectedTags.length === 0) {
      toast.error("حداقل یک تگ خدمات یا فروشگاه انتخاب کنید.");
      return;
    }
    if (requireBudget && !budgetValue) {
      toast.error("طبق تنظیمات پلتفرم، ثبت بودجه برای آگهی الزامی است.");
      return;
    }
    setShowPreview(true);
  }

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={editing ? "ویرایش آگهی" : "ثبت آگهی جدید"}
      className="fixed inset-0 z-50 flex items-end justify-center bg-brand-navy/40 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="scrollbar-thin max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white/95 px-5 py-4 backdrop-blur">
          <h2 className="text-[15px] font-black text-brand-navy">
            {showPreview ? "پیش‌نمایش آگهی" : editing ? "ویرایش آگهی" : "ثبت آگهی جدید"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن فرم آگهی"
            className="flex size-9 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition-colors hover:bg-slate-200"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        {showPreview ? (
          /* ── پیش‌نمایش قبل از ثبت ── */
          <div className="space-y-3 p-5">
            <div className="rounded-3xl border border-brand-teal/30 bg-brand-teal-light/40 p-4">
              <p className="text-[13px] font-black text-brand-navy">{title}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {selectedTags.map((tag) => {
                  const label =
                    tag.type === "trade"
                      ? AVAILABLE_TRADES.find((trade) => trade.key === tag.code)?.label
                      : AVAILABLE_SHOP_CATEGORIES.find((category) => category.code === tag.code)?.title;
                  return (
                    <span key={`${tag.type}-${tag.code}`} className="rounded-full bg-white px-2.5 py-1 text-[11px] font-extrabold text-brand-teal-dark">
                      {tag.type === "trade" ? "🔧" : "🏪"} {label ?? tag.code}
                    </span>
                  );
                })}
              </div>
              <p className="mt-2 whitespace-pre-wrap text-[12px] leading-6 text-slate-600">{description}</p>
              <div className="mt-3 flex flex-wrap gap-2 text-[11.5px] font-bold text-slate-600">
                <span className="rounded-full bg-white px-2.5 py-1">💰 {budgetValue ? `${formatGrouped(budgetValue)} تومان` : "توافقی"}</span>
                <span className="rounded-full bg-white px-2.5 py-1">📍 {city}{neighborhood ? ` — ${neighborhood}` : ""}</span>
                <span className="rounded-full bg-white px-2.5 py-1">🖼️ {toPersianDigits(String(photos.length))} عکس</span>
              </div>
              {photos.length > 0 ? (
                <div className="mt-3 flex gap-2 overflow-x-auto">
                  {photos.map((photo, index) => (
                    <img
                      key={index}
                      src={photo}
                      alt={`پیش‌نمایش عکس ${toPersianDigits(String(index + 1))}`}
                      className="size-20 shrink-0 rounded-xl border border-white object-cover"
                    />
                  ))}
                </div>
              ) : null}
            </div>
            <p className="text-[11.5px] leading-6 text-slate-500">
              پس از ثبت، به نصاب‌های همان شغل و فروشگاه‌های همان دسته اعلان می‌رود و آگهی در سرچ یکپارچه ظاهر می‌شود.
            </p>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={saving}
                className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-l from-brand-teal to-brand-teal-dark text-[13px] font-extrabold text-white shadow-sm disabled:opacity-60"
              >
                {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />}
                {editing ? "ذخیره تغییرات" : "ثبت نهایی آگهی"}
              </button>
              <button
                type="button"
                onClick={() => setShowPreview(false)}
                className="min-h-[48px] rounded-xl border border-slate-200 bg-white px-4 text-[12.5px] font-extrabold text-slate-600"
              >
                بازگشت به فرم
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4 p-5">
            {/* عنوان */}
            <div>
              <label htmlFor="post-title" className="mb-1.5 block text-[13px] font-bold text-brand-navy">
                عنوان آگهی <span className="text-rose-500">*</span>
              </label>
              <input
                id="post-title"
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value.slice(0, 140))}
                placeholder="مثلاً: نیاز به کناف کار برای ۵۰ متر سقف"
                className="min-h-[48px] w-full rounded-xl border border-slate-200 px-3.5 text-[13px] font-bold text-brand-navy outline-none focus:border-brand-teal"
              />
              <p className="mt-1 text-left text-[10.5px] text-slate-400">
                {toPersianDigits(String(title.length))} / ۱۴۰
              </p>
            </div>

            {/* توضیحات */}
            <div>
              <label htmlFor="post-description" className="mb-1.5 block text-[13px] font-bold text-brand-navy">
                توضیحات <span className="text-rose-500">*</span>
              </label>
              <textarea
                id="post-description"
                value={description}
                onChange={(event) => setDescription(event.target.value.slice(0, 1000))}
                rows={4}
                placeholder="چه کاری لازم دارید؟ متراژ، مدت زمان و جزئیات را بنویسید…"
                className="w-full rounded-xl border border-slate-200 p-3.5 text-[13px] leading-6 text-brand-navy outline-none focus:border-brand-teal"
              />
              <p className="mt-1 text-left text-[10.5px] text-slate-400">
                {toPersianDigits(String(description.length))} / ۱٬۰۰۰
              </p>
            </div>

            {/* تگ‌ها */}
            <div className="space-y-2">
              <p className="text-[13px] font-bold text-brand-navy">
                تگ‌ها <span className="text-rose-500">*</span>
                <span className="mr-1.5 text-[10.5px] font-normal text-slate-400">
                  (حداقل ۱ و حداکثر ۵ — {toPersianDigits(String(selectedTags.length))} انتخاب‌شده)
                </span>
              </p>
              <div className="relative">
                <Search className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  type="search"
                  value={tagSearch}
                  onChange={(event) => setTagSearch(event.target.value)}
                  placeholder="جستجو در خدمات و دسته‌ها…"
                  aria-label="جستجو در تگ‌ها"
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 pr-10 pl-3 text-[12.5px] font-bold text-brand-navy outline-none focus:border-brand-teal"
                />
              </div>

              <p className="text-[11px] font-extrabold text-slate-500">🔧 خدمات</p>
              <div className="flex flex-wrap gap-1.5">
                {tradeOptions.map((trade) => {
                  const selected = selectedTags.some((tag) => tag.type === "trade" && tag.code === trade.key);
                  return (
                    <button
                      key={trade.key}
                      type="button"
                      onClick={() => toggleTag("trade", trade.key)}
                      aria-pressed={selected}
                      className={cn(
                        "min-h-[36px] rounded-full border px-3 text-[11.5px] font-extrabold transition-colors",
                        selected
                          ? "border-brand-teal bg-brand-teal text-white"
                          : "border-slate-200 bg-white text-slate-600 hover:border-brand-teal/40",
                      )}
                    >
                      {trade.emoji} {trade.label}
                    </button>
                  );
                })}
              </div>

              <p className="pt-1 text-[11px] font-extrabold text-slate-500">🏪 فروشگاه</p>
              <div className="flex flex-wrap gap-1.5">
                {shopOptions.map((category) => {
                  const selected = selectedTags.some((tag) => tag.type === "shopCategory" && tag.code === category.code);
                  return (
                    <button
                      key={category.code}
                      type="button"
                      onClick={() => toggleTag("shopCategory", category.code)}
                      aria-pressed={selected}
                      className={cn(
                        "min-h-[36px] rounded-full border px-3 text-[11.5px] font-extrabold transition-colors",
                        selected
                          ? "border-brand-teal bg-brand-teal text-white"
                          : "border-slate-200 bg-white text-slate-600 hover:border-brand-teal/40",
                      )}
                    >
                      {category.icon} {category.title}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* بودجه */}
            <div>
              <label htmlFor="post-budget" className="mb-1.5 block text-[13px] font-bold text-brand-navy">
                بودجه (تومان)
                {requireBudget ? <span className="mr-1 text-rose-500">*</span> : (
                  <span className="mr-1 text-[10px] font-normal text-slate-400">(اختیاری — خالی = توافقی)</span>
                )}
              </label>
              <input
                id="post-budget"
                type="text"
                inputMode="numeric"
                value={budgetInput}
                onChange={(event) => handleBudgetChange(event.target.value)}
                placeholder="مثلاً ۵٬۰۰۰٬۰۰۰"
                className="min-h-[48px] w-full rounded-xl border border-slate-200 px-3.5 text-[13px] font-bold text-brand-navy outline-none focus:border-brand-teal"
              />
            </div>

            {/* شهر و محله */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="post-city" className="mb-1.5 block text-[13px] font-bold text-brand-navy">
                  شهر <span className="text-rose-500">*</span>
                </label>
                <select
                  id="post-city"
                  value={city}
                  onChange={(event) => setCity(event.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-slate-200 bg-white px-3 text-[12.5px] font-extrabold text-brand-navy outline-none focus:border-brand-teal"
                >
                  {cities.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="post-neighborhood" className="mb-1.5 block text-[13px] font-bold text-brand-navy">
                  محله
                  <span className="mr-1 text-[10px] font-normal text-slate-400">(اختیاری)</span>
                </label>
                <input
                  id="post-neighborhood"
                  type="text"
                  value={neighborhood}
                  onChange={(event) => setNeighborhood(event.target.value.slice(0, 80))}
                  placeholder="مثلاً خیابان امام"
                  className="min-h-[48px] w-full rounded-xl border border-slate-200 px-3.5 text-[12.5px] font-bold text-brand-navy outline-none focus:border-brand-teal"
                />
              </div>
            </div>

            {/* عکس‌ها */}
            <div className="space-y-2">
              <p className="text-[13px] font-bold text-brand-navy">
                عکس‌ها
                <span className="mr-1 text-[10px] font-normal text-slate-400">
                  (حداکثر {toPersianDigits(String(maxPhotos))} عکس — خودکار زیر ۲۰۰KB فشرده می‌شود)
                </span>
              </p>
              <div className="flex flex-wrap gap-2">
                {photos.map((photo, index) => (
                  <div key={index} className="relative">
                    <img src={photo} alt={`عکس ${toPersianDigits(String(index + 1))} آگهی`} className="size-20 rounded-xl border border-slate-200 object-cover" />
                    <span className="absolute -bottom-1 -left-1 rounded-full bg-white px-1.5 py-0.5 text-[9px] font-extrabold text-slate-500 shadow-sm">
                      {toPersianDigits(String(dataUrlSizeKb(photo)))}KB
                    </span>
                    <button
                      type="button"
                      onClick={() => setPhotos((current) => current.filter((_, photoIndex) => photoIndex !== index))}
                      aria-label={`حذف عکس ${toPersianDigits(String(index + 1))}`}
                      className="absolute -top-1.5 -right-1.5 flex size-6 items-center justify-center rounded-full bg-rose-500 text-white shadow-sm"
                    >
                      <Trash2 className="size-3" aria-hidden="true" />
                    </button>
                  </div>
                ))}
                {photos.length < maxPhotos ? (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={compressing}
                    className="flex size-20 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 text-slate-400 transition-colors hover:border-brand-teal/50 hover:text-brand-teal disabled:opacity-60"
                  >
                    {compressing ? (
                      <Loader2 className="size-5 animate-spin" aria-hidden="true" />
                    ) : (
                      <>
                        <Plus className="size-5" aria-hidden="true" />
                        <span className="text-[10px] font-extrabold">افزودن عکس</span>
                      </>
                    )}
                  </button>
                ) : null}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(event) => void handlePhotoFiles(event.target.files)}
              />
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleSave()}
                className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-l from-brand-teal to-brand-teal-dark text-[13px] font-extrabold text-white shadow-sm"
              >
                پیش‌نمایش و ثبت
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[48px] rounded-xl border border-slate-200 bg-white px-4 text-[12.5px] font-extrabold text-slate-600"
              >
                انصراف
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** قالب‌بندی عدد با جداکننده هزارگان — بدون ارقام فارسی در input */
function formatGrouped(value: number): string {
  return value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, "٬");
}
