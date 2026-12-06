/**
 * رسیدهای اکسپو — بیلد 028 (S8 سند مادر): بررسی پس از ~۱ ساعت با fetch.
 * رسید ناموفق → شمارش خطای توکن (۳ خطای متوالی → isActive=false در server/push).
 */

import type { PushReceiptSummary } from "./types";

const EXPO_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";

interface ExpoReceipt {
  status?: "ok" | "error";
  details?: { error?: string };
  message?: string;
}

interface ExpoReceiptsResponse {
  data?: Record<string, ExpoReceipt>;
  errors?: Array<{ message?: string }>;
}

/**
 * بررسی وضعیت رسیدها — ورودی: نقشهٔ receiptId → token.
 * بدون کتابخانه؛ فقط fetch. خطای شبکه → خروجی خالی (تمیز).
 */
export async function checkExpoReceipts(
  receiptToToken: Record<string, string>,
  accessToken?: string | null,
): Promise<PushReceiptSummary> {
  const receiptIds = Object.keys(receiptToToken).filter(Boolean);
  if (receiptIds.length === 0) {
    return { checked: 0, ok: 0, failed: 0, details: [] };
  }

  const details: PushReceiptSummary["details"] = [];
  let ok = 0;
  let failed = 0;

  for (let offset = 0; offset < receiptIds.length; offset += 100) {
    const batch = receiptIds.slice(offset, offset + 100);
    try {
      const response = await fetch(EXPO_RECEIPTS_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ ids: batch }),
      });
      if (!response.ok) continue;
      const json = (await response.json()) as ExpoReceiptsResponse;
      if (json.errors?.length) continue;
      for (const receiptId of batch) {
        const receipt = json.data?.[receiptId];
        if (!receipt) continue;
        if (receipt.status === "ok") {
          ok += 1;
          details.push({ receiptId, ok: true, token: receiptToToken[receiptId] });
        } else {
          failed += 1;
          details.push({
            receiptId,
            ok: false,
            error: receipt.message ?? receipt.details?.error ?? "خطای رسیده",
            token: receiptToToken[receiptId],
          });
        }
      }
    } catch {
      /* خطای شبکه در بررسی رسید — بدون شکست جریان اصلی */
    }
  }

  return { checked: details.length, ok, failed, details };
}
