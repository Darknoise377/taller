// src/app/products/[id]/page.tsx
import { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { notFound, permanentRedirect } from "next/navigation";
import ProductDetailClient from "./ProductDetailClient";
import type { Product } from "@/types/product";
import { cache } from "react";
import { getBaseUrl } from "@/lib/site";
import { SITE_NAME } from "@/lib/seo/brand";
import { getProductCategoryLabel, isProductCategory } from "@/constants/productCategories";
import { isUUID } from "@/lib/seo/slug";
import { fromDatabase } from "@/lib/seo/queries";

// La interfaz sigue siendo la misma
interface ProductPageProps {
  params: Promise<{ id: string }>;
}

export const revalidate = 60;

/** Generación dinámica bajo demanda (ISR) para no saturar el pool de conexiones en el build */
export async function generateStaticParams() {
  return [];
}

const productSelect = {
  id: true,
  name: true,
  description: true,
  price: true,
  currency: true,
  imageUrl: true,
  images: true,
  videoUrl: true,
  category: true,
  sizes: true,
  colors: true,
  stock: true,
  sku: true,
  brand: true,
  slug: true,
  createdAt: true,
  updatedAt: true,
} as const;

/** Looks up a product by slug (non-UUID) or by id (UUID). */
const getProductBySlugOrId = cache((param: string) =>
  fromDatabase(() => prisma.product.findUnique({
    where: isUUID(param) ? { id: param } : { slug: param },
    select: productSelect,
  })));

const getRelatedProducts = cache(async (category: string, excludeId: string) => {
  return prisma.product.findMany({
    where: {
      category: category as never,
      NOT: { id: excludeId },
    },
    take: 4,
    select: {
      id: true,
      name: true,
      description: true,
      price: true,
      currency: true,
      imageUrl: true,
      images: true,
      videoUrl: true,
      category: true,
      sizes: true,
      colors: true,
      stock: true,
      slug: true,
      createdAt: true,
      updatedAt: true,
    },
  });
});

const getReviewStats = cache(async (productId: string) => {
  try {
    const stats = await prisma.review.aggregate({
      where: { productId, approved: true },
      _avg: { rating: true },
      _count: { id: true },
    });
    return {
      average: stats._avg.rating ? Math.round(stats._avg.rating * 10) / 10 : 0,
      count: stats._count.id ?? 0,
    };
  } catch {
    return { average: 0, count: 0 };
  }
});

const getRecentReviews = cache(async (productId: string, limit = 5) => {
  try {
    return await prisma.review.findMany({
      where: { productId, approved: true },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: { id: true, rating: true, comment: true, author: true, createdAt: true, verifiedPurchase: true },
    });
  } catch {
    return [];
  }
});

// ✅ Metadata dinámico para SEO
export async function generateMetadata(
  { params }: ProductPageProps
): Promise<Metadata> {
  const { id: idParam } = await params;
  const id = String(idParam);
  if (!id) {
    return {
      title: "Producto no encontrado",
      description: "Este producto no existe en la tienda.",
    };
  }

  const product = await getProductBySlugOrId(id);
  if (!product) {
    return {
      title: "Producto no encontrado",
      description: "Este producto no existe en la tienda.",
    };
  }

  const description =
    product.description?.slice(0, 150) ||
    `Compra ${product.name} al mejor precio en nuestra tienda.`;
  const baseUrl = getBaseUrl();

  const firstImage = product.images?.[0] || product.imageUrl || "/placeholder.png";
  const ogImage = firstImage.startsWith("http")
    ? firstImage
    : `${baseUrl}${firstImage.startsWith("/") ? "" : "/"}${firstImage}`;

  const canonicalSlug = product.slug ?? product.id;

  return {
    title: product.name,
    description,
    alternates: {
      canonical: `/products/${canonicalSlug}`,
    },
    openGraph: {
      title: product.name,
      description,
      url: `/products/${canonicalSlug}`,
      // type se define como "product" en `other` (valor no-estándar no soportado por el tipo TS de Next.js)
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 630,
          alt: product.name,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: product.name,
      description,
      images: [ogImage],
    },
    // Meta tags de producto para Facebook / Google Shopping
    other: {
      "og:type": "product",
      "product:price:amount": String(product.price),
      "product:price:currency": product.currency ?? "COP",
      "product:availability": product.stock > 0 ? "in stock" : "out of stock",
      "product:condition": "new",
      ...(product.sku?.trim() ? { "product:retailer_item_id": product.sku.trim() } : {}),
    },
  };
}

// ✅ Página del producto
export default async function ProductPage({ params }: ProductPageProps) {
  const { id: idParam } = await params;
  const id = String(idParam);
  if (!id) return notFound();

  const productRaw = await getProductBySlugOrId(id);
  if (!productRaw) return notFound();

  // 308 redirect: if accessed by UUID and product has a slug URL, redirect permanently
  if (isUUID(id) && productRaw.slug) {
    permanentRedirect(`/products/${productRaw.slug}`);
  }

  const product: Product = {
    id: productRaw.id,
    name: productRaw.name,
    description: productRaw.description ?? undefined,
    price: productRaw.price,
    imageUrl: productRaw.imageUrl ?? undefined,
    images: productRaw.images ?? [],
    videoUrl: productRaw.videoUrl ?? null,
    currency: (productRaw.currency || 'COP') as 'USD' | 'EUR' | 'COP',
    sizes: productRaw.sizes || [],
    colors: productRaw.colors || [],
    stock: productRaw.stock,
    slug: productRaw.slug ?? undefined,
    createdAt: productRaw.createdAt.toISOString(),
    updatedAt: productRaw.updatedAt.toISOString(),
    category: (isProductCategory(productRaw.category) ? productRaw.category : 'accesorios') as Product['category'],
    sku: productRaw.sku ?? undefined,
    brand: productRaw.brand ?? undefined,
  };

  const [relatedProductsRaw, reviewStats, recentReviews] = await Promise.all([
    getRelatedProducts(String(productRaw.category), productRaw.id).catch((err) => {
      console.error("Error consultando relacionados (BD no disponible):", err);
      return [];
    }),
    getReviewStats(product.id),
    getRecentReviews(product.id),
  ]);

  const relatedProducts: Product[] = relatedProductsRaw.map((p) => ({
    ...p,
    description: p.description ?? undefined,
    imageUrl: p.imageUrl ?? undefined,
    videoUrl: p.videoUrl ?? null,
    currency: (p.currency || "COP") as "USD" | "EUR" | "COP",
    sizes: p.sizes || [],
    slug: p.slug ?? undefined,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    category: (isProductCategory(p.category) ? p.category : 'accesorios') as Product['category'],
  }));

  const baseUrl = getBaseUrl();
  const canonicalSlug = product.slug ?? product.id;
  const productUrl = `${baseUrl}/products/${canonicalSlug}`;
  const imageUrls = imagesToAbsoluteUrls(product.images, product.imageUrl, baseUrl);

  const productJsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    url: productUrl,
    name: product.name,
    image: imageUrls,
    description: product.description ?? `Compra ${product.name} al mejor precio en nuestra tienda.`,
    sku: productRaw.sku?.trim() || product.id,
    ...(productRaw.sku?.trim() ? { mpn: productRaw.sku.trim() } : {}),
    category: getProductCategoryLabel(product.category),
    brand: {
      "@type": "Brand",
      name: productRaw.brand?.trim() || SITE_NAME,
    },
    offers: {
      "@type": "Offer",
      url: productUrl,
      priceCurrency: product.currency || "COP",
      price: product.price,
      itemCondition: "https://schema.org/NewCondition",
      availability:
        product.stock > 0
          ? "https://schema.org/InStock"
          : "https://schema.org/OutOfStock",
      seller: {
        "@type": "Organization",
        name: SITE_NAME,
      },
    },
    additionalProperty: [
      ...(product.sizes.length > 0
        ? [{ "@type": "PropertyValue", name: "Tallas disponibles", value: product.sizes.join(", ") }]
        : []),
      ...(product.colors.length > 0
        ? [{ "@type": "PropertyValue", name: "Colores disponibles", value: product.colors.join(", ") }]
        : []),
    ],
    ...(reviewStats.count > 0 && {
      aggregateRating: {
        "@type": "AggregateRating",
        ratingValue: reviewStats.average,
        reviewCount: reviewStats.count,
        bestRating: 5,
        worstRating: 1,
      },
    }),
    ...(recentReviews.length > 0 && {
      review: recentReviews.map((r) => ({
        "@type": "Review",
        author: { "@type": "Person", name: r.author },
        datePublished: r.createdAt.toISOString().split('T')[0],
        reviewBody: r.comment ?? '',
        reviewRating: {
          "@type": "Rating",
          ratingValue: r.rating,
          bestRating: 5,
          worstRating: 1,
        },
      })),
    }),
  };

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Inicio",
        item: baseUrl,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Productos",
        item: `${baseUrl}/products`,
      },
      {
        "@type": "ListItem",
        position: 3,
        name: getProductCategoryLabel(product.category),
        item: `${baseUrl}/products/category/${product.category}`,
      },
      {
        "@type": "ListItem",
        position: 4,
        name: product.name,
        item: productUrl,
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(productJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <ProductDetailClient product={product} relatedProducts={relatedProducts} />
    </>
  );
}

function toAbsoluteUrl(value: string, baseUrl: string): string {
  if (value.startsWith("http://") || value.startsWith("https://")) return value;
  return `${baseUrl}${value.startsWith("/") ? value : `/${value}`}`;
}

function imagesToAbsoluteUrls(images: string[] | undefined, fallback: string | undefined, baseUrl: string): string[] {
  const imageCandidates = images && images.length > 0 ? images : [fallback || "/placeholder.png"];
  return imageCandidates.map((image) => toAbsoluteUrl(image, baseUrl));
}