'use client';

import { Suspense, useMemo } from 'react';
import { toast } from 'sonner';
import Sheet from '@/components/Sheet';
import { hasRole } from '@/config/adminMenu';
import { useAuth } from '@/context/AuthContext';
import type { CatalogueItem } from '@/lib/panel/catalogue';
import type { PanelCode, PanelCodes } from '@/lib/panel/codes';
import { Failure, PageHeader, Skeleton } from '../ui/kit';
import { useAddress } from '../ui/useAddress';
import { askPanel, usePanelData } from '../ui/usePanelData';
import CodeForm from './CodeForm';
import CodeLists from './CodeLists';
import SellerForm from './SellerForm';

const Waiting = () => <div role="status" aria-label="Cargando los códigos" className="grid gap-4"><Skeleton className="h-40" /><Skeleton className="h-40" /></div>;

/** The parts are only needed to say what a code lowers. */
function CodeEditor({ code, ...rest }: { code?: PanelCode; onSave: (body: object) => Promise<unknown>; onDelete: () => Promise<unknown> }) {
  const { data, error, reload } = usePanelData<CatalogueItem[]>('/api/admin/products');
  if (error) return <div className="py-4"><Failure message={error} onRetry={reload} /></div>;
  return data ? <CodeForm code={code} parts={data} {...rest} /> : <Skeleton className="mt-2 h-96" />;
}

function Screen() {
  const { params, open, close } = useAddress(), { user } = useAuth(), now = useMemo(() => Date.now(), []), canEdit = !!user && hasRole(user.role, 'SUPERADMIN');
  const { data, error, reload } = usePanelData<PanelCodes>('/api/codes');
  const what = params.has('codigo') ? 'codigo' : params.has('vendedor') ? 'vendedor' : undefined, asked = what && params.get(what);
  const code = data?.promotions.find(({ id }) => id === asked), seller = data?.sellers.find(({ id }) => id === asked), selected = what === 'codigo' ? code : seller;

  const send = async (method: 'POST' | 'PUT' | 'DELETE', body: object, done: string) => {
    await askPanel(what === 'codigo' ? '/api/codes/promotion' : '/api/codes/seller', { method, body: JSON.stringify(body) });
    reload();
    toast.success(done);
  };
  const name = what === 'codigo' ? 'Código' : 'Vendedor';
  const onSave = (body: object) => selected ? send('PUT', { ...body, id: selected.id }, `${name} guardado`) : send('POST', body, `${name} creado`);
  const onDelete = () => send('DELETE', { id: asked }, `${name} eliminado`);

  return (
    <>
      <PageHeader title="Códigos y vendedores" />
      {error && <div className="mb-4"><Failure message={error} onRetry={reload} /></div>}
      {data && user ? <CodeLists data={data} now={now} canEdit={canEdit} onOpen={open} /> : !error && <Waiting />}
      {what && canEdit && data && (
        <Sheet key={`${what}-${asked}`} side={what === 'codigo' ? 'wide' : 'right'} title={asked === 'nuevo' ? `Nuevo ${name.toLowerCase()}` : name} onClose={() => close(what)}>
          {asked !== 'nuevo' && !selected ? <p className="py-6 text-sm">Ya no existe.</p>
            : what === 'codigo' ? <CodeEditor code={code} onSave={onSave} onDelete={onDelete} /> : <SellerForm seller={seller} onSave={onSave} onDelete={onDelete} />}
        </Sheet>
      )}
    </>
  );
}

export default function CodesPage() {
  return <Suspense fallback={<Waiting />}><Screen /></Suspense>;
}
