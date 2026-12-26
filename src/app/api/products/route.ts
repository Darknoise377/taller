import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { isProductCategory } from '@/constants/productCategories';
import { createAndStoreEmbedding } from '@/lib/embeddings';
import { findProductIds } from '@/lib/search/findProducts';
import { applyFlashSalesToProducts } from '@/lib/store/productPrices';
import { repeatedReference } from '@/lib/catalog/repeatedReference';
import { generateProductSlug } from '@/lib/seo/slug';
import { refreshStorefront } from '@/lib/store/refreshStorefront';

function buildProductText(p: { name: string; description: string; sku?: string | null; tags?: string[]; diagramNumber?: string | null; category: string }): string {
  return [p.name, p.category, p.description, p.sku ? `SKU: ${p.sku}` : '', (p.tags ?? []).join(', '), p.diagramNumber ? `Diagrama: ${p.diagramNumber}` : ''].filter(Boolean).join(' | ');
}

// GET /api/products - Lista paginada de productos con filtros básicos.
// Es pública y se guarda en la red: los costos y los datos de Mercado Libre van solo en /api/admin/products.
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const page = Math.max(1, Number(url.searchParams.get('page') || '1'));
    const all = url.searchParams.get('all') === 'true';
    const limit = all
      ? Math.min(500, Math.max(1, Number(url.searchParams.get('limit') || '500')))
      : Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || '24')));
    const q = (url.searchParams.get('q') || '').trim();
    const category = url.searchParams.get('category') || '';
    const sort = url.searchParams.get('sort') || 'relevance';
    const minPrice = url.searchParams.get('minPrice');
    const maxPrice = url.searchParams.get('maxPrice');
    const size = url.searchParams.get('size');
    const color = url.searchParams.get('color');

    const where: Prisma.ProductWhereInput = {};

    // The favourites of a visitor, which only their browser knows.
    const wanted = url.searchParams.get('ids')?.split(',').slice(0, 100);
    if (wanted) where.id = { in: wanted };

    if (url.searchParams.get('inStock') === '1') where.stock = { gt: 0 };

    if (category && isProductCategory(category)) where.category = category;

    if (size) {
      where.sizes = { has: size };
    }

    if (color) {
      where.colors = { has: color };
    }

    // The filters go first: the search answers with what is left, the best first.
    const search = [q, url.searchParams.get('model')].filter(Boolean).join(' ');
    const found = search ? await findProductIds(search, where) : null;
    let ids = found?.ids;
    if (ids) where.id = { in: ids };

    if (minPrice || maxPrice) {
      const candidates = await prisma.product.findMany({ where, select: { id: true, price: true, category: true } });
      const prices = await applyFlashSalesToProducts(candidates);
      const min = Number(minPrice);
      const max = Number(maxPrice);
      const eligible = new Set(candidates.filter(({ id }) => {
        const price = prices.get(id)!.price;
        return !(minPrice && price < min) && !(maxPrice && price > max);
      }).map(product => product.id));
      ids = ids?.filter(id => eligible.has(id)) ?? [...eligible];
      where.id = { in: ids };
    }

    const ordering: Prisma.ProductOrderByWithRelationInput =
      sort === 'price-asc'
        ? { price: 'asc' }
        : sort === 'price-desc'
        ? { price: 'desc' }
        : sort === 'newest'
        ? { createdAt: 'desc' }
        : { id: 'asc' };

    const skip = (page - 1) * limit;

    const pageIds = found && sort === 'relevance' ? ids!.slice(skip, skip + limit) : null;
    const rows: Pick<Prisma.ProductFindManyArgs, 'where' | 'orderBy' | 'skip' | 'take'> = pageIds
      ? { where: { id: { in: pageIds } } }
      : { where, orderBy: ordering.id ? ordering : [ordering, { id: 'asc' }], skip, take: limit };

    const [items, total] = await Promise.all([
      prisma.product.findMany({
        ...rows,
        select: {
          id: true,
          slug: true,
          brand: true,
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
          createdAt: true,
          updatedAt: true,
        },
      }),
      prisma.product.count({ where }),
    ]);

    if (pageIds) items.sort((a, b) => pageIds.indexOf(a.id) - pageIds.indexOf(b.id));

    return NextResponse.json({ items, total, page, limit, exact: found?.exact }, {
      headers: {
        'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
      },
    });
  } catch (error) {
    console.error('Error al obtener productos:', error);
    return NextResponse.json({ error: 'No pudimos cargar los repuestos. Intenta otra vez.' }, { status: 500 });
  }
}

// POST /api/products - Crea un nuevo producto
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  try {
    const {
      name,
      description,
      price,
      cost,
      images,
      imageUrl,
      videoUrl,
      category,
      sizes,
      colors,
      stock,
      sku,
      tags,
      diagramNumber,
      brand,
      meliExport,
      meliListingType,
    } = body;

    // Validaciones
    if (
      !name ||
      !description ||
      typeof price !== 'number' ||
      !category ||
      !isProductCategory(category) ||
      (sizes !== undefined && !Array.isArray(sizes)) ||
      (colors !== undefined && !Array.isArray(colors)) ||
      typeof stock !== 'number'
    ) {
      return NextResponse.json(
        { error: 'Al repuesto le falta un dato: nombre, descripción, precio, unidades o categoría.' },
        { status: 400 }
      );
    }

    const data: Prisma.ProductCreateInput = {
      name,
      description,
      price,
      currency: 'COP',
      images: Array.isArray(images) ? images : [],
      imageUrl: imageUrl ?? null,
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-ignore
      videoUrl: videoUrl ?? null,
      category,
      sizes: Array.isArray(sizes) ? sizes : [],
      colors: Array.isArray(colors) ? colors : [],
      stock: typeof stock === 'number' ? stock : 0,
    };

    if (tags !== undefined) data.tags = Array.isArray(tags) ? tags : [];
    if (sku !== undefined) data.sku = sku || null;
    if (diagramNumber !== undefined) data.diagramNumber = diagramNumber ?? null;
    if (cost !== undefined) data.cost = cost;
    if (brand !== undefined) data.brand = brand;
    if (meliExport !== undefined) data.meliExport = meliExport;
    if (meliListingType !== undefined) data.meliListingType = meliListingType;

    const product = await prisma.product.create({ data });

    // The address needs the id, so it is saved right after creating. Waiting for it avoids a listing without its final link.
    await prisma.product.update({
      where: { id: product.id },
      data: { slug: generateProductSlug(product.name, product.id) },
    }).catch((e) => console.error('[slug] product create:', e));
    refreshStorefront();

    // Indexar embedding de forma asíncrona
    void createAndStoreEmbedding({
      text: buildProductText({ name: product.name, description: product.description, sku: product.sku, tags: product.tags, diagramNumber: product.diagramNumber, category: product.category }),
      sourceType: 'product',
      sourceId: product.id,
    }).catch((e) => console.error('[embed] product create:', e));

    return NextResponse.json(product, { status: 201 });
  } catch (error) {
    const repeated = repeatedReference(error, body.sku);
    if (repeated) return repeated;
    console.error('Error al crear producto:', error);
    return NextResponse.json({ error: 'No se pudo crear el repuesto. Intenta otra vez.' }, { status: 500 });
  }
}