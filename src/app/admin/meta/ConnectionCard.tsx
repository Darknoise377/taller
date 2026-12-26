'use client';

import { useState, type FormEvent } from 'react';
import type { Connection } from '@/lib/panel/social';
import { Ask, Card, Field, FIELD, LINK, Outcome, PRIMARY, SECONDARY } from '../ui/kit';
import { useAction } from '../ui/usePanelData';

const CONNECT = '/api/meta/oauth/login?storeId=default';
const NO_KEY = { pageAccessToken: '', pageId: '', instagramAccountId: '' };
type Key = typeof NO_KEY;

/** For who already has a key of the page, made in the tools of Facebook. */
function WithKey({ onManual }: { onManual: (key: Key) => Promise<unknown> }) {
  const [key, setKey] = useState(NO_KEY), saving = useAction();
  const text = (field: keyof Key) => ({ value: key[field], autoComplete: 'off', className: FIELD, onChange: ({ target }: { target: HTMLInputElement }) => setKey((before) => ({ ...before, [field]: target.value.trim() })) });
  const send = (event: FormEvent) => { event.preventDefault(); void saving.run(async () => { await onManual(key); }); };
  return (
    <details className="text-sm">
      <summary className={`w-fit cursor-pointer ${LINK}`}>Conectar con una clave de acceso</summary>
      <form onSubmit={send} className="mt-3 grid max-w-xl gap-4 rounded-xl bg-(--faint) p-4">
        <Field label="Clave de la página" hint="La que Facebook llama «Page Access Token»."><input type="password" required {...text('pageAccessToken')} /></Field>
        <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2">
          <Field label="Número de la página"><input inputMode="numeric" required {...text('pageId')} /></Field>
          <Field label="Número de la cuenta de Instagram" hint="Puede quedar vacío."><input inputMode="numeric" {...text('instagramAccountId')} /></Field>
        </div>
        <div><button type="submit" disabled={saving.busy} className={SECONDARY}>{saving.busy ? 'Comprobando la clave' : 'Guardar la conexión'}</button><Outcome problem={saving.problem} /></div>
      </form>
    </details>
  );
}

/** Where the posts go out, and what is missing for them to go out everywhere. */
export default function ConnectionCard({ connection, onDisconnect, onManual }: { connection: Connection; onDisconnect: () => Promise<unknown>; onManual: (key: Key) => Promise<unknown> }) {
  const leaving = useAction(), { connected, page, instagram, problem } = connection;
  if (!connected) return (
    <Card title={problem ? 'La página de Facebook se desconectó' : 'Conecta tu página de Facebook'} text={problem ?? 'Desde aquí publicas tus repuestos, combos y ofertas con sus fotos y su enlace para comprar.'}>
      <div className="grid gap-4">
        <div><a href={CONNECT} className={PRIMARY}>Conectar con Facebook</a></div>
        <WithKey onManual={onManual} />
      </div>
    </Card>
  );
  return (
    <Card title={page ?? 'Tu página de Facebook'} text={instagram ? 'Conectada. Publicas en Facebook e Instagram.' : 'Conectada. Publicas en Facebook.'}>
      <div className="grid gap-4">
        {!instagram && (
          <div className="rounded-xl bg-(--warn-faint) p-3.5 text-sm">
            <p className="font-semibold text-(--warn)">Instagram no está conectado</p>
            <p className="mt-1">Para publicar también allá, tu cuenta de Instagram debe ser profesional y estar unida a tu página de Facebook.</p>
            <a href={`${CONNECT}&instagram=1`} className={`${SECONDARY} mt-3`}>Conectar Instagram</a>
          </div>
        )}
        <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
          <Ask label="Desconectar" question="No podrás publicar desde aquí hasta que la conectes otra vez. Lo que ya publicaste sigue en tu página." yes="Sí, desconectar" onYes={() => leaving.run(async () => { await onDisconnect(); })} />
        </div>
        <Outcome problem={leaving.problem} />
      </div>
    </Card>
  );
}
