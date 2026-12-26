'use client';

import IntentLink from '@/components/IntentLink';
import { PRODUCT_CATEGORY_LABELS } from '@/constants/productCategories';
import { useStoreMenu } from '@/hooks/useStoreMenu';

const TITLE = 'font-bold text-[#0A2A66] dark:text-white';
const FOCUS = 'focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5]';

/** The two questions of the counter, which motorcycle and which part. The same on a phone and on a computer. */
export default function PartsMenu({ onPick }: { onPick?: () => void }) {
  const { models, categories } = useStoreMenu();
  return (
    <div className="grid gap-6 md:grid-cols-2 md:gap-10">
      {models.length > 0 && (
        <section>
          <h3 className={TITLE}>¿Qué moto tienes?</h3>
          <ul className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-3">
            {models.map(({ slug, name, count }) => (
              <li key={slug}>
                <IntentLink href={`/repuestos/${slug}`} onClick={onPick} className={`relative block rounded-xl border border-slate-300 px-3 py-2.5 transition-colors hover:border-[#2E5FA7] hover:bg-slate-50 dark:border-slate-700 dark:hover:border-[#5B9BD5] dark:hover:bg-white/5 ${FOCUS}`}>
                  <span className="block font-semibold">{name}</span>{' '}
                  <span className="block text-sm text-slate-600 dark:text-slate-400">{count} {count === 1 ? 'repuesto' : 'repuestos'}</span>
                </IntentLink>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h3 className={TITLE}>¿Qué repuesto necesitas?</h3>
        <ul className="mt-1.5 grid grid-cols-2 gap-x-4 lg:grid-cols-3">
          {categories.map((category) => (
            <li key={category}>
              <IntentLink href={`/products/category/${category}`} onClick={onPick} className={`relative flex min-h-[44px] items-center rounded-lg leading-tight transition-colors hover:text-[#2E5FA7] hover:underline dark:hover:text-[#8FB6EA] md:min-h-[38px] ${FOCUS}`}>
                {PRODUCT_CATEGORY_LABELS[category]}
              </IntentLink>
            </li>
          ))}
        </ul>
        <IntentLink href="/products" onClick={onPick} className={`relative mt-3 flex min-h-[48px] items-center justify-center rounded-xl bg-[#0A2A66] px-5 font-bold text-white transition hover:bg-[#123a85] dark:bg-[#2E5FA7] dark:hover:bg-[#3a6fbd] md:inline-flex ${FOCUS}`}>
          Ver todos los repuestos
        </IntentLink>
      </section>
    </div>
  );
}
