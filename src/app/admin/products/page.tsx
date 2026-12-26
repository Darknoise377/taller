'use client';

import { Suspense, useCallback, useDeferredValue, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { FileSpreadsheet, Link2, Pencil, Plus } from 'lucide-react';
import { toast } from 'sonner';
import Sheet from '@/components/Sheet';
import { hasRole } from '@/config/adminMenu';
import { PRODUCT_CATEGORY_OPTIONS } from '@/constants/productCategories';
import { useAuth } from '@/context/AuthContext';
import { arrange, asItem, countItems, ITEM_ORDERS, ITEM_VIEWS, knownNames, type CatalogueItem, type ItemOrder } from '@/lib/panel/catalogue';
import { Failure, FIELD, Outcome, PageHeader, PRIMARY, SECONDARY, Skeleton, Tabs } from '../ui/kit';
import { useAddress } from '../ui/useAddress';
import { useAction, usePanelData } from '../ui/usePanelData';
import { saveCatalogue } from './files';
import ProductList from './ProductList';
import { useRowEdits } from './useRowEdits';

const PartSheet = dynamic(() => import('./PartSheet')), PaymentLink = dynamic(() => import('./PaymentLink'));
const NOTHING: CatalogueItem[] = [];
/** What is missing in many parts is written in the list, not one by one. */
const WRITTEN = ['sin-costo', 'sin-marca'];
const Waiting = () => <div role="status" aria-label="Cargando los repuestos" className="grid gap-4"><Skeleton className="h-11" /><Skeleton className="h-11" /><Skeleton className="h-96" /></div>;

function Screen() {
  const { params, show, open, close } = useAddress(), { user } = useAuth(), owner = !!user && hasRole(user.role, 'ADMIN');
  const { data, error, loading, reload, change } = usePanelData<CatalogueItem[]>('/api/admin/products'), items = data ?? NOTHING;
  const [text, setText] = useState(''), search = useDeferredValue(text.trim()), [category, setCategory] = useState(''), [sort, setSort] = useState<ItemOrder>('nuevos');
  const [writing, setWriting] = useState<{ view: string; on: boolean }>(), file = useAction();

  const views = ITEM_VIEWS.filter((view) => owner || !view.owner), view = views.find(({ id }) => id === params.get('ver')) ?? views[0];
  const editing = owner && (writing?.view === view.id ? writing.on : WRITTEN.includes(view.id));
  const found = useMemo(() => arrange(items, { view: ITEM_VIEWS[0], search, category, sort }), [items, search, category, sort]);
  const shown = useMemo(() => found.filter(view.has), [found, view]), counts = useMemo(() => countItems(found), [found]);
  const brands = useMemo(() => knownNames(items.map(({ brand }) => brand)), [items]), motorcycles = useMemo(() => knownNames(items.flatMap(({ sizes }) => sizes)), [items]);

  const put = useCallback((item: CatalogueItem) => change((before) => before.some(({ id }) => id === item.id) ? before.map((other) => other.id === item.id ? item : other) : [item, ...before]), [change]);
  const rows = useRowEdits(items, put), openPart = useCallback((id: string) => open('edit', id), [open]);
  const edited = params.has('nuevo') ? 'nuevo' : params.get('edit'), charged = params.get('cobrar');

  return (
    <>
      <PageHeader title="Productos" text={owner ? 'Lo que vendes, con lo que te cuesta y lo que te deja.' : 'Lo que hay en la tienda, con su precio y sus unidades.'}>
        <button type="button" disabled={!shown.length || file.busy} onClick={() => void file.run(() => saveCatalogue(shown, owner))} className={SECONDARY}><FileSpreadsheet aria-hidden="true" className="size-4" />Bajar a Excel</button>
        <button type="button" disabled={!data} onClick={() => open('cobrar', 1)} className={SECONDARY}><Link2 aria-hidden="true" className="size-4" />Cobrar con un enlace</button>
        {owner && <button type="button" onClick={() => open('nuevo', 1)} className={PRIMARY}><Plus aria-hidden="true" className="size-4" />Nuevo repuesto</button>}
      </PageHeader>
      <Outcome problem={file.problem && 'No se pudo preparar el archivo. Intenta otra vez.'} />
      {error && <div className="mb-4"><Failure message={error} onRetry={reload} /></div>}
      {data && user ? (
        <>
          <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,24rem)_auto_auto] sm:justify-start">
            <input type="search" value={text} onChange={({ target }) => setText(target.value)} aria-label="Buscar repuestos" placeholder="Nombre, marca, referencia o moto" className={`${FIELD} col-span-2 sm:col-span-1`} />
            <select value={category} onChange={({ target }) => setCategory(target.value)} aria-label="Categoría" className={FIELD}>
              <option value="">Categorías</option>
              {PRODUCT_CATEGORY_OPTIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </select>
            <select value={sort} onChange={({ target }) => setSort(target.value as ItemOrder)} aria-label="Orden" className={FIELD}>
              {ITEM_ORDERS.filter((order) => owner || !order.owner).map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <Tabs label="Qué repuestos ver" tabs={views.map(({ id, label }) => ({ id, label, count: counts[id] }))} value={view.id} onChange={(id) => show({ ver: id })} />
          <div role="tabpanel" id={`parte-${view.id}`} aria-labelledby={`ver-${view.id}`} aria-busy={loading} className={`mt-4 transition-opacity ${loading ? 'opacity-50' : ''}`}>
            {owner && shown.length > 0 && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
                <p className="max-w-2xl text-sm text-(--soft)">{editing ? 'Escribe y guarda todo junto. Enter baja al siguiente. Los precios y las unidades cambian también en Mercado Libre.' : 'Toca un repuesto para cambiarlo. La ganancia es el precio menos el costo, sin la comisión de Wompi.'}</p>
                <button type="button" aria-pressed={editing} disabled={!!rows.progress} onClick={() => setWriting({ view: view.id, on: !editing })} className={SECONDARY}><Pencil aria-hidden="true" className="size-4" />{editing ? 'Dejar de editar' : 'Editar en la lista'}</button>
              </div>
            )}
            <ProductList key={`${view.id}-${search}-${category}-${sort}`} items={shown} view={view} search={search} owner={owner} editing={editing} busy={!!rows.progress} edits={rows.edits} problems={rows.problems} brands={brands} onOpen={openPart} onEdit={rows.edit} />
          </div>
          {(rows.count > 0 || rows.progress || rows.done) && (
            <div role="status" className="sticky bottom-3 z-10 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-(--line) bg-(--card) p-3 pl-4 shadow-lg">
              <p className="text-sm font-semibold">
                {rows.progress ? `Guardando ${Math.min(rows.progress.done + 1, rows.progress.total)} de ${rows.progress.total}`
                  : <>{rows.done} {rows.count > 0 && (rows.done ? `Falta${rows.count === 1 ? '' : 'n'} ${rows.count}: mira qué dice cada uno.` : `${rows.count === 1 ? '1 repuesto' : `${rows.count} repuestos`} con cambios sin guardar`)}</>}
              </p>
              {rows.count > 0 && (
                <div className="flex gap-2">
                  <button type="button" disabled={!!rows.progress} onClick={rows.discard} className={SECONDARY}>Descartar</button>
                  <button type="button" disabled={!!rows.progress} onClick={() => void rows.save()} className={PRIMARY}>Guardar</button>
                </div>
              )}
            </div>
          )}
        </>
      ) : !error && <Waiting />}
      {owner && edited && (
        <PartSheet key={edited} id={edited} brands={brands} motorcycles={motorcycles} onClose={() => close(edited === 'nuevo' ? 'nuevo' : 'edit')}
          onSaved={(part) => put(asItem(part, items.find(({ id }) => id === part.id)))}
          onDeleted={(id) => { change((before) => before.filter((item) => item.id !== id)); toast.success('Repuesto eliminado'); }}
          onCharge={(id) => show({ edit: null, cobrar: id })} />
      )}
      {charged && data && (
        <Sheet side="right" title="Cobrar con un enlace" onClose={() => close('cobrar')}><PaymentLink items={items} asked={charged} /></Sheet>
      )}
    </>
  );
}

export default function ProductsPage() {
  return <Suspense fallback={<Waiting />}><Screen /></Suspense>;
}
