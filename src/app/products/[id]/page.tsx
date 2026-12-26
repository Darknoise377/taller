import { cache } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { StarIcon } from '@heroicons/react/24/solid';
import BuyBox from '@/components/product/BuyBox';
import PartMotorcycles from '@/components/product/PartMotorcycles';
import ProductGallery from '@/components/product/ProductGallery';
import PurchaseFacts from '@/components/product/PurchaseFacts';
import RecentlyViewed from '@/components/product/RecentlyViewed';
import ShareButton from '@/components/product/ShareButton';
import { ProductCard } from '@/components/ProductCard';
import ProductReviews from '@/components/ProductReviews';
import { VideoPlayer } from '@/components/VideoPlayer';
import { getProductCategoryLabel, isProductCategory } from '@/constants/productCategories';
import { partFit } from '@/lib/catalog/partFit';
import { partBrand, partReference, readableName, readableText, shortName } from '@/lib/catalog/partName';
import { prisma } from '@/lib/prisma';
import { SITE_NAME, SITE_SHORT_NAME } from '@/lib/seo/brand';
import { fromDatabase, getRelatedParts, modelsOfPart } from '@/lib/seo/queries';
import { sharePicture } from '@/lib/seo/share';
import { isUUID } from '@/lib/seo/slug';
import { getBaseUrl } from '@/lib/site';
import { getOffersForPage } from '@/lib/store/getActiveOffers';
import { priceToday } from '@/lib/store/saleAppliesToProduct';
import type { Product } from '@/types/product';
import { formatCurrency } from '@/utils/formatCurrency';

interface ProductPageProps {
  params: Promise<{ id: string }>;
}

export const revalidate = 60;

/** Each part is written on its first visit and then saved. */
export async function generateStaticParams() {
  return [];
}

const getProduct = cache((address: string) =>
  fromDatabase(() => prisma.product.findUnique({
    where: isUUID(address) ? { id: address } : { slug: address },
    select: {
      id: true, slug: true, name: true, description: true, price: true, imageUrl: true, images: true, videoUrl: true, category: true,
      sizes: true, colors: true, tags: true, stock: true, sku: true, brand: true, diagramNumber: true, createdAt: true, updatedAt: true,
    },
  })));

/** With the offer of the day, so Google and the shared link say the price that the page shows. */
const getPrice = async (product: { id: string; category: string; price: number }) => priceToday(product, await getOffersForPage()).displayPrice;

/** Only the approved reviews. A page without them is still a good page. */
async function getReviews(productId: string) {
  try {
    const where = { productId, approved: true };
    const [stats, recent] = await Promise.all([
      prisma.review.aggregate({ where, _avg: { rating: true }, _count: { id: true } }),
      prisma.review.findMany({ where, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, rating: true, comment: true, author: true, createdAt: true, verifiedPurchase: true } }),
    ]);
    return { average: Math.round((stats._avg.rating ?? 0) * 10) / 10, count: stats._count.id, recent };
  } catch (error) {
    console.error('[producto] No se pudieron leer las reseñas:', error);
    return { average: 0, count: 0, recent: [] };
  }
}

const isVideo = (url: string | null) => !!url?.trim() && url !== 'null' && url !== 'undefined';

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { id } = await params;
  const product = await getProduct(id);
  if (!product) return { title: 'Producto no encontrado', description: 'Este producto no existe en la tienda.' };

  const name = shortName(product.name);
  const reference = partReference(product.sku);
  const price = await getPrice(product);
  const text = `${formatCurrency(price)}${reference ? `, referencia ${reference}` : ''}. ${readableText(product.description ?? '').replace(/\s+/g, ' ')}`.trim();
  const description = text.length > 155 ? `${text.slice(0, 154).replace(/\s+\S*$/, '')}…` : text;
  const url = `/products/${product.slug ?? product.id}`;
  return {
    title: { absolute: `${name} | ${SITE_SHORT_NAME}` },
    description,
    alternates: { canonical: url },
    openGraph: {
      title: name,
      description,
      url,
      // «product» goes in `other`: Next.js does not admit it here.
      images: [sharePicture(product.images[0] || product.imageUrl, name)],
    },
    twitter: { card: 'summary_large_image', title: name, description },
    other: {
      'og:type': 'product',
      'product:price:amount': String(price),
      'product:price:currency': 'COP',
      'product:availability': product.stock > 0 ? 'in stock' : 'out of stock',
      'product:condition': 'new',
      // The same code as in the list for Facebook (see productFeed).
      'product:retailer_item_id': product.id,
    },
  };
}

const absolute = (address: string) => /^https?:/.test(address) ? address : new URL(address, getBaseUrl()).href;
const script = (data: object) => ({ __html: JSON.stringify(data).replace(/</g, '\\u003c') });

export default async function ProductPage({ params }: ProductPageProps) {
  const { id: address } = await params;
  const saved = await getProduct(address);
  if (!saved) notFound();
  if (isUUID(address) && saved.slug) permanentRedirect(`/products/${saved.slug}`);

  const category = isProductCategory(saved.category) ? saved.category : 'accesorios';
  const product: Product = {
    id: saved.id,
    slug: saved.slug ?? undefined,
    name: saved.name,
    price: saved.price,
    currency: 'COP',
    imageUrl: saved.images[0] || saved.imageUrl || undefined,
    category,
    sizes: [],
    colors: [],
    stock: saved.stock,
  };
  const [price, related, reviews] = await Promise.all([
    getPrice(saved),
    getRelatedParts(saved).catch((error) => {
      console.error('[producto] No se pudieron leer los repuestos relacionados:', error);
      return null;
    }),
    getReviews(saved.id),
  ]);

  const name = shortName(saved.name);
  const reference = partReference(saved.sku);
  const brand = partBrand(saved.brand, saved.name);
  const models = modelsOfPart(saved);
  const listed = partFit(saved.sizes);
  const fit = listed.motorcycles.length || listed.universal.length ? listed : { ...listed, motorcycles: models.map((model) => model.name) };
  const compatible = [...fit.motorcycles, ...fit.universal].join(', ');
  const measures = fit.measures.join(', ');
  const color = saved.colors.map(readableName).join(', ');
  const description = readableText(saved.description ?? '');
  const images = saved.images.length ? saved.images : saved.imageUrl ? [saved.imageUrl] : [];
  const url = `${getBaseUrl()}/products/${saved.slug ?? saved.id}`;
  const label = getProductCategoryLabel(category);

  const facts = ([
    ['Referencia', reference], ['Marca', brand], ['Tipo de repuesto', label], ['Medidas', measures], ['Color', color], ['Número en el diagrama', saved.diagramNumber],
  ] as const).filter(([, value]) => value);

  const productJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    url,
    name,
    image: images.map(absolute),
    description: description || name,
    sku: saved.sku?.trim() || saved.id,
    ...(reference && { mpn: reference }),
    category: label,
    ...(brand && { brand: { '@type': 'Brand', name: brand } }),
    offers: {
      '@type': 'Offer',
      url,
      priceCurrency: 'COP',
      price,
      itemCondition: 'https://schema.org/NewCondition',
      availability: `https://schema.org/${saved.stock > 0 ? 'InStock' : 'OutOfStock'}`,
      seller: { '@type': 'Organization', name: SITE_NAME },
    },
    additionalProperty: ([['Compatible con', compatible], ['Medidas', measures], ['Color', color]] as const)
      .filter(([, value]) => value).map(([property, value]) => ({ '@type': 'PropertyValue', name: property, value })),
    ...(reviews.count > 0 && {
      aggregateRating: { '@type': 'AggregateRating', ratingValue: reviews.average, reviewCount: reviews.count, bestRating: 5, worstRating: 1 },
      review: reviews.recent.slice(0, 5).map((review) => ({
        '@type': 'Review',
        author: { '@type': 'Person', name: review.author },
        datePublished: review.createdAt.toISOString().slice(0, 10),
        reviewBody: review.comment ?? '',
        reviewRating: { '@type': 'Rating', ratingValue: review.rating, bestRating: 5, worstRating: 1 },
      })),
    }),
  };
  const trail = [['Inicio', '/'], ['Productos', '/products'], [label, `/products/category/${category}`]] as const;
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [...trail.map(([step, href]) => ({ name: step, item: absolute(href) })), { name, item: url }]
      .map((step, index) => ({ '@type': 'ListItem', position: index + 1, ...step })),
  };

  return (
    <div className="bg-white text-slate-900 dark:bg-[#070617] dark:text-slate-100">
      <script type="application/ld+json" dangerouslySetInnerHTML={script(productJsonLd)} />
      <script type="application/ld+json" dangerouslySetInnerHTML={script(breadcrumbJsonLd)} />

      <div className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-3 py-2">
          <nav aria-label="Miga de pan" className="min-w-0">
            <ol className="flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-400">
              {trail.map(([step, href], index) => (
                <li key={href} className={`items-center gap-1.5 ${index === 1 ? 'hidden sm:flex' : 'flex min-w-0'}`}>
                  {index > 0 && <span aria-hidden="true">/</span>}
                  <Link href={href} className="truncate py-2 hover:text-[#0A2A66] hover:underline dark:hover:text-white">{step}</Link>
                </li>
              ))}
            </ol>
          </nav>
          <ShareButton title={name} />
        </div>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_30rem] lg:gap-12">
          <div className="lg:sticky lg:top-[calc(var(--menu-height,68px)+1rem)] lg:self-start">
            <ProductGallery images={images.length ? images : ['/logo-ar.svg']} name={name} />
          </div>

          <div className="min-w-0 space-y-5">
            <div>
              <h1 className="text-balance text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl">{name}</h1>
              {(brand || reference) && (
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                  {[brand && `Marca ${brand}`, reference && `referencia ${reference}`].filter(Boolean).join(', ').replace(/^r/, 'R')}
                </p>
              )}
              {reviews.count > 0 && (
                <a href="#resenas" className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold hover:underline">
                  <StarIcon aria-hidden="true" className="size-5 text-amber-500" />
                  {reviews.average.toLocaleString('es-CO')} de 5 ({reviews.count} {reviews.count === 1 ? 'reseña' : 'reseñas'})
                </a>
              )}
            </div>

            <BuyBox product={product} name={name}>
              <PartMotorcycles
                fit={fit}
                question={`Hola, ¿este repuesto le sirve a mi moto? ${name}${reference ? ` (referencia ${reference})` : ''} ${url}\nMi moto es: `}
              />
            </BuyBox>

            <PurchaseFacts />

            {isVideo(saved.videoUrl) && <VideoPlayer src={saved.videoUrl!} poster={product.imageUrl} className="aspect-video w-full" />}

            {description && (
              <section>
                <h2 className="text-lg font-bold">Descripción</h2>
                <p className="mt-2 whitespace-pre-line leading-relaxed text-slate-700 dark:text-slate-300">{description}</p>
              </section>
            )}

            <section>
              <h2 className="text-lg font-bold">Ficha técnica</h2>
              <dl className="mt-2 divide-y divide-slate-200 text-sm dark:divide-slate-800">
                {facts.map(([fact, value]) => (
                  <div key={fact} className="flex gap-4 py-2.5">
                    <dt className="w-36 shrink-0 text-slate-600 dark:text-slate-400">{fact}</dt>
                    <dd className="min-w-0 break-words font-semibold">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
        </div>

        {related && related.products.length > 0 && (
          <section aria-labelledby="relacionados" className="mt-14">
            <div className="flex items-end justify-between gap-4">
              <h2 id="relacionados" className="text-xl font-bold text-[#0A2A66] dark:text-white">{related.title}</h2>
              <Link href={related.href} className="shrink-0 py-1 text-sm font-semibold text-[#2E5FA7] underline dark:text-[#8FB6EA]">Ver todos</Link>
            </div>
            <div className="-mx-4 mt-4 grid snap-x scroll-px-4 auto-cols-[46%] grid-flow-col gap-3 overflow-x-auto px-4 pb-3 sm:mx-0 sm:auto-cols-auto sm:grid-flow-row sm:grid-cols-3 sm:gap-4 sm:px-0 lg:grid-cols-4">
              {related.products.map((part) => <div key={part.id} className="flex snap-start"><ProductCard product={part} /></div>)}
            </div>
          </section>
        )}

        <ProductReviews productId={saved.id} address={`/products/${saved.slug ?? saved.id}`} reviews={reviews.recent} />
        <RecentlyViewed id={saved.id} slug={product.slug} name={saved.name} imageUrl={product.imageUrl} className="mt-14" />
      </div>
    </div>
  );
}
