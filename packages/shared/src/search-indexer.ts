/**
 * ایندکس‌ساز جستجوی FTS5 — بیلد 019 (دستور مالک، بخش ۱.۱ و ۱.۳).
 *
 * دو جدول مجازی SQLite Full-Text Search:
 *   installer_search(installerId UNINDEXED, name, tradeTitles, bio, affiliatedShopName)
 *   shop_search(shopId UNINDEXED, name, categoryTitle, description)
 *
 * قوانین معماری:
 * - Prisma مدل native برای FTS5 ندارد؛ این جدول‌ها فقط با raw SQL ساخته و
 *   به‌روزرسانی می‌شوند ($executeRawUnsafe / $queryRawUnsafe). در
 *   prisma/schema.prisma مدل جدیدی برای آن‌ها تعریف نمی‌شود.
 * - متن‌ها «همیشه» با normalizeForSearch() (packages/shared/src/persian-normalize.ts)
 *   نرمال می‌شوند — هم هنگام درج و هم روی کوئری کاربر؛ در غیر این صورت تطابق
 *   FTS5 بین «ی» عربی و فارسی یا ارقام فارسی/انگلیسی می‌شکند.
 * - هیچ ترتیبی از Trigger SQL روی جدول‌های Prisma استفاده نمی‌شود؛ چون
 *   tradeTitles و categoryTitle به نگاشت کلید→برچسب رجیستری‌های مشترک
 *   (TRADES_REGISTRY / SHOP_CATEGORIES_REGISTRY) نیاز دارند که در SQL قابل
 *   بیان نیست. به‌جای آن refreshSearchRowForUser در endpointهای تغییر پروفایل
 *   صدا زده می‌شود و rebuildSearchIndexes از پنل ادمین و راه‌اندازی سرور اجرا
 *   می‌شود (دستور مالک، بخش ۱.۳ — گزینه دوم).
 *
 * این ماژول وابستگی به کلاینت Prisma «نوع‌دار» ندارد؛ هر executor که دو متد
 * $executeRawUnsafe و $queryRawUnsafe داشته باشد کافی است (کلاینت Prisma وب
 * همین امضا را دارد).
 */

import { normalizeForSearch, truncateForSearchIndex } from "./persian-normalize";
import { getTradeLabel, TRADES_REGISTRY } from "./trades";
import { getShopCategoryLabel } from "./shop-categories";
import { buildCustomerPostSearchRow, type CustomerPostSearchRow } from "./customer-posts";

/** executor حداقلی — کلاینت Prisma وب دقیقاً همین امضاها را دارد */
export interface RawSqlExecutor {
  $executeRawUnsafe(query: string, ...values: unknown[]): Promise<number>;
  $queryRawUnsafe<T = unknown>(query: string, ...values: unknown[]): Promise<T[]>;
}

/* ─────────── تعریف جدول‌های مجازی (DDL) ─────────── */

/** هر دستور باید تک-statement باشد تا با $executeRawUnsafe اجرا شود */
export const FTS_DDL_STATEMENTS: readonly string[] = [
  `CREATE VIRTUAL TABLE IF NOT EXISTS installer_search USING fts5(
    installerId UNINDEXED,
    name,
    tradeTitles,
    bio,
    affiliatedShopName,
    tokenize = 'unicode61 remove_diacritics 2'
  )`,
  `CREATE VIRTUAL TABLE IF NOT EXISTS shop_search USING fts5(
    shopId UNINDEXED,
    name,
    categoryTitle,
    description,
    tokenize = 'unicode61 remove_diacritics 2'
  )`,
  // ── بیلد 020 — ایندکس آگهی‌های مشتری ──
  `CREATE VIRTUAL TABLE IF NOT EXISTS customer_post_search USING fts5(
    postId UNINDEXED,
    title,
    description,
    tagsTitles,
    tokenize = 'unicode61 remove_diacritics 2'
  )`,
  // ── بیلد 022 — ایندکس محصولات فروشگاه‌ها (بازار باسلامی) ──
  `CREATE VIRTUAL TABLE IF NOT EXISTS product_search USING fts5(
    productId UNINDEXED,
    title,
    description,
    tagsTitles,
    tokenize = 'unicode61 remove_diacritics 2'
  )`,
];

/* ─────────── سازندگان ردیف نرمال‌شده ─────────── */

export interface InstallerSearchRow {
  installerId: string;
  name: string;
  tradeTitles: string;
  bio: string;
  affiliatedShopName: string;
}

export interface ShopSearchRow {
  shopId: string;
  name: string;
  categoryTitle: string;
  description: string;
}

export type { CustomerPostSearchRow };

/** خوانش امن JSON آرایه کلیدهای شغل فرعی — ورودی DB ممکن است خراب باشد */
function safeParseTrades(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => String(item)).filter(Boolean);
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw || raw === "[]" || raw === "null") return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.map((item) => String(item)).filter(Boolean) : [];
  } catch {
    return [];
  }
}

/** ترکیب برچسب شغل اصلی + شغل‌های فرعی از رجیستری مشترک — نرمال‌شده برای FTS */
export function composeInstallerTradeTitles(mainTrade: string | null, secondaryTrades: unknown): string {
  const labels: string[] = [];
  if (mainTrade) labels.push(getTradeLabel(mainTrade));
  for (const key of safeParseTrades(secondaryTrades)) {
    const label = getTradeLabel(key);
    if (label && !labels.includes(label)) labels.push(label);
  }
  return normalizeForSearch(labels.join(" "));
}

export function buildInstallerSearchRow(input: {
  id: string;
  fullName: string;
  mainTrade: string | null;
  secondaryTrades: unknown;
  bio: string | null;
  affiliatedShopName: string | null;
}): InstallerSearchRow {
  return {
    installerId: input.id,
    name: truncateForSearchIndex(input.fullName ?? ""),
    tradeTitles: composeInstallerTradeTitles(input.mainTrade, input.secondaryTrades),
    bio: truncateForSearchIndex(input.bio ?? ""),
    affiliatedShopName: truncateForSearchIndex(input.affiliatedShopName ?? ""),
  };
}

export function buildShopSearchRow(input: {
  id: string;
  shopName: string;
  categoryCode: string | null;
  bio: string | null;
}): ShopSearchRow {
  return {
    shopId: input.id,
    name: truncateForSearchIndex(input.shopName ?? ""),
    categoryTitle: truncateForSearchIndex(input.categoryCode ? getShopCategoryLabel(input.categoryCode) : ""),
    description: truncateForSearchIndex(input.bio ?? ""),
  };
}

/* ─────────── ساخت کوئری MATCH از ورودی کاربر ─────────── */

/** بیشینه توکن‌های مصرفی در هر کوئری — محافظ هزینه FTS */
const MAX_MATCH_TOKENS = 8;

/** توکن‌های نرمال‌شده معنادار از ورودی کاربر (حذف علائم و تک‌حرف‌ها) */
export function extractSearchTokens(rawQuery: string): string[] {
  const normalized = normalizeForSearch(rawQuery);
  return normalized
    .split(" ")
    .map((token) => token.replace(/["*]/g, "").trim())
    .filter((token) => {
      if (token.length === 0) return false;
      // تک‌حرف فارسی/لاتین نویز است؛ ارقام (مثل کد پستی) حفظ می‌شوند
      if (token.length === 1 && !/[0-9]/.test(token)) return false;
      if (/^[^\p{L}\p{N}]+$/u.test(token)) return false;
      return true;
    })
    .slice(0, MAX_MATCH_TOKENS);
}

/**
 * ساخت عبارت MATCH با تطابق پیشوندی — هر توکن «term» * و بین توکن‌ها AND
 * (تطابق سخت: همه واژه‌ها باید باشند). خروجی null یعنی کوئری بی‌معناست.
 */
export function buildStrictMatchQuery(rawQuery: string): string | null {
  const tokens = extractSearchTokens(rawQuery);
  if (tokens.length === 0) return null;
  return tokens.map((token) => `"${token}" *`).join(" AND ");
}

/**
 * ساخت عبارت MATCH با OR — تطابق نرم برای حالت «نتیجه‌ای نیست؛ شاید
 * منظورتان این بود» (bm25 بهترین تطابق‌ها را بالای لیست می‌آورد).
 */
export function buildFuzzyMatchQuery(rawQuery: string): string | null {
  const tokens = extractSearchTokens(rawQuery);
  if (tokens.length === 0) return null;
  return tokens.map((token) => `"${token}" *`).join(" OR ");
}

/**
 * پیشنهاد «شاید منظورتان این بود؟» از نتایج تطابق نرم:
 * واژه‌های کوئری که در متن نتایج برنده ظاهر شده‌اند — حداکثر ۳ واژه.
 * اگر هیچ تقاطعی نبود null برمی‌گردد (پیشنهاد جعلی نمایش داده نمی‌شود).
 */
export function buildEmptyQuerySuggestion(
  rawQuery: string,
  matchedTexts: readonly string[],
  maxWords = 3,
): string | null {
  const tokens = extractSearchTokens(rawQuery).filter((token) => token.length >= 3);
  if (tokens.length === 0 || matchedTexts.length === 0) return null;
  const found: string[] = [];
  for (const token of tokens) {
    if (matchedTexts.some((text) => text.includes(token))) {
      if (!found.includes(token)) found.push(token);
      if (found.length >= maxWords) break;
    }
  }
  return found.length > 0 ? found.join(" ") : null;
}

/* ─────────── بازسازی کامل ایندکس‌ها ─────────── */

export interface RebuildSearchIndexesResult {
  installers: number;
  shops: number;
  /** بیلد 020 — تعداد آگهی‌های OPEN ایندکس‌شده */
  posts: number;
  /** بیلد 022 — تعداد محصولات فعال ایندکس‌شده */
  products: number;
}

/**
 * بازسازی کامل: خالی‌کردن هر دو جدول مجازی و درج دوباره همه پرونده‌های
 * ACTIVE (نصاب و فروشگاه) با نرمال‌سازی مشترک. از پنل ادمین (POST
 * /api/admin/search/rebuild) و در راه‌اندازی سرور صدا زده می‌شود.
 */
export async function rebuildSearchIndexes(executor: RawSqlExecutor): Promise<RebuildSearchIndexesResult> {
  // مطمئن شدن از وجود جدول‌ها (پس از db:push یا حذف فایل دیتابیس)
  await ensureFtsTables(executor);

  await executor.$executeRawUnsafe(`DELETE FROM installer_search`);
  await executor.$executeRawUnsafe(`DELETE FROM shop_search`);
  // بیلد 020 — فقط آگهی‌های OPEN در جستجوی عمومی ظاهر می‌شوند
  await executor.$executeRawUnsafe(`DELETE FROM customer_post_search`);
  // بیلد 022 — فقط محصولات فعال فروشگاه‌های ACTIVE ایندکس می‌شوند
  await executor.$executeRawUnsafe(`DELETE FROM product_search`);

  const installerRows = await executor.$queryRawUnsafe<{
    id: string;
    fullName: string;
    mainTrade: string | null;
    secondaryTrades: string | null;
    bio: string | null;
    affiliatedShopName: string | null;
  }>(
    `SELECT ip."id" AS id, ip."fullName" AS fullName, ip."mainTrade" AS mainTrade,
            ip."secondaryTrades" AS secondaryTrades, ip."bio" AS bio,
            ip."affiliatedShopName" AS affiliatedShopName
     FROM "InstallerProfile" ip INNER JOIN "User" u ON u."id" = ip."userId"
     WHERE u."role" = 'installer' AND ip."status" = 'ACTIVE'`,
  );

  let installerCount = 0;
  for (const row of installerRows) {
    const searchRow = buildInstallerSearchRow(row);
    await executor.$executeRawUnsafe(
      `INSERT INTO installer_search (installerId, name, tradeTitles, bio, affiliatedShopName)
       VALUES (?, ?, ?, ?, ?)`,
      searchRow.installerId,
      searchRow.name,
      searchRow.tradeTitles,
      searchRow.bio,
      searchRow.affiliatedShopName,
    );
    installerCount += 1;
  }

  const shopRows = await executor.$queryRawUnsafe<{
    id: string;
    shopName: string;
    categoryCode: string | null;
    bio: string | null;
  }>(
    `SELECT sp."id" AS id, sp."shopName" AS shopName, sp."categoryCode" AS categoryCode, sp."bio" AS bio
     FROM "ShopProfile" sp INNER JOIN "User" u ON u."id" = sp."userId"
     WHERE u."role" = 'shop' AND sp."status" = 'ACTIVE'`,
  );

  let shopCount = 0;
  for (const row of shopRows) {
    const searchRow = buildShopSearchRow(row);
    await executor.$executeRawUnsafe(
      `INSERT INTO shop_search (shopId, name, categoryTitle, description)
       VALUES (?, ?, ?, ?)`,
      searchRow.shopId,
      searchRow.name,
      searchRow.categoryTitle,
      searchRow.description,
    );
    shopCount += 1;
  }

  // ── بیلد 020 — آگهی‌های مشتری (فقط OPEN) ──
  const postRows = await executor.$queryRawUnsafe<{
    id: string;
    title: string;
    description: string;
    tags: string;
  }>(
    `SELECT cp."id" AS id, cp."title" AS title, cp."description" AS description, cp."tags" AS tags
     FROM "CustomerPost" cp WHERE cp."status" = 'OPEN'`,
  );

  let postCount = 0;
  for (const row of postRows) {
    const searchRow = buildCustomerPostSearchRow(row);
    await executor.$executeRawUnsafe(
      `INSERT INTO customer_post_search (postId, title, description, tagsTitles)
       VALUES (?, ?, ?, ?)`,
      searchRow.postId,
      searchRow.title,
      searchRow.description,
      searchRow.tagsTitles,
    );
    postCount += 1;
  }

  // ── بیلد 022 — محصولات فعال فروشگاه‌های ACTIVE ──
  const productRows = await executor.$queryRawUnsafe<{
    id: string;
    title: string;
    description: string;
    tags: string;
  }>(
    `SELECT p."id" AS id, p."title" AS title, p."description" AS description, p."tags" AS tags
     FROM "Product" p INNER JOIN "User" u ON u."id" = p."shopId"
     INNER JOIN "ShopProfile" sp ON sp."userId" = u."id"
     WHERE p."isActive" = true AND p."deletedAt" IS NULL AND u."deletedAt" IS NULL
       AND u."role" = 'shop' AND sp."status" = 'ACTIVE'`,
  );

  let productCount = 0;
  for (const row of productRows) {
    const searchRow = buildProductSearchRow(row);
    await executor.$executeRawUnsafe(
      `INSERT INTO product_search (productId, title, description, tagsTitles)
       VALUES (?, ?, ?, ?)`,
      searchRow.productId,
      searchRow.title,
      searchRow.description,
      searchRow.tagsTitles,
    );
    productCount += 1;
  }

  return { installers: installerCount, shops: shopCount, posts: postCount, products: productCount };
}

/* ─────────── تازه‌سازی تک‌ردیف آگهی — بیلد 020 ─────────── */

/**
 * همگام‌سازی ردیف FTS یک آگهی پس از CREATE/UPDATE/DELETE یا تغییر status.
 * status غیر OPEN → ردیف از ایندکس حذف می‌شود (آگهی بسته از جستجو بیرون می‌افتد).
 */
export async function refreshCustomerPostRow(
  executor: RawSqlExecutor,
  postId: string,
): Promise<void> {
  await ensureFtsTables(executor);

  await executor.$executeRawUnsafe(`DELETE FROM customer_post_search WHERE postId = ?`, postId);

  const rows = await executor.$queryRawUnsafe<{
    id: string;
    title: string;
    description: string;
    tags: string;
    status: string;
  }>(
    `SELECT cp."id" AS id, cp."title" AS title, cp."description" AS description,
            cp."tags" AS tags, cp."status" AS status
     FROM "CustomerPost" cp WHERE cp."id" = ? LIMIT 1`,
    postId,
  );

  if (rows.length === 0) return;
  const post = rows[0];
  if (post.status !== "OPEN") return;

  const searchRow = buildCustomerPostSearchRow(post);
  await executor.$executeRawUnsafe(
    `INSERT INTO customer_post_search (postId, title, description, tagsTitles)
     VALUES (?, ?, ?, ?)`,
    searchRow.postId,
    searchRow.title,
    searchRow.description,
    searchRow.tagsTitles,
  );
}

/* ─────────── ردیف محصولات — بیلد 022 ─────────── */

export interface ProductSearchRow {
  productId: string;
  title: string;
  description: string;
  tagsTitles: string;
}

/** ساخت ردیف نرمال‌شده FTS محصول — عنوان + توضیح + تگ‌ها */
export function buildProductSearchRow(input: {
  id: string;
  title: string;
  description: string;
  tags: string;
}): ProductSearchRow {
  return {
    productId: input.id,
    title: truncateForSearchIndex(input.title ?? ""),
    description: truncateForSearchIndex(input.description ?? ""),
    tagsTitles: normalizeForSearch(
      safeParseTrades(input.tags).join(" "),
    ),
  };
}

/**
 * همگام‌سازی ردیف FTS یک محصول پس از CREATE/UPDATE/DELETE-soft یا toggle.
 * شرط ورود به ایندکس: isActive=true و deletedAt=null و فروشگاه status=ACTIVE.
 */
export async function refreshProductRow(
  executor: RawSqlExecutor,
  productId: string,
): Promise<void> {
  await ensureFtsTables(executor);

  await executor.$executeRawUnsafe(`DELETE FROM product_search WHERE productId = ?`, productId);

  const rows = await executor.$queryRawUnsafe<{
    id: string;
    title: string;
    description: string;
    tags: string;
    isActive: boolean;
    deletedAt: string | null;
    shopStatus: string;
  }>(
    `SELECT p."id" AS id, p."title" AS title, p."description" AS description,
            p."tags" AS tags, p."isActive" AS isActive, p."deletedAt" AS deletedAt,
            sp."status" AS shopStatus
     FROM "Product" p INNER JOIN "User" u ON u."id" = p."shopId"
     INNER JOIN "ShopProfile" sp ON sp."userId" = u."id"
     WHERE p."id" = ? LIMIT 1`,
    productId,
  );

  if (rows.length === 0) return;
  const product = rows[0];
  if (!product.isActive || product.deletedAt || product.shopStatus !== "ACTIVE") return;

  const searchRow = buildProductSearchRow(product);
  await executor.$executeRawUnsafe(
    `INSERT INTO product_search (productId, title, description, tagsTitles)
     VALUES (?, ?, ?, ?)`,
    searchRow.productId,
    searchRow.title,
    searchRow.description,
    searchRow.tagsTitles,
  );
}

/** حذف ردیف FTS محصول — همگام با حذف واقعی/نرم */
export async function deleteProductRow(executor: RawSqlExecutor, productId: string): Promise<void> {
  await ensureFtsTables(executor);
  await executor.$executeRawUnsafe(`DELETE FROM product_search WHERE productId = ?`, productId);
}

/** ساخت جدول‌های مجازی اگر نیستند — امن برای اجرای مکرر (IF NOT EXISTS) */
export async function ensureFtsTables(executor: RawSqlExecutor): Promise<void> {
  for (const statement of FTS_DDL_STATEMENTS) {
    await executor.$executeRawUnsafe(statement);
  }
}

/* ─────────── تازه‌سازی تک‌ردیف ─────────── */

export type RefreshSearchRowOutcome = "installer" | "shop" | "none";

/**
 * تازه‌سازی ردیف FTS یک کاربر (نصاب یا فروشگاه) — پس از هر تغییر پروفایل
 * در endpointهای PATCH /api/installer/me، PATCH /api/shop/me و ثبت‌نام صدا
 * زده می‌شود تا ایندکس همیشه با DB هم‌گام باشد.
 * اگر کاربر پرونده ACTIVE نداشت، ردیف FTS حذف می‌شود (خروج از جستجو).
 */
export async function refreshSearchRowForUser(executor: RawSqlExecutor, userId: string): Promise<RefreshSearchRowOutcome> {
  await ensureFtsTables(executor);

  const installer = await executor.$queryRawUnsafe<{
    id: string;
    status: string;
    fullName: string;
    mainTrade: string | null;
    secondaryTrades: string | null;
    bio: string | null;
    affiliatedShopName: string | null;
  }>(
    `SELECT ip."id" AS id, ip."status" AS status, ip."fullName" AS fullName,
            ip."mainTrade" AS mainTrade, ip."secondaryTrades" AS secondaryTrades,
            ip."bio" AS bio, ip."affiliatedShopName" AS affiliatedShopName
     FROM "InstallerProfile" ip WHERE ip."userId" = ? LIMIT 1`,
    userId,
  );

  if (installer.length > 0) {
    const profile = installer[0];
    await executor.$executeRawUnsafe(`DELETE FROM installer_search WHERE installerId = ?`, profile.id);
    if (profile.status === "ACTIVE") {
      const searchRow = buildInstallerSearchRow(profile);
      await executor.$executeRawUnsafe(
        `INSERT INTO installer_search (installerId, name, tradeTitles, bio, affiliatedShopName)
         VALUES (?, ?, ?, ?, ?)`,
        searchRow.installerId,
        searchRow.name,
        searchRow.tradeTitles,
        searchRow.bio,
        searchRow.affiliatedShopName,
      );
      return "installer";
    }
    return "none";
  }

  const shop = await executor.$queryRawUnsafe<{
    id: string;
    status: string;
    shopName: string;
    categoryCode: string | null;
    bio: string | null;
  }>(
    `SELECT sp."id" AS id, sp."status" AS status, sp."shopName" AS shopName,
            sp."categoryCode" AS categoryCode, sp."bio" AS bio
     FROM "ShopProfile" sp WHERE sp."userId" = ? LIMIT 1`,
    userId,
  );

  if (shop.length > 0) {
    const profile = shop[0];
    await executor.$executeRawUnsafe(`DELETE FROM shop_search WHERE shopId = ?`, profile.id);
    if (profile.status === "ACTIVE") {
      const searchRow = buildShopSearchRow(profile);
      await executor.$executeRawUnsafe(
        `INSERT INTO shop_search (shopId, name, categoryTitle, description)
         VALUES (?, ?, ?, ?)`,
        searchRow.shopId,
        searchRow.name,
        searchRow.categoryTitle,
        searchRow.description,
      );
      return "shop";
    }
  }

  return "none";
}

/* ─────────── ابزار کمکی گزارش رجیستری‌ها برای پنل ادمین ─────────── */

/** شمار شغل‌های فعال رجیستری مشترک — برای نمایش «۵ شغل فعال» در ادمین */
export function countAvailableTrades(): number {
  return TRADES_REGISTRY.filter((trade) => trade.available).length;
}
