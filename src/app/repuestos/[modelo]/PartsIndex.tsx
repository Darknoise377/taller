'use client';

import type { MouseEvent } from 'react';
import { shareHeight } from '@/utils/shareHeight';

type Shelf = { id: string; label: string; count: number };

/** Goes to a shelf without a new step in the history: Next ignores the steps that a plain anchor leaves, and «back» would stop working after opening a part. */
function jump(event: MouseEvent<HTMLAnchorElement>) {
  const shelf = document.getElementById(event.currentTarget.hash.slice(1));
  if (!shelf) return;
  event.preventDefault();
  shelf.scrollIntoView();
  shelf.focus({ preventScroll: true });
}

const indexHeight = shareHeight('--index-height');

export default function PartsIndex({ shelves }: { shelves: Shelf[] }) {
  return (
    <nav
      ref={indexHeight}
      aria-label="Tipos de repuesto"
      className="sticky top-[var(--menu-height,68px)] z-30 border-b border-slate-200 bg-white/95 shadow-sm backdrop-blur-xl dark:border-slate-800 dark:bg-[#070617]/98"
    >
      <ul className="mx-auto flex max-w-7xl gap-2 overflow-x-auto px-4 py-2 [scrollbar-width:none] sm:px-6 md:flex-wrap lg:px-8">
        {shelves.map(({ id, label, count }) => (
          <li key={id} className="flex-none">
            <a
              href={`#${id}`}
              onClick={jump}
              className="flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-100 px-4 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              {label}{' '}
              <span className="font-medium text-slate-600 dark:text-slate-400">{count}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
