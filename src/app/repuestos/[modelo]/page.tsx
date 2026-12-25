import type { Metadata } from 'next';
import Form from 'next/form';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import PartsIndex from './PartsIndex';
import { ProductCard } from '@/components/ProductCard';
import { getProductCategoryLabel } from '@/constants/productCategories';
import { SITE_NAME } from '@/lib/seo/brand';
import { sharePicture } from '@/lib/seo/share';
import { getModelParts, getModelsForHome } from '@/lib/seo/queries';
import { getBaseUrl } from '@/lib/site';

export const revalidate = 600;

/** Each motorcycle is written on its first visit and then saved. */
export async function generateStaticParams() {
  return [];
}

type PageProps = {
  params: Promise<{ modelo: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { modelo } = await params;
  const model = await getModelParts(modelo);
  if (!model) return { title: 'Moto no encontrada' };

  const title = `Repuestos para ${model.name}`;
  const types = model.shelves.slice(0, 4).map(({ category }) => getProductCategoryLabel(category).toLowerCase());
  const description = `${title} con precio a la vista: ${new Intl.ListFormat('es').format(types)}. Tenemos ${model.count}, con envío a toda Colombia.`;
  const photo = model.shelves.flatMap(({ products }) => products).map((product) => product.images?.[0] || product.imageUrl).find(Boolean);
  return {
    title,
    description,
    alternates: { canonical: `/repuestos/${modelo}` },
    openGraph: {
      title: `${title} | ${SITE_NAME}`,
      description,
      url: `/repuestos/${modelo}`,
      type: 'website',
      locale: 'es_CO',
      images: [sharePicture(photo, title)],
    },
    twitter: { card: 'summary_large_image' },
  };
}

/** A shelf is as wide as its parts, so that several short ones share a row. */
const WIDTHS = [
  { shelf: 'col-span-1', parts: 'grid-cols-1' },
  { shelf: 'col-span-2', parts: 'grid-cols-2' },
  { shelf: 'col-span-2 sm:col-span-3', parts: 'grid-cols-2 sm:grid-cols-3' },
  { shelf: 'col-span-full', parts: 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4' },
];

export default async function ModelPage({ params }: PageProps) {
  const { modelo } = await params;
  const model = await getModelParts(modelo);
  if (!model) notFound();

  const { name, count, shelves } = model;
  const others = (await getModelsForHome()).filter(({ slug }) => slug !== modelo);
  const baseUrl = getBaseUrl();
  const collectionJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: `Repuestos para ${name}`,
    url: `${baseUrl}/repuestos/${modelo}`,
    inLanguage: 'es-CO',
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: count,
      itemListElement: shelves.flatMap(({ products }) => products).map((product, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        url: `${baseUrl}/products/${product.slug ?? product.id}`,
        name: product.name,
      })),
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(collectionJsonLd).replace(/</g, '\\u003c') }}
      />
      <header className="bg-gradient-to-br from-[#050F2C] via-[#0A2A66] to-[#0d3580] py-6 md:py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <h1 className="text-balance text-3xl font-black tracking-tight text-white md:text-5xl">Repuestos para {name}</h1>
          <p className="mt-2 text-sm text-[#C8DCEF] md:text-base">
            {count} {count === 1 ? 'repuesto' : 'repuestos'}, con envío a toda Colombia.
          </p>
          <Form action="/products" className="mt-5 flex max-w-xl gap-2">
            <input type="hidden" name="model" value={name} />
            <input
              type="search"
              name="q"
              aria-label={`Buscar repuestos para ${name}`}
              placeholder="Busca tu repuesto"
              className="min-h-[48px] min-w-0 flex-1 rounded-xl bg-white px-3 text-base text-slate-900 placeholder:text-slate-500 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5] sm:px-4"
            />
            <button
              type="submit"
              className="min-h-[48px] rounded-xl bg-[#D6B46A] px-4 font-bold text-[#07122E] transition-colors hover:bg-[#E3C684] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5] sm:px-5"
            >
              Buscar
            </button>
          </Form>
        </div>
      </header>

      <div className="bg-gray-50 dark:bg-[#070617]">
        <PartsIndex
          shelves={shelves.map(({ category, products }) => ({ id: category, label: getProductCategoryLabel(category), count: products.length }))}
        />

        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          <div className="grid grid-flow-dense grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4">
            {shelves.map(({ category, products }, shelf) => {
              const width = WIDTHS[Math.min(products.length, WIDTHS.length) - 1];
              return (
                <section
                  key={category}
                  id={category}
                  tabIndex={-1}
                  className={`row-span-2 grid scroll-mt-[calc(var(--menu-height,68px)+var(--index-height,57px)+1rem)] grid-rows-subgrid gap-y-3 focus:outline-none ${width.shelf}`}
                >
                  <h2 className="self-end text-lg font-bold leading-tight text-[#0A2A66] dark:text-slate-100">
                    {getProductCategoryLabel(category)}{' '}
                    <span className="font-medium text-slate-600 dark:text-slate-400">{products.length}</span>
                  </h2>
                  <div className={`grid gap-3 sm:gap-4 ${width.parts}`}>
                    {products.map((product, index) => (
                      <ProductCard key={product.id} product={product} priorityImage={shelf === 0 && index === 0} />
                    ))}
                  </div>
                </section>
              );
            })}
          </div>

          <div className="mt-12 grid gap-10 border-t border-slate-200 pt-8 dark:border-slate-800 md:grid-cols-2">
            <section>
              <h2 className="text-lg font-bold text-[#0A2A66] dark:text-slate-100">¿No ves el repuesto que buscas?</h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Escríbenos por WhatsApp y te ayudamos a encontrarlo.</p>
              <a
                href={`https://wa.me/573015271104?text=${encodeURIComponent(`Hola, tengo una ${name} y busco este repuesto: `)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-flex min-h-[44px] items-center rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-emerald-800"
              >
                Preguntar por WhatsApp
              </a>
            </section>
            {others.length > 0 && (
              <nav aria-labelledby="otras-motos">
                <h2 id="otras-motos" className="text-lg font-bold text-[#0A2A66] dark:text-slate-100">Repuestos para otras motos</h2>
                <ul className="mt-4 flex flex-wrap gap-2">
                  {others.map(({ slug, name: other, count: parts }) => (
                    <li key={slug}>
                      <Link
                        href={`/repuestos/${slug}`}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-[#0A2A66] transition-colors hover:border-[#2E5FA7] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-[#5B9BD5]"
                      >
                        {other}{' '}
                        <span className="font-medium text-slate-600 dark:text-slate-400">{parts}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
