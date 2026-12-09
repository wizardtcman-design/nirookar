/**
 * packages/shared — کد و داده مشترک وب و موبایل.
 *
 * قواعد اشتراک کد پروژه:
 * - مدل‌های داده و اعتبارسنجی مشترک فقط اینجا تعریف می‌شوند.
 * - ظاهر و تجربه کاربری وب و موبایل مشترک نمی‌شود؛ هر پلتفرم لایه UI خودش را دارد.
 * - قراردادهای Service/Repository آینده برای اتصال Backend نیز در همین پکیج
 *   توسعه می‌یابند تا تغییر Backend نیازمند بازنویسی UI نباشد.
 */
export * from "./roles-core";
export * from "./validation";
export * from "./admin-rbac";
export * from "./feature-matrix";
export * from "./version-core";
export * from "./platform-settings";
export * from "./specialties";
export * from "./installer-catalog";
export * from "./trades";
export * from "./membership";
export * from "./rating";
export * from "./image-compressor";
export * from "./order-core";
export * from "./contact-guard";
export * from "./censor";
export * from "./shop-categories";
export * from "./trade-to-shop-map";
export * from "./persian-normalize";
export * from "./search-indexer";
export * from "./customer-posts";
export * from "./telemetry";
export * from "./broadcast-core";
export * from "./shop-products";
export * from "./discount-engine";
export * from "./wallet-core";
export * from "./inventory-core";
export * from "./complaint-core";
export * from "./report-core";
export * from "./auth-core";
export * from "./sandbox-login";
export * from "./vanetbar-core";
export * from "./commission-core";
export * from "./rent-core";
export * from "./ads-core";
export * from "./push-core";
