import { after, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import type { Prisma } from '@prisma/client';
import { createAndStoreEmbedding } from '@/lib/embeddings';
import { generateProductSlug } from '@/lib/seo/slug';
import { assertListingClosed, updateStockAndPrice, syncCombosContainingProduct } from '@/lib/meli/sync';
import { repeatedReference } from '@/lib/catalog/repeatedReference';
import { ChannelError } from '@/lib/meli/editorial';
import { priceBasis } from '@/lib/meli/priceModel';
import { refreshStorefront } from '@/lib/store/refreshStorefront';

function buildProductText(p: { name: string; description: string; sku?: string | null; tags?: string[]; diagramNumber?: string | null; category: string }): string {
  return [p.name, p.category, p.description, p.sku ? `SKU: ${p.sku}` : '', (p.tags ?? []).join(', '), p.diagramNumber ? `Diagrama: ${p.diagramNumber}` : ''].filter(Boolean).join(' | ');
}

const stockChanged = (stock: number) => NextResponse.json({ error: `Se movió mientras lo editabas: ahora hay ${stock} ${stock === 1 ? 'unidad' : 'unidades'}. Revisa y guarda otra vez.`, stock }, { status: 409 });

// GET /api/products/[id] - Obtiene un producto por ID
export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params; // ✅ await necesario
  try {
    const productId = id;
    const product = await prisma.product.findUnique({
      where: { id: productId },
      select: {
        id: true,
        name: true,
        description: true,
        price: true,
        currency: true,
        imageUrl: true,
        images: true,
        videoUrl: true,
        sku: true,
        tags: true,
        diagramNumber: true,
        category: true,
        sizes: true,
        colors: true,
        stock: true,
      },
    });

    if (!product) {
      return NextResponse.json({ error: 'Ese repuesto ya no está en la tienda.' }, { status: 404 });
    }

    return NextResponse.json(product);
  } catch (error) {
    console.error('Error al obtener producto:', error);
    return NextResponse.json({ error: 'No pudimos cargar el repuesto. Intenta otra vez.' }, { status: 500 });
  }
}

// PUT /api/products/[id] - Actualiza un producto
export async function PUT(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params; // ✅ await necesario
  const body = await req.json().catch(() => ({}));
  try {

    const existingProduct = await prisma.product.findUnique({
      where: { id },
    });

    if (!existingProduct) {
      return NextResponse.json({ error: 'Ese repuesto ya no está en la tienda.' }, { status: 404 });
    }

    // Validaciones
    const price = typeof body.price === 'number' ? body.price : existingProduct.price;
    const stock = typeof body.stock === 'number' ? body.stock : existingProduct.stock;

    if (price < 0) {
      return NextResponse.json({ error: 'El precio no puede ser menos de cero.' }, { status: 400 });
    }
    if (stock < 0) {
      return NextResponse.json({ error: 'Las unidades no pueden ser menos de cero.' }, { status: 400 });
    }
    if (body.name !== undefined && (typeof body.name !== 'string' || !body.name.trim())) {
      return NextResponse.json({ error: 'Escribe el nombre del repuesto.' }, { status: 400 });
    }

    // Written over what the person saw: a sale in between would come back to the shelf.
    const seen = typeof body.stock === 'number' && typeof body.expectedStock === 'number' ? body.expectedStock as number : undefined;
    if (seen !== undefined && seen !== existingProduct.stock) return stockChanged(existingProduct.stock);

    const updateData: Prisma.ProductUpdateInput = {
      name: body.name ?? existingProduct.name,
      description: body.description ?? existingProduct.description,
      price,
      currency: 'COP',
      images: Array.isArray(body.images) ? body.images : existingProduct.images,
            imageUrl: body.imageUrl !== undefined ? body.imageUrl : existingProduct.imageUrl,
            // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore
      videoUrl: body.videoUrl !== undefined ? body.videoUrl : existingProduct.videoUrl,
      sku: body.sku !== undefined ? body.sku || null : existingProduct.sku,
      diagramNumber: body.diagramNumber !== undefined ? body.diagramNumber || null : existingProduct.diagramNumber,
      category: body.category ?? existingProduct.category,
      sizes: Array.isArray(body.sizes) ? body.sizes : existingProduct.sizes,
      colors: Array.isArray(body.colors) ? body.colors : existingProduct.colors,
      stock,
    };

    // Añadimos tags solo si vienen en el payload para evitar errores P2022
    if (body.tags !== undefined) {
      updateData.tags = Array.isArray(body.tags) ? body.tags : existingProduct.tags;
    }
    if (body.cost === null || (typeof body.cost === 'number' && body.cost >= 0)) {
      updateData.cost = body.cost;
    }
    if (body.brand !== undefined) {
      updateData.brand = body.brand ?? null;
    }
    if (body.meliExport !== undefined) {
      updateData.meliExport = Boolean(body.meliExport);
    }

    // Backfill slug if the product doesn't have one yet
    if (!existingProduct.slug) {
      updateData.slug = generateProductSlug(
        (body.name ?? existingProduct.name) as string,
        existingProduct.id,
      );
    }

    const updatedProduct = await prisma.product.update({
      where: { id, ...(seen !== undefined && { stock: seen }) },
      data: updateData,
    }).catch((error) => { if (seen !== undefined && error?.code === 'P2025') return null; throw error; });
    if (!updatedProduct) {
      const now = await prisma.product.findUnique({ where: { id }, select: { stock: true } });
      return stockChanged(now?.stock ?? 0);
    }
    // The store does not show the cost, and Mercado Libre only charges by it when it is above the price.
    if (Object.keys(body).every((field) => field === 'cost') && priceBasis(updatedProduct.price, updatedProduct.cost) === priceBasis(existingProduct.price, existingProduct.cost)) {
      return NextResponse.json(updatedProduct);
    }
    refreshStorefront([existingProduct.slug, updatedProduct.slug]);

    // Re-indexar embedding de forma asíncrona (no bloquea la respuesta), solo si cambió lo que lee el asistente
    const text = buildProductText(updatedProduct);
    if (text !== buildProductText(existingProduct)) {
      void createAndStoreEmbedding({ text, sourceType: 'product', sourceId: updatedProduct.id }).catch((e) => console.error('[embed] product update:', e));
    }

    // Sincronización con Mercado Libre después de responder. Sin after() el servidor puede cortarla.
    after(async () => {
      try {
        const listing = await prisma.meliListing.findUnique({ where: { productId: id } });
        if (listing || updatedProduct.meliExport) {
          await updateStockAndPrice(id);
        }
        await syncCombosContainingProduct(id);
      } catch (e) {
        console.warn(`[products/update] Mercado Libre auto-sync failed for ${id}:`, e);
      }
    });

    return NextResponse.json(updatedProduct);
  } catch (error) {
    const repeated = repeatedReference(error, body.sku);
    if (repeated) return repeated;
    console.error('Error al actualizar producto:', error);
    return NextResponse.json({ error: 'No se pudo guardar el repuesto. Intenta otra vez.' }, { status: 500 });
  }
}

// DELETE /api/products/[id] - Elimina un producto
export async function DELETE(_: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params; // ✅ await necesario
  try {
    const productId = id;

    const existingProduct = await prisma.product.findUnique({
      where: { id: productId },
    });

    if (!existingProduct) {
      return NextResponse.json({ error: 'Ese repuesto ya no está en la tienda.' }, { status: 404 });
    }

    // ✅ Verificar si el producto está vinculado a alguna orden
    const linkedOrder = await prisma.orderProduct.findFirst({
      where: { productId },
    });

    if (linkedOrder) {
      return NextResponse.json(
        { error: 'Este repuesto está en un pedido, así que no se puede eliminar. Déjalo sin unidades para que no se venda.' },
        { status: 400 }
      );
    }

    await assertListingClosed({ productId });
    await prisma.product.delete({ where: { id: productId } });
    refreshStorefront([existingProduct.slug]);

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof ChannelError) return NextResponse.json({ error: error.message }, { status: 409 });
    console.error('Error al eliminar producto:', error);
    return NextResponse.json({ error: 'No se pudo eliminar el repuesto. Intenta otra vez.' }, { status: 500 });
  }
}
