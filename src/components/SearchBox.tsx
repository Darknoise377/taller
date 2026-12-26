'use client';

import { Suspense, useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import { ClockIcon, MagnifyingGlassIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { useDismiss } from '@/hooks/useDismiss';
import { useStoreMenu } from '@/hooks/useStoreMenu';
import { shortName } from '@/lib/catalog/partName';
import { makeProductPlaceholder } from '@/lib/placeholder';
import { loadSuggestions, type Suggestions } from '@/lib/search/suggestions';
import { formatCurrency } from '@/utils/formatCurrency';

const RECENT = 'ar-recent-searches';
const MAX_RECENT = 4;
const catalogue = (words: string) => `/products?q=${encodeURIComponent(words)}`;

interface Option { key: string; address: string; words?: string; content: ReactNode }

/** Shows the words of the catalogue that is on the screen. It is apart because a saved page does not know its address. */
function FollowAddress({ onWords }: { onWords: (words: string) => void }) {
  const words = useSearchParams()?.get('q') ?? '';
  useEffect(() => onWords(words), [words, onWords]);
  return null;
}

/** The search box of the header. Before its code arrives it is a plain form that opens the catalogue. */
export default function SearchBox() {
  const id = useId();
  const router = useRouter();
  const { models } = useStoreMenu();
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [words, setWords] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [recent, setRecent] = useState<string[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null);
  const [failed, setFailed] = useState(false);

  const close = useCallback(() => { setOpen(false); setActive(-1); }, []);
  useDismiss(form, open, close);

  const prepare = () => { loadSuggestions().then(setSuggestions, () => setFailed(true)); };
  const start = () => {
    prepare();
    try { setRecent(JSON.parse(localStorage.getItem(RECENT) ?? '[]')); } catch { /* the list of the last searches is a help, not a need */ }
    setOpen(true);
  };
  const leave = ({ address, words: said = '' }: Pick<Option, 'address' | 'words'>) => {
    if (said) {
      try { localStorage.setItem(RECENT, JSON.stringify([said, ...recent.filter((other) => other !== said)].slice(0, MAX_RECENT))); } catch { /* same */ }
    }
    setWords(said);
    close();
    input.current?.blur();
    router.push(address);
  };

  const said = words.trim();
  const asking = said.length >= 2;
  const found = useMemo(() => (suggestions && asking ? suggestions.find(said) : null), [suggestions, asking, said]);

  const groups: { title?: string; wide?: boolean; options: Option[] }[] = asking
    ? [
        {
          title: found?.items.length && !found.exact ? 'No hay uno igual. Lo más parecido:' : undefined,
          options: (found?.items ?? []).map((item) => ({
            key: item.id,
            address: `/products/${item.slug ?? item.id}`,
            content: (
              <>
                <Image src={item.image || makeProductPlaceholder(item.name, item.id)} alt="" width={48} height={48} unoptimized={!item.image} className="size-12 shrink-0 rounded-lg bg-white object-cover" />
                <span className="min-w-0 flex-1 text-sm leading-snug">
                  <span className="line-clamp-2">{shortName(item.name, 70)}</span>
                  {item.price !== undefined && <span className="font-bold text-[#0A2A66] dark:text-[#8FB6EA]">{formatCurrency(item.price)}</span>}
                </span>
              </>
            ),
          })),
        },
        { options: [{ key: 'todo', address: catalogue(said), words: said, content: <span className="font-semibold text-[#2E5FA7] dark:text-[#8FB6EA]">Ver todo lo de «{said}»</span> }] },
      ]
    : [
        { title: 'Lo último que buscaste', options: recent.map((term) => ({ key: `antes-${term}`, address: catalogue(term), words: term, content: <><ClockIcon aria-hidden="true" className="size-5 shrink-0 text-slate-500 dark:text-slate-400" /><span className="truncate">{term}</span></> })) },
        { title: '¿Qué moto tienes?', wide: true, options: models.map(({ slug, name, count }) => ({ key: slug, address: `/repuestos/${slug}`, content: <span><span className="font-semibold">{name}</span> <span className="text-sm text-slate-600 dark:text-slate-400">{count}</span></span> })) },
      ];
  const options = groups.flatMap((group) => group.options);
  const listed = open && options.length > 0;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (options[active]) leave(options[active]);
    else if (said) leave({ address: catalogue(said), words: said });
    else input.current?.focus();
  };
  const move = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && open) {
      event.preventDefault(); // the browser would also empty the box
      close();
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && options.length > 0) {
      event.preventDefault();
      setOpen(true);
      // From the last one it goes back to the words, and from there to the first one.
      const steps = options.length + 1;
      setActive((active + 1 + (event.key === 'ArrowDown' ? 1 : steps - 1)) % steps - 1);
    }
  };

  return (
    <form
      ref={form}
      role="search"
      action="/products"
      onSubmit={submit}
      onPointerEnter={prepare}
      onBlur={(event) => { if (event.relatedTarget && !form.current?.contains(event.relatedTarget)) close(); }}
      className="relative w-full"
    >
      <Suspense fallback={null}><FollowAddress onWords={setWords} /></Suspense>
      <div className="flex h-11 items-center rounded-xl border border-slate-300 bg-slate-100 text-slate-900 focus-within:border-[#2E5FA7] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#2E5FA7]/40 dark:border-slate-600 dark:bg-white/10 dark:text-white dark:focus-within:border-[#5B9BD5] dark:focus-within:bg-[#07122e]">
        <input
          ref={input}
          type="search"
          name="q"
          value={words}
          onChange={(event) => { setWords(event.target.value); setActive(-1); setOpen(true); }}
          onFocus={start}
          onKeyDown={move}
          placeholder="Busca tu repuesto o tu moto"
          autoComplete="off"
          enterKeyHint="search"
          role="combobox"
          aria-label="Buscar repuestos"
          aria-autocomplete="list"
          aria-expanded={listed}
          aria-controls={`${id}lista`}
          aria-activedescendant={listed && active >= 0 ? `${id}${active}` : undefined}
          className="h-full min-w-0 flex-1 bg-transparent pl-3.5 text-base placeholder:text-slate-600 focus:outline-none dark:placeholder:text-slate-300 [&::-webkit-search-cancel-button]:hidden"
        />
        {words && (
          <button type="button" aria-label="Borrar lo escrito" onClick={() => { setWords(''); setActive(-1); input.current?.focus(); }} className="grid h-full w-10 place-items-center rounded-lg text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#5B9BD5] dark:text-slate-300">
            <XMarkIcon aria-hidden="true" className="size-5" />
          </button>
        )}
        <button type="submit" aria-label="Buscar" className="grid h-full w-12 shrink-0 place-items-center rounded-r-[11px] bg-[#0A2A66] text-white transition-colors hover:bg-[#123a85] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5] dark:bg-[#2E5FA7] dark:hover:bg-[#3a6fbd]">
          <MagnifyingGlassIcon aria-hidden="true" className="size-5" />
        </button>
      </div>

      {listed && (
        <div
          id={`${id}lista`}
          role="listbox"
          aria-label="Sugerencias"
          onMouseDown={(event) => event.preventDefault()} // the box keeps the focus
          onTouchMove={() => input.current?.blur()} // the keyboard of the phone would cover the end of the list
          className="pop-in absolute right-0 top-full z-10 mt-2 max-h-[min(70dvh,32rem)] w-full overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-2 text-slate-900 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 md:w-[max(100%,26rem)]"
        >
          {asking && !found && <p role="status" className="px-3 py-2 text-sm text-slate-600 dark:text-slate-400">{failed ? 'Las sugerencias no cargaron, pero puedes buscar.' : 'Buscando…'}</p>}
          {asking && found?.items.length === 0 && <p role="status" className="px-3 py-2 text-sm text-slate-600 dark:text-slate-400">No encontramos eso con esas palabras.</p>}
          {groups.map(({ title, wide, options: some }, group) => some.length > 0 && (
            <div key={group} role="group" aria-label={title} className={wide ? 'grid grid-cols-2' : undefined}>
              {title && <p aria-hidden="true" className="col-span-full px-3 pb-1 pt-2 text-sm text-slate-600 dark:text-slate-400">{title}</p>}
              {some.map((option) => {
                const position = options.indexOf(option);
                return (
                  <div
                    key={option.key}
                    id={`${id}${position}`}
                    role="option"
                    aria-selected={position === active}
                    onClick={() => leave(option)}
                    onPointerMove={() => setActive(position)}
                    className={`flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl px-3 py-1.5 ${position === active ? 'bg-slate-100 dark:bg-white/10' : ''}`}
                  >
                    {option.content}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </form>
  );
}
