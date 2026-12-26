import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ComboBuy from '@/components/product/ComboBuy';
import ProductGallery from '@/components/product/ProductGallery';
import PurchaseFacts from '@/components/product/PurchaseFacts';
import ShareButton from '@/components/product/ShareButton';
import { readableName, readableText, shortName } from '@/lib/catalog/partName';
import { SITE_NAME } from '@/lib/seo/brand';
import { getComboBySlugForSeo } from '@/lib/seo/queries';
import { sharePicture } from '@/lib/seo/share';
import { toAbsoluteImageUrl } from '@/lib/seo/urls';
import { getBaseUrl } from '@/lib/site';
import { formatCurrency } from '@/utils/formatCurrency';

export const revalidate = 600;

/** Each combo is written on its first visit and then saved. */
export async function generateStaticParams() {
  return [];
}

type PageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const combo = await getComboBySlugForSeo((await params).slug);
  if (!combo) return { title: 'Combo no encontrado' };

  const title = readableName(combo.name);
  const description = readableText(combo.description).slice(0, 160);
  const url = `/combos/${combo.slug}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: 'website', locale: 'es_CO', images: [sharePicture(combo.imageUrl || combo.images?.[0], title)] },
    twitter: { card: 'summary_large_image', title, description },
  };
}

const script = (data: object) => ({ __html: JSON.stringify(data).replace(/</g, '\\u003c') });

export default async function ComboDetailPage({ params }: PageProps) {
  const combo = await getComboBySlugForSeo((await params).slug);
  if (!combo) notFound();

  const name = readableName(combo.name);
  const images = [...new Set([combo.imageUrl, ...(combo.images ?? [])].filter((image): image is string => !!image))];
  const savings = combo.originalPrice - combo.price;
  const baseUrl = getBaseUrl();
  const url = `${baseUrl}/combos/${combo.slug}`;

  const productJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name,
    description: readableText(combo.description),
    url,
    image: images.map((image) => toAbsoluteImageUrl(image)),
    sku: combo.id,
    offers: {
      '@type': 'Offer',
      url,
      priceCurrency: combo.currency || 'COP',
      price: combo.price,
      availability: `https://schema.org/${combo.stock > 0 ? 'InStock' : 'OutOfStock'}`,
      seller: { '@type': 'Organization', name: SITE_NAME },
    },
  };
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [['Inicio', baseUrl], ['Combos', `${baseUrl}/combos`], [name, url]].map(([step, item], index) => ({ '@type': 'ListItem', position: index + 1, name: step, item })),
  };

  return (
    <div className="bg-white text-slate-900 dark:bg-[#070617] dark:text-slate-100">
      <script type="application/ld+json" dangerouslySetInnerHTML={script(productJsonLd)} />
      <script type="application/ld+json" dangerouslySetInnerHTML={script(breadcrumbJsonLd)} />

      <div className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-3 py-2 text-sm text-slate-600 dark:text-slate-400">
          <nav aria-label="Miga de pan" className="flex items-center gap-1.5">
            <Link href="/" className="py-2 hover:underline">Inicio</Link>
            <span aria-hidden="true">/</span>
            <Link href="/combos" className="py-2 hover:underline">Combos</Link>
          </nav>
          <ShareButton title={name} />
        </div>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_30rem] lg:gap-12">
          <div className="lg:sticky lg:top-[calc(var(--menu-height,68px)+1rem)] lg:self-start">
            <ProductGallery images={images.length ? images : ['/logo-ar.svg']} name={name} />
          </div>

          <div className="min-w-0 space-y-5">
            <h1 className="text-balance text-2xl font-extrabold leading-tight tracking-tight sm:text-3xl">{name}</h1>
            <div>
              <p className="flex flex-wrap items-baseline gap-x-3">
                <span className="text-4xl font-black tracking-tight tabular-nums text-[#0A2A66] dark:text-white">{formatCurrency(combo.price)}</span>
                {savings > 0 && <s className="text-lg text-slate-500 dark:text-slate-400"><span className="sr-only">Antes </span>{formatCurrency(combo.originalPrice)}</s>}
              </p>
              {savings > 0 && <p className="mt-1 font-semibold text-emerald-700 dark:text-emerald-400">Ahorras {formatCurrency(savings)} frente a comprar cada pieza</p>}
              <p className="mt-1 text-sm font-semibold text-slate-700 dark:text-slate-300">
                {combo.stock <= 0 ? 'Agotado' : combo.stock === 1 ? 'Queda 1 combo' : combo.stock <= 5 ? `Quedan ${combo.stock} combos` : 'Disponible'}
              </p>
            </div>

            <ComboBuy combo={combo} name={name} />

            <section>
              <h2 className="text-lg font-bold">Qué trae</h2>
              <ul className="mt-2 divide-y divide-slate-200 dark:divide-slate-800">
                {combo.items.map(({ id, quantity, product }) => {
                  const photo = product.images?.[0] ?? product.imageUrl;
                  return (
                    <li key={id}>
                      <Link href={`/products/${product.id}`} className="flex items-center gap-3 py-2.5 hover:underline">
                        <span className="relative size-14 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700">
                          {photo && <Image src={photo} alt="" fill sizes="56px" className="object-contain" />}
                        </span>
                        <span className="text-sm font-medium">{quantity} × {shortName(product.name)}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
              {combo.surpriseGift && <p className="mt-2 text-sm font-semibold text-[#8B1E2F] dark:text-[#f1d69c]">Y un regalo sorpresa{combo.surpriseGift.hint ? `. Una pista: ${combo.surpriseGift.hint.replace(/^"|"$/g, '')}` : '.'}</p>}
            </section>

            <PurchaseFacts />

            <section>
              <h2 className="text-lg font-bold">Descripción</h2>
              <p className="mt-2 whitespace-pre-line leading-relaxed text-slate-700 dark:text-slate-300">{readableText(combo.description)}</p>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
