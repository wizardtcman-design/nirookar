"use client";

/**
 * تب پیکربندی کمیسیون حرفه‌ها — بیلد 027 (S6/S9 سند مادر).
 * جدول درصد/ثابت/رایگان به تفکیک حرفه با پیش‌نمایش محاسبه روی مبلغ نمونه؛
 * ذخیره با AuditLog نوع COMMISSION_CONFIG_CHANGED و اثر فقط روی سفارش‌های جدید.
 */

import { Loader2, Save } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { COMMISSION_MODE_FA, COMMISSION_ROUNDING_FA, commissionTradeOptions } from "@shared/commission-core";
import { toPersianDigits } from "@shared/installer-catalog";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

interface CommissionRow {
  tradeKey: string;
  tradeLabel: string;
  providerKind: "SERVICE" | "TRANSPORT";
  percent: number;
  fixed: number;
  isFree: boolean;
  preview: { sample: number; platformShare: number; providerShare: number };
}

interface CommissionData {
  config: {
    mode: string;
    modeLabel: string;
    defaultPercent: number;
    vanetbarPercent: number;
    fixedDefault: number;
    freeTrades: string[];
    minCommission: number;
    maxCommission: number;
    rounding: string;
    chargeOn: string;
  };
  rows: CommissionRow[];
}

const MONEY = (n: number) => n.toLocaleString("fa-IR");

export function CommissionConfigTab({ canManage }: { canManage: boolean }) {
  const [data, setData] = useState<CommissionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  /* مقادیر قابل ویرایش */
  const [mode, setMode] = useState("PERCENT");
  const [defaultPercent, setDefaultPercent] = useState("15");
  const [vanetbarPercent, setVanetbarPercent] = useState("10");
  const [fixedDefault, setFixedDefault] = useState("0");
  const [minCommission, setMinCommission] = useState("0");
  const [maxCommission, setMaxCommission] = useState("10000000");
  const [rounding, setRounding] = useState("NEAREST_1000");
  const [chargeOn, setChargeOn] = useState("RELEASE");
  const [freeTrades, setFreeTrades] = useState<string[]>([]);
  const [percentByTrade, setPercentByTrade] = useState<Record<string, number>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/commission", { credentials: "same-origin" });
      const json = await response.json();
      if (json?.ok) {
        setData(json);
        setMode(json.config.mode);
        setDefaultPercent(String(json.config.defaultPercent));
        setVanetbarPercent(String(json.config.vanetbarPercent));
        setFixedDefault(String(json.config.fixedDefault));
        setMinCommission(String(json.config.minCommission));
        setMaxCommission(String(json.config.maxCommission));
        setRounding(json.config.rounding);
        setChargeOn(json.config.chargeOn);
        setFreeTrades(json.config.freeTrades ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    setSaving(true);
    try {
      const response = await fetch("/api/admin/commission", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          revenueInstaller: {
            mode,
            defaultPercent: Number(defaultPercent) || 0,
            vanetbarPercent: Number(vanetbarPercent) || 0,
            fixedDefault: Number(fixedDefault) || 0,
            minCommission: Number(minCommission) || 0,
            maxCommission: Number(maxCommission) || 0,
            rounding,
            chargeOn,
            freeTrades,
            percentByTrade,
          },
        }),
      });
      const json = await response.json();
      if (json?.ok) toast.success(json.message ?? "ذخیره شد");
      else toast.error(json?.error ?? "ذخیره ناموفق بود");
    } finally {
      setSaving(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="flex justify-center py-10 text-slate-400">
        <Loader2 className="size-6 animate-spin" aria-hidden="true" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="text-[12px] font-bold text-slate-600">
            مدل کمیسیون
            <Select value={mode} onValueChange={setMode} disabled={!canManage}>
              <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(["PERCENT", "FIXED", "SUBSCRIPTION", "FREE"] as const).map((m) => (
                  <SelectItem key={m} value={m}>{COMMISSION_MODE_FA[m]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <label className="text-[12px] font-bold text-slate-600">
            درصد پیش‌فرض نصاب خدمات
            <Input value={defaultPercent} onChange={(e) => setDefaultPercent(e.target.value.replace(/[^\d]/g, ""))} className="mt-1" disabled={!canManage} />
          </label>
          <label className="text-[12px] font-bold text-slate-600">
            درصد وانت بار (حمل)
            <Input value={vanetbarPercent} onChange={(e) => setVanetbarPercent(e.target.value.replace(/[^\d]/g, ""))} className="mt-1" disabled={!canManage} />
          </label>
          {mode === "FIXED" ? (
            <label className="text-[12px] font-bold text-slate-600">
              مبلغ ثابت پیش‌فرض (تومان)
              <Input value={fixedDefault} onChange={(e) => setFixedDefault(e.target.value.replace(/[^\d]/g, ""))} className="mt-1" disabled={!canManage} />
            </label>
          ) : null}
          <label className="text-[12px] font-bold text-slate-600">
            حداقل کمیسیون (تومان)
            <Input value={minCommission} onChange={(e) => setMinCommission(e.target.value.replace(/[^\d]/g, ""))} className="mt-1" disabled={!canManage} />
          </label>
          <label className="text-[12px] font-bold text-slate-600">
            حداکثر کمیسیون (تومان)
            <Input value={maxCommission} onChange={(e) => setMaxCommission(e.target.value.replace(/[^\d]/g, ""))} className="mt-1" disabled={!canManage} />
          </label>
          <label className="text-[12px] font-bold text-slate-600">
            گرد کردن
            <Select value={rounding} onValueChange={setRounding} disabled={!canManage}>
              <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(["NEAREST_1000", "NEAREST_10000", "EXACT"] as const).map((r) => (
                  <SelectItem key={r} value={r}>{COMMISSION_ROUNDING_FA[r]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <label className="text-[12px] font-bold text-slate-600">
            زمان ثبت ردیف کمیسیون در دفتر
            <Select value={chargeOn} onValueChange={setChargeOn} disabled={!canManage}>
              <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="HOLD">هنگام پرداخت امانی (HELD)</SelectItem>
                <SelectItem value="RELEASE">هنگام آزادسازی (RELEASE)</SelectItem>
              </SelectContent>
            </Select>
          </label>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-4 py-3">
          <h3 className="text-[13px] font-extrabold text-brand-navy">درصد به تفکیک حرفه — مقدار خالی = پیش‌فرض</h3>
          <p className="mt-1 text-[11.5px] text-slate-500">حرفه رایگان‌شده هیچ کمیسیونی نمی‌دهد و ledger با مقدار صفر ثبت می‌شود.</p>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>حرفه</TableHead>
              <TableHead>نوع</TableHead>
              <TableHead>درصد اختصاصی</TableHead>
              <TableHead>رایگان</TableHead>
              <TableHead>پیش‌نمایش روی ۱٬۰۰۰٬۰۰۰ تومان</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {commissionTradeOptions().map((trade) => {
              const isFree = freeTrades.includes(trade.key);
              const custom = percentByTrade[trade.key];
              const effectivePercent = custom ?? (trade.kind === "TRANSPORT" ? Number(vanetbarPercent) || 0 : Number(defaultPercent) || 0);
              const previewShare = isFree || mode !== "PERCENT" ? 0 : Math.round((1_000_000 * effectivePercent) / 1000) * 1000;
              return (
                <TableRow key={trade.key}>
                  <TableCell className="font-bold">{trade.label}</TableCell>
                  <TableCell>{trade.kind === "TRANSPORT" ? "وانت بار" : "نصاب خدمات"}</TableCell>
                  <TableCell>
                    <Input
                      value={custom ?? ""}
                      placeholder="پیش‌فرض"
                      onChange={(e) => {
                        const value = e.target.value.replace(/[^\d]/g, "");
                        setPercentByTrade((prev) => {
                          const next = { ...prev };
                          if (value === "") delete next[trade.key];
                          else next[trade.key] = Number(value);
                          return next;
                        });
                      }}
                      className="h-8 w-20"
                      disabled={!canManage || mode !== "PERCENT"}
                    />
                  </TableCell>
                  <TableCell>
                    <input
                      type="checkbox"
                      checked={isFree}
                      onChange={(e) =>
                        setFreeTrades((prev) => (e.target.checked ? [...prev, trade.key] : prev.filter((t) => t !== trade.key)))
                      }
                      disabled={!canManage}
                      aria-label={`حرفه ${trade.label} رایگان`}
                    />
                  </TableCell>
                  <TableCell className={cn(previewShare === 0 ? "text-slate-400" : "font-extrabold text-emerald-700")}>
                    {MONEY(previewShare)} تومان
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {canManage ? (
        <Button type="button" onClick={() => void save()} disabled={saving} className="w-full sm:w-auto">
          <Save className="ml-1 size-4" aria-hidden="true" />
          {saving ? "در حال ذخیره…" : "ذخیره تنظیمات کمیسیون"}
        </Button>
      ) : null}
      <p className="text-[11.5px] text-slate-400">
        تغییرات فقط روی سفارش‌های جدید اعمال می‌شود — snapshot کمیسیون سفارش‌های قبلی در EscrowHold دست‌نخورده می‌ماند.
        نمونه‌های ثبت‌شده تاکنون: {toPersianDigits(data.rows.length)} حرفه فعال.
      </p>
    </div>
  );
}
