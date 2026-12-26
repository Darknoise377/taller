import Link from 'next/link';
import ComboCard from '@/components/ComboCard';
import { readableName } from '@/lib/catalog/partName';
import { getActiveCombosList } from '@/lib/seo/queries';
import { getBaseUrl } from '@/lib/site';

export const revalidate = 600;

export default async function CombosPage() {
  const combos = await getActiveCombosList();
  const itemListJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Combos de repuestos',
    numberOfItems: combos.length,
    itemListElement: combos.map((combo, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      url: `${getBaseUrl()}/combos/${combo.slug}`,
      name: readableName(combo.name),
    })),
  };

  return (
    <div className="bg-white dark:bg-[#070617]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListJsonLd).replace(/</g, '\\u003c') }} />
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <h1 className="text-3xl font-extrabold tracking-tight text-[#0A2A66] dark:text-white">Combos de repuestos</h1>
        <p className="mt-2 max-w-2xl text-slate-600 dark:text-slate-400">Piezas que se cambian juntas, en una sola compra.</p>
        {combos.length > 0 ? (
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {combos.map((combo) => <ComboCard key={combo.id} combo={combo} />)}
          </div>
        ) : (
          <p className="mt-10 text-lg">Ahora no hay combos. <Link href="/products" className="font-semibold text-[#2E5FA7] underline dark:text-[#8FB6EA]">Ver los repuestos</Link></p>
        )}
      </div>
    </div>
  );
}
