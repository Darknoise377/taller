'use client';

import { Printer } from 'lucide-react';
import { download } from '../../ui/download';
import { Outcome, SECONDARY } from '../../ui/kit';
import { useAction } from '../../ui/usePanelData';

/** The stickers of these shipments, in one PDF of Mercado Libre. */
export function LabelButton({ ids, disabled, className = SECONDARY }: { ids: string[]; disabled?: boolean; className?: string }) {
  const { busy, problem, run } = useAction();
  const save = () => run(async () => {
    const response = await fetch('/api/admin/meli/dispatch', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'labels', ids }) });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('application/pdf')) throw new Error((await response.json().catch(() => null))?.error ?? 'Mercado Libre no entregó la etiqueta. Intenta otra vez.');
    download(`etiquetas-${ids.join('-')}.pdf`, await response.blob(), 'application/pdf');
  });
  return (
    <div>
      <button type="button" disabled={disabled || busy || !ids.length} onClick={() => void save()} className={className}><Printer aria-hidden="true" className="size-4" />{busy ? 'Preparando' : ids.length > 1 ? `Imprimir ${ids.length} etiquetas` : 'Imprimir la etiqueta'}</button>
      <Outcome problem={problem} />
    </div>
  );
}
