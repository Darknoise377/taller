import { cache } from 'react';
import { prisma } from '@/lib/prisma';
import { getProductCategoryLabel, isProductCategory, PRODUCT_CATEGORIES } from '@/constants/productCategories';
import { findProductIds } from '@/lib/search/findProducts';
import { SEARCHED_FIELDS, searchProducts } from '@/lib/search/productSearch';
import type { CategoryItem } from '@/types/product';
import type { Product } from '@/types/product';
import type { Combo } from '@/types/combo';
import type { HomeSearchCatalogItem } from '@/lib/seo/searchSuggestions';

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

export async function getCategoriesForSeo(): Promise<CategoryItem[]> {
  return fromDatabase(async () => {
    const products = await prisma.product.findMany({
      select: { category: true, imageUrl: true },
    });

    const categoriesMap = new Map<string, { image: string; count: number }>();
    for (const p of products) {
      if (!p.category) continue;
      const current = categoriesMap.get(p.category);
      categoriesMap.set(p.category, {
        image: current?.image || p.imageUrl || '/images/placeholder.png',
        count: (current?.count ?? 0) + 1,
      });
    }

    return Array.from(categoriesMap, ([slug, meta]) => ({
      id: slug,
      slug,
      name: getProductCategoryLabel(slug),
      image: meta.image,
      count: meta.count,
    }));
  });
}

/** The motorcycles the store has most parts for. Each one has a card in the home page and its own page, unless it runs out of them. */
const HOME_MODELS = ['Pulsar NS200', 'Pulsar 180', 'Dominar', 'Boxer', 'Pulsar NS160', 'Discover'];

const modelSlug = (name: string) => name.toLowerCase().replaceAll(' ', '-');

export type HomeModel = { slug: string; name: string; count: number; image?: string };

/** Each motorcycle with the parts that its search finds and the photo of one of them: many fit several motorcycles, so a photo is repeated only when there is no other. */
export async function getModelsForHome(): Promise<HomeModel[]> {
  return fromDatabase(async () => {
    const products = await prisma.product.findMany({
      orderBy: { createdAt: 'desc' },
      select: { ...SEARCHED_FIELDS, imageUrl: true, images: true },
    });
    const shown = new Set<string>();
    return HOME_MODELS.flatMap((name) => {
      const { exact, items } = searchProducts(products, name);
      if (!exact) return [];
      const photos = items.flatMap((p) => p.imageUrl || p.images[0] || []);
      const image = photos.find((photo) => !shown.has(photo)) ?? photos[0];
      shown.add(image);
      return { slug: modelSlug(name), name, count: items.length, image };
    });
  });
}

/** The parts of one motorcycle by type, first the types with most of them and the ones that can be bought. Null when the store has none. */
export const getModelParts = cache(async (slug: string) => {
  const name = HOME_MODELS.find((model) => modelSlug(model) === slug);
  if (!name) return null;

  return fromDatabase(async () => {
    const { exact, ids } = await findProductIds(name);
    if (!exact) return null;

    const rows = await prisma.product.findMany({ where: { id: { in: ids } }, select: CARD_FIELDS });
    const products = rows.map(mapDbProductToClient)
      .sort((a, b) => Number(a.stock <= 0) - Number(b.stock <= 0) || ids.indexOf(a.id) - ids.indexOf(b.id));
    const shelves = PRODUCT_CATEGORIES
      .map((category) => ({ category, products: products.filter((product) => product.category === category) }))
      .filter((shelf) => shelf.products.length > 0)
      .sort((a, b) => b.products.length - a.products.length);
    return { name, count: products.length, shelves };
  });
});

export type HomeSliderProduct = {
  id: string;
  slug?: string;
  name: string;
  description?: string;
  images?: string[];
};

export async function getHomeSliderProducts(): Promise<HomeSliderProduct[]> {
  return fromDatabase(async () => {
    const rows = await prisma.product.findMany({
      orderBy: { createdAt: 'desc' },
      take: 3,
      select: { id: true, slug: true, name: true, description: true, images: true },
    });
    return rows
      .filter((p) => p.images && p.images.length > 0)
      .map((p) => ({
        id: p.id,
        slug: p.slug ?? undefined,
        name: p.name,
        description: p.description ?? undefined,
        images: p.images,
      }));
  });
}

/** What a product card shows. */
const CARD_FIELDS = {
  id: true,
  name: true,
  description: true,
  price: true,
  currency: true,
  imageUrl: true,
  images: true,
  category: true,
  sizes: true,
  colors: true,
  stock: true,
  createdAt: true,
  updatedAt: true,
  slug: true,
} as const;

function mapDbProductToClient(p: {
  id: string;
  name: string;
  description: string | null;
  price: number;
  currency: string;
  imageUrl: string | null;
  images: string[];
  category: string;
  sizes: string[];
  colors: string[];
  stock: number;
  slug?: string | null;
  createdAt: Date;
  updatedAt: Date;
}): Product {
  return {
    id: p.id,
    name: p.name,
    description: p.description ?? '',
    price: p.price,
    currency: (['USD', 'EUR', 'COP'].includes(p.currency) ? p.currency : 'COP') as Product['currency'],
    imageUrl: p.imageUrl ?? p.images?.[0] ?? '',
    images: p.images ?? [],
    category: (isProductCategory(p.category) ? p.category : 'accesorios') as Product['category'],
    sizes: (p.sizes ?? []) as Product['sizes'],
    colors: p.colors ?? [],
    stock: p.stock ?? 0,
    slug: p.slug ?? undefined,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

/** Lightweight catalog for home search suggestions (SSR). */
export async function getProductsForHomeSearch(): Promise<HomeSearchCatalogItem[]> {
  return fromDatabase(async () => {
    const rows = await prisma.product.findMany({
      select: { id: true, name: true, sku: true, slug: true, images: true, price: true, category: true, brand: true, tags: true },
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
    }));
  });
}

export async function getFeaturedProductsForHome(limit = 8): Promise<Product[]> {
  return fromDatabase(async () => {
    const rows = await prisma.product.findMany({
      take: limit,
      orderBy: { createdAt: 'desc' },
      select: CARD_FIELDS,
    });
    return rows.map(mapDbProductToClient);
  });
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
    return { products: rows.map(mapDbProductToClient), totalCount };
  });
}

export async function getProductSkusForSeo(id: string) {
  return prisma.product.findUnique({
    where: { id },
    select: { sku: true, brand: true },
  });
}
