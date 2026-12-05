"use client";

import { useEffect, useState } from "react";
import { Loader2, Save, Store } from "lucide-react";
import { toast } from "sonner";

/**
 * کارت ویرایش «توضیح عمومی فروشگاه» (بیو) — بیلد ۰۱۹.
 *
 * بیو در پروفایل عمومی فروشگاه و ستون description ایندکس جستجوی FTS5
 * استفاده می‌شود — مشتریان با جستجوی هوشمند شما را از همین متن پیدا می‌کنند.
 * PATCH /api/shop/bio — حد مجاز ۵۰۰ کاراکتر (از تنظیمات سرور اعمال می‌شود).
 */

const MAX_BIO_LENGTH = 500;

export function ShopBioCard({
  initialBio,
  onChanged,
}: {
  initialBio: string | null;
  onChanged?: () => void;
}) {
  const [bio, setBio] = useState(initialBio ?? "");
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setBio(initialBio ?? "");
    setDirty(false);
  }, [initialBio]);

  async function save() {
    setSaving(true);
    try {
      const response = await fetch("/api/shop/bio", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ bio }),
      });
      const data = (await response.json()) as { ok: boolean; error?: string; bio?: string };
      if (!response.ok || !data.ok) throw new Error(data.error ?? "خطا در ذخیره توضیح فروشگاه");
      setBio(data.bio ?? "");
      setDirty(false);
      toast.success("توضیح فروشگاه ذخیره شد — در جستجوی هوشمند به‌روزرسانی شد");
      onChanged?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در ذخیره توضیح فروشگاه");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm" aria-label="توضیح عمومی فروشگاه">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-[13px] font-black text-brand-navy">
          <Store className="size-4 text-brand-coral" aria-hidden="true" />
          توضیح عمومی فروشگاه
        </h3>
        <span className="text-[10.5px] font-bold text-slate-400">
          {bio.length.toLocaleString("fa-IR")} / {MAX_BIO_LENGTH.toLocaleString("fa-IR")} کاراکتر
        </span>
      </div>
      <textarea
        value={bio}
        onChange={(event) => {
          setBio(event.target.value.slice(0, MAX_BIO_LENGTH));
          setDirty(true);
        }}
        rows={3}
        maxLength={MAX_BIO_LENGTH}
        placeholder="معرفی کوتاه فروشگاه — مثلاً: بزرگ‌ترین انبار مصالح و ابزار دکوراسیون شهر؛ ارسال همان روز..."
        aria-label="توضیح عمومی فروشگاه"
        className="min-h-[88px] w-full resize-none rounded-xl border border-slate-200 bg-slate-50 p-3 text-[12.5px] leading-6 text-brand-navy outline-none focus:border-brand-coral"
      />
      <p className="text-[11px] leading-5 text-slate-500">
        این متن در پروفایل عمومی شما و موتور جستجوی هوشمند نیروکار (بیلد ۰۱۹) نمایش داده می‌شود؛ شماره تماس و آدرس هرگز
        در آن عمومی نمی‌شود — قفل تماس با ثبت سفارش باز می‌شود.
      </p>
      {dirty ? (
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-brand-coral px-4 text-[12.5px] font-black text-white transition-colors hover:opacity-90 disabled:opacity-60"
        >
          {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Save className="size-4" aria-hidden="true" />}
          ذخیره توضیح فروشگاه
        </button>
      ) : null}
    </section>
  );
}
