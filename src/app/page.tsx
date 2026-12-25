import type { Metadata } from 'next';
import SearchHero from '@/components/home/SearchHero';
import HomePageOptimized from '@/components/home/HomePageOptimized';
import ModelsStrip from '@/components/home/ModelsStrip';
import CompactBenefits from '@/components/home/CompactBenefits';
import {
  getCategoriesForSeo,
  getFeaturedProductsForHome,
  getFeaturedCombosForHome,
  getModelsForHome,
} from '@/lib/seo/queries';
import { SITE_NAME, SITE_DESCRIPTION, SITE_KEYWORDS } from '@/lib/seo/brand';
import { STORE_PICTURE } from '@/lib/seo/share';
import { getBaseUrl } from '@/lib/site';

export const revalidate = 600;

export const metadata: Metadata = {
  title: 'Repuestos para moto y servicio técnico en La Ceja',
  description: SITE_DESCRIPTION,
  keywords: SITE_KEYWORDS,
  alternates: { canonical: '/' },
  openGraph: {
    title: `${SITE_NAME} | Repuestos y servicio técnico`,
    description: SITE_DESCRIPTION,
    url: '/',
    type: 'website',
    locale: 'es_CO',
    images: [STORE_PICTURE],
  },
};

export default async function HomePage() {
  const [
    initialCategories,
    initialFeaturedProducts,
    initialFeaturedCombos,
    models,
  ] = await Promise.all([
    getCategoriesForSeo(),
    getFeaturedProductsForHome(8),
    getFeaturedCombosForHome(6),
    getModelsForHome(),
  ]);

  const baseUrl = getBaseUrl();
  const homeJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: SITE_NAME,
    url: baseUrl,
    description: SITE_DESCRIPTION,
    inLanguage: 'es-CO',
    isPartOf: { '@type': 'WebSite', url: baseUrl, name: SITE_NAME },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(homeJsonLd) }}
      />
      <HomePageOptimized
        initialCategories={initialCategories}
        initialFeaturedProducts={initialFeaturedProducts}
        initialFeaturedCombos={initialFeaturedCombos}
        searchHero={<SearchHero />}
        models={<ModelsStrip models={models} />}
        benefits={<CompactBenefits />}
      />
    </>
  );
}
