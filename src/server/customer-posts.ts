import { db } from "@/lib/db";
import {
  buildPostAgeLabel,
  buildPostExcerpt,
  customerInitialFromName,
  postPhotoCover,
  parseCustomerPostTags,
  getCustomerPostTagLabel,
  parseCustomerPostPhotos,
  type CustomerPostStatus,
  type CustomerPostTag,
} from "@shared/customer-posts";

/**
 * لایه سرور آگهی مشتری — بیلد 020.
 * هسته منطق و اعتبارسنجی در packages/shared/src/customer-posts.ts (مشترک وب/موبایل)؛
 * این ماژول فقط سریال‌سازی کارت‌ها و توابع وابسته به کلاینت Prisma وب است.
 */

/** کارت آگهی برای لیست‌ها، خانه مشتری و نتایج سرچ — بدون هیچ داده تماسی (قانون ضد زد و بند) */
export interface CustomerPostCard {
  id: string;
  title: string;
  excerpt: string;
  tags: { type: "trade" | "shopCategory"; code: string; title: string }[];
  budget: number | null;
  /** بودجه قالب‌بندی‌شده فارسی — «۵٬۰۰۰٬۰۰۰ تومان» یا «توافقی» */
  budgetLabel: string;
  city: string;
  neighborhood: string | null;
  photoCover: string | null;
  customerInitial: string;
  ageLabel: string;
  status: CustomerPostStatus;
  createdAt: string;
}

type PostWithCustomer = {
  id: string;
  title: string;
  description: string;
  tags: string;
  budget: number | null;
  photos: string;
  city: string;
  neighborhood: string | null;
  status: string;
  createdAt: Date;
  customer: { displayName: string; customerProfile: { photoUrl: string | null; city: string } | null };
};

/** سریال‌سازی کارت آگهی از ردیف DB با include مشتری */
export function serializeCustomerPostCard(post: PostWithCustomer): CustomerPostCard {
  const tags: CustomerPostTag[] = parseCustomerPostTags(post.tags);
  const photos = parseCustomerPostPhotos(post.photos);
  return {
    id: post.id,
    title: post.title,
    excerpt: buildPostExcerpt(post.description),
    tags: tags.map((tag) => ({ type: tag.type, code: tag.code, title: getCustomerPostTagLabel(tag) })),
    budget: post.budget ?? null,
    budgetLabel: post.budget !== null && post.budget !== undefined
      ? formatBudgetLabel(post.budget)
      : "توافقی",
    city: post.city,
    neighborhood: post.neighborhood,
    photoCover: postPhotoCover(photos),
    customerInitial: customerInitialFromName(post.customer?.displayName),
    ageLabel: buildPostAgeLabel(post.createdAt),
    status: post.status as CustomerPostStatus,
    createdAt: post.createdAt.toISOString(),
  };
}

/** قالب‌بندی تومان با جداکننده هزارگان فارسی — همان قاعده موبایل */
function formatBudgetLabel(budget: number): string {
  const grouped = Math.round(budget)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, "٬");
  return `${grouped} تومان`;
}

/** آیا این کاربر مالک آگهی است؟ */
export function isPostOwner(session: { id: string } | null, post: { customerId: string }): boolean {
  return Boolean(session && session.id === post.customerId);
}

/** شمار آگهی‌های فعال یک مشتری — برای سقف maxActivePerCustomer */
export async function countActivePostsForCustomer(customerId: string): Promise<number> {
  return db.customerPost.count({ where: { customerId, status: "OPEN" } });
}
