import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { verifyAdminToken } from '@/lib/auth';
import { COOKIE_NAME } from '@/config/admin';
import { prisma } from '@/lib/prisma';
import { meliApi, MeliApiError } from '@/lib/meli/client';
import { explainError } from '@/lib/meli/errors';
import { getMeliConfig } from '@/lib/meli/pricing';

async function requireAdmin() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return false;
  try {
    await verifyAdminToken(token);
    return true;
  } catch {
    return false;
  }
}

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

const schema = z.object({
  productId: z.string().min(1).max(100),
  newCategoryId: z.string().regex(/^MCO\d+$/),
  saveAsDefaultMapping: z.boolean().default(false),
});

export async function POST(req: Request) {
  if (!(await requireAdmin())) return fail('No autorizado', 401);

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail('Selecciona un producto y una categoría válida de Colombia.', 400);
  const { productId, newCategoryId, saveAsDefaultMapping } = parsed.data;

  try {
    const product = await prisma.product.findUnique({
      where: { id: productId },
      include: { meliListing: true },
    });
    if (!product) return fail('Producto no encontrado', 404);

    const listing = product.meliListing;
    if (!listing && !(saveAsDefaultMapping && product.category)) {
      return fail('El producto todavía no está publicado. Guarda la categoría como predeterminada para usarla cuando se publique.', 409);
    }

    const category = await meliApi.getCategory(newCategoryId);
    if (category.children_categories?.length || category.settings?.listing_allowed === false) {
      return fail(`MeLi no permite publicar en «${category.name}». Elige una categoría más específica.`, 422);
    }

    // MeLi decides first. A category saved only here would hide the real one and block the sheet.
    if (listing) {
      const live = await meliApi.getItem(listing.meliItemId);
      if (live.category_id !== newCategoryId) {
        await meliApi.updateItem(listing.meliItemId, { category_id: newCategoryId });
        const after = await meliApi.getItem(listing.meliItemId);
        if (after.category_id !== newCategoryId) {
          return fail('MeLi recibió la solicitud, pero la publicación sigue en su categoría anterior. Consulta MeLi en unos minutos antes de repetir.', 409);
        }
      }
      await prisma.meliListing.update({
        where: { productId },
        data: {
          meliCategoryId: newCategoryId,
          meliCategoryName: category.name,
          meliCategoryPath: category.path_from_root?.map((c) => c.name).join(' > ') ?? category.name,
        },
      });
    }

    if (saveAsDefaultMapping && product.category) {
      const { categoryMap } = await getMeliConfig();
      const updated = { ...categoryMap, [String(product.category).toLowerCase()]: newCategoryId };
      await prisma.meliConfig.upsert({ where: { id: 1 }, create: { id: 1, categoryMap: updated }, update: { categoryMap: updated } });
    }

    return NextResponse.json({
      success: true,
      categoryId: newCategoryId,
      categoryName: category.name,
      notice: [
        listing && 'Categoría actualizada en Mercado Libre. Revisa la ficha: los datos técnicos pueden ser distintos.',
        saveAsDefaultMapping && product.category && 'Las próximas publicaciones de este tipo usarán esta categoría.',
      ].filter(Boolean).join(' '),
    });
  } catch (err) {
    console.error('[meli/categories/fix] Error:', err);
    return fail('No se cambió la categoría guardada. ' + explainError(err), err instanceof MeliApiError ? 422 : 500);
  }
}
