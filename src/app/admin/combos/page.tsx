'use client';

import { Suspense, useMemo } from 'react';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import Sheet from '@/components/Sheet';
import type { CatalogueItem } from '@/lib/panel/catalogue';
import type { PanelCombo } from '@/lib/panel/combos';
import { Failure, PageHeader, PRIMARY, Skeleton } from '../ui/kit';
import { useAddress } from '../ui/useAddress';
import { askPanel, usePanelData } from '../ui/usePanelData';
import ComboForm, { type ComboDraft } from './ComboForm';
import ComboList from './ComboList';

const Waiting = () => <div role="status" aria-label="Cargando los combos" className="grid gap-4"><Skeleton className="h-72" /><Skeleton className="h-44" /></div>;

function Screen() {
  const { params, open, close } = useAddress(), now = useMemo(() => Date.now(), []);
  const { data, error, reload, change } = usePanelData<PanelCombo[]>('/api/admin/combos'), catalogue = usePanelData<CatalogueItem[]>('/api/admin/products');
  const asked = params.get('combo'), selected = data?.find(({ id }) => id === asked), ready = asked === 'nuevo' || selected;

  const save = async (changes: Partial<ComboDraft>) => {
    const after = await askPanel<PanelCombo>(selected ? `/api/admin/combos/${selected.id}` : '/api/admin/combos', { method: selected ? 'PUT' : 'POST', body: JSON.stringify(changes) });
    change((before) => selected ? before.map((other) => other.id === after.id ? after : other) : [after, ...before]);
    toast.success(selected ? 'Combo guardado' : 'Combo creado');
  };
  const copy = async () => {
    const after = await askPanel<PanelCombo>(`/api/admin/combos/${asked}/duplicate`, { method: 'POST' });
    change((before) => [after, ...before]);
    open('combo', after.id);
    toast.success('Es una copia, y está apagada. Cámbiala y enciéndela.');
  };
  const remove = async () => {
    await askPanel(`/api/admin/combos/${asked}`, { method: 'DELETE' });
    change((before) => before.filter(({ id }) => id !== asked));
    toast.success('Combo eliminado');
  };

  return (
    <>
      <PageHeader title="Combos" text="Varios repuestos juntos por menos de lo que cuestan por separado.">
        <button type="button" onClick={() => open('combo', 'nuevo')} className={PRIMARY}><Plus aria-hidden="true" className="size-4" />Nuevo combo</button>
      </PageHeader>
      {error && <div className="mb-4"><Failure message={error} onRetry={reload} /></div>}
      {data ? <ComboList combos={data} now={now} onOpen={(id) => open('combo', id)} /> : !error && <Waiting />}
      {asked && data && (
        <Sheet key={asked} side="wide" title={asked === 'nuevo' ? 'Nuevo combo' : 'Combo'} onClose={() => close('combo')}>
          {catalogue.error ? <div className="py-4"><Failure message={catalogue.error} onRetry={catalogue.reload} /></div>
            : !ready ? <p className="py-6 text-sm">Ese combo ya no existe.</p>
              : !catalogue.data ? <Skeleton className="mt-2 h-96" />
                : <ComboForm combo={selected} parts={catalogue.data} onSave={save} onDelete={remove} onCopy={copy} />}
        </Sheet>
      )}
    </>
  );
}

export default function CombosPage() {
  return <Suspense fallback={<Waiting />}><Screen /></Suspense>;
}
