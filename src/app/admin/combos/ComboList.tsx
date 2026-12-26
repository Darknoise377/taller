'use client';

import { useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { comboOffer } from '@/lib/catalog/combo';
import { readableName } from '@/lib/catalog/partName';
import { comboNotes, comboState, priceApart, type PanelCombo } from '@/lib/panel/combos';
import { searchKey } from '@/lib/search/productSearch';
import { formatCurrency } from '@/utils/formatCurrency';
import { Card, Empty, Field, FIELD, FOCUS, Photo, Pill } from '../ui/kit';

/** One combo: what it sells for, how many there are, and what keeps it from selling. */
function Line({ combo, now, onOpen }: { combo: PanelCombo; now: number; onOpen: () => void }) {
  const { name, imageUrl, price, items, isFeatured, sold } = combo, state = comboState(combo, now), { stock } = comboOffer(combo), apart = priceApart(items);
  return (
    <li>
      <button type="button" onClick={onOpen} className={`flex w-full items-start gap-3 rounded-xl px-2 py-3 text-left transition-colors hover:bg-(--faint) sm:gap-4 sm:px-3 ${FOCUS}`}>
        <Photo src={imageUrl} className="size-16 sm:size-20" />
        <span className="min-w-0 flex-1 text-sm">
          <span className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5"><span className="line-clamp-2 min-w-0 flex-1 basis-52 font-medium">{readableName(name)}</span> <Pill tone={state.tone}>{state.label}</Pill></span>
          <span className="mt-1.5 flex flex-wrap items-baseline gap-x-5 gap-y-0.5 text-(--soft)">
            <span><span className="text-base font-semibold tabular-nums text-(--ink)">{formatCurrency(price)}</span>{apart > price && <span className="tabular-nums"> en vez de {formatCurrency(apart)}</span>}</span>{' '}
            <span>{stock === 1 ? '1 para vender' : `${Math.max(0, stock)} para vender`}</span>{' '}
            {sold > 0 && <span>{sold === 1 ? '1 vendido' : `${sold} vendidos`}</span>}{' '}
            {isFeatured && state.shown && <span>En la portada</span>}
          </span>
          {comboNotes(combo).map((note) => <span key={note} className="mt-1 flex gap-1.5 text-(--warn)"><TriangleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />{note}</span>)}
        </span>
      </button>
    </li>
  );
}

export default function ComboList({ combos: all, now, onOpen }: { combos: PanelCombo[]; now: number; onOpen: (id: string) => void }) {
  const [text, setText] = useState(''), wanted = searchKey(text), combos = wanted ? all.filter(({ name, items }) => searchKey([name, ...items.map(({ product }) => product.name)].join(' ')).includes(wanted)) : all;
  if (!all.length) return <Empty title="Aún no hay combos">Junta repuestos que se cambian a la vez y véndelos por menos de lo que cuestan por separado.</Empty>;
  const shown = combos.filter((combo) => comboState(combo, now).shown), hidden = combos.filter((combo) => !comboState(combo, now).shown);
  return (
    <div className="grid gap-4">
      {all.length > 8 && <Field label="Buscar un combo" className="max-w-md"><input type="search" value={text} onChange={({ target }) => setText(target.value)} placeholder="Su nombre o un repuesto que trae" className={FIELD} /></Field>}
      {!combos.length && <p role="status" className="text-sm text-(--soft)">Ningún combo coincide con «{text.trim()}».</p>}
      {[{ title: 'En la tienda', inside: shown }, { title: 'No se ven en la tienda', inside: hidden }].map(({ title, inside }) => inside.length > 0 && (
        <Card key={title} title={title}><ul className="-mx-2 divide-y divide-(--line) sm:-mx-3">{inside.map((combo) => <Line key={combo.id} combo={combo} now={now} onOpen={() => onOpen(combo.id)} />)}</ul></Card>
      ))}
    </div>
  );
}
