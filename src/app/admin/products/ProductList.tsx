'use client';

import { memo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { readableName, shortName } from '@/lib/catalog/partName';
import { listingState, type CatalogueItem, type ITEM_VIEWS, type RowEdit } from '@/lib/panel/catalogue';
import { profitWords } from '@/lib/panel/partForm';
import { formatCurrency } from '@/utils/formatCurrency';
import { Pesos, Whole } from '../ui/inputs';
import { Empty, FIELD, FOCUS, Photo, Pill, Problem, SECONDARY } from '../ui/kit';

interface Props {
  items: CatalogueItem[];
  view: (typeof ITEM_VIEWS)[number];
  search: string;
  /** Who runs the shop sees costs and Mercado Libre, and opens a part to change it. */
  owner: boolean;
  /** Price, cost, units and brand are written in the list. */
  editing: boolean;
  busy: boolean;
  edits: Record<string, RowEdit>;
  problems: Record<string, string>;
  brands: string[];
  onOpen: (id: string) => void;
  onEdit: (id: string, edit: RowEdit) => void;
}

// With room, a table with its names on top. Without it, each part is a card with the same things.
const LINE = 'grid w-full grid-cols-[3rem_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 px-4 py-3.5 text-left text-sm @4xl:items-center @4xl:gap-x-4 @4xl:py-2.5';
const OWNER = '@4xl:grid-cols-[3rem_minmax(0,1fr)_6rem_6.5rem_5rem_5rem_8rem]', SELLER = '@4xl:grid-cols-[3rem_minmax(0,1fr)_8rem_7rem]';
const EDITING = 'grid gap-3 px-4 py-3.5 text-sm @4xl:grid-cols-[minmax(0,1fr)_8rem_8rem_5rem_9rem] @4xl:items-center @4xl:gap-x-3 @4xl:py-2.5';
const about = ({ brand, sku }: CatalogueItem) => [brand?.trim() && readableName(brand), sku].filter(Boolean).join(', ');
/** Said on a card, where there is no name on top. */
const Said = ({ children }: { children: ReactNode }) => <span className="@4xl:sr-only">{children}</span>;

function Left({ stock }: { stock: number }) {
  if (stock <= 0) return <Pill tone="bad">Agotado</Pill>;
  return stock === 1 ? <Pill tone="warn">Queda 1</Pill> : <>{stock}<Said> unidades</Said></>;
}

function Profit({ price, cost }: CatalogueItem) {
  if (!cost) return <span className="text-(--warn)">Sin costo</span>;
  const left = price - cost;
  return left < 0 ? <span className="font-medium text-(--bad)"><Said>Pierdes </Said>{formatCurrency(left)}</span>
    : <><Said>Ganas </Said>{formatCurrency(left)} <span className="text-(--soft) @4xl:block">{Math.round(left / price * 100)}&nbsp;%</span></>;
}

const Part = memo(function Part({ item, owner, onOpen }: { item: CatalogueItem; owner: boolean; onOpen: (id: string) => void }) {
  const state = listingState(item.listing), CLASS = `${LINE} ${owner ? OWNER : SELLER} transition-colors hover:bg-(--faint) ${FOCUS} focus-visible:ring-inset`;
  const inside = (
    <>
      <Photo src={item.imageUrl} className="size-12" />
      <span className="min-w-0"><span className="line-clamp-2 font-medium">{shortName(item.name, 100)}</span> <span className="block truncate text-(--soft)">{about(item)}</span></span>{' '}
      <span className="text-right font-semibold tabular-nums">{formatCurrency(item.price)}</span>{' '}
      <span className="col-span-2 col-start-2 flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums @4xl:contents">
        {owner && <span className="@4xl:text-right"><Profit {...item} /></span>}{' '}
        <span className="order-first @4xl:order-none @4xl:text-right"><Left stock={item.stock} /></span>{' '}
        {owner && <><span className="hidden text-right @4xl:block">{item.sold || <span className="text-(--soft)">0</span>}</span>{' '}
          <span className={state.tone === 'good' ? 'hidden @4xl:block' : ''}><Pill tone={state.tone}><span className="sr-only">Mercado Libre: </span>{state.label}</Pill></span></>}
      </span>
    </>
  );
  return owner ? <button type="button" onClick={() => onOpen(item.id)} className={CLASS}>{inside}</button>
    : <a href={`/products/${item.slug ?? item.id}`} target="_blank" rel="noopener" className={CLASS}>{inside}</a>;
});

const Written = memo(function Written({ item, edit, problem, busy, onEdit }: { item: CatalogueItem; edit?: RowEdit; problem?: string; busy: boolean; onEdit: Props['onEdit'] }) {
  const { price, cost, stock, brand } = { price: item.price, cost: item.cost || null, stock: item.stock, brand: item.brand ?? '', ...edit } as Required<RowEdit>;
  const write = (change: RowEdit) => onEdit(item.id, { ...edit, ...change }), name = shortName(item.name, 100);
  const cell = (label: string, field: ReactNode) => <label className="min-w-0"><span className="mb-1 block text-(--soft) @4xl:sr-only">{label}<span className="sr-only"> de {name}</span></span>{field}</label>;
  return (
    <div className={`${EDITING} ${edit ? 'bg-(--faint)' : ''}`}>
      <div className="flex min-w-0 items-center gap-3">
        <Photo src={item.imageUrl} className="size-12" />
        <div className="min-w-0"><p className="line-clamp-2 font-medium">{name}</p><p className={cost && price && cost > price ? 'font-medium text-(--bad)' : 'text-(--soft)'}>{profitWords(price, cost) ?? 'Sin costo'}</p><Problem>{problem}</Problem></div>
      </div>
      <div className="grid grid-cols-2 gap-3 @4xl:contents">
        {cell('Precio', <Pesos name="price" value={price} disabled={busy} onChange={(value) => write({ price: value })} />)}
        {cell('Costo', <Pesos name="cost" value={cost} disabled={busy} onChange={(value) => write({ cost: value })} />)}
        {cell('Unidades', <Whole name="stock" value={stock} disabled={busy} onChange={(value) => write({ stock: value })} />)}
        {cell('Marca', <input name="brand" value={brand} list="marcas" disabled={busy} maxLength={60} autoComplete="off" className={FIELD} onChange={({ target }) => write({ brand: target.value })} />)}
      </div>
    </div>
  );
});

/** Enter goes down to the same field of the next part, as in a spreadsheet, and so do the arrows. */
function goDown(event: KeyboardEvent<HTMLElement>) {
  const field = event.target as HTMLInputElement, step = event.key === 'Enter' ? 1 : field.list ? 0 : event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
  if (!step || field.tagName !== 'INPUT') return;
  event.preventDefault();
  const column = [...event.currentTarget.querySelectorAll<HTMLInputElement>(`input[name="${field.name}"]`)], next = column[column.indexOf(field) + step];
  next?.focus();
  next?.select();
}

const PAGE = 60;

export default function ProductList({ items, view, search, owner, editing, busy, edits, problems, brands, onOpen, onEdit }: Props) {
  const [shown, showMore] = useState(PAGE);
  if (!items.length && search) return <Empty title={`Ningún repuesto coincide con «${search}»`}>Busca por nombre, marca, referencia o moto.</Empty>;
  if (!items.length) return <Empty title={view.empty} />;
  const names = editing ? ['Repuesto', 'Precio', 'Costo', 'Unidades', 'Marca'] : owner ? ['', 'Repuesto', 'Precio', 'Ganancia', 'Unidades', 'Vendidas en 90 días', 'Mercado Libre'] : ['', 'Repuesto', 'Precio', 'Unidades'];
  return (
    <div className="@container">
      <div aria-hidden="true" className={`hidden px-4 pb-2 text-xs font-medium text-(--soft) @4xl:grid ${editing ? EDITING.replace(/py-\S+/g, '') : `gap-x-4 ${owner ? OWNER : SELLER}`} @4xl:items-end`}>
        {names.map((name, index) => <span key={name} className={!editing && index > 1 && index < 6 ? 'text-right' : ''}>{name}</span>)}
      </div>
      <ul onKeyDown={editing ? goDown : undefined} className="divide-y divide-(--line) overflow-hidden rounded-2xl border border-(--line) bg-(--card)">
        {items.slice(0, shown).map((item) => (
          <li key={item.id}>{editing ? <Written item={item} edit={edits[item.id]} problem={problems[item.id]} busy={busy} onEdit={onEdit} /> : <Part item={item} owner={owner} onOpen={onOpen} />}</li>
        ))}
      </ul>
      {editing && <datalist id="marcas">{brands.map((brand) => <option key={brand} value={brand} />)}</datalist>}
      {items.length > shown && <button type="button" onClick={() => showMore(shown + PAGE)} className={`${SECONDARY} mt-4 w-full`}>Ver {Math.min(PAGE, items.length - shown)} más, de {items.length - shown} que faltan</button>}
    </div>
  );
}
