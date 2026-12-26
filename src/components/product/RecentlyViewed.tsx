'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import IntentLink from '@/components/IntentLink';
import { shortName } from '@/lib/catalog/partName';

const KEY = 'ar-recently-viewed';
type Seen = { id: string; slug?: string; name: string; imageUrl: string };

/** The last parts that this visitor opened. Only their own browser knows them. */
export default function RecentlyViewed({ id, slug, name, imageUrl, className }: Partial<Seen> & { className?: string }) {
  const [seen, setSeen] = useState<Seen[]>([]);

  useEffect(() => {
    try {
      const saved: Seen[] = JSON.parse(localStorage.getItem(KEY) ?? '[]');
      const others = saved.filter((item) => item?.id && item.name && item.imageUrl && item.id !== id);
      if (id && name && imageUrl) localStorage.setItem(KEY, JSON.stringify([{ id, slug, name, imageUrl }, ...others].slice(0, 8)));
      setSeen(others.slice(0, 4));
    } catch { /* Private windows may not let pages keep anything. */ }
  }, [id, slug, name, imageUrl]);

  if (!seen.length) return null;
  return (
    <section aria-labelledby="vistos" className={className}>
      <h2 id="vistos" className="text-xl font-bold text-[#0A2A66] dark:text-white">Lo que viste antes</h2>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {seen.map((item) => (
          <li key={item.id}>
            <IntentLink
              href={`/products/${item.slug ?? item.id}`}
              className="relative flex h-full items-center gap-3 overflow-hidden rounded-xl border border-slate-200 bg-white p-2 transition hover:border-[#2E5FA7] dark:border-slate-700 dark:bg-slate-900"
            >
              <Image src={item.imageUrl} alt="" width={64} height={64} className="size-16 shrink-0 rounded-lg bg-white object-contain" />
              <span className="line-clamp-3 text-sm font-medium leading-snug text-slate-800 dark:text-slate-100">{shortName(item.name)}</span>
            </IntentLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
