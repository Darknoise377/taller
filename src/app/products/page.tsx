import type { Metadata } from 'next';
import ProductsClient from './products-client';
import { readableName } from '@/lib/catalog/partName';
import { getCatalogProducts } from '@/lib/seo/queries';
import { getBaseUrl } from '@/lib/site';
import { SITE_NAME, SITE_DESCRIPTION } from '@/lib/seo/brand';
import { STORE_PICTURE } from '@/lib/seo/share';

// Saved page: filters and searches are resolved in the browser, and a price or stock change renews it (see refreshStorefront).
export const revalidate = 600;

export const metadata: Metadata = {
  title: 'Catálogo de repuestos y accesorios para moto',
  description:
    'Compra repuestos y accesorios para moto en Colombia. Consulta precios, stock y referencias disponibles en nuestro catálogo online.',
  alternates: { canonical: '/products' },
  openGraph: {
    title: `Catálogo de repuestos | ${SITE_NAME}`,
    description: SITE_DESCRIPTION,
    url: '/products',
    type: 'website',
    locale: 'es_CO',
    images: [STORE_PICTURE],
  },
  twitter: {
    card: 'summary_large_image',
    title: `Catálogo de repuestos y accesorios para moto | ${SITE_NAME}`,
    description: SITE_DESCRIPTION,
  },
};

export default async function ProductsPage() {
  const { products, totalCount } = await getCatalogProducts({ limit: 24 });
  const baseUrl = getBaseUrl();

  const collectionJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Catálogo de repuestos y accesorios',
    url: `${baseUrl}/products`,
    description: SITE_DESCRIPTION,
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
      <ProductsClient initialProducts={products} totalCount={totalCount} />
    </>
  );
}
