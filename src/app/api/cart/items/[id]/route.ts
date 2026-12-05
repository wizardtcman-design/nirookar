import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import { loadPlatformSettings } from "@/server/installer-view";

/**
 * PATCH /api/cart/items/[id] — تغییر تعداد قلم سبد (بیلد 022).
 * DELETE — حذف قلم از سبد.
 * سقف تعداد از settings.cart.maxQuantityPerItem و موجودی واقعی محصول چک می‌شود.
 */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "سبد خرید فقط با حساب مشتری فعال است." }, { status: 403 });
  }
  const { id } = await context.params;

  let body: { quantity?: number };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }
  const quantity = Math.floor(Number(body.quantity ?? 1));
  if (!(quantity >= 1)) {
    return NextResponse.json({ ok: false, error: "تعداد باید حداقل ۱ باشد." }, { status: 400 });
  }

  const item = await db.cartItem.findFirst({
    where: { id, customerId: session.id },
    include: { product: { select: { id: true, title: true, stock: true, isActive: true, deletedAt: true } } },
  });
  if (!item || !item.product.isActive || item.product.deletedAt) {
    return NextResponse.json({ ok: false, error: "قلم سبد یافت نشد." }, { status: 404 });
  }

  const settings = await loadPlatformSettings();
  if (quantity > settings.cart.maxQuantityPerItem) {
    return NextResponse.json(
      { ok: false, error: `حداکثر ${settings.cart.maxQuantityPerItem.toLocaleString("fa-IR")} عدد از هر محصول مجاز است.` },
      { status: 409 },
    );
  }
  if (quantity > item.product.stock) {
    return NextResponse.json(
      { ok: false, error: `موجودی «${item.product.title}» کافی نیست — فقط ${item.product.stock.toLocaleString("fa-IR")} عدد موجود است.` },
      { status: 409 },
    );
  }

  await db.cartItem.update({ where: { id: item.id }, data: { quantity } });
  return NextResponse.json({ ok: true, quantity });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "سبد خرید فقط با حساب مشتری فعال است." }, { status: 403 });
  }
  const { id } = await context.params;

  const item = await db.cartItem.findFirst({ where: { id, customerId: session.id } });
  if (!item) {
    return NextResponse.json({ ok: false, error: "قلم سبد یافت نشد." }, { status: 404 });
  }
  await db.cartItem.delete({ where: { id: item.id } });
  return NextResponse.json({ ok: true });
}
