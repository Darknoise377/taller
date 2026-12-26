import { cache } from 'react';
import { prisma } from '@/lib/prisma';
import { getProductCategoryLabel, isProductCategory, PRODUCT_CATEGORIES } from '@/constants/productCategories';
import { SEARCHED_FIELDS, searchProducts, type SearchableProduct } from '@/lib/search/productSearch';
import type { CategoryItem } from '@/types/product';
import type { Product } from '@/types/product';
import type { Combo } from '@/types/combo';
import { comboOffer } from '@/lib/catalog/combo';
import type { HomeSearchCatalogItem } from '@/lib/search/suggestions';

/**
 * For pages that are saved and shared. An empty list would replace a good page, so a failure is retried and then thrown:
 * Next keeps showing the last good page, and a build that fails leaves the previous version online.
 * A page that was never saved has somebody waiting for it, so a slow failure is only repeated in the build.
 */
export async function fromDatabase<T>(query: () => Promise<T>): Promise<T> {
  const start = Date.now(), building = process.env.NEXT_PHASE === 'phase-production-build';
  for (let attempt = 1; ; attempt++) {
    try {
      return await query();
    } catch (error) {
      if (attempt === 3 || (!building && Date.now() - start > 1500)) throw error;
      console.error(`[tienda] La base no respondió, intento ${attempt}:`, error);
      await new Promise((resolve) => setTimeout(resolve, attempt * 250));
    }
  }
}

const activeComboWhere = () => ({
  isActive: true,
  stock: { gt: 0 },
  OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
});

/** Every part, the newest first, with what a card, a menu or a search needs. One reading serves all the blocks of a page. */
const getCatalogue = cache(() => fromDatabase(() => prisma.product.findMany({
  orderBy: { createdAt: 'desc' },
  select: { ...CARD_FIELDS, ...SEARCHED_FIELDS },
})));

const firstPhoto = (part: { images: string[]; imageUrl: string | null }) => part.images[0] || part.imageUrl || undefined;

/** The types of part that have products, with the photo of one of them. */
export async function getCategoriesForSeo(): Promise<CategoryItem[]> {
  const types = new Map<string, CategoryItem & { count: number }>();
  for (const part of await getCatalogue()) {
    if (!part.category) continue;
    const type = types.get(part.category) ?? { slug: part.category, name: getProductCategoryLabel(part.category), count: 0 };
    types.set(part.category, { ...type, image: type.image ?? firstPhoto(part), count: type.count + 1 });
  }
  return [...types.values()];
}

/** The motorcycles the store has most parts for. Each one has a card in the home page and its own page, unless it runs out of them. */
const HOME_MODELS = ['Pulsar NS200', 'Pulsar 180', 'Dominar', 'Boxer', 'Pulsar NS160', 'Discover'];

const modelSlug = (name: string) => name.toLowerCase().replaceAll(' ', '-');

export type HomeModel = { slug: string; name: string; count: number; image?: string };

/** Each motorcycle with the parts that its search finds and the photo of one of them: many fit several motorcycles, so a photo is repeated only when there is no other. */
export async function getModelsForHome(): Promise<HomeModel[]> {
  const parts = await getCatalogue();
  const shown = new Set<string>();
  return HOME_MODELS.flatMap((name) => {
    const { exact, items } = searchProducts(parts, name);
    if (!exact) return [];
    const photos = items.flatMap((part) => firstPhoto(part) ?? []);
    const image = photos.find((photo) => !shown.has(photo)) ?? photos[0];
    shown.add(image);
    return { slug: modelSlug(name), name, count: items.length, image };
  });
}

/** The parts of one motorcycle by type, first the types with most of them and the ones that can be bought. Null when the store has none. */
export const getModelParts = cache(async (slug: string) => {
  const name = HOME_MODELS.find((model) => modelSlug(model) === slug);
  if (!name) return null;
  const { exact, items } = searchProducts(await getCatalogue(), name);
  if (!exact) return null;

  const products = items.map(toCard).sort((a, b) => Number(a.stock <= 0) - Number(b.stock <= 0));
  const shelves = PRODUCT_CATEGORIES
    .map((category) => ({ category, products: products.filter((product) => product.category === category) }))
    .filter((shelf) => shelf.products.length > 0)
    .sort((a, b) => b.products.length - a.products.length);
  return { name, count: products.length, shelves };
});

/** The motorcycles with a page of their own where a part appears. */
export const modelsOfPart = (part: SearchableProduct) =>
  HOME_MODELS.filter((name) => searchProducts([part], name).exact).map((name) => ({ slug: modelSlug(name), name }));

/** Other parts in stock for the same motorcycle, one of each type before repeating and first the type of this one. For a part without a motorcycle, others of its type. */
export async function getRelatedParts(part: SearchableProduct & { id: string; category: string }, limit = 8) {
  const [model] = modelsOfPart(part);
  const page = model && await getModelParts(model.slug);
  const available = (products: Product[]) => products.filter(({ id, stock }) => id !== part.id && stock > 0);
  if (page) {
    const shelves = page.shelves.map(({ products }) => available(products)).sort((a, b) => Number(b[0]?.category === part.category) - Number(a[0]?.category === part.category));
    const longest = Math.max(...shelves.map((shelf) => shelf.length));
    const mixed = Array.from({ length: longest }, (_, row) => shelves.flatMap((shelf) => shelf[row] ?? [])).flat();
    return { title: `Más repuestos para ${model.name}`, href: `/repuestos/${model.slug}`, products: mixed.slice(0, limit) };
  }
  const products = (await getCatalogue()).filter(({ category }) => category === part.category).map(toCard);
  return { title: `Más en ${getProductCategoryLabel(part.category).toLowerCase()}`, href: `/products/category/${part.category}`, products: available(products).slice(0, limit) };
}

/** What a product card shows. */
const CARD_FIELDS = {
  id: true,
  name: true,
  brand: true,
  price: true,
  imageUrl: true,
  images: true,
  category: true,
  sizes: true,
  stock: true,
  slug: true,
} as const;

/** What a card shows and the cart keeps: the page of the part has the rest. */
function toCard(part: {
  id: string;
  name: string;
  brand: string | null;
  price: number;
  imageUrl: string | null;
  images: string[];
  category: string;
  sizes: string[];
  stock: number;
  slug: string | null;
}): Product {
  return {
    id: part.id,
    name: part.name,
    brand: part.brand ?? undefined,
    price: part.price,
    currency: 'COP',
    imageUrl: firstPhoto(part),
    images: part.images.slice(0, 1),
    category: isProductCategory(part.category) ? part.category : 'accesorios',
    sizes: part.sizes,
    colors: [],
    stock: part.stock,
    slug: part.slug ?? undefined,
  };
}

/** Lightweight catalog for home search suggestions (SSR). */
export async function getProductsForHomeSearch(): Promise<HomeSearchCatalogItem[]> {
  return fromDatabase(async () => {
    const rows = await prisma.product.findMany({
      select: { id: true, name: true, sku: true, slug: true, images: true, price: true, category: true, brand: true, tags: true, sizes: true },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((p) => ({
      id: p.id,
      name: p.name,
      sku: p.sku ?? undefined,
      slug: p.slug ?? undefined,
      image: (p.images as string[] | null)?.[0] ?? undefined,
      price: p.price ?? undefined,
      category: p.category ?? undefined,
      brand: p.brand ?? undefined,
      tags: (p.tags as string[] | null) ?? undefined,
      sizes: p.sizes,
    }));
  });
}

/** What visitors opened most in the last three months and can be bought today. The newest parts complete the list. */
export async function getMostSeenForHome(limit = 8): Promise<Product[]> {
  const [parts, views] = await Promise.all([getCatalogue(), fromDatabase(() => prisma.pageView.groupBy({
    by: ['path'],
    where: { path: { startsWith: '/products/' }, createdAt: { gte: new Date(Date.now() - 90 * 86_400_000) } },
    orderBy: { _count: { path: 'desc' } },
    take: 60,
  }))]);
  const places = new Map(views.map(({ path }, place) => [path, place]));
  const place = ({ id }: { id: string }) => places.get(`/products/${id}`) ?? views.length;
  return parts.filter(({ stock }) => stock > 0).sort((a, b) => place(a) - place(b)).slice(0, limit).map(toCard);
}

function serializeCombo(combo: {
  id: string;
  name: string;
  slug: string;
  description: string;
  price: number;
  originalPrice: number;
  currency: string;
  imageUrl: string | null;
  images: string[];
  isActive: boolean;
  isFeatured: boolean;
  stock: number;
  soldCount: number;
  badge: string | null;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  items: Array<{
    id: number;
    productId: string;
    quantity: number;
    product: {
      id: string;
      name: string;
      price: number;
      currency: string;
      imageUrl: string | null;
      images: string[];
      category: string;
      stock: number;
      sku: string | null;
    };
  }>;
  surpriseGift: { id: number; hint: string | null; giftValue: number | null } | null;
}): Combo {
  return {
    ...combo,
    ...comboOffer(combo),
    expiresAt: combo.expiresAt?.toISOString() ?? null,
    createdAt: combo.createdAt.toISOString(),
    updatedAt: combo.updatedAt.toISOString(),
    imageUrl: combo.imageUrl,
    images: combo.images ?? [],
    surpriseGift: combo.surpriseGift,
  };
}

const comboPublicInclude = {
  items: {
    include: {
      product: {
        select: {
          id: true,
          name: true,
          price: true,
          currency: true,
          imageUrl: true,
          images: true,
          category: true,
          stock: true,
          sku: true,
        },
      },
    },
  },
  surpriseGift: {
    select: { id: true, hint: true, giftValue: true },
  },
} as const;

export async function getFeaturedCombosForHome(limit = 6): Promise<Combo[]> {
  return fromDatabase(async () => {
    let combos = await prisma.combo.findMany({
      where: { ...activeComboWhere(), isFeatured: true },
      include: comboPublicInclude,
      orderBy: [{ soldCount: 'desc' }, { createdAt: 'desc' }],
      take: limit,
    });
    if (combos.length === 0) {
      combos = await prisma.combo.findMany({
        where: activeComboWhere(),
        include: comboPublicInclude,
        orderBy: [{ isFeatured: 'desc' }, { soldCount: 'desc' }],
        take: limit,
      });
    }
    return combos.map(serializeCombo);
  });
}

export async function getActiveCombosList(): Promise<Combo[]> {
  return fromDatabase(async () => {
    const combos = await prisma.combo.findMany({
      where: activeComboWhere(),
      include: comboPublicInclude,
      orderBy: [{ isFeatured: 'desc' }, { soldCount: 'desc' }, { createdAt: 'desc' }],
    });
    return combos.map(serializeCombo);
  });
}

export async function getComboBySlugForSeo(slug: string): Promise<Combo | null> {
  return fromDatabase(async () => {
    const combo = await prisma.combo.findUnique({
      where: { slug },
      include: comboPublicInclude,
    });
    if (!combo || !combo.isActive) return null;
    if (combo.expiresAt && combo.expiresAt < new Date()) return null;
    return serializeCombo(combo);
  });
}

export async function getComboSlugsForSitemap(): Promise<Array<{ slug: string; updatedAt: Date }>> {
  return fromDatabase(async () => {
    return await prisma.combo.findMany({
      where: activeComboWhere(),
      select: { slug: true, updatedAt: true },
    });
  });
}

export async function getCatalogProducts(options: {
  limit?: number;
  category?: string;
}): Promise<{ products: Product[]; totalCount: number }> {
  const limit = options.limit ?? 24;
  const categoryFilter =
    options.category && isProductCategory(options.category)
      ? { category: options.category as (typeof PRODUCT_CATEGORIES)[number] }
      : {};

  return fromDatabase(async () => {
    const [rows, totalCount] = await Promise.all([
      prisma.product.findMany({
        where: categoryFilter,
        take: limit,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        select: CARD_FIELDS,
      }),
      prisma.product.count({ where: categoryFilter }),
    ]);
    return { products: rows.map(toCard), totalCount };
  });
}

export async function getProductSkusForSeo(id: string) {
  return prisma.product.findUnique({
    where: { id },
    select: { sku: true, brand: true },
  });
}
