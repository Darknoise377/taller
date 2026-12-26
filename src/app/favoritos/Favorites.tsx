'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import PartsMenu from '@/components/PartsMenu';
import { ProductCard } from '@/components/ProductCard';
import { useWishlist } from '@/hooks/useWishlist';
import type { Product } from '@/types/product';

const GRID = 'mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4';
/** What `/api/products` gives at once. */
const MOST = 100;
const never = () => () => {};

export function FavoriteParts({ products }: { products: Product[] }) {
  if (products.length) return <div className={GRID}>{products.map((product) => <ProductCard key={product.id} product={product} />)}</div>;
  return (
    <>
      <p className="mb-9 mt-3 max-w-2xl text-lg text-slate-700 dark:text-slate-300">Todavía no has guardado repuestos. Toca el corazón de cualquiera y lo encuentras aquí cuando vuelvas.</p>
      <PartsMenu />
    </>
  );
}

/** The favourites live in the browser of the visitor, so they need no account and the server does not know them. */
export default function Favorites() {
  const { items } = useWishlist();
  const inBrowser = useSyncExternalStore(never, () => true, () => false);
  const [parts, setParts] = useState<Product[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const missing = items.length > 0 && !parts;

  useEffect(() => {
    if (!missing) return;
    const request = new AbortController();
    setFailed(false);
    fetch(`/api/products?limit=${MOST}&ids=${items.slice(-MOST).join(',')}`, { signal: request.signal })
      .then((answer) => { if (!answer.ok) throw new Error('No se pudieron cargar los favoritos'); return answer.json(); })
      .then(({ items: found }: { items: Product[] }) => setParts(found))
      .catch(() => { if (!request.signal.aborted) setFailed(true); });
    return () => request.abort();
  }, [missing, items, attempt]);

  if (failed) {
    return (
      <div role="alert" className="py-12">
        <p className="text-lg">No pudimos cargar tus favoritos. Revisa tu conexión.</p>
        <button type="button" onClick={() => setAttempt(attempt + 1)} className="mt-4 inline-flex min-h-[48px] items-center rounded-xl bg-[#0A2A66] px-6 font-bold text-white transition-colors hover:bg-[#123a85] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5] dark:bg-[#2E5FA7] dark:hover:bg-[#3a6fbd]">Intentar de nuevo</button>
      </div>
    );
  }
  if (!inBrowser || missing) return <div className="min-h-[60vh]" aria-busy="true" />;
  // The last one saved goes first, and one that loses its heart leaves at once.
  return <FavoriteParts products={[...items].reverse().flatMap((id) => parts?.find((part) => part.id === id) ?? [])} />;
}
