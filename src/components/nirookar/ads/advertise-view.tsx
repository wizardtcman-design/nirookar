"use client";

import { useState } from "react";
import { Megaphone, Send } from "lucide-react";
import { toast } from "sonner";

import { AD_PLACEMENT_FA, type AdPlacement } from "@shared/ads-core";
import { SubPageHeader } from "@/components/nirookar/sub-page-header";
import { navigateToView } from "@/lib/navigation";
import { cn } from "@/lib/utils";

/**
 * صفحهٔ عمومی تبلیغات /advertise — بیلد 028 (S4 سند مادر).
 * استعلام تبلیغ‌دهندهٔ بیرونی — بدون ساخت حساب؛ فقط فرم + سقف نرخ از تنظیمات.
 * لینک در فوتر سایت و در Drawer همهٔ نقش‌ها.
 */

const PLACEMENTS: AdPlacement[] = ["HOME_SLIDER", "CATEGORY_TOP", "SEARCH_FEATURED", "PRODUCT_GRID_BOOST"];

export function AdvertiseView() {
  const [businessName, setBusinessName] = useState("");
  const [contactName, setContactName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [placement, setPlacement] = useState<AdPlacement>("HOME_SLIDER");
  const [days, setDays] = useState(7);
  const [budget, setBudget] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  async function handleSubmit() {
    setSubmitting(true);
    try {
      const response = await fetch("/api/advertise", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          businessName,
          contactName,
          phone,
          email: email || undefined,
          placement,
          daysIntended: days,
          budget: budget || undefined,
          message,
        }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string; message?: string };
      if (!response.ok || !data.ok) {
        toast.error(data.error ?? "ارسال استعلام ناموفق بود.");
        return;
      }
      setDone(true);
    } catch {
      toast.error("خطای شبکه در ارسال استعلام.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fade-slide-in space-y-4">
      <SubPageHeader title="تبلیغ در نیروکار" />

      {done ? (
        <div className="rounded-3xl border border-emerald-200 bg-emerald-50 p-6 text-center">
          <Megaphone className="mx-auto size-10 text-emerald-600" aria-hidden="true" />
          <h2 className="mt-2 text-[15px] font-black text-emerald-900">استعلام شما ثبت شد</h2>
          <p className="mt-1 text-[12.5px] font-bold text-emerald-700">کارشناسان ما در اسرع وقت با شما تماس می‌گیرند.</p>
          <button
            type="button"
            onClick={() => navigateToView("home")}
            className="mt-4 min-h-[44px] rounded-xl bg-emerald-600 px-4 text-[13px] font-black text-white"
          >
            بازگشت به خانه
          </button>
        </div>
      ) : (
        <>
          <section className="rounded-3xl bg-gradient-to-bl from-brand-navy to-brand-teal p-5 text-white">
            <h2 className="text-[16px] font-black">کسب‌وکار خود را در صفحهٔ اول دیده کنید</h2>
            <p className="mt-1 text-[12.5px] font-bold text-white/85">
              جایگاه‌های ویژهٔ اسلایدر صفحهٔ اول، صفحهٔ دسته‌بندی و نتایج جستجو — روزانه با قیمت شفاف.
            </p>
          </section>

          <form
            className="space-y-3 rounded-3xl border border-slate-200 bg-white p-4"
            onSubmit={(event) => {
              event.preventDefault();
              void handleSubmit();
            }}
          >
            <label className="block text-[12.5px] font-bold text-slate-700">
              نام کسب‌وکار *
              <input
                type="text"
                required
                value={businessName}
                onChange={(event) => setBusinessName(event.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-[13px] font-bold"
              />
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-[12.5px] font-bold text-slate-700">
                نام رابط *
                <input
                  type="text"
                  required
                  value={contactName}
                  onChange={(event) => setContactName(event.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-[13px] font-bold"
                />
              </label>
              <label className="block text-[12.5px] font-bold text-slate-700">
                شماره تماس *
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder="09xxxxxxxxx"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-[13px] font-bold"
                  dir="ltr"
                />
              </label>
            </div>
            <label className="block text-[12.5px] font-bold text-slate-700">
              ایمیل (اختیاری)
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-[13px] font-bold"
                dir="ltr"
              />
            </label>
            <label className="block text-[12.5px] font-bold text-slate-700">
              جایگاه موردنظر
              <select
                value={placement}
                onChange={(event) => setPlacement(event.target.value as AdPlacement)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-[13px] font-bold"
              >
                {PLACEMENTS.map((item) => (
                  <option key={item} value={item}>
                    {AD_PLACEMENT_FA[item]}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-[12.5px] font-bold text-slate-700">
                تعداد روز
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={days}
                  onChange={(event) => setDays(Math.max(1, Math.round(Number(event.target.value) || 1)))}
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-[13px] font-bold"
                />
              </label>
              <label className="block text-[12.5px] font-bold text-slate-700">
                بودجهٔ پیشنهادی (اختیاری)
                <input
                  type="text"
                  value={budget}
                  onChange={(event) => setBudget(event.target.value)}
                  placeholder="مثلاً ۲ میلیون تومان"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 text-[13px] font-bold"
                />
              </label>
            </div>
            <label className="block text-[12.5px] font-bold text-slate-700">
              توضیحات *
              <textarea
                required
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                rows={4}
                className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-[13px] font-bold"
              />
            </label>
            <button
              type="submit"
              disabled={submitting}
              className={cn(
                "flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-brand-teal text-[14px] font-black text-white",
                submitting && "opacity-60",
              )}
            >
              <Send className="size-4" aria-hidden="true" />
              {submitting ? "در حال ارسال…" : "ارسال استعلام"}
            </button>
            <p className="text-[11px] font-bold text-slate-400">
              سقف استعلام روزانه از تنظیمات مدیریت خوانده می‌شود؛ تبلیغ‌دهندهٔ بیرونی نیازی به حساب کاربری ندارد.
            </p>
          </form>
        </>
      )}
    </div>
  );
}
