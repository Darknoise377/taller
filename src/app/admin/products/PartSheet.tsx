'use client';

import Sheet from '@/components/Sheet';
import type { CatalogueItem } from '@/lib/panel/catalogue';
import type { PartPayload, SavedPart } from '@/lib/panel/partForm';
import { Failure, Skeleton } from '../ui/kit';
import { askPanel, PanelError, usePanelData } from '../ui/usePanelData';
import PartForm from './PartForm';

interface Props {
  /** «nuevo» adds one. */
  id: string;
  brands?: string[];
  motorcycles?: string[];
  onClose: () => void;
  /** What the store has after saving. */
  onSaved: (part: CatalogueItem) => void;
  onDeleted?: (id: string) => void;
  onCharge?: (id: string) => void;
}
type Whole = SavedPart & { id: string; slug: string | null; listing: CatalogueItem['listing'] };

function Saved({ id, brands = [], motorcycles = [], onSaved, onDeleted, onCharge }: Omit<Props, 'onClose'>) {
  const { data, error, reload, change } = usePanelData<Whole>(`/api/admin/products/${encodeURIComponent(id)}`), url = `/api/products/${encodeURIComponent(id)}`;
  if (error) return <div className="py-4"><Failure message={error} onRetry={reload} /></div>;
  if (!data) return <div role="status" aria-label="Abriendo el repuesto" className="grid gap-4 py-2"><Skeleton className="h-36" /><Skeleton className="h-20" /><Skeleton className="h-20" /><Skeleton className="h-56" /></div>;
  const save = async (part: PartPayload) => {
    try {
      onSaved(await askPanel<CatalogueItem>(url, { method: 'PUT', body: JSON.stringify(part) }));
    } catch (failure) {
      // A sale came in while it was being edited: the next attempt starts from the units that are left.
      const stock = failure instanceof PanelError ? failure.answer?.stock : undefined;
      if (typeof stock === 'number') change((before) => ({ ...before, stock }));
      throw failure;
    }
  };
  return <PartForm saved={data} listing={data.listing} brands={brands} motorcycles={motorcycles} onSave={save} onCharge={onCharge && (() => onCharge(id))}
    onDelete={onDeleted && (async () => { await askPanel(url, { method: 'DELETE' }); onDeleted(id); })} />;
}

/** The form of a part over any screen of the panel. */
export default function PartSheet({ onClose, ...props }: Props) {
  const { id, brands = [], motorcycles = [], onSaved } = props;
  return (
    <Sheet side="wide" title={id === 'nuevo' ? 'Nuevo repuesto' : 'Editar repuesto'} onClose={onClose}>
      {id === 'nuevo' ? <PartForm brands={brands} motorcycles={motorcycles} onSave={async (part) => onSaved(await askPanel<CatalogueItem>('/api/products', { method: 'POST', body: JSON.stringify(part) }))} /> : <Saved {...props} />}
    </Sheet>
  );
}
