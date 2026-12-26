'use client';

import { useState } from 'react';
import { shortName } from '@/lib/catalog/partName';
import type { CatalogueItem } from '@/lib/panel/catalogue';
import { searchProducts } from '@/lib/search/productSearch';
import { formatCurrency } from '@/utils/formatCurrency';
import { Empty, Field, FIELD, FOCUS, Photo, Pill } from './kit';

/** One part of the catalogue, by its name, its reference or its motorcycle. */
export default function PartPicker({ label, items, onPick }: { label: string; items: CatalogueItem[]; onPick: (part: CatalogueItem) => void }) {
  const [text, setText] = useState(''), search = text.trim(), found = search ? searchProducts(items, search) : { exact: true, items };
  return (
    <div className="grid gap-3 text-sm">
      <Field label={label}><input type="search" value={text} onChange={({ target }) => setText(target.value)} onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} placeholder="Nombre, marca, referencia o moto" className={FIELD} /></Field>
      {found.exact && found.items.length ? (
        <ul className="-mx-2 divide-y divide-(--line)">
          {found.items.slice(0, 30).map((item) => (
            <li key={item.id}>
              <button type="button" onClick={() => onPick(item)} className={`flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-(--faint) ${FOCUS}`}>
                <Photo src={item.imageUrl} className="size-11" />
                <span className="min-w-0 flex-1"><span className="line-clamp-2 font-medium">{shortName(item.name, 90)}</span> <span className="flex items-center gap-2 tabular-nums text-(--soft)">{formatCurrency(item.price)} {item.stock <= 0 && <Pill tone="bad">Agotado</Pill>}</span></span>
              </button>
            </li>
          ))}
        </ul>
      ) : <Empty title={search ? `Ningún repuesto coincide con «${search}»` : 'Aún no hay repuestos'} />}
    </div>
  );
}
