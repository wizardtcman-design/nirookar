"use client";

import { Loader2, Trash2, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/hooks/use-auth";
import { navigateToView } from "@/lib/navigation";
import { authRepository } from "@/services";

/**
 * کارت «حذف حساب من و ثبت‌نام مجدد» — بیلد 011 (دستور مالک).
 *
 * قانون مالک: «کاری کن بتونم هر بار اطلاعاتم رو پاک کنم و دوباره ثبتنام کنم» —
 * کاربر لاگین‌شده می‌تواند از پنل شخصی خود، حسابش را کامل حذف کند (پروفایل،
 * منتخب‌ها، کیف پول و نشست‌ها با Cascade) و بلافاصله با همان شماره موبایل و
 * کد ملی دوباره ثبت‌نام کند. مخصوص تست مکرر نسخه‌های جدید پیش از انتشار نهایی.
 *
 * امنیت: فقط حسابِ خود کاربر حذف می‌شود؛ عملیات با تأیید دو مرحله‌ای و ثبت
 * رویداد در Audit Log انجام می‌شود.
 */
export function AccountResetCard() {
  const { setUser } = useAuth();
  const [deleting, setDeleting] = useState(false);

  async function handleDelete() {
    setDeleting(true);
    try {
      await authRepository.deleteOwnAccount();
      setUser(null);
      toast.success("حساب شما کامل حذف شد — حالا می‌توانید دوباره ثبت‌نام کنید");
      navigateToView("home");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در حذف حساب");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="rounded-3xl border border-rose-200/80 bg-rose-50/60 p-5 shadow-sm">
      <div className="flex items-center gap-2">
        <TriangleAlert className="size-4 text-rose-500" aria-hidden="true" />
        <h2 className="text-[14px] font-black text-rose-900">پاک کردن حساب من (محیط آزمایشی)</h2>
      </div>
      <p className="mt-2 text-[12px] leading-6 text-rose-800/80">
        همه اطلاعات این حساب (پروفایل، منتخب‌ها و کیف پول) کامل حذف می‌شود و بلافاصله می‌توانید با همان شماره موبایل و
        کد ملی دوباره ثبت‌نام کنید — مخصوص تست مکرر نسخه‌های جدید.
      </p>

      <AlertDialog>
        <AlertDialogTrigger asChild>
          <button
            type="button"
            disabled={deleting}
            className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-rose-300 bg-white px-4 text-[13px] font-black text-rose-700 transition-colors hover:bg-rose-100 disabled:opacity-60"
          >
            {deleting ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 className="size-4" aria-hidden="true" />
            )}
            {deleting ? "در حال حذف حساب..." : "حذف حساب من و ثبت‌نام مجدد"}
          </button>
        </AlertDialogTrigger>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-right">حذف کامل حساب، مطمئن هستید؟</AlertDialogTitle>
            <AlertDialogDescription className="text-right">
              با تأیید، همه اطلاعات این حساب برای همیشه حذف می‌شود و به صفحه اصلی برمی‌گردید تا دوباره ثبت‌نام کنید. این
              عملیات قابل بازگشت نیست.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row-reverse gap-2">
            <AlertDialogAction
              disabled={deleting}
              onClick={(event) => {
                event.preventDefault();
                void handleDelete();
              }}
              className="bg-rose-600 text-white hover:bg-rose-700"
            >
              {deleting ? "در حال حذف..." : "بله، حذف حساب"}
            </AlertDialogAction>
            <AlertDialogCancel>انصراف</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
