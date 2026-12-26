'use client';

import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { AdjustmentsHorizontalIcon } from '@heroicons/react/24/outline';
import IntentLink from '@/components/IntentLink';
import { ProductCard } from '@/components/ProductCard';
import Sheet from '@/components/Sheet';
import { catalogHref, getProductCategoryDescription, getProductCategoryLabel, isProductCategory } from '@/constants/productCategories';
import { useStoreMenu } from '@/hooks/useStoreMenu';
import { catalogTitle, ORDERS, readFilters } from '@/lib/catalog/filters';
import { whatsapp } from '@/lib/store/contact';
import type { Product } from '@/types/product';

const PAGE = 24;
/** From here on the next ones wait for a tap, so the visitor can reach the end of the page. */
const ENOUGH = 72;
const GRID = 'grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4';
const FOCUS = 'focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5]';
const FIELD = `h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 dark:border-slate-600 dark:bg-[#07122e] dark:text-slate-100 ${FOCUS}`;
const LABEL = 'mb-1.5 block text-sm font-semibold text-slate-800 dark:text-slate-200';
const ACTION = `inline-flex min-h-[48px] items-center justify-center rounded-xl bg-[#0A2A66] px-6 font-bold text-white transition-colors hover:bg-[#123a85] dark:bg-[#2E5FA7] dark:hover:bg-[#3a6fbd] ${FOCUS}`;
const PLAIN = `min-h-[44px] rounded font-semibold text-[#2E5FA7] underline dark:text-[#8FB6EA] ${FOCUS}`;

/** The parts that answer to some filters. */
interface List { filters: string; products: Product[]; total: number; alike: boolean }
type Change = (changes: Record<string, string>) => void;

/** What somebody was looking at, to give it back in the same place when they return from a part. */
let left: { path: string; list: List; when: number } | null = null;
const MEMORY = 10 * 60_000;

async function askParts(filters: string, category: string | undefined, page: number, signal?: AbortSignal) {
  const params = new URLSearchParams(filters);
  if (category) params.set('category', category);
  if (!params.has('sort')) params.set('sort', params.has('q') || params.has('model') ? 'relevance' : 'newest');
  params.set('page', String(page));
  params.set('limit', String(PAGE));
  const answer = await fetch(`/api/products?${params}`, { signal });
  if (!answer.ok) throw new Error('No se pudieron cargar los repuestos');
  return await answer.json() as { items: Product[]; total: number; exact?: boolean };
}

/** The filters live in the address, so they can be shared and «back» undoes them. It is apart because a saved page does not know its address. */
function FollowAddress({ onFilters }: { onFilters: (filters: string) => void }) {
  const address = useSearchParams()?.toString() ?? '';
  useLayoutEffect(() => onFilters(readFilters(new URLSearchParams(address))), [address, onFilters]);
  return null;
}

function Order({ read, onChange }: { read: URLSearchParams; onChange: Change }) {
  return (
    <select aria-label="Ordenar" value={read.get('sort') ?? ''} onChange={(event) => onChange({ sort: event.target.value })} className={FIELD}>
      <option value="">{read.has('q') || read.has('model') ? 'Lo que mejor responde' : 'Orden de la tienda'}</option>
      {Object.entries(ORDERS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select>
  );
}

function Fields({ read, onChange }: { read: URLSearchParams; onChange: Change }) {
  const { models } = useStoreMenu();
  const [model, min, max] = ['model', 'minPrice', 'maxPrice'].map((name) => read.get(name) ?? '');
  const names = models.map(({ name }) => name);
  const price = (form: HTMLFormElement) => {
    const [minPrice, maxPrice] = ['min', 'max'].map((name) => String(new FormData(form).get(name)).replace(/\D/g, ''));
    if (minPrice !== min || maxPrice !== max) onChange({ minPrice, maxPrice });
  };
  return (
    <div className="space-y-5">
      <label className="block">
        <span className={LABEL}>Tu moto</span>
        <select value={model} onChange={(event) => onChange({ model: event.target.value })} className={FIELD}>
          <option value="">Todas</option>
          {(model && !names.includes(model) ? [model, ...names] : names).map((name) => <option key={name}>{name}</option>)}
        </select>
      </label>
      <form
        key={`${min}-${max}`}
        onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); price(event.currentTarget); }}
        onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) price(event.currentTarget); }}
      >
        <fieldset>
          <legend className={LABEL}>Precio</legend>
          <div className="flex gap-2">
            <input name="min" aria-label="Precio desde" placeholder="Desde" inputMode="numeric" autoComplete="off" defaultValue={min} className={FIELD} />
            <input name="max" aria-label="Precio hasta" placeholder="Hasta" inputMode="numeric" autoComplete="off" defaultValue={max} className={FIELD} />
          </div>
        </fieldset>
        <button type="submit" className="sr-only">Aplicar precio</button>
      </form>
      <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
        <input type="checkbox" checked={read.has('inStock')} onChange={(event) => onChange({ inStock: event.target.checked ? '1' : '' })} className="size-5 accent-[#0A2A66] dark:accent-[#5B9BD5]" />
        Solo disponibles
      </label>
    </div>
  );
}

function Skeletons({ count }: { count: number }) {
  return Array.from({ length: count }, (_, index) => (
    <div key={index} aria-hidden="true" className="animate-pulse overflow-hidden rounded-2xl border border-slate-200 motion-reduce:animate-none dark:border-slate-800">
      <div className="aspect-square bg-slate-200 dark:bg-slate-800" />
      <div className="space-y-3 p-3 sm:p-4">
        <div className="h-4 rounded bg-slate-200 dark:bg-slate-800" />
        <div className="h-4 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
        <div className="h-11 rounded-xl bg-slate-200 dark:bg-slate-800" />
      </div>
    </div>
  ));
}

function AskByWhatsApp({ wanted }: { wanted: string }) {
  return (
    <a href={whatsapp(`Hola, busco «${wanted}» y no lo encuentro en la página. ¿Lo tienen?`)} target="_blank" rel="noopener noreferrer" className={`inline-flex min-h-[48px] items-center rounded-xl bg-emerald-700 px-5 font-bold text-white transition-colors hover:bg-emerald-800 ${FOCUS}`}>
      Preguntar por WhatsApp
    </a>
  );
}

export default function ProductsClient({ initialProducts, totalCount, initialCategory }: { initialProducts: Product[]; totalCount: number; initialCategory?: string }) {
  const path = usePathname();
  const { categories, models } = useStoreMenu();
  const [filters, setFilters] = useState('');
  const [list, setList] = useState<List>(() => left?.path === path && Date.now() - left.when < MEMORY ? left.list : { filters: '', products: initialProducts, total: totalCount, alike: false });
  const [failed, setFailed] = useState(false);
  const [growing, setGrowing] = useState<'no' | 'yes' | 'failed'>('no');
  const [attempt, setAttempt] = useState(0);
  const [sheet, setSheet] = useState(false);
  const counted = useRef('');
  const end = useRef<HTMLButtonElement>(null);

  const read = new URLSearchParams(filters);
  const words = read.get('q') ?? read.get('model') ?? '';
  const category = initialCategory ?? read.get('category') ?? '';
  const label = isProductCategory(category) ? getProductCategoryLabel(category) : '';
  const wanted = [read.get('q') ?? label, read.has('model') && `para ${read.get('model')}`].filter(Boolean).join(' ');
  const chosen = ['q', 'model', 'inStock', 'minPrice', 'maxPrice'].filter((name) => read.has(name)).length;
  const waiting = list.filters !== filters;
  const { products, total } = list;

  useEffect(() => {
    if (list.filters === filters) return;
    setGrowing('no');
    if (!filters) {
      setList({ filters, products: initialProducts, total: totalCount, alike: false });
      return;
    }
    const request = new AbortController();
    setFailed(false);
    askParts(filters, initialCategory, 1, request.signal).then(({ items, total: found, exact }) => {
      const alike = exact === false && found > 0;
      setList({ filters, products: items, total: found, alike });
      if (words.length < 2 || counted.current === words) return;
      counted.current = words;
      fetch('/api/analytics/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // The panel counts as «sin resultados» what they look for and the store does not have.
        body: JSON.stringify({ query: words, results: alike ? 0 : found }),
      }).catch(() => { /* a search that is not counted changes nothing for the visitor */ });
    }).catch(() => { if (!request.signal.aborted) setFailed(true); });
    return () => request.abort();
  }, [filters, attempt, list.filters, initialCategory, initialProducts, totalCount, words]);

  useEffect(() => {
    if (path && list.filters === filters) left = { path, list, when: Date.now() };
  }, [path, list, filters]);

  const grow = useCallback(async () => {
    setGrowing('yes');
    try {
      const { items, total: found } = await askParts(filters, initialCategory, Math.floor(products.length / PAGE) + 1);
      const fresh = items.filter((item) => !products.some(({ id }) => id === item.id));
      setList((current) => current.products === products ? { ...current, products: [...products, ...fresh], total: fresh.length ? found : products.length } : current);
      setGrowing('no');
    } catch {
      setGrowing('failed');
    }
  }, [filters, initialCategory, products]);

  useEffect(() => {
    if (!end.current || growing !== 'no' || products.length >= ENOUGH) return;
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) grow(); }, { rootMargin: '600px' });
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [grow, growing, products.length, waiting]);

  const change: Change = (changes) => {
    const next = new URLSearchParams(filters);
    for (const [name, value] of Object.entries(changes)) {
      if (value) next.set(name, value);
      else next.delete(name);
    }
    const query = next.toString();
    window.history.pushState(null, '', query ? `?${query}` : window.location.pathname);
  };
  const clear = () => change({ q: '', model: '', inStock: '', minPrice: '', maxPrice: '' });
  const count = waiting ? (failed ? '' : 'Buscando…') : `${total} ${total === 1 ? 'repuesto' : 'repuestos'}`;
  const description = !filters && initialCategory ? getProductCategoryDescription(initialCategory) : '';

  const type = (value: string, name: string, chip: boolean) => {
    const here = value === category;
    return (
      <IntentLink
        key={value}
        href={catalogHref(value, read)}
        aria-current={here ? 'page' : undefined}
        className={chip
          ? `relative flex min-h-[40px] items-center whitespace-nowrap rounded-full px-4 text-sm font-semibold ${here ? 'bg-[#0A2A66] text-white dark:bg-[#2E5FA7]' : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100'} ${FOCUS}`
          : `relative flex min-h-[36px] items-center rounded-lg px-2 text-sm leading-tight ${here ? 'bg-slate-100 font-bold text-[#0A2A66] dark:bg-white/10 dark:text-white' : 'text-slate-700 hover:text-[#2E5FA7] hover:underline dark:text-slate-300 dark:hover:text-[#8FB6EA]'} ${FOCUS}`}
      >
        {name}
      </IntentLink>
    );
  };
  const types = (chip: boolean) => [type('', 'Todos', chip), ...categories.map((value) => type(value, getProductCategoryLabel(value), chip))];

  return (
    <div className="bg-white text-slate-900 dark:bg-[#070617] dark:text-slate-100">
      <Suspense fallback={null}><FollowAddress onFilters={setFilters} /></Suspense>
      <div className="mx-auto max-w-7xl px-4 pb-16 pt-5 sm:px-6 lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-8 lg:px-8 lg:pt-8">
        <div className="flex items-end justify-between gap-6 lg:col-start-2">
          <div className="min-w-0">
            <h1 className="text-balance break-words text-2xl font-extrabold tracking-tight text-[#0A2A66] dark:text-white md:text-3xl">{catalogTitle(filters, initialCategory)}</h1>
            {description && <p className="mt-1 max-w-2xl text-slate-700 dark:text-slate-300">{description}</p>}
            <p className="mt-1 text-slate-600 dark:text-slate-400">
              <span role="status">{count}</span>
              {chosen > 0 && <button type="button" onClick={clear} className={`ml-3 ${PLAIN}`}>Quitar filtros</button>}
            </p>
          </div>
          <div className="hidden w-60 shrink-0 lg:block"><Order read={read} onChange={change} /></div>
        </div>

        <div className="sticky top-[var(--menu-height,68px)] z-30 -mx-4 mt-3 flex gap-2 border-b border-slate-200 bg-white py-2 pl-4 dark:border-slate-800 dark:bg-[#070617] sm:-mx-6 sm:pl-6 lg:hidden">
          <button type="button" aria-haspopup="dialog" onClick={() => setSheet(true)} className={`flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-slate-400 px-3.5 text-sm font-semibold dark:border-slate-500 ${FOCUS}`}>
            <AdjustmentsHorizontalIcon aria-hidden="true" className="size-5" />
            Filtrar{chosen > 0 && ` (${chosen})`}
          </button>
          <nav aria-label="Tipos de repuesto" className="flex gap-2 overflow-x-auto pr-4 [scrollbar-width:none]">{types(true)}</nav>
        </div>

        <aside aria-label="Filtros" className="hidden lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:block">
          <div className="sticky top-[calc(var(--menu-height,72px)+1.5rem)] max-h-[calc(100dvh-var(--menu-height,72px)-2.5rem)] -ml-3 overflow-y-auto pb-2 pl-3 pr-2 pt-1 [scrollbar-width:thin]">
            <Fields read={read} onChange={change} />
            <nav aria-labelledby="tipos" className="mt-5">
              <h2 id="tipos" className={LABEL}>Tipo de repuesto</h2>
              <div className="-ml-2">{types(false)}</div>
            </nav>
          </div>
        </aside>

        <div className="mt-4 lg:col-start-2 lg:mt-6">
          {!waiting && list.alike && (
            <div role="status" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-100">
              <p>Nada coincide con todo lo que escribiste. Esto es lo más parecido: revisa que sirva para tu moto.</p>
              <AskByWhatsApp wanted={wanted} />
            </div>
          )}

          {waiting && failed ? (
            <div className="py-16 text-center">
              <p className="text-lg font-bold">No pudimos cargar los repuestos</p>
              <p className="mt-1 text-slate-600 dark:text-slate-400">Revisa tu conexión y vuelve a intentarlo.</p>
              <button type="button" onClick={() => setAttempt(attempt + 1)} className={`mt-5 ${ACTION}`}>Intentar de nuevo</button>
            </div>
          ) : waiting ? (
            <div className={GRID}><Skeletons count={8} /></div>
          ) : products.length > 0 ? (
            <>
              <div className={GRID}>
                {products.map((product, index) => <ProductCard key={product.id} product={product} priorityImage={index === 0} />)}
                {growing === 'yes' && <Skeletons count={4} />}
              </div>
              {products.length < total && (
                <p className="mt-8 text-center">
                  <button ref={end} type="button" disabled={growing === 'yes'} onClick={grow} className={`${ACTION} disabled:opacity-60`}>
                    {growing === 'yes' ? 'Cargando…' : growing === 'failed' ? 'No cargaron. Intentar de nuevo' : `Ver más repuestos (${total - products.length})`}
                  </button>
                </p>
              )}
            </>
          ) : (
            <div className="mx-auto max-w-lg py-12 text-center">
              <p className="text-lg font-bold">{wanted ? 'No lo encontramos en la página' : 'Ningún repuesto cumple esos filtros'}</p>
              {wanted && (
                <>
                  <p className="mt-1 text-slate-600 dark:text-slate-400">Escríbenos por WhatsApp y te ayudamos a encontrarlo.</p>
                  <div className="mt-5"><AskByWhatsApp wanted={wanted} /></div>
                </>
              )}
              {chosen > 0 && <p className="mt-4"><button type="button" onClick={clear} className={PLAIN}>Quitar filtros</button></p>}
              {models.length > 0 && (
                <nav aria-labelledby="otras" className="mt-10">
                  <h2 id="otras" className="font-bold">O mira lo que hay para tu moto</h2>
                  <ul className="mt-3 flex flex-wrap justify-center gap-2">
                    {models.map(({ slug, name }) => (
                      <li key={slug}><IntentLink href={`/repuestos/${slug}`} className={`relative flex min-h-[44px] items-center rounded-full border border-slate-300 px-4 text-sm font-semibold hover:border-[#2E5FA7] dark:border-slate-600 dark:hover:border-[#5B9BD5] ${FOCUS}`}>{name}</IntentLink></li>
                    ))}
                  </ul>
                </nav>
              )}
            </div>
          )}
        </div>
      </div>

      {sheet && (
        <Sheet title="Filtrar y ordenar" onClose={() => setSheet(false)}>
          <Fields read={read} onChange={change} />
          <p className={`mt-4 ${LABEL}`}>Ordenar</p>
          <Order read={read} onChange={change} />
          <button type="button" onClick={(event) => event.currentTarget.closest('dialog')?.close()} className={`mt-6 w-full ${ACTION}`}>
            {waiting ? 'Buscando…' : `Ver ${total} ${total === 1 ? 'repuesto' : 'repuestos'}`}
          </button>
        </Sheet>
      )}
    </div>
  );
}
