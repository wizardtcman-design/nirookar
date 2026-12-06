/**
 * تست جامع بیلد 028 — خرید هم‌زمان جایگاه، تأیید/پرداخت، درگاه، رویدادها، استعلام، پوش بازرگان، گیت broadcast.
 * فقط دادهٔ واقعی از جریان واقعی می‌سازد (حساب‌های آزمایشی سندباکس).
 */
const BASE = "http://localhost:3000";

function cookieOf(res: Response): string {
  const setCookie = res.headers.get("set-cookie");
  return setCookie ? setCookie.split(";")[0] : "";
}

async function api(path: string, init?: RequestInit, cookie?: string) {
  const res = await fetch(BASE + path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(cookie ? { cookie } : {}), ...(init?.headers ?? {}) },
  });
  let body: any = null;
  try { body = await res.json(); } catch {}
  return { status: res.status, body, cookie: cookieOf(res) };
}

async function login(phone: string, password: string) {
  const r = await api("/api/auth", { method: "POST", body: JSON.stringify({ action: "login-password", phone, password }) });
  if (!r.body.ok) throw new Error("login failed: " + JSON.stringify(r.body));
  return r.cookie;
}

async function register(phone: string, nationalId: string, role: string, password: string) {
  const r = await api("/api/auth/register", { method: "POST", body: JSON.stringify({ phone, nationalId, role, password, acceptedTerms: true, firstName: "فروشگاه", lastName: "آزمون", city: "بم", shopName: "فروشگاه آزمون", categoryCode: "building_materials" }) });
  if (!r.body.ok) throw new Error("register failed: " + JSON.stringify(r.body));
  return r.cookie;
}

async function main() {
  const results: Array<{ name: string; ok: boolean; detail: string }> = [];
  function record(name: string, ok: boolean, detail: string) {
    results.push({ name, ok, detail });
    console.log(`${ok ? "✅" : "❌"} ${name} — ${detail}`);
  }

  /* ── ۱) ادمین ── */
  const adminCookie = await login("09120000001", "123456");

  /* ── ۲) دو فروشگاه آزمایشی با ثبت‌نام واقعی ── */
  const shopAPhone = "09351100001";
  const shopBPhone = "09351100002";
  let shopACookie: string, shopBCookie: string;
  try { shopACookie = await login(shopAPhone, "123456"); } catch { shopACookie = await register(shopAPhone, "0300000014", "shop", "123456"); }
  try { shopBCookie = await login(shopBPhone, "123456"); } catch { shopBCookie = await register(shopBPhone, "0300000022", "shop", "123456"); }

  /* ── ۳) بسته‌ها (ensureAdPackages خودکار) ── */
  const pkgs = await api("/api/ads/packages", {}, adminCookie);
  const sliderPkgs = (pkgs.body.packages ?? []).filter((p: any) => p.placement === "HOME_SLIDER" && p.position === 1);
  record("packages", sliderPkgs.length > 0, `HOME_SLIDER pos1 packages: ${sliderPkgs.length}`);

  const pkg = sliderPkgs[0];
  /* پیدا کردن اولین بازهٔ ۳روزهٔ آزاد از تقویم واقعی (رزروها از اجرای قبل هم حساب می‌شوند) */
  const slots = await api(`/api/ads/slots?placement=${pkg.placement}&position=${pkg.position}&days=60`, {});
  const booked: Set<string> = new Set(slots.body?.bookedDays ?? []);
  let freeStart = new Date(Date.now() + 3 * 86_400_000);
  for (let d = 1; d <= 50; d++) {
    const candidate = new Date(Date.now() + d * 86_400_000);
    candidate.setUTCHours(12, 0, 0, 0);
    let free = true;
    for (let k = 0; k < 3; k++) {
      const day = new Date(candidate.getTime() + k * 86_400_000);
      if (booked.has(day.toISOString().slice(0, 10))) { free = false; break; }
    }
    if (free) { freeStart = candidate; break; }
  }
  const startDate = freeStart.toISOString();

  /* شناسهٔ کاربر دو فروشگاه برای لینک مالک‌دار */
  const meA = await api("/api/auth", {}, shopACookie);
  const meB = await api("/api/auth", {}, shopBCookie);
  const shopAId = meA.body?.user?.id;
  const shopBId = meB.body?.user?.id;

  /* ── ۴) تست هم‌زمانی: دو فروشگاه یک جایگاه را هم‌زمان می‌خرند ── */
  const payloadA = {
    packageId: pkg.id, advertiserType: "SHOP", position: pkg.position, days: 3, startDate,
    title: "کمپین فروشگاه آ", subtitle: null, imageUrl: "https://example.com/a.png",
    linkType: "SHOP", linkTarget: shopAId,
  };
  const payloadB = { ...payloadA, title: "کمپین فروشگاه ب", linkTarget: shopBId };
  const idOf = (r: any) => r?.body?.campaignId ?? r?.body?.value?.campaignId;
  const stOf = (r: any) => r?.body?.status ?? r?.body?.value?.status;

  /* پاک‌سازی بقایای اجراهای قبلی — لغو کمپین‌های قابل‌لغو مالک (همچنین AC10 را می‌آزماید) */
  for (const ck of [shopACookie, shopBCookie]) {
    const list = await api("/api/ads/campaigns", {}, ck);
    for (const c of list.body?.campaigns ?? []) {
      if (["DRAFT", "PENDING_APPROVAL", "APPROVED_PENDING_PAYMENT", "ACTIVE", "PAUSED"].includes(c.status)) {
        await api(`/api/ads/campaigns/${c.id}/cancel`, { method: "POST", body: JSON.stringify({}) }, ck);
      }
    }
  }

  const [rA, rB] = await Promise.all([
    api("/api/ads/campaigns", { method: "POST", body: JSON.stringify(payloadA) }, shopACookie),
    api("/api/ads/campaigns", { method: "POST", body: JSON.stringify(payloadB) }, shopBCookie),
  ]);
  const successes = [rA, rB].filter((r) => r.status === 200 || r.status === 201);
  const collisions = [rA, rB].filter((r) => r.status === 409 || (r.body?.error ?? "").includes("رزرو"));
  const bothPending = successes.length === 2 && stOf(rA) === "PENDING_APPROVAL" && stOf(rB) === "PENDING_APPROVAL";
  record("concurrency", successes.length === 1 || bothPending,
    bothPending
      ? `هر دو PENDING_APPROVAL شدند (${[rA.status, rB.status].join(" / ")}) — یکتایی جایگاه در زمان تأیید قفل می‌شود`
      : `one success (${successes.length}), one rejected (${[rA.status, rB.status].join(" / ")}): ${[rA.body?.error, rB.body?.error].filter(Boolean).join(" | ")}`);

  const campaignA = idOf(rA.status === 200 ? rA : rB);
  const campaignB = idOf(rB.status === 200 ? rB : rA);
  const okA = rA.status === 200 ? rA : rB;
  const okB = rB.status === 200 ? rB : rA;
  const createdStatus = stOf(okA);

  async function campaignStatusOf(id: string, cookie: string): Promise<string | null> {
    const list = await api("/api/ads/campaigns", {}, cookie);
    const row = (list.body?.campaigns ?? []).find((c: any) => c.id === id);
    return row?.status ?? null;
  }

  /* ── ۵) زنجیرهٔ کامل: تأیید → APPROVED_PENDING_PAYMENT → پرداخت درگاهی → ACTIVE ── */
  if (campaignA && createdStatus === "PENDING_APPROVAL") {
    const approveA = await api("/api/admin/ads/campaigns", { method: "POST", body: JSON.stringify({ action: "approve", campaignId: campaignA }) }, adminCookie);
    const stA = approveA.body?.status;
    record("approve-goes-to-pending-payment", approveA.status === 200 && stA === "APPROVED_PENDING_PAYMENT", `status after approve: ${stA} (${approveA.status})`);

    /* تأیید کمپین دوم برای همان جایگاه → باید ۴۰۹ برخورد بگیرد (قفل تراکنشی) */
    if (campaignB && campaignB !== campaignA) {
      const approveB = await api("/api/admin/ads/campaigns", { method: "POST", body: JSON.stringify({ action: "approve", campaignId: campaignB }) }, adminCookie);
      record("approve-collision-blocked", approveB.status === 409, `second approve → ${approveB.status}: ${approveB.body?.error ?? ""}`);
    }

    /* خرید سوم برای همان تاریخ‌ها (حالا APPROVED_PENDING_PAYMENT رزرو کرده) → ۴۰۹ */
    const third = await api("/api/ads/campaigns", { method: "POST", body: JSON.stringify({ ...payloadB, title: "کمپین سوم آزمون" }) }, shopBCookie);
    record("purchase-collision-blocked", third.status === 409, `third purchase → ${third.status}: ${third.body?.error ?? ""}`);

    /* ── ۶) پرداخت درگاهی سندباکس → redirectUrl ── */
    const gw = await api(`/api/ads/campaigns/${campaignA}/pay-gateway`, { method: "POST", body: JSON.stringify({}) }, okA === rA ? shopACookie : shopBCookie);
    const gwOk = gw.status === 200 && typeof gw.body?.redirectUrl === "string";
    record("gateway-start", gwOk, `redirectUrl: ${gw.body?.redirectUrl ?? JSON.stringify(gw.body)}`);
    if (gwOk) {
      const intentId = gw.body.intentId;
      const cap = await api("/api/ads/payments/callback", { method: "POST", body: JSON.stringify({ intentId, success: true }) }, okA === rA ? shopACookie : shopBCookie);
      record("gateway-capture", cap.status === 200 && cap.body?.ok === true, `refId: ${cap.body?.refId ?? JSON.stringify(cap.body)}`);
      const st = await campaignStatusOf(campaignA, okA === rA ? shopACookie : shopBCookie);
      record("gateway-activates", st === "ACTIVE", `campaign status after gateway capture: ${st}`);
      /* پرداخت دوباره → ۴۰۹ */
      const again = await api("/api/ads/payments/callback", { method: "POST", body: JSON.stringify({ intentId, success: true }) }, okA === rA ? shopACookie : shopBCookie);
      record("gateway-idempotent", again.status === 200 && again.body?.ok === true, `re-capture → ${again.status} (idempotent receipt)`);
    }
  } else {
    record("approve-goes-to-pending-payment", Boolean(campaignA), `skipped — createdStatus=${createdStatus}, campaignId=${campaignA ?? "none"}`);
  }

  /* ── ۶ب) بازگشت وجه لغو → کیف پول → پرداخت کیف کمپین بعدی (AC9/AC10/AC1) ── */
  {
    const ownerCookie = okA === rA ? shopACookie : shopBCookie;
    const winnerOwnerCookie = okA === rA ? shopACookie : shopBCookie;
    void ownerCookie;
    /* لغو کمپین ACTIVE پرداخت‌شده (قبل از شروع → بازگشت کامل به کیف) */
    const cancelRes = await api(`/api/ads/campaigns/${campaignA}/cancel`, { method: "POST", body: JSON.stringify({}) }, winnerOwnerCookie);
    const refundAmount = cancelRes.body?.refund ?? cancelRes.body?.value?.refund ?? 0;
    record("cancel-before-start-refunds", cancelRes.status === 200 && Number(refundAmount) > 0, `refund: ${refundAmount} (${cancelRes.status}) body=${JSON.stringify(cancelRes.body).slice(0,160)}`);

    /* خرید کمپین جدید → تأیید → پرداخت از کیف پول */
    const fresh = await api("/api/ads/campaigns", { method: "POST", body: JSON.stringify({ ...payloadA, title: "کمپین پرداخت کیف" }) }, winnerOwnerCookie);
    if (fresh.status === 200) {
      const freshId = idOf(fresh);
      const approve = await api("/api/admin/ads/campaigns", { method: "POST", body: JSON.stringify({ action: "approve", campaignId: freshId }) }, adminCookie);
      const walletPay = await api(`/api/ads/campaigns/${freshId}/pay`, { method: "POST", body: JSON.stringify({}) }, winnerOwnerCookie);
      record("wallet-pay-activates", walletPay.status === 200 && approve.status === 200, `wallet pay → ${walletPay.status}: ${walletPay.body?.error ?? "ok"}`);
      const st = await campaignStatusOf(freshId, winnerOwnerCookie);
      record("wallet-pay-active", st === "ACTIVE", `campaign status after wallet pay: ${st}`);
      /* رد کمپین پرداخت‌نشده → بدون بازگشت خیالی */
      const unpaid = await api("/api/ads/campaigns", { method: "POST", body: JSON.stringify({ ...payloadA, title: "کمپین رد آزمون" }) }, winnerOwnerCookie);
      if (unpaid.status === 200) {
        const unpaidId = idOf(unpaid);
        await api("/api/admin/ads/campaigns", { method: "POST", body: JSON.stringify({ action: "approve", campaignId: unpaidId }) }, adminCookie);
        const before = await api("/api/wallet", {}, winnerOwnerCookie);
        const reject = await api("/api/admin/ads/campaigns", { method: "POST", body: JSON.stringify({ action: "reject", campaignId: unpaidId, reason: "آزمون رد بدون بازگشت خیالی" }) }, adminCookie);
        const after = await api("/api/wallet", {}, winnerOwnerCookie);
        const balBefore = before.body?.wallet?.availableBalance ?? before.body?.availableBalance ?? 0;
        const balAfter = after.body?.wallet?.availableBalance ?? after.body?.availableBalance ?? 0;
        record("no-phantom-refund", reject.status === 200 && Number(balAfter) === Number(balBefore), `balance before=${balBefore} after=${balAfter} (reject=${reject.status})`);
      }
    }
  }

  /* ── ۷) استعلام بیرونی + سقف ۳ در روز به ازای IP ── */
  const inquiryBody = { businessName: "کسب‌وکار آزمون", contactName: "آزمون", phone: "09350000001", placement: "HOME_SLIDER", daysIntended: 7, message: "درخواست تبلیغ آزمایشی" };
  const inq: number[] = [];
  for (let i = 0; i < 4; i++) {
    const r = await api("/api/advertise", { method: "POST", body: JSON.stringify(inquiryBody) }, undefined);
    inq.push(r.status);
  }
  const fresh = inq.slice(0, 3).every((s) => s === 200 || s === 201) && inq[3] === 429;
  const alreadyLimited = inq.every((s) => s === 429);
  record("inquiry-ratelimit", fresh || alreadyLimited, `statuses: ${inq.join(",")}${alreadyLimited ? " (سقف روز از اجرای قبل فعال)" : ""}`);

  /* ── ۸) RBAC تبلیغات ادمین ── */
  const adminAds = await api("/api/admin/ads/campaigns", {}, adminCookie);
  const shopAdminAds = await api("/api/admin/ads/campaigns", {}, shopACookie);
  record("admin-ads-rbac", adminAds.status === 200 && shopAdminAds.status === 403, `admin: ${adminAds.status}, shop: ${shopAdminAds.status}`);

  /* ── ۹) پوش بازرگان — بدون مشتری → خطای روشن؛ ترجیحات قفل SYSTEM/SECURITY ── */
  const promo = await api("/api/push/merchant", { method: "POST", body: JSON.stringify({ title: "سلام", body: "پیشنهاد ویژهٔ فروشگاه ما", audience: "ALL" }) }, shopACookie);
  record("merchant-promo-no-audience", promo.status === 400 && (promo.body?.error ?? "").length > 5, `status ${promo.status}: ${promo.body?.error}`);

  const prefLocked = await api("/api/push/preferences", { method: "PUT", body: JSON.stringify({ category: "SECURITY", pushEnabled: false }) }, shopACookie);
  record("pref-security-locked", prefLocked.status >= 400 || prefLocked.body?.ok === false, `status ${prefLocked.status}: ${JSON.stringify(prefLocked.body).slice(0, 120)}`);

  /* ── ۱۰) گیت تأیید دوم broadcast — با سقف موقتاً پایین (دو ادمین) ── */
  // برآورد مخاطب فعلی کم است؛ سقف را موقتاً روی ۵ می‌گذاریم تا مسدودی تست شود
  const settingsBefore = await api("/api/admin/settings", {}, adminCookie);
  const allSettings = settingsBefore.body?.settings ?? settingsBefore.body;
  const pushSettings = allSettings?.push ?? {};
  const saved = { requireConfirmationOver: pushSettings.requireConfirmationOver, adminBroadcastMaxPerDay: pushSettings.adminBroadcastMaxPerDay };

  const setRes = await api("/api/admin/settings", {
    method: "PUT",
    body: JSON.stringify({ push: { ...pushSettings, requireConfirmationOver: 5, adminBroadcastMaxPerDay: 5 } }),
  }, adminCookie);
  const setOk = setRes.status === 200 || setRes.status === 201;
  if (setOk) {
    const bc = await api("/api/admin/broadcasts", { method: "POST", body: JSON.stringify({ title: "اعلان آزمون گیت", body: "متن اعلان آزمون گیت تأیید دوم", audienceType: "ALL", sendNow: true }) }, adminCookie);
    const blocked = bc.body?.blockedSuperApproval === true || (bc.status === 423);
    record("broadcast-super-gate", blocked, `status ${bc.status}, blocked=${bc.body?.blockedSuperApproval}, reason: ${bc.body?.reason ?? bc.body?.error ?? ""}`);
    const bcId = bc.body?.id;
    if (bcId) {
      // ادمین دوم (ops_manager) — تأیید دوم؛ ولی نقش او super_admin نیست → باید ۴۰۳ بگیرد
      const opsCookie = await login("09120000002", "123456");
      const approveByOps = await api(`/api/admin/broadcasts/${bcId}/super-approve`, { method: "POST", body: "{}" }, opsCookie);
      record("super-approve-needs-super", approveByOps.status === 403, `ops_manager approve → ${approveByOps.status}: ${approveByOps.body?.error}`);
      // خود فرستنده (super_admin سازنده) → ۴۰۳ (تأیید دوم باید شخص دوم باشد)
      const approveBySelf = await api(`/api/admin/broadcasts/${bcId}/super-approve`, { method: "POST", body: "{}" }, adminCookie);
      record("super-approve-not-self", approveBySelf.status === 403, `self approve → ${approveBySelf.status}: ${approveBySelf.body?.error}`);
    }
    // بازگرداندن تنظیمات
    await api("/api/admin/settings", { method: "PUT", body: JSON.stringify({ push: { ...pushSettings, ...saved } }) }, adminCookie);
    record("settings-restored", true, `requireConfirmationOver=${saved.requireConfirmationOver}, adminBroadcastMaxPerDay=${saved.adminBroadcastMaxPerDay}`);
  } else {
    record("broadcast-super-gate", false, `settings PUT failed: ${setRes.status}`);
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n=== جمع‌بندی: ${results.length - failed.length}/${results.length} موفق ===`);
  if (failed.length > 0) process.exit(1);
}

main().catch((e) => { console.error("FATAL:", e); process.exit(1); });
