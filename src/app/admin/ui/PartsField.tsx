'use client';

import { useState, type ReactNode } from 'react';
import { Plus, X } from 'lucide-react';
import { shortName } from '@/lib/catalog/partName';
import type { CatalogueItem } from '@/lib/panel/catalogue';
import { searchProducts } from '@/lib/search/productSearch';
import { formatCurrency } from '@/utils/formatCurrency';
import { Field, FIELD, FOCUS, Photo, Pill } from './kit';

interface Props {
  ids: string[];
  parts: CatalogueItem[];
  onAdd: (part: CatalogueItem) => void;
  onDrop: (id: string) => void;
  /** What is said or written about each part. */
  children: (part: CatalogueItem, name: string) => ReactNode;
}

/** Some parts of the catalogue: the chosen ones, and a search to add another. */
export default function PartsField({ ids, parts, onAdd, onDrop, children }: Props) {
  const [text, setText] = useState(''), search = text.trim(), chosen = new Set(ids), byId = new Map(parts.map((part) => [part.id, part]));
  const found = search ? searchProducts(parts.filter(({ id }) => !chosen.has(id)), search) : undefined;
  return (
    <div className="grid gap-3 text-sm">
      {ids.length > 0 && (
        <ul className="divide-y divide-(--line) rounded-xl border border-(--line)">
          {ids.map((id) => {
            const part = byId.get(id), name = part ? shortName(part.name, 80) : 'Un repuesto que ya no existe';
            return (
              <li key={id} className="flex items-start gap-3 px-3 py-3">
                {part && <Photo src={part.imageUrl} className="size-11" />}
                <div className="min-w-0 flex-1"><p className="line-clamp-2 font-medium">{name}</p>{part && children(part, name)}</div>
                <button type="button" onClick={() => onDrop(id)} aria-label={`Quitar ${name}`} className={`-mr-1 grid size-11 shrink-0 place-items-center rounded-full text-(--soft) hover:text-(--bad) ${FOCUS}`}><X aria-hidden="true" className="size-4" /></button>
              </li>
            );
          })}
        </ul>
      )}
      <div>
        <Field label={ids.length ? 'Agregar otro repuesto' : 'Qué repuestos'}><input type="search" value={text} onChange={({ target }) => setText(target.value)} onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} placeholder="Nombre, marca, referencia o moto" autoComplete="off" className={FIELD} /></Field>
        {found && (found.exact && found.items.length ? (
          <ul className="mt-1.5 divide-y divide-(--line) overflow-hidden rounded-xl border border-(--line)">
            {found.items.slice(0, 6).map((part) => (
              <li key={part.id}>
                <button type="button" onClick={() => { onAdd(part); setText(''); }} className={`flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-(--faint) ${FOCUS} focus-visible:ring-inset`}>
                  <Photo src={part.imageUrl} className="size-10" />
                  <span className="min-w-0 flex-1"><span className="line-clamp-2">{shortName(part.name, 80)}</span> <span className="flex items-center gap-2 tabular-nums text-(--soft)">{formatCurrency(part.price)} {part.stock <= 0 && <Pill tone="bad">Agotado</Pill>}</span></span>
                  <Plus aria-hidden="true" className="size-4 shrink-0 text-(--link)" />
                </button>
              </li>
            ))}
          </ul>
        ) : <p role="status" className="mt-1.5 text-(--soft)">Ningún repuesto coincide con «{search}».</p>)}
      </div>
    </div>
  );
}
