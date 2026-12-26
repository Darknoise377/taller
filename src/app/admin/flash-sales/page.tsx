'use client';

import { Suspense, useMemo } from 'react';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import Sheet from '@/components/Sheet';
import type { CatalogueItem } from '@/lib/panel/catalogue';
import type { PanelOffer } from '@/lib/panel/offers';
import { Failure, PageHeader, PRIMARY, Skeleton } from '../ui/kit';
import { useAddress } from '../ui/useAddress';
import { askPanel, usePanelData } from '../ui/usePanelData';
import OfferForm from './OfferForm';
import OfferList from './OfferList';

const NONE: CatalogueItem[] = [];
const Waiting = () => <div role="status" aria-label="Cargando las ofertas" className="grid gap-4"><Skeleton className="h-40" /><Skeleton className="h-40" /></div>;

function Screen() {
  const { params, open, close } = useAddress(), now = useMemo(() => Date.now(), []);
  const { data, error, reload, change } = usePanelData<PanelOffer[]>('/api/admin/flash-sales'), catalogue = usePanelData<CatalogueItem[]>('/api/admin/products'), parts = catalogue.data ?? NONE;
  const asked = params.get('oferta'), selected = data?.find(({ id }) => id === asked), ready = asked === 'nueva' || selected;

  const save = async (offer: PanelOffer) => {
    const after = await askPanel<PanelOffer>(selected ? `/api/admin/flash-sales/${selected.id}` : '/api/admin/flash-sales', { method: selected ? 'PUT' : 'POST', body: JSON.stringify(offer) });
    change((before) => selected ? before.map((other) => other.id === after.id ? after : other) : [after, ...before]);
    toast.success(selected ? 'Oferta guardada' : 'Oferta creada');
  };
  const remove = async () => {
    await askPanel(`/api/admin/flash-sales/${asked}`, { method: 'DELETE' });
    change((before) => before.filter(({ id }) => id !== asked));
    toast.success('Oferta eliminada');
  };

  return (
    <>
      <PageHeader title="Ofertas" text="Precios más bajos por un tiempo. El cambio se ve en la tienda al guardar.">
        <button type="button" onClick={() => open('oferta', 'nueva')} className={PRIMARY}><Plus aria-hidden="true" className="size-4" />Nueva oferta</button>
      </PageHeader>
      {error && <div className="mb-4"><Failure message={error} onRetry={reload} /></div>}
      {data ? <OfferList offers={data} parts={parts} now={now} onOpen={(id) => open('oferta', id)} /> : !error && <Waiting />}
      {asked && data && (
        <Sheet key={asked} side="wide" title={asked === 'nueva' ? 'Nueva oferta' : 'Oferta'} onClose={() => close('oferta')}>
          {catalogue.error ? <div className="py-4"><Failure message={catalogue.error} onRetry={catalogue.reload} /></div>
            : !ready ? <p className="py-6 text-sm">Esa oferta ya no existe.</p>
              : !catalogue.data ? <Skeleton className="mt-2 h-96" />
                : <OfferForm offer={selected} parts={parts} now={now} onSave={save} onDelete={remove} />}
        </Sheet>
      )}
    </>
  );
}

export default function OffersPage() {
  return <Suspense fallback={<Waiting />}><Screen /></Suspense>;
}
