'use client';

import { Suspense } from 'react';
import { UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import Sheet from '@/components/Sheet';
import { useAuth } from '@/context/AuthContext';
import type { PanelUser } from '@/lib/panel/users';
import { Failure, PageHeader, PRIMARY, Skeleton } from '../ui/kit';
import { useAddress } from '../ui/useAddress';
import { askPanel, usePanelData } from '../ui/usePanelData';
import UserForm from './UserForm';
import UserList from './UserList';

const Waiting = () => <div role="status" aria-label="Cargando los usuarios" className="grid gap-4"><Skeleton className="h-52" /><Skeleton className="h-40" /></div>;

function Screen() {
  const { params, open, close } = useAddress(), { user } = useAuth(), { data, error, reload, change } = usePanelData<PanelUser[]>('/api/users');
  const asked = params.get('usuario'), selected = data?.find(({ id }) => id === asked);

  const save = async (body: object) => {
    const after = await askPanel<PanelUser>(selected ? `/api/users/${selected.id}` : '/api/users', { method: selected ? 'PUT' : 'POST', body: JSON.stringify(body) });
    change((before) => selected ? before.map((other) => other.id === after.id ? after : other) : [after, ...before]);
    toast.success(selected ? 'Usuario guardado' : 'Usuario creado');
  };
  const remove = async () => {
    await askPanel(`/api/users/${asked}`, { method: 'DELETE' });
    change((before) => before.filter(({ id }) => id !== asked));
    toast.success('Usuario eliminado');
  };

  return (
    <>
      <PageHeader title="Usuarios"><button type="button" onClick={() => open('usuario', 'nuevo')} className={PRIMARY}><UserPlus aria-hidden="true" className="size-4" />Nuevo usuario</button></PageHeader>
      {error && <div className="mb-4"><Failure message={error} onRetry={reload} /></div>}
      {data ? <UserList users={data} me={user?.id} onOpen={(id) => open('usuario', id)} /> : !error && <Waiting />}
      {asked && data && (
        <Sheet key={asked} side="right" title={asked === 'nuevo' ? 'Nuevo usuario' : 'Usuario'} onClose={() => close('usuario')}>
          {asked === 'nuevo' || selected ? <UserForm user={selected} own={!!selected && selected.id === user?.id} onSave={save} onDelete={remove} /> : <p className="py-6 text-sm">Ese usuario ya no existe.</p>}
        </Sheet>
      )}
    </>
  );
}

export default function UsersPage() {
  return <Suspense fallback={<Waiting />}><Screen /></Suspense>;
}
