import type { Metadata } from 'next';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import ProductsClient from '../../products-client';
import { readableName } from '@/lib/catalog/partName';
import { getCatalogProducts } from '@/lib/seo/queries';
import { getStoreMenu } from '@/lib/store/getStoreMenu';
import { getProductCategoryLabel, isProductCategory } from '@/constants/productCategories';
import { getBaseUrl } from '@/lib/site';
import { SITE_NAME } from '@/lib/seo/brand';
import { sharePicture } from '@/lib/seo/share';

export const revalidate = 600;

/** Each category is written on its first visit and then saved. */
export async function generateStaticParams() {
  return [];
}

type PageProps = {
  params: Promise<{ category: string }>;
};

/** The page and its card for shared links use the same parts, read once. */
const getParts = cache((category: string) => getCatalogProducts({ limit: 48, category }));

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { category } = await params;
  if (!isProductCategory(category)) {
    return { title: 'Categoría no encontrada' };
  }
  const label = getProductCategoryLabel(category);
  const [{ categories }, { products }] = await Promise.all([getStoreMenu(), getParts(category)]);
  const empty = !categories.includes(category);
  const photo = products.map((product) => product.images?.[0] || product.imageUrl).find(Boolean);
  return {
    // It stays open for old links, but Google does not offer it.
    robots: empty ? { index: false, follow: true } : undefined,
    title: `${label} para moto`,
    description: `Compra ${label.toLowerCase()} para moto con stock visible y envíos a Colombia. ${SITE_NAME}, La Ceja.`,
    alternates: { canonical: `/products/category/${category}` },
    openGraph: {
      title: `${label} | ${SITE_NAME}`,
      description: `Catálogo de ${label.toLowerCase()} para moto en Colombia.`,
      url: `/products/category/${category}`,
      type: 'website',
      locale: 'es_CO',
      images: [sharePicture(photo, `${label} para moto`)],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${label} para moto | ${SITE_NAME}`,
      description: `Catálogo de ${label.toLowerCase()} para moto. Stock visible y envíos a Colombia.`,
    },
  };
}

export default async function ProductCategoryPage({ params }: PageProps) {
  const { category } = await params;
  if (!isProductCategory(category)) notFound();

  const { products, totalCount } = await getParts(category);
  const baseUrl = getBaseUrl();
  const label = getProductCategoryLabel(category);

  const collectionJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: `${label} para moto`,
    url: `${baseUrl}/products/category/${category}`,
    description: `Repuestos de ${label.toLowerCase()} para moto en ${SITE_NAME}.`,
    inLanguage: 'es-CO',
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: totalCount,
      itemListElement: products.map((product, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        url: `${baseUrl}/products/${product.slug ?? product.id}`,
        name: readableName(product.name),
      })),
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(collectionJsonLd).replace(/</g, '\\u003c') }}
      />
      <ProductsClient
        initialProducts={products}
        totalCount={totalCount}
        initialCategory={category}
      />
    </>
  );
}
